/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { clipPolylineToRect, clipRingToRect } from './osmClip';
import { fetchOsmHeightfield } from './osmElevation';
import type {
  Building,
  GameWorld,
  GuardrailSegment,
  Intersection,
  MapLabel,
  MapPolygonArea,
  MapSpawnPoint,
  MinimapMarker,
  ParkingArea,
  ParkingSpot,
  PedestrianPath,
  PowerLine,
  RailwayPlatform,
  RailwayTrackSegment,
  RoadSegment,
  StreetProp,
  TrafficLightPhase,
  Tree,
  Vector2D,
  WaterPipeline,
} from './types';
import { NEUTRAL_FEATURES } from './mapFeatures';
import { OSM_PX_PER_METER } from './worldScale';
import { cutGateGaps, GATE_SNAP_PX, type GateGap } from './osmGates';
import {
  attachInnerRingsToOuters,
  buildBroadOverpassQuery,
  convertOsm06ToOverpass,
  isUndergroundOrIndoor,
  queryOverpassMirrors,
  type OsmGeomPt,
  type OsmRawElement,
} from './osmFallback';

export const OSM_MAP_ID = 'osm_experimental';
const PX_PER_METER = OSM_PX_PER_METER;
const WORLD_MARGIN_PX = 600;
const OSM_CACHE_DB = 'FlatbodyOsmDB';
const OSM_CACHE_STORE = 'worlds';

export type OsmMapSource = 'hybrid' | 'overture' | 'osm';

export interface OsmLatLon {
  lat: number;
  lon: number;
}

export interface OsmMapConfig {
  lat: number;
  lon: number;
  radiusM: number; // 400 | 600 | 800 | 1000 (for a polygon area: half of the longer side of its bounding box)
  /** Free-form area drawn by the player: 3..60 vertices. When set, the world is cut to this outline instead of a square. */
  polygon?: OsmLatLon[];
  label: string;
  source?: OsmMapSource;
  /** Дополнять дома и окружение из Overture прямо в браузере. Нет у старых сохранений: их мир не должен меняться. */
  overture?: boolean;
  /** Отдельный ключ кэша для мира, построенного без части данных: сохранение открывает именно его, новая генерация пробует снова. */
  cacheTag?: string;
  includeBuildings: boolean;
  includeFootways: boolean;
  includeProps: boolean;
  enableTraffic: boolean;
}

export interface OsmSearchResult {
  lat: number;
  lon: number;
  displayName: string;
  name: string;
  type: string;
}

export interface OsmPresetLocation {
  id: string;
  label: string;
  region: string;
  lat: number;
  lon: number;
  radiusM: number;
}

export const OSM_PRESET_LOCATIONS: OsmPresetLocation[] = [
  { id: 'moscow_tverskaya', label: 'Москва, Тверская', region: 'Россия', lat: 55.7647, lon: 37.6056, radiusM: 600 },
  { id: 'spb_nevsky', label: 'Санкт-Петербург, Невский', region: 'Россия', lat: 59.9343, lon: 30.3351, radiusM: 600 },
  { id: 'kazan_ring', label: 'Казань, трасса Kazan Ring', region: 'Россия', lat: 55.8673, lon: 49.2600, radiusM: 600 },
  { id: 'kazan_center', label: 'Казань, Кремль и Баумана', region: 'Россия', lat: 55.7921, lon: 49.1221, radiusM: 600 },
  { id: 'tokyo_shibuya', label: 'Токио, Сибуя', region: 'Япония', lat: 35.6595, lon: 139.7004, radiusM: 500 },
  { id: 'berlin_mitte', label: 'Берлин, Митте', region: 'Германия', lat: 52.5200, lon: 13.4050, radiusM: 600 },
  { id: 'nyc_soho', label: 'Нью-Йорк, Сохо', region: 'США', lat: 40.7233, lon: -74.0030, radiusM: 500 },
];

export interface OsmGenerationStats {
  roads: number;
  intersections: number;
  trafficLights: number;
  buildings: number;
  footways: number;
  props: number;
  trees: number;
  parkings: number;
  source?: OsmMapSource;
  overtureBuildings?: number;
  osmEnriched?: number;
  overturePlaces?: number;
  overtureRelease?: string;
}

interface OverpassGeomPt {
  lat: number;
  lon: number;
}

interface OverpassElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  nodes?: number[];
  geometry?: OverpassGeomPt[];
  holes?: OverpassGeomPt[][];
  members?: Array<{ type: string; ref: number; role?: string; geometry?: OverpassGeomPt[] }>;
}

interface OverpassMapMeta {
  source?: OsmMapSource;
  release?: string;
  overtureBuildingsAdded?: number;
  osmEnriched?: number;
  overturePlacesAdded?: number;
  fallbackFromOsm?: boolean;
  /** Просили Overture, а он не загрузился полностью: такой мир не кэшируется. */
  overtureFailed?: boolean;
}

interface OverpassResponse {
  elements: OverpassElement[];
  meta?: OverpassMapMeta;
}

let activeOsmConfig: OsmMapConfig | null = null;
let activeOsmWorldTemplate: { key: string; world: GameWorld } | null = null;

export function setPendingOsmConfig(cfg: OsmMapConfig | null): void {
  activeOsmConfig = cfg ? { ...cfg } : null;
}

export function getPendingOsmConfig(): OsmMapConfig | null {
  return activeOsmConfig ? { ...activeOsmConfig } : null;
}

export function setCachedOsmWorldTemplate(world: GameWorld, cfg: OsmMapConfig): void {
  activeOsmWorldTemplate = { key: buildOsmCacheKey(cfg), world };
}

/**
 * Мир из памяти, только если он построен для этой же области: иначе сохранение открылось бы на месте,
 * которое строили последним. Трафик не входит в ключ и берётся из настроек сессии.
 */
export function getCachedOsmWorldTemplate(cfg: OsmMapConfig): GameWorld | null {
  const sized = cfg.polygon ? { ...cfg, radiusM: getOsmAreaGeometry(cfg).radiusM } : cfg;
  if (activeOsmWorldTemplate?.key !== buildOsmCacheKey(sized)) return null;
  return {
    ...activeOsmWorldTemplate.world,
    aiTrafficEnabled: cfg.enableTraffic,
    aiPedestriansEnabled: cfg.includeFootways && cfg.enableTraffic,
  };
}

export const OSM_POLYGON_MAX_VERTICES = 60;
export const OSM_POLYGON_MIN_SIDE_M = 200;

export interface OsmAreaGeometry {
  centerLat: number;
  centerLon: number;
  south: number;
  north: number;
  west: number;
  east: number;
  widthM: number;
  heightM: number;
  /** Half of the longer bounding-box side, metres */
  radiusM: number;
  areaM2: number;
  polygon?: OsmLatLon[];
}

/** Bounding box, size and area of the generation area: the drawn polygon or the classic square around the point. */
export function getOsmAreaGeometry(cfg: Pick<OsmMapConfig, 'lat' | 'lon' | 'radiusM' | 'polygon'>): OsmAreaGeometry {
  const poly = cfg.polygon && cfg.polygon.length >= 3 ? cfg.polygon : undefined;
  if (!poly) {
    const dLat = cfg.radiusM / 111320;
    const cosLat = Math.max(0.15, Math.cos((cfg.lat * Math.PI) / 180));
    const dLon = cfg.radiusM / (111320 * cosLat);
    return {
      centerLat: cfg.lat,
      centerLon: cfg.lon,
      south: cfg.lat - dLat,
      north: cfg.lat + dLat,
      west: cfg.lon - dLon,
      east: cfg.lon + dLon,
      widthM: cfg.radiusM * 2,
      heightM: cfg.radiusM * 2,
      radiusM: cfg.radiusM,
      areaM2: cfg.radiusM * 2 * cfg.radiusM * 2,
    };
  }
  let south = Infinity, north = -Infinity, west = Infinity, east = -Infinity;
  for (const v of poly) {
    if (v.lat < south) south = v.lat;
    if (v.lat > north) north = v.lat;
    if (v.lon < west) west = v.lon;
    if (v.lon > east) east = v.lon;
  }
  const centerLat = (south + north) / 2;
  const centerLon = (west + east) / 2;
  const mLat = 111320;
  const mLon = 111320 * Math.max(0.15, Math.cos((centerLat * Math.PI) / 180));
  const widthM = (east - west) * mLon;
  const heightM = (north - south) * mLat;
  let a2 = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i];
    const q = poly[(i + 1) % poly.length];
    a2 += (p.lon - centerLon) * mLon * ((q.lat - centerLat) * mLat) - (q.lon - centerLon) * mLon * ((p.lat - centerLat) * mLat);
  }
  return {
    centerLat,
    centerLon,
    south,
    north,
    west,
    east,
    widthM,
    heightM,
    radiusM: Math.ceil(Math.max(widthM, heightM) / 2),
    areaM2: Math.abs(a2) / 2,
    polygon: poly,
  };
}

function latLonSegmentsCross(a: OsmLatLon, b: OsmLatLon, c: OsmLatLon, d: OsmLatLon): boolean {
  const o = (p: OsmLatLon, q: OsmLatLon, r: OsmLatLon) => (q.lon - p.lon) * (r.lat - p.lat) - (q.lat - p.lat) * (r.lon - p.lon);
  const d1 = o(a, b, c), d2 = o(a, b, d), d3 = o(c, d, a), d4 = o(c, d, b);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

/** Returns a Russian error text if the drawn polygon cannot be used, otherwise null. */
export function validateOsmPolygon(poly: OsmLatLon[] | undefined): string | null {
  if (!poly || poly.length < 3) return 'Поставьте минимум 3 точки, чтобы получился многоугольник.';
  if (poly.length > OSM_POLYGON_MAX_VERTICES) return `Слишком много точек: максимум ${OSM_POLYGON_MAX_VERTICES}.`;
  for (const v of poly) {
    if (!Number.isFinite(v.lat) || !Number.isFinite(v.lon) || Math.abs(v.lat) > 85 || Math.abs(v.lon) > 180) {
      return 'Некорректные координаты точки.';
    }
  }
  const g = getOsmAreaGeometry({ lat: 0, lon: 0, radiusM: 0, polygon: poly });
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (j === i + 1 || (i === 0 && j === n - 1)) continue;
      if (latLonSegmentsCross(poly[i], poly[(i + 1) % n], poly[j], poly[(j + 1) % n])) {
        return 'Стороны контура пересекаются. Поправьте точки.';
      }
    }
  }
  if (Math.max(g.widthM, g.heightM) < OSM_POLYGON_MIN_SIDE_M || g.areaM2 < 20000) {
    return 'Область слишком маленькая. Растяните контур.';
  }
  return null;
}

function polygonSignature(poly: OsmLatLon[]): string {
  let h = 2166136261;
  const str = poly.map((v) => `${v.lat.toFixed(5)},${v.lon.toFixed(5)}`).join(';');
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36) + poly.length;
}

function pointInLatLonPoly(lat: number, lon: number, poly: OsmLatLon[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i];
    const b = poly[j];
    if (a.lat > lat !== b.lat > lat && lon < ((b.lon - a.lon) * (lat - a.lat)) / (b.lat - a.lat) + a.lon) inside = !inside;
  }
  return inside;
}

/** Parameters t in (0,1) where segment a->b crosses the polygon outline, sorted. */
function polygonCrossings(a: OsmLatLon, b: OsmLatLon, poly: OsmLatLon[]): number[] {
  const out: number[] = [];
  const rx = b.lon - a.lon;
  const ry = b.lat - a.lat;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const c = poly[j];
    const d = poly[i];
    const sx = d.lon - c.lon;
    const sy = d.lat - c.lat;
    const den = rx * sy - ry * sx;
    if (Math.abs(den) < 1e-18) continue;
    const t = ((c.lon - a.lon) * sy - (c.lat - a.lat) * sx) / den;
    const u = ((c.lon - a.lon) * ry - (c.lat - a.lat) * rx) / den;
    if (t > 1e-9 && t < 1 - 1e-9 && u >= 0 && u < 1) out.push(t);
  }
  return out.sort((x, y) => x - y);
}

/**
 * Cuts OSM data to the drawn outline: lines (roads, rails, tree rows) are split at the border, buildings and parkings are
 * kept when their centre is inside, parks/forests when they touch the area, and point features when they are inside.
 */
function clipOsmElementsToPolygon(elements: OverpassElement[], poly: OsmLatLon[]): OverpassElement[] {
  const out: OverpassElement[] = [];
  let synthId = -1;
  const inside = (g: OverpassGeomPt) => pointInLatLonPoly(g.lat, g.lon, poly);

  for (const el of elements) {
    if (el.type === 'node') {
      if (typeof el.lat === 'number' && typeof el.lon === 'number' && pointInLatLonPoly(el.lat, el.lon, poly)) out.push(el);
      continue;
    }
    const geom = el.geometry;
    if (el.type !== 'way' || !Array.isArray(geom) || geom.length < 2) {
      out.push(el);
      continue;
    }
    const tags = el.tags || {};
    const isLine =
      Boolean(
        tags.highway ||
        tags.railway ||
        tags.natural === 'tree_row' ||
        tags.barrier ||
        tags.power === 'line' ||
        tags.power === 'minor_line' ||
        (tags.waterway && tags.waterway !== 'riverbank')
      ) && tags.area !== 'yes';
    if (isLine) {
      const ids = Array.isArray(el.nodes) && el.nodes.length === geom.length ? el.nodes : null;
      let run: OverpassGeomPt[] = [];
      let runIds: number[] = [];
      let part = 0;
      const flush = () => {
        if (run.length >= 2) {
          out.push({ ...el, id: el.id * 100 + part, geometry: run, nodes: ids ? runIds : undefined });
          part++;
        }
        run = [];
        runIds = [];
      };
      let state = inside(geom[0]);
      if (state) {
        run.push(geom[0]);
        if (ids) runIds.push(ids[0]);
      }
      for (let i = 1; i < geom.length; i++) {
        const a = geom[i - 1];
        const b = geom[i];
        for (const t of polygonCrossings(a, b, poly)) {
          const pt: OverpassGeomPt = { lat: a.lat + (b.lat - a.lat) * t, lon: a.lon + (b.lon - a.lon) * t };
          if (state) {
            run.push(pt);
            if (ids) runIds.push(synthId--);
            flush();
          } else {
            run = [pt];
            runIds = ids ? [synthId--] : [];
          }
          state = !state;
        }
        if (state) {
          run.push(b);
          if (ids) runIds.push(ids[i]);
        }
      }
      flush();
      continue;
    }
    // Closed shapes
    let cLat = 0, cLon = 0;
    for (const g of geom) { cLat += g.lat; cLon += g.lon; }
    cLat /= geom.length;
    cLon /= geom.length;
    const isGreen = Boolean(tags.leisure || tags.landuse || tags.natural || tags.waterway === 'riverbank');
    if (!isGreen) {
      if (pointInLatLonPoly(cLat, cLon, poly)) out.push(el);
    } else if (geom.some(inside) || poly.some((v) => pointInLatLonPoly(v.lat, v.lon, geom))) {
      out.push(el);
    }
  }
  return out;
}

export function buildOsmCacheKey(cfg: OsmMapConfig): string {
  return [
    'osm_v20',
    cfg.source || 'hybrid',
    cfg.lat.toFixed(4),
    cfg.lon.toFixed(4),
    Math.round(cfg.radiusM),
    cfg.polygon && cfg.polygon.length >= 3 ? `poly${polygonSignature(cfg.polygon)}` : 'sq',
    cfg.includeBuildings ? 'b1' : 'b0',
    cfg.includeFootways ? 'f1' : 'f0',
    cfg.includeProps ? 'p1' : 'p0',
    ...(cfg.overture ? ['ov'] : []),
    ...(cfg.cacheTag ? [cfg.cacheTag] : []),
  ].join('_');
}

function openOsmDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(OSM_CACHE_DB, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(OSM_CACHE_STORE)) {
          db.createObjectStore(OSM_CACHE_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readOsmCache(key: string): Promise<GameWorld | null> {
  const db = await openOsmDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(OSM_CACHE_STORE, 'readonly');
      const req = tx.objectStore(OSM_CACHE_STORE).get(key);
      req.onsuccess = () => resolve((req.result as GameWorld) || null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function writeOsmCache(key: string, world: GameWorld): Promise<void> {
  const db = await openOsmDb();
  if (!db) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(OSM_CACHE_STORE, 'readwrite');
      tx.objectStore(OSM_CACHE_STORE).put(world, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

/** Searches places via server proxy, with direct Nominatim fallback if proxy is unavailable. */
export async function searchOsmPlaces(query: string): Promise<OsmSearchResult[]> {
  const q = query.trim();
  if (q.length < 2) return [];

  try {
    const res = await fetch(`/api/osm/search?q=${encodeURIComponent(q)}`, {
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data.results)) return data.results as OsmSearchResult[];
    }
  } catch {
    // Fallback below
  }

  const directUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(q)}&limit=6&accept-language=ru,en`;
  const res = await fetch(directUrl, { headers: { Accept: 'application/json' } });
  if (!res.ok) {
    throw new Error(`Ошибка поиска (HTTP ${res.status})`);
  }
  const raw = (await res.json()) as any[];
  return (Array.isArray(raw) ? raw : []).slice(0, 6).map((item) => ({
    lat: Number(item.lat),
    lon: Number(item.lon),
    displayName: String(item.display_name || ''),
    name: String(item.name || item.display_name || '').split(',')[0].trim(),
    type: String(item.type || ''),
  })).filter((r) => Number.isFinite(r.lat) && Number.isFinite(r.lon));
}

interface LatLonBbox {
  south: number;
  west: number;
  north: number;
  east: number;
}

function rectIntersectsLatLonPolygon(
  south: number,
  west: number,
  north: number,
  east: number,
  poly: OsmLatLon[]
): boolean {
  for (const v of poly) {
    if (v.lat >= south && v.lat <= north && v.lon >= west && v.lon <= east) return true;
  }
  const corners: OsmLatLon[] = [
    { lat: south, lon: west },
    { lat: south, lon: east },
    { lat: north, lon: east },
    { lat: north, lon: west },
  ];
  for (const c of corners) {
    if (pointInLatLonPoly(c.lat, c.lon, poly)) return true;
  }
  for (let i = 0, n = poly.length; i < n; i++) {
    const p0 = poly[i];
    const p1 = poly[(i + 1) % n];
    for (let j = 0; j < 4; j++) {
      if (latLonSegmentsCross(p0, p1, corners[j], corners[(j + 1) % 4])) return true;
    }
  }
  return false;
}

function buildAreaChunks(area: OsmAreaGeometry, chunkSizeM = 1800, overlapM = 65): LatLonBbox[] {
  if (Math.max(area.widthM, area.heightM) <= 2100) {
    return [{ south: area.south, west: area.west, north: area.north, east: area.east }];
  }
  const cols = Math.max(1, Math.ceil(area.widthM / chunkSizeM));
  const rows = Math.max(1, Math.ceil(area.heightM / chunkSizeM));
  const dLatStep = (area.north - area.south) / rows;
  const dLonStep = (area.east - area.west) / cols;
  const padLat = rows > 1 ? (overlapM / Math.max(1, area.heightM)) * (area.north - area.south) : 0;
  const padLon = cols > 1 ? (overlapM / Math.max(1, area.widthM)) * (area.east - area.west) : 0;

  const chunks: LatLonBbox[] = [];
  for (let r = 0; r < rows; r++) {
    const s0 = area.south + r * dLatStep;
    const n0 = r === rows - 1 ? area.north : area.south + (r + 1) * dLatStep;
    for (let c = 0; c < cols; c++) {
      const w0 = area.west + c * dLonStep;
      const e0 = c === cols - 1 ? area.east : area.west + (c + 1) * dLonStep;
      const south = Math.max(area.south, s0 - padLat);
      const north = Math.min(area.north, n0 + padLat);
      const west = Math.max(area.west, w0 - padLon);
      const east = Math.min(area.east, e0 + padLon);
      if (area.polygon && !rectIntersectsLatLonPolygon(south, west, north, east, area.polygon)) {
        continue;
      }
      chunks.push({ south, west, north, east });
    }
  }
  if (chunks.length === 0) {
    return [{ south: area.south, west: area.west, north: area.north, east: area.east }];
  }
  return chunks;
}

/** Модуль Overture грузится отдельным куском только тогда, когда он нужен. Ошибка означает мир по одному OSM. */
async function loadOvertureInBrowser(box: LatLonBbox) {
  try {
    const provider = await import('../overtureProvider');
    const bundle = await provider.fetchOvertureBundle({
      ...box,
      includeTransport: false,
      includeBuildings: true,
      includeBase: true,
      includePlaces: true,
      timeoutMs: 12000,
    });
    return { provider, bundle };
  } catch (err) {
    console.warn('[Overture]', err);
    return null;
  }
}

async function addOverture(
  elements: OverpassElement[],
  load: ReturnType<typeof loadOvertureInBrowser> | null
): Promise<{ elements: OverpassElement[]; meta: OverpassMapMeta }> {
  if (!load) return { elements, meta: { source: 'osm' } };
  const loaded = await load;
  if (!loaded) return { elements, meta: { source: 'osm', overtureFailed: true } };
  const merged = loaded.provider.enrichOsmElementsWithOverture(elements, loaded.bundle);
  return {
    elements: merged.elements,
    meta: {
      source: 'hybrid',
      release: loaded.bundle.release,
      overtureBuildingsAdded: merged.overtureBuildingsAdded,
      osmEnriched: merged.osmEnriched,
      overturePlacesAdded: merged.overturePlacesAdded,
      overtureFailed: loaded.bundle.failedTiles > 0,
    },
  };
}

async function fetchSingleBboxElements(
  box: LatLonBbox,
  source: OsmMapSource,
  polyParam = '',
  useExplicitBbox = false,
  overture = false
): Promise<{ elements: OverpassElement[]; meta?: OverpassMapMeta }> {
  const lat = (box.south + box.north) / 2;
  const lon = (box.west + box.east) / 2;
  const mLon = 111320 * Math.max(0.15, Math.cos((lat * Math.PI) / 180));
  const radiusM = Math.ceil(Math.max((box.north - box.south) * 111320, (box.east - box.west) * mLon) / 2);

  // Primary: server-side caching proxy (handles OSM Overpass + Overture Maps PMTiles fusion & failover)
  try {
    const url = useExplicitBbox
      ? `/api/osm/map?bbox=${encodeURIComponent(`${box.south.toFixed(6)},${box.west.toFixed(6)},${box.north.toFixed(6)},${box.east.toFixed(6)}`)}&source=${encodeURIComponent(source)}`
      : `/api/osm/map?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&radius=${encodeURIComponent(radiusM)}&source=${encodeURIComponent(source)}${polyParam ? `&poly=${encodeURIComponent(polyParam)}` : ''}`;
    const res = await fetch(url, { headers: { Accept: 'application/json' } });
    if (res.ok) {
      const data = (await res.json()) as OverpassResponse;
      if (data && Array.isArray(data.elements)) {
        const overtureFailed = overture && data.meta?.source === 'osm';
        return { elements: data.elements, meta: { ...data.meta, overtureFailed } };
      }
    } else if (res.status !== 404) {
      const errBody = await res.json().catch(() => null);
      if (errBody?.error) {
        throw new Error(String(errBody.error));
      }
      throw new Error(`HTTP ${res.status}`);
    }
  } catch (err: any) {
    if (err?.message && !String(err.message).includes('Failed to fetch')) {
      throw err;
    }
  }

  // Fallback: direct Overpass API query
  const south = box.south.toFixed(6);
  const north = box.north.toFixed(6);
  const west = box.west.toFixed(6);
  const east = box.east.toFixed(6);
  const bbox = `${south},${west},${north},${east}`;
  const query = buildBroadOverpassQuery(bbox);

  // Overture качается параллельно с OSM: без сервера браузер читает те же тайлы напрямую.
  const overtureLoad = overture && source !== 'osm' ? loadOvertureInBrowser(box) : null;

  const overpass = await queryOverpassMirrors(query, 15000);
  if ('elements' in overpass) {
    return addOverture(overpass.elements as OverpassElement[], overtureLoad);
  }
  let lastErr = overpass.error;

  // Fallback: official OpenStreetMap 0.6 map API
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const res = await fetch(
      `https://api.openstreetmap.org/api/0.6/map.json?bbox=${west},${south},${east},${north}`,
      { headers: { Accept: 'application/json' }, signal: controller.signal }
    ).finally(() => clearTimeout(timer));
    const text = await res.text();
    if (res.ok && text.trimStart().startsWith('{')) {
      const raw = JSON.parse(text) as { elements?: Array<OsmRawElement | OverpassElement> };
      if (raw && Array.isArray(raw.elements)) {
        const converted = convertOsm06ToOverpass(raw.elements as OsmRawElement[]) as OverpassElement[];
        return addOverture(converted, overtureLoad);
      }
    }
  } catch (e: any) {
    lastErr = e?.name === 'AbortError' ? 'Таймаут резервного API OpenStreetMap.' : String(e?.message || e);
  }
  throw new Error(lastErr);
}

async function fetchBboxRecursive(
  box: LatLonBbox,
  source: OsmMapSource,
  polyParam: string,
  useExplicitBbox: boolean,
  depth = 0,
  overture = false
): Promise<{ elements: OverpassElement[]; meta?: OverpassMapMeta }> {
  try {
    return await fetchSingleBboxElements(box, source, polyParam, useExplicitBbox, overture);
  } catch (err) {
    const midLat = (box.south + box.north) / 2;
    const widthM = (box.east - box.west) * 111320 * Math.max(0.15, Math.cos((midLat * Math.PI) / 180));
    const heightM = (box.north - box.south) * 111320;
    if (depth >= 2 || Math.max(widthM, heightM) < 420) throw err;

    const cLat = (box.south + box.north) / 2;
    const cLon = (box.west + box.east) / 2;
    const subBoxes: LatLonBbox[] = [
      { south: box.south, west: box.west, north: cLat, east: cLon },
      { south: box.south, west: cLon, north: cLat, east: box.east },
      { south: cLat, west: box.west, north: box.north, east: cLon },
      { south: cLat, west: cLon, north: box.north, east: box.east },
    ];
    const subResults: Array<{ elements: OverpassElement[]; meta?: OverpassMapMeta }> = [];
    for (const sb of subBoxes) {
      subResults.push(await fetchBboxRecursive(sb, source, '', true, depth + 1, overture));
    }
    return mergeChunkResults(subResults);
  }
}

function mergeChunkResults(
  chunks: Array<{ elements: OverpassElement[]; meta?: OverpassMapMeta }>
): { elements: OverpassElement[]; meta?: OverpassMapMeta } {
  const byKey = new Map<string, OverpassElement>();
  const extraSplits: OverpassElement[] = [];
  let synthSplitId = -900_000_000;
  let overtureBuildingsAdded = 0;
  let osmEnriched = 0;
  let overturePlacesAdded = 0;
  let release: string | undefined;
  let anySource: OsmMapSource | undefined;
  let overtureFailed = false;

  for (const ch of chunks) {
    if (ch.meta) {
      if (ch.meta.overtureBuildingsAdded) overtureBuildingsAdded += ch.meta.overtureBuildingsAdded;
      if (ch.meta.osmEnriched) osmEnriched += ch.meta.osmEnriched;
      if (ch.meta.overturePlacesAdded) overturePlacesAdded += ch.meta.overturePlacesAdded;
      if (ch.meta.release && !release) release = ch.meta.release;
      if (ch.meta.source && !anySource) anySource = ch.meta.source;
      if (ch.meta.overtureFailed) overtureFailed = true;
    }
    for (const el of ch.elements) {
      const k = `${el.type}_${el.id}`;
      const prev = byKey.get(k);
      if (!prev) {
        byKey.set(k, el);
        continue;
      }
      if (el.type === 'way' && Array.isArray(el.geometry) && Array.isArray(prev.geometry)) {
        // Overture tile-split halves across adjacent chunk tile grids can share segment ID; preserve non-identical halves
        if (el.tags?.['overture:source'] === 'overture' && prev.tags?.['overture:source'] === 'overture') {
          const a0 = el.geometry[0];
          const b0 = prev.geometry[0];
          const a1 = el.geometry[el.geometry.length - 1];
          const b1 = prev.geometry[prev.geometry.length - 1];
          if (Math.abs(a0.lat - b0.lat) + Math.abs(a0.lon - b0.lon) > 0.00025 ||
              Math.abs(a1.lat - b1.lat) + Math.abs(a1.lon - b1.lon) > 0.00025) {
            extraSplits.push({ ...el, id: synthSplitId-- });
            continue;
          }
        }
        if (el.geometry.length > prev.geometry.length) {
          byKey.set(k, el);
        }
      }
    }
  }

  return {
    elements: [...byKey.values(), ...extraSplits],
    meta: {
      source: anySource,
      release,
      overtureBuildingsAdded,
      osmEnriched,
      overturePlacesAdded,
      overtureFailed,
    },
  };
}

async function fetchOverpassElements(
  area: OsmAreaGeometry,
  source: OsmMapSource = 'hybrid',
  onProgress?: (text: string, pct: number) => void,
  overture = false
): Promise<{ elements: OverpassElement[]; meta?: OverpassMapMeta }> {
  const polyParam = area.polygon ? area.polygon.map((v) => `${v.lat.toFixed(6)},${v.lon.toFixed(6)}`).join(';') : '';
  const chunks = buildAreaChunks(area);
  if (chunks.length === 1) {
    return fetchBboxRecursive(chunks[0], source, polyParam, false, 0, overture);
  }

  const results: Array<{ elements: OverpassElement[]; meta?: OverpassMapMeta } | null> = new Array(chunks.length).fill(null);
  let nextIdx = 0;
  let completed = 0;
  let firstError: Error | null = null;
  const concurrency = Math.min(3, chunks.length);

  onProgress?.(`Загрузка сектора 0 из ${chunks.length}...`, 18);

  const worker = async () => {
    while (nextIdx < chunks.length) {
      const idx = nextIdx++;
      try {
        results[idx] = await fetchBboxRecursive(chunks[idx], source, '', true, 0, overture);
      } catch (err: any) {
        if (!firstError) firstError = err instanceof Error ? err : new Error(String(err));
      } finally {
        completed++;
        const pct = 18 + Math.round((completed / chunks.length) * 48);
        onProgress?.(`Загрузка сектора ${completed} из ${chunks.length}...`, pct);
      }
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  const validResults = results.filter((r): r is { elements: OverpassElement[]; meta?: OverpassMapMeta } => r !== null);
  if (validResults.length === 0) {
    throw firstError || new Error('Не удалось загрузить сектора карты.');
  }
  return mergeChunkResults(validResults);
}

// --- Geometry & Projection Helpers ---

const DRIVEABLE_HIGHWAYS = new Set([
  'motorway',
  'trunk',
  'primary',
  'secondary',
  'tertiary',
  'unclassified',
  'residential',
  'living_street',
  'service',
  'motorway_link',
  'trunk_link',
  'primary_link',
  'secondary_link',
  'tertiary_link',
  'road',
  'track',
  'raceway',
]);

const FOOTWAY_HIGHWAYS = new Set([
  'footway',
  'pedestrian',
  'path',
  'sidewalk',
  'steps',
  'cycleway',
  'bridleway',
]);

/** Joins outer-member way geometries of a multipolygon into closed rings (matching shared end points). */
function stitchGeometryRings(segments: OverpassGeomPt[][]): OverpassGeomPt[][] {
  const key = (p: OverpassGeomPt) => `${p.lat.toFixed(7)},${p.lon.toFixed(7)}`;
  const pool = segments.filter((sg) => sg.length >= 2).map((sg) => sg.slice());
  const rings: OverpassGeomPt[][] = [];
  while (pool.length > 0) {
    let cur = pool.shift()!;
    let progress = true;
    while (progress && key(cur[0]) !== key(cur[cur.length - 1])) {
      progress = false;
      for (let i = 0; i < pool.length; i++) {
        const sg = pool[i];
        const endK = key(cur[cur.length - 1]);
        const startK = key(cur[0]);
        if (key(sg[0]) === endK) { cur = cur.concat(sg.slice(1)); pool.splice(i, 1); progress = true; break; }
        if (key(sg[sg.length - 1]) === endK) { cur = cur.concat(sg.slice(0, -1).reverse()); pool.splice(i, 1); progress = true; break; }
        if (key(sg[sg.length - 1]) === startK) { cur = sg.concat(cur.slice(1)); pool.splice(i, 1); progress = true; break; }
        if (key(sg[0]) === startK) { cur = sg.slice().reverse().concat(cur.slice(1)); pool.splice(i, 1); progress = true; break; }
      }
    }
    if (cur.length >= 4 && key(cur[0]) === key(cur[cur.length - 1])) rings.push(cur);
  }
  return rings;
}

/** Магазины и заведения, чьи теги переносятся на здание, внутри которого стоит точка. */
const BUILDING_POI_SHOPS = /^(supermarket|convenience|bakery|car_repair|electronics|sports|mobile_phone|computer|outdoor|bicycle|car|motorcycle|tyres|car_parts|clothes|shoes|hairdresser|beauty|florist|hardware|doityourself|butcher|greengrocer|kiosk|books|furniture|variety_store|chemist|mall|department_store)$/;
const BUILDING_POI_AMENITIES = /^(cafe|fast_food|restaurant|bar|pub|pharmacy|bank|post_office|place_of_worship|theatre|arts_centre|community_centre|car_wash|dentist|doctors|marketplace|library|cinema|townhall)$/;

/** Turns every 2D-visible area multipolygon relation into closed ways, preserving inner rings as holes. */
function expandBuildingRelations(elements: OverpassElement[]): OverpassElement[] {
  const out: OverpassElement[] = [];
  const AREA_KEYS = [
    'building', 'building:part', 'landuse', 'leisure', 'natural', 'amenity', 'shop', 'tourism', 'historic',
    'office', 'craft', 'healthcare', 'place_of_worship', 'military', 'power', 'man_made', 'aeroway', 'golf',
    'waterway', 'boundary', 'place', 'railway', 'highway',
  ];
  for (const el of elements) {
    if (el.type !== 'relation') { out.push(el); continue; }
    const tags = el.tags || {};
    if (isUndergroundOrIndoor(tags)) continue;
    const isAreaRelation =
      AREA_KEYS.some((k) => Boolean(tags[k])) ||
      tags.area === 'yes' ||
      tags.type === 'boundary' ||
      tags.type === 'site';
    if (!isAreaRelation || !Array.isArray(el.members)) continue;
    const outer = el.members
      .filter((m) => m.type === 'way' && (m.role === 'outer' || !m.role) && Array.isArray(m.geometry) && m.geometry.length >= 2)
      .map((m) => m.geometry as OverpassGeomPt[]);
    const inner = el.members
      .filter((m) => m.type === 'way' && m.role === 'inner' && Array.isArray(m.geometry) && m.geometry.length >= 2)
      .map((m) => m.geometry as OverpassGeomPt[]);
    const outerRings = stitchGeometryRings(outer);
    const innerRings = stitchGeometryRings(inner);
    const rings = attachInnerRingsToOuters(outerRings, innerRings);
    rings.forEach((r, ri) => {
      out.push({
        type: 'way',
        id: el.id * 100 + ri,
        tags,
        geometry: r.outer,
        holes: r.holes.length > 0 ? r.holes : undefined,
      });
    });
  }
  return out;
}

function makeProjector(centerLat: number, centerLon: number, worldW: number, worldH: number) {
  const mPerDegLat = 111320;
  const mPerDegLon = 111320 * Math.max(0.15, Math.cos((centerLat * Math.PI) / 180));
  const halfW = worldW / 2;
  const halfH = worldH / 2;
  return (lat: number, lon: number): Vector2D => ({
    x: Math.round((halfW + (lon - centerLon) * mPerDegLon * PX_PER_METER) * 10) / 10,
    y: Math.round((halfH - (lat - centerLat) * mPerDegLat * PX_PER_METER) * 10) / 10,
  });
}

function pointKey(p: Vector2D): string {
  // Snap within ~0.5m (5px) so nearly-touching OSM segments merge into junctions
  return `${Math.round(p.x / 4)}_${Math.round(p.y / 4)}`;
}

function pointDist(a: Vector2D, b: Vector2D): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

function perpendicularDist(pt: Vector2D, a: Vector2D, b: Vector2D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(pt.x - a.x, pt.y - a.y);
  const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq));
  return Math.hypot(pt.x - (a.x + dx * t), pt.y - (a.y + dy * t));
}

function simplifyPolyline(pts: Vector2D[], tolerance = 5): Vector2D[] {
  if (pts.length <= 2) return pts;
  let maxDist = 0;
  let splitIdx = 0;
  const first = pts[0];
  const last = pts[pts.length - 1];
  for (let i = 1; i < pts.length - 1; i++) {
    const d = perpendicularDist(pts[i], first, last);
    if (d > maxDist) {
      maxDist = d;
      splitIdx = i;
    }
  }
  if (maxDist > tolerance) {
    const left = simplifyPolyline(pts.slice(0, splitIdx + 1), tolerance);
    const right = simplifyPolyline(pts.slice(splitIdx), tolerance);
    return left.slice(0, -1).concat(right);
  }
  return [first, last];
}

function dedupeConsecutive(pts: Vector2D[], minStep = 4): Vector2D[] {
  if (pts.length === 0) return [];
  const out: Vector2D[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    if (pointDist(out[out.length - 1], pts[i]) >= minStep) {
      out.push(pts[i]);
    }
  }
  if (out.length === 1 && pts.length > 1 && pointDist(out[0], pts[pts.length - 1]) > 0.5) {
    out.push(pts[pts.length - 1]);
  }
  return out;
}

function offsetPolyline(pts: Vector2D[], offset: number): Vector2D[] {
  const n = pts.length;
  const out: Vector2D[] = [];
  for (let i = 0; i < n; i++) {
    let dx = 0;
    let dy = 0;
    if (i === 0) {
      dx = pts[1].x - pts[0].x;
      dy = pts[1].y - pts[0].y;
    } else if (i === n - 1) {
      dx = pts[n - 1].x - pts[n - 2].x;
      dy = pts[n - 1].y - pts[n - 2].y;
    } else {
      const d1x = pts[i].x - pts[i - 1].x;
      const d1y = pts[i].y - pts[i - 1].y;
      const l1 = Math.hypot(d1x, d1y) || 1;
      const d2x = pts[i + 1].x - pts[i].x;
      const d2y = pts[i + 1].y - pts[i].y;
      const l2 = Math.hypot(d2x, d2y) || 1;
      dx = d1x / l1 + d2x / l2;
      dy = d1y / l1 + d2y / l2;
      if (Math.hypot(dx, dy) < 0.05) {
        dx = d2x;
        dy = d2y;
      }
    }
    const len = Math.hypot(dx, dy) || 1;
    // Right-hand perpendicular in screen/canvas Y-down coordinates: (-dy, dx)
    const nx = -dy / len;
    const ny = dx / len;
    out.push({
      x: Math.round((pts[i].x + nx * offset) * 10) / 10,
      y: Math.round((pts[i].y + ny * offset) * 10) / 10,
    });
  }
  return out;
}

/** Обрезает отрезок по прямоугольнику (Лианга-Барски). Возвращает null, если отрезок целиком снаружи. */
function clipSegmentToRect(
  a: Vector2D,
  b: Vector2D,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): [Vector2D, Vector2D] | null {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  let t0 = 0;
  let t1 = 1;
  const edges: Array<[number, number]> = [
    [-dx, a.x - minX],
    [dx, maxX - a.x],
    [-dy, a.y - minY],
    [dy, maxY - a.y],
  ];
  for (const [p, q] of edges) {
    if (p === 0) {
      if (q < 0) return null;
      continue;
    }
    const r = q / p;
    if (p < 0) {
      if (r > t1) return null;
      if (r > t0) t0 = r;
    } else {
      if (r < t0) return null;
      if (r < t1) t1 = r;
    }
  }
  if (t1 - t0 < 1e-6) return null;
  return [
    { x: a.x + dx * t0, y: a.y + dy * t0 },
    { x: a.x + dx * t1, y: a.y + dy * t1 },
  ];
}

function polylineLength(pts: Vector2D[]): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += pointDist(pts[i - 1], pts[i]);
  }
  return total;
}

/**
 * Обрезает ломаную по прямоугольнику с отступом и возвращает самый длинный непрерывный кусок.
 * Нельзя просто выбросить точки снаружи: оставшиеся соединились бы прямой хордой через всю карту.
 */
function clipPolylineToWorld(pts: Vector2D[], margin: number, worldW: number, worldH: number): Vector2D[] {
  if (pts.length < 2) return pts;
  const runs: Vector2D[][] = [];
  let cur: Vector2D[] = [];
  for (let i = 1; i < pts.length; i++) {
    const c = clipSegmentToRect(pts[i - 1], pts[i], margin, margin, worldW - margin, worldH - margin);
    if (!c) {
      if (cur.length >= 2) runs.push(cur);
      cur = [];
      continue;
    }
    if (cur.length > 0 && pointDist(cur[cur.length - 1], c[0]) > 0.5) {
      if (cur.length >= 2) runs.push(cur);
      cur = [];
    }
    if (cur.length === 0) cur.push(c[0]);
    cur.push(c[1]);
  }
  if (cur.length >= 2) runs.push(cur);
  if (runs.length === 0) return [];
  let best = runs[0];
  let bestLen = polylineLength(best);
  for (let i = 1; i < runs.length; i++) {
    const l = polylineLength(runs[i]);
    if (l > bestLen) {
      best = runs[i];
      bestLen = l;
    }
  }
  return best;
}


function pointToSegmentDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq));
  return Math.hypot(px - (ax + dx * t), py - (ay + dy * t));
}

function normalizeAngleDiff(a: number, b: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

function pointInPolygon(px: number, py: number, poly: Vector2D[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    const intersect = (yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function quadBezierCurve(p0: Vector2D, p1: Vector2D, p2: Vector2D, steps = 7): Vector2D[] {
  const out: Vector2D[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    out.push({
      x: Math.round((inv * inv * p0.x + 2 * inv * t * p1.x + t * t * p2.x) * 10) / 10,
      y: Math.round((inv * inv * p0.y + 2 * inv * t * p1.y + t * t * p2.y) * 10) / 10,
    });
  }
  return out;
}

function cubicBezierCurve(p0: Vector2D, p1: Vector2D, p2: Vector2D, p3: Vector2D, steps = 8): Vector2D[] {
  const out: Vector2D[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    const inv2 = inv * inv;
    const t2 = t * t;
    out.push({
      x: Math.round((inv2 * inv * p0.x + 3 * inv2 * t * p1.x + 3 * inv * t2 * p2.x + t2 * t * p3.x) * 10) / 10,
      y: Math.round((inv2 * inv * p0.y + 3 * inv2 * t * p1.y + 3 * inv * t2 * p2.y + t2 * t * p3.y) * 10) / 10,
    });
  }
  return out;
}

/**
 * Smooth lane-to-lane connection: tangent-matched quadratic Bezier for clean corner intersections,
 * falling back to a C1-continuous cubic Bezier on oblique, acute, or staggered junctions so cars
 * always leave and enter lanes exactly along their headings without kinks or wide swings.
 */
function junctionTurnPath(
  incEnd: Vector2D,
  incAngle: number,
  outStart: Vector2D,
  outAngle: number,
  center: Vector2D,
  steps: number
): Vector2D[] {
  const dAx = Math.cos(incAngle);
  const dAy = Math.sin(incAngle);
  const dBx = Math.cos(outAngle);
  const dBy = Math.sin(outAngle);
  const dx = outStart.x - incEnd.x;
  const dy = outStart.y - incEnd.y;
  const chord = Math.hypot(dx, dy);
  if (chord < 2) return [incEnd, outStart];

  const turnAbs = Math.abs(normalizeAngleDiff(incAngle, outAngle));
  // Nearly straight alignment (or gentle offset lane change): smooth C1 cubic S-curve
  if (turnAbs < 0.24) {
    if (chord < 14) return [incEnd, outStart];
    const h = chord * 0.42;
    const p1 = { x: incEnd.x + dAx * h, y: incEnd.y + dAy * h };
    const p2 = { x: outStart.x - dBx * h, y: outStart.y - dBy * h };
    return cubicBezierCurve(incEnd, p1, p2, outStart, Math.max(3, Math.min(steps, 6)));
  }

  const den = dAx * dBy - dAy * dBx;
  if (Math.abs(den) > 0.22) {
    const t = (dx * dBy - dy * dBx) / den;
    const s = (dAx * dy - dAy * dx) / den;
    const maxHandle = chord * 1.1;
    if (t > 6 && s > 6 && t < maxHandle && s < maxHandle) {
      // Slightly soften right-angle quadratic into cubic Bezier (circular quarter-arc approximation)
      const k = Math.abs(turnAbs - Math.PI * 0.5) < 0.35 ? 0.56 : 0.66;
      const p1 = { x: incEnd.x + dAx * (t * k), y: incEnd.y + dAy * (t * k) };
      const p2 = { x: outStart.x - dBx * (s * k), y: outStart.y - dBy * (s * k) };
      return cubicBezierCurve(incEnd, p1, p2, outStart, Math.max(6, steps));
    }
  }

  // Fallback for oblique, acute, or staggered legs: C1 cubic Bezier honoring both lane tangents
  const hFactor = turnAbs > 1.8 ? 0.52 : Math.max(0.36, Math.min(0.48, 0.32 + turnAbs * 0.1));
  const h = Math.max(10, chord * hFactor);
  const p1 = { x: incEnd.x + dAx * h, y: incEnd.y + dAy * h };
  const p2 = { x: outStart.x - dBx * h, y: outStart.y - dBy * h };
  // Gently avoid inverting completely backward past junction center when endpoints are staggered
  const midDist = Math.hypot((p1.x + p2.x) * 0.5 - center.x, (p1.y + p2.y) * 0.5 - center.y);
  if (midDist > chord * 1.6) {
    const mid = { x: (incEnd.x + outStart.x) * 0.5, y: (incEnd.y + outStart.y) * 0.5 };
    const ctrl = { x: (mid.x + center.x) * 0.5, y: (mid.y + center.y) * 0.5 };
    return quadBezierCurve(incEnd, ctrl, outStart, Math.max(6, steps));
  }
  return cubicBezierCurve(incEnd, p1, p2, outStart, Math.max(6, steps));
}

function segmentsIntersect2D(a: Vector2D, b: Vector2D, c: Vector2D, d: Vector2D): boolean {
  const cross = (o: Vector2D, p: Vector2D, q: Vector2D) => (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function doLanePathsConflict(pathA: Vector2D[], pathB: Vector2D[], minClearance = 24): boolean {
  if (pathA.length < 2 || pathB.length < 2) return false;
  const skipStart = 0;
  for (let i = skipStart; i < pathA.length - 1; i++) {
    const a0 = pathA[i];
    const a1 = pathA[i + 1];
    for (let j = 0; j < pathB.length - 1; j++) {
      const b0 = pathB[j];
      const b1 = pathB[j + 1];
      if (segmentsIntersect2D(a0, a1, b0, b1)) return true;
      if (pointToSegmentDist(a1.x, a1.y, b0.x, b0.y, b1.x, b1.y) < minClearance) return true;
    }
  }
  return false;
}

function parseOsmTurnLaneTokens(tags: Record<string, string>, isForward: boolean, onewayDir: 0 | 1 | -1, count: number): string[] {
  const raw =
    (isForward ? tags['turn:lanes:forward'] : tags['turn:lanes:backward']) ||
    (onewayDir !== 0 ? tags['turn:lanes'] : undefined) ||
    '';
  if (!raw) return [];
  const parts = raw.split('|').map((s) => s.trim().toLowerCase());
  // OSM lists turn:lanes from leftmost to rightmost in direction of travel, matching lanePosIdx 0..count-1
  if (parts.length !== count) return [];
  return parts;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function createStandardPhases(offsetIdx: number): TrafficLightPhase[] {
  const base: TrafficLightPhase[] = [
    { nsState: 'green', ewState: 'red', duration: 9 },
    { nsState: 'green_flashing', ewState: 'red', duration: 2.5 },
    { nsState: 'yellow', ewState: 'red', duration: 2.5 },
    { nsState: 'red', ewState: 'red_yellow', duration: 1.5 },
    { nsState: 'red', ewState: 'green', duration: 9 },
    { nsState: 'red', ewState: 'green_flashing', duration: 2.5 },
    { nsState: 'red', ewState: 'yellow', duration: 2.5 },
    { nsState: 'red_yellow', ewState: 'red', duration: 1.5 },
  ];
  const rot = offsetIdx % base.length;
  return base.slice(rot).concat(base.slice(0, rot));
}

function createArmGroupedPhases(
  arms: Array<{ armId: string; outAngle: number; cardinal: 'north' | 'south' | 'east' | 'west' }>,
  offsetIdx: number
): TrafficLightPhase[] {
  // Group opposite arms (within ~33 deg of the same undirected axis) into conflict-free signal groups
  const groups: Array<{ axisAngle: number; armIds: string[]; isNS: boolean }> = [];
  for (const arm of arms) {
    let normAxis = ((arm.outAngle % Math.PI) + Math.PI) % Math.PI;
    let matched = groups.find((g) => {
      let d = Math.abs(g.axisAngle - normAxis);
      if (d > Math.PI * 0.5) d = Math.PI - d;
      return d < 0.58;
    });
    if (!matched) {
      matched = { axisAngle: normAxis, armIds: [], isNS: arm.cardinal === 'north' || arm.cardinal === 'south' };
      groups.push(matched);
    }
    matched.armIds.push(arm.armId);
  }
  if (groups.length <= 2) {
    const base = createStandardPhases(offsetIdx);
    return base.map((p) => {
      const armStates: Record<string, 'green' | 'green_flashing' | 'yellow' | 'red' | 'red_yellow'> = {};
      for (const arm of arms) {
        armStates[arm.armId] = (arm.cardinal === 'north' || arm.cardinal === 'south') ? p.nsState : p.ewState;
      }
      return { ...p, armStates };
    });
  }
  // Multi-phase cycle for 5/6-way, Y-fork, and skewed junctions (3+ distinct road axes)
  const capGroups = groups.slice(0, 4);
  const phases: TrafficLightPhase[] = [];
  const allIds = arms.map((a) => a.armId);
  const buildStates = (activeIdx: number, activeState: 'green' | 'green_flashing' | 'yellow', nextIdx?: number) => {
    const st: Record<string, 'green' | 'green_flashing' | 'yellow' | 'red' | 'red_yellow'> = {};
    for (const id of allIds) st[id] = 'red';
    for (const id of capGroups[activeIdx].armIds) st[id] = activeState;
    if (nextIdx !== undefined) {
      for (const id of capGroups[nextIdx].armIds) st[id] = 'red_yellow';
    }
    // Also map groups beyond 4 to closest matching axis group
    for (let gi = 4; gi < groups.length; gi++) {
      const g = groups[gi];
      for (const id of g.armIds) st[id] = st[capGroups[gi % capGroups.length].armIds[0]] || 'red';
    }
    return st;
  };
  for (let gi = 0; gi < capGroups.length; gi++) {
    const nextGi = (gi + 1) % capGroups.length;
    const nsG = gi === 0;
    const greenStates = buildStates(gi, 'green');
    const flashStates = buildStates(gi, 'green_flashing');
    const yellowStates = buildStates(gi, 'yellow');
    const redYellowStates = buildStates(gi, 'yellow', nextGi);
    for (const id of capGroups[gi].armIds) redYellowStates[id] = 'red';
    phases.push({ nsState: nsG ? 'green' : 'red', ewState: nsG ? 'red' : 'green', armStates: greenStates, duration: 7.5 });
    phases.push({ nsState: nsG ? 'green_flashing' : 'red', ewState: nsG ? 'red' : 'green_flashing', armStates: flashStates, duration: 2.0 });
    phases.push({ nsState: nsG ? 'yellow' : 'red', ewState: nsG ? 'red' : 'yellow', armStates: yellowStates, duration: 2.0 });
    phases.push({ nsState: 'red', ewState: 'red', armStates: redYellowStates, duration: 1.4 });
  }
  const rot = offsetIdx % phases.length;
  return phases.slice(rot).concat(phases.slice(0, rot));
}

function classifyHighwaySpec(tags: Record<string, string>) {
  const hw = tags.highway || 'residential';
  const serviceType = (tags.service || '').toLowerCase();
  const surface = (tags.surface || '').toLowerCase();
  const isDirt =
    hw === 'track' ||
    surface === 'dirt' ||
    surface === 'earth' ||
    surface === 'mud' ||
    surface === 'ground' ||
    surface === 'sand' ||
    surface === 'unpaved';
  const isGravel =
    !isDirt && (surface === 'gravel' || surface === 'compacted' || surface === 'fine_gravel' || surface === 'pebblestone');

  const rawOneWay = (tags.oneway || '').toLowerCase();
  const onewayDir: 0 | 1 | -1 =
    rawOneWay === '-1' || rawOneWay === 'reverse'
      ? -1
      : rawOneWay === 'yes' || rawOneWay === '1' || rawOneWay === 'true' || hw === 'motorway' || tags.junction === 'roundabout'
        ? 1
        : 0;

  // Гоночная трасса: без разметки, тротуаров, переходов, светофоров и трафика
  const isRaceway = hw === 'raceway';
  const isService =
    isRaceway || hw === 'service' || hw === 'living_street' || hw === 'track' || serviceType === 'parking_aisle' || serviceType === 'driveway';
  const isTinyAlley = serviceType === 'parking_aisle' || serviceType === 'driveway';
  const accessTag = (tags.motor_vehicle || tags.vehicle || tags.access || '').toLowerCase();
  // Yards, parking aisles, driveways, tracks and private roads are drawn but never used by AI traffic
  const aiRestricted =
    isRaceway ||
    hw === 'service' ||
    hw === 'track' ||
    isTinyAlley ||
    serviceType === 'drive-through' ||
    serviceType === 'emergency_access' ||
    accessTag === 'private' ||
    accessTag === 'no' ||
    accessTag === 'customers' ||
    accessTag === 'delivery' ||
    accessTag === 'permit';

  const parsedLanes = parseInt(tags.lanes || '', 10);
  const parsedFwd = parseInt(tags['lanes:forward'] || '', 10);
  const parsedBwd = parseInt(tags['lanes:backward'] || '', 10);
  const dirSumLanes =
    (Number.isFinite(parsedFwd) && parsedFwd > 0 ? parsedFwd : 0) +
    (Number.isFinite(parsedBwd) && parsedBwd > 0 ? parsedBwd : 0);
  let lanes =
    Number.isFinite(parsedLanes) && parsedLanes >= 1
      ? Math.min(6, parsedLanes)
      : dirSumLanes >= 1
        ? Math.min(6, dirSumLanes)
        : 0;
  const isBridge = Boolean(tags.bridge && tags.bridge !== 'no');
  const rawLayer = parseFloat(tags.layer || '');
  const layer = Number.isFinite(rawLayer) ? rawLayer : isBridge ? 1 : 0;
  const maxspeedTag = (tags.maxspeed || '').trim();
  let speedLimit = parseOsmMaxspeed(maxspeedTag);
  if (!Number.isFinite(speedLimit) || speedLimit <= 0) speedLimit = 0;
  const roadSurface = surface || undefined;
  const roadRef = (tags.ref || '').trim() || undefined;
  const destination = (tags.destination || '').trim() || undefined;
  const lit = tags.lit ? !['no', 'false', '0'].includes(tags.lit.toLowerCase()) : undefined;
  const rawSidewalk = (tags.sidewalk || '').toLowerCase();
  const sidewalk: RoadSegment['sidewalk'] | undefined =
    rawSidewalk === 'both' || rawSidewalk === 'left' || rawSidewalk === 'right' || rawSidewalk === 'no' ||
    rawSidewalk === 'separate' || rawSidewalk === 'yes' ? rawSidewalk : undefined;
  const access = (tags.access || '').trim() || undefined;

  let priorityRank = 1;
  let isAvenue = false;

  switch (hw) {
    case 'motorway':
    case 'trunk':
      if (!lanes) lanes = onewayDir !== 0 ? 3 : 4;
      if (!speedLimit) speedLimit = hw === 'motorway' ? 100 : 80;
      priorityRank = 5;
      isAvenue = true;
      break;
    case 'primary':
      if (!lanes) lanes = onewayDir !== 0 ? 2 : 4;
      if (!speedLimit) speedLimit = 60;
      priorityRank = 4;
      isAvenue = true;
      break;
    case 'secondary':
      if (!lanes) lanes = onewayDir !== 0 ? 2 : 2;
      if (!speedLimit) speedLimit = 60;
      priorityRank = 3;
      isAvenue = lanes >= 4;
      break;
    case 'tertiary':
      if (!lanes) lanes = onewayDir !== 0 ? 2 : 2;
      if (!speedLimit) speedLimit = 50;
      priorityRank = 2;
      break;
    case 'motorway_link':
    case 'trunk_link':
    case 'primary_link':
    case 'secondary_link':
    case 'tertiary_link':
      if (!lanes) lanes = onewayDir !== 0 ? 1 : 2;
      if (!speedLimit) speedLimit = 45;
      priorityRank = 2;
      break;
    case 'unclassified':
    case 'residential':
    case 'road':
      if (!lanes) lanes = onewayDir !== 0 ? 1 : 2;
      if (!speedLimit) speedLimit = 40;
      priorityRank = 1;
      break;
    case 'living_street':
    case 'service':
      if (!lanes) lanes = onewayDir !== 0 ? 1 : 2;
      if (!speedLimit) speedLimit = 20;
      priorityRank = 0;
      break;
    case 'raceway':
      if (!lanes) lanes = 2;
      if (!speedLimit) speedLimit = 300;
      priorityRank = 0;
      break;
    case 'track':
      lanes = 2;
      speedLimit = 25;
      priorityRank = 0;
      break;
    default:
      if (!lanes) lanes = 2;
      if (!speedLimit) speedLimit = 40;
  }

  // Keep lane counts realistic for 10px/m scale while matching OSM tags closely
  if (onewayDir === 0 && lanes === 1) lanes = 2;
  if (onewayDir === 0 && lanes % 2 === 1) lanes = Math.min(6, lanes + 1);
  if (onewayDir !== 0) lanes = Math.min(5, Math.max(1, lanes));
  else lanes = Math.min(6, Math.max(2, lanes));

  // Scale real-world lane widths (3.5-3.85m/lane) to Flatbody's actual vehicle proportions
  // (sedan 20px ~1.8m, bus 29px ~2.55m => ~11.2px/m) so lanes feel full-sized and buses pass comfortably.
  let width: number;
  if (isTinyAlley) {
    width = 38;
  } else if (hw === 'service' || hw === 'living_street') {
    width = onewayDir !== 0 ? 42 : 56;
  } else if (hw === 'track') {
    width = 50;
  } else if (isRaceway) {
    // ~13 м у кольцевой трассы, ~8 м у картодрома
    width = (tags.sport || '').includes('kart') ? 90 : 145;
  } else if (hw === 'residential' || hw === 'unclassified' || hw === 'road') {
    width = onewayDir !== 0 ? Math.max(44, lanes * 40) : Math.max(80, lanes * 40);
  } else if (hw === 'tertiary' || hw.endsWith('_link')) {
    width = onewayDir !== 0 ? Math.max(46, lanes * 41) : Math.max(84, lanes * 41);
  } else if (hw === 'secondary') {
    width = onewayDir !== 0 ? Math.max(48, lanes * 42) : Math.max(88, lanes * 42);
  } else {
    // motorway, trunk, primary
    width = Math.max(52, lanes * 43);
  }

  // Respect explicit OSM width tag scaled to Flatbody vehicle proportions (~11.2px/m)
  const rawWidth = parseFloat(String(tags.width || '').replace(',', '.'));
  if (Number.isFinite(rawWidth) && rawWidth >= 2.5 && rawWidth <= 36) {
    width = Math.max(36, Math.min(240, Math.round(rawWidth * PX_PER_METER * 1.12)));
  }

  const isRoundaboutRing = tags.junction === 'roundabout';

  return {
    hw,
    lanes,
    width,
    speedLimit,
    isAvenue,
    isOneWay: onewayDir !== 0,
    isService,
    isTinyAlley,
    aiRestricted,
    isDirt,
    isGravel,
    isBridge,
    layer,
    isRoundaboutRing,
    onewayDir,
    priorityRank,
    surface: roadSurface,
    roadRef,
    maxspeedTag: maxspeedTag || undefined,
    destination,
    lit,
    sidewalk,
    access,
  };
}

function parseOsmMaxspeed(raw: string): number {
  if (!raw) return 0;
  const token = raw.split(/[;|]/)[0].trim().toLowerCase();
  const implied: Record<string, number> = {
    walk: 5, none: 0,
    'ru:urban': 60, 'ru:rural': 90, 'ru:motorway': 110, 'ru:living_street': 20, 'ru:highway': 110,
    'by:urban': 60, 'by:rural': 90, 'by:motorway': 110, 'ua:urban': 60, 'ua:rural': 90, 'ua:motorway': 130,
    'kz:urban': 60, 'kz:rural': 100, 'eu:urban': 50, 'eu:rural': 80, 'eu:motorway': 120,
  };
  if (implied[token] !== undefined) return implied[token];
  const m = token.match(/(\d+(?:[.,]\d+)?)\s*(mph|km\/h|kmh|knots?|kt)?/);
  if (!m) return 0;
  const val = parseFloat(m[1].replace(',', '.'));
  if (!Number.isFinite(val)) return 0;
  if (m[2] === 'mph') return Math.round(val * 1.60934);
  if (m[2] === 'knots' || m[2] === 'knot' || m[2] === 'kt') return Math.round(val * 1.852);
  return Math.round(val);
}

function normalizeOsmHexColor(raw: string | undefined): string | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{3}$/.test(s)) {
    return `#${s[1]}${s[1]}${s[2]}${s[2]}${s[3]}${s[3]}`;
  }
  const named: Record<string, string> = {
    white: '#e2e8f0',
    beige: '#dfd3be',
    cream: '#e8dec8',
    ivory: '#e5e1d5',
    yellow: '#e3cc88',
    ochre: '#c9a66b',
    orange: '#c98856',
    red: '#a95848',
    brown: '#7e6350',
    maroon: '#6d3935',
    pink: '#d4a7a7',
    grey: '#9ca3af',
    gray: '#9ca3af',
    lightgray: '#cbd5e1',
    lightgrey: '#cbd5e1',
    darkgray: '#64748b',
    darkgrey: '#64748b',
    black: '#334155',
    green: '#6d8a6f',
    blue: '#7090b0',
    sand: '#d4c3a1',
    terracotta: '#b66e50',
    salmon: '#cb8d74',
  };
  return named[s] || null;
}

function parseOsmFloors(tags: Record<string, string>): { floors: number; explicit: boolean } {
  const rawLevels = (tags['building:levels'] || tags['levels'] || '').trim();
  if (rawLevels) {
    const match = rawLevels.replace(',', '.').match(/\d+(\.\d+)?/);
    if (match) {
      const val = Math.round(parseFloat(match[0]));
      if (Number.isFinite(val) && val >= 1) {
        const roofLevels = parseInt(tags['roof:levels'] || '0', 10);
        const total = val + (Number.isFinite(roofLevels) && roofLevels > 0 ? Math.min(2, roofLevels) : 0);
        return { floors: Math.min(40, Math.max(1, total)), explicit: true };
      }
    }
  }
  const rawHeight = (tags.height || tags['building:height'] || '').trim().toLowerCase();
  if (rawHeight) {
    const match = rawHeight.replace(',', '.').match(/\d+(\.\d+)?/);
    if (match) {
      const val = parseFloat(match[0]);
      if (Number.isFinite(val) && val >= 2.2) {
        const meters = rawHeight.includes('ft') ? val * 0.3048 : val;
        return { floors: Math.min(40, Math.max(1, Math.round(meters / 3.2))), explicit: true };
      }
    }
  }
  return { floors: 0, explicit: false };
}

function classifyBuildingStyle(
  tags: Record<string, string>,
  areaPx: number,
  isDenseUrban: boolean,
  rand: () => number
): {
  type: Building['type'];
  color: string;
  roofColor: string;
  accentColor: string;
  floorsCount: number;
  explicitFloors: boolean;
} {
  const b = (tags.building || '').toLowerCase();
  const use = (tags['building:use'] || '').toLowerCase();
  const arch = (tags['building:architecture'] || '').toLowerCase();
  const mat = (tags['building:material'] || '').toLowerCase();
  const amenity = (tags.amenity || '').toLowerCase();
  const shop = (tags.shop || '').toLowerCase();
  const tourism = (tags.tourism || '').toLowerCase();
  const historic = (tags.historic || '').toLowerCase();
  const areaM2 = areaPx / (PX_PER_METER * PX_PER_METER);

  const parsed = parseOsmFloors(tags);
  let floors = parsed.floors;
  const hasExplicitFloors = parsed.explicit;

  let type: Building['type'] = 'residential';
  let color = '#cbd5e1';
  let roofColor = '#334155';
  let accentColor = '#64748b';

  if (amenity === 'hospital' || amenity === 'clinic' || b === 'hospital') {
    type = 'hospital';
    color = '#e2e8f0';
    roofColor = '#475569';
    accentColor = '#ef4444';
    floors = floors || (isDenseUrban ? 5 : 3);
  } else if (amenity === 'police' || b === 'police') {
    type = 'police_station';
    color = '#cbd5e1';
    roofColor = '#334155';
    accentColor = '#3b82f6';
    floors = floors || 3;
  } else if (amenity === 'fire_station' || b === 'fire_station') {
    type = 'fire_station';
    color = '#e2e8f0';
    roofColor = '#7f1d1d';
    accentColor = '#dc2626';
    floors = floors || 2;
  } else if (
    amenity === 'school' ||
    amenity === 'kindergarten' ||
    amenity === 'university' ||
    amenity === 'college' ||
    b === 'school' ||
    b === 'university' ||
    b === 'college' ||
    b === 'kindergarten'
  ) {
    type = 'school_kindergarten';
    color = '#e8d7a6';
    roofColor = '#475569';
    accentColor = '#d97706';
    floors = floors || (b === 'university' || amenity === 'university' ? 4 : 3);
  } else if (
    b === 'church' ||
    b === 'cathedral' ||
    b === 'chapel' ||
    b === 'mosque' ||
    b === 'synagogue' ||
    b === 'temple' ||
    b === 'museum' ||
    b === 'theatre' ||
    b === 'civic' ||
    b === 'government' ||
    b === 'public' ||
    b === 'palace' ||
    amenity === 'theatre' ||
    amenity === 'cinema' ||
    amenity === 'library' ||
    amenity === 'townhall' ||
    tourism === 'museum' ||
    tourism === 'gallery'
  ) {
    type = 'cultural_center';
    color = '#dfd5c3';
    roofColor = b === 'church' || b === 'cathedral' ? '#4a5d4e' : '#4a5568';
    accentColor = '#c9922b';
    floors = floors || (isDenseUrban ? 4 : 2);
  } else if (b === 'stadium' || b === 'sports_hall' || b === 'grandstand') {
    type = 'sports_stadium';
    color = '#cbd5e1';
    roofColor = '#475569';
    accentColor = '#0284c7';
    floors = floors || 3;
  } else if (b === 'train_station' || b === 'transportation' || amenity === 'bus_station') {
    type = 'transit_hub';
    color = '#cbd5e1';
    roofColor = '#334155';
    accentColor = '#0ea5e9';
    floors = floors || 2;
  } else if (amenity === 'pharmacy' || shop === 'chemist' || shop === 'pharmacy') {
    type = 'pharmacy_store';
    color = '#e2e8f0';
    roofColor = '#0f766e';
    accentColor = '#10b981';
    floors = floors || (isDenseUrban ? 3 : 1);
  } else if (shop === 'supermarket' || b === 'supermarket') {
    type = 'supermarket_store';
    color = '#d9dee5';
    roofColor = '#334155';
    accentColor = '#22c55e';
    floors = floors || 1;
  } else if (shop === 'mall' || shop === 'department_store' || b === 'mall' || (b === 'retail' && areaM2 > 600)) {
    type = 'shopping_mall';
    color = '#cbd5e1';
    roofColor = '#1e293b';
    accentColor = '#d97706';
    floors = floors || (areaM2 > 1400 ? 4 : 2);
  } else if (b === 'retail' || b === 'commercial' || b === 'kiosk' || use === 'retail' || use === 'commercial') {
    type = b === 'kiosk' ? 'shop' : 'commercial';
    color = '#d4d9e0';
    roofColor = '#273242';
    accentColor = '#d97706';
    floors = floors || (b === 'kiosk' ? 1 : isDenseUrban ? 4 : 2);
  } else if (amenity === 'cafe' || shop === 'bakery') {
    type = amenity === 'cafe' ? 'coffee_bistro' : 'bakery_cafe';
    color = '#e7cfbb';
    roofColor = '#4a3022';
    accentColor = '#c2410c';
    floors = floors || (isDenseUrban ? 2 : 1);
  } else if (amenity === 'fast_food' || amenity === 'restaurant') {
    type = amenity === 'fast_food' ? 'fast_food_restaurant' : 'pizzeria_restaurant';
    color = '#eadec8';
    roofColor = '#5a3426';
    accentColor = '#ea580c';
    floors = floors || (isDenseUrban ? 2 : 1);
  } else if (shop === 'electronics' || shop === 'mobile_phone' || shop === 'computer') {
    type = 'electronics_store';
    color = '#d4dae2';
    roofColor = '#1e293b';
    accentColor = '#2563eb';
    floors = floors || (isDenseUrban ? 2 : 1);
  } else if (shop === 'sports' || shop === 'outdoor' || shop === 'bicycle') {
    type = 'sports_store';
    color = '#d9dee5';
    roofColor = '#334155';
    accentColor = '#16a34a';
    floors = floors || (isDenseUrban ? 2 : 1);
  } else if (shop === 'car' || shop === 'motorcycle') {
    type = 'car_dealership';
    color = '#dfe4ea';
    roofColor = '#334155';
    accentColor = '#0ea5e9';
    floors = floors || 1;
  } else if (shop === 'car_repair' || shop === 'tyres' || shop === 'car_parts' || amenity === 'car_repair') {
    type = 'auto_service_center';
    color = '#aab2bc';
    roofColor = '#3f4752';
    accentColor = '#f59e0b';
    floors = floors || 1;
  } else if (amenity === 'car_wash') {
    type = 'car_wash_station';
    color = '#cbd5e1';
    roofColor = '#334155';
    accentColor = '#06b6d4';
    floors = floors || 1;
  } else if (
    amenity === 'place_of_worship' ||
    amenity === 'theatre' ||
    amenity === 'arts_centre' ||
    amenity === 'community_centre' ||
    b === 'church' ||
    b === 'cathedral' ||
    b === 'chapel' ||
    b === 'mosque' ||
    b === 'synagogue' ||
    b === 'temple'
  ) {
    type = 'cultural_center';
    color = '#e5e0d6';
    roofColor = '#4a5568';
    accentColor = '#b45309';
    floors = floors || 2;
  } else if (amenity === 'bar' || amenity === 'pub' || amenity === 'biergarten' || amenity === 'ice_cream') {
    type = 'pizzeria_restaurant';
    color = '#eadec8';
    roofColor = '#5a3426';
    accentColor = '#ea580c';
    floors = floors || (isDenseUrban ? 2 : 1);
  } else if (
    amenity === 'bank' ||
    amenity === 'post_office' ||
    amenity === 'dentist' ||
    amenity === 'doctors' ||
    amenity === 'marketplace'
  ) {
    type = 'commercial';
    color = '#d4d9e0';
    roofColor = '#273242';
    accentColor = '#0ea5e9';
    floors = floors || (isDenseUrban ? 3 : 1);
  } else if (
    b === 'transformer_tower' ||
    b === 'substation' ||
    tags.power === 'substation' ||
    tags.power === 'transformer'
  ) {
    type = 'garage_substation';
    color = '#a3abb5';
    roofColor = '#3f4752';
    accentColor = '#eab308';
    floors = floors || 1;
  } else if (
    b === 'industrial' ||
    b === 'warehouse' ||
    b === 'manufacture' ||
    b === 'factory' ||
    b === 'hangar' ||
    b === 'service'
  ) {
    type = 'industrial';
    color = '#9aa3ad';
    roofColor = '#3a424d';
    accentColor = '#d97706';
    floors = floors || 2;
  } else if (b === 'garage' || b === 'garages' || b === 'shed' || b === 'carport') {
    type = 'garage_box';
    color = '#9ca3af';
    roofColor = '#4b5563';
    accentColor = '#6b7280';
    floors = floors || 1;
  } else if (
    b === 'office' ||
    b === 'hotel' ||
    use === 'office' ||
    tourism === 'hotel' ||
    Boolean(tags.office)
  ) {
    const inferredFloors = floors || (isDenseUrban ? (areaM2 > 600 ? 7 : 5) : 3);
    type = inferredFloors >= 9 ? 'business_center' : 'office';
    color = type === 'business_center' ? '#94a3b8' : '#cbd5e1';
    roofColor = '#1e293b';
    accentColor = '#38bdf8';
    floors = inferredFloors;
  } else if (
    b === 'house' ||
    b === 'detached' ||
    b === 'semidetached_house' ||
    b === 'terrace' ||
    b === 'bungalow' ||
    b === 'cabin' ||
    b === 'hut'
  ) {
    type = 'suburban';
    const palettes = [
      ['#e2d8cb', '#6b3e2e', '#b45309'],
      ['#dfd6c7', '#4a4540', '#92400e'],
      ['#d8dfe5', '#3e4d3a', '#65a30d'],
    ];
    const p = palettes[Math.floor(rand() * palettes.length)];
    [color, roofColor, accentColor] = p;
    floors = floors || (b === 'bungalow' || b === 'cabin' || b === 'hut' ? 1 : 2);
  } else if (b === 'apartments' || b === 'dormitory' || b === 'residential' || use === 'apartments' || use === 'residential') {
    const inferredFloors = floors || (isDenseUrban ? (areaM2 > 800 ? 7 : 5) : areaM2 > 450 ? 5 : 3);
    if (mat.includes('brick') || arch.includes('stalin') || arch.includes('classic') || historic) {
      type = 'brick_residential';
      color = '#cfa992';
      roofColor = '#4a3d38';
      accentColor = '#b45309';
    } else if (inferredFloors >= 11) {
      type = 'modern_residential';
      color = '#d5dde6';
      roofColor = '#1e293b';
      accentColor = '#0ea5e9';
    } else if (inferredFloors >= 6) {
      type = 'panel_apartment';
      color = '#c7cdd6';
      roofColor = '#334155';
      accentColor = '#94a3b8';
    } else {
      type = rand() < 0.55 ? 'brick_residential' : 'residential';
      color = type === 'brick_residential' ? '#d4b39f' : '#cfd5dc';
      roofColor = '#3f4752';
      accentColor = '#94a3b8';
    }
    floors = inferredFloors;
  } else if (
    amenity === 'clinic' || amenity === 'doctors' || amenity === 'dentist' || amenity === 'veterinary' ||
    tags.healthcare
  ) {
    type = 'hospital';
    color = '#e8edf2';
    roofColor = '#475569';
    accentColor = '#ef4444';
    floors = floors || (isDenseUrban ? 3 : 2);
  } else if (
    b === 'train_station' || b === 'transportation' || amenity === 'bus_station' ||
    tags.railway === 'station' || tags.railway === 'halt' || tags.public_transport === 'station'
  ) {
    type = 'transit_hub';
    color = '#cbd5e1';
    roofColor = '#334155';
    accentColor = '#0ea5e9';
    floors = floors || 2;
  } else if (
    b === 'hotel' || tourism === 'hotel' || tourism === 'hostel' || tourism === 'motel' ||
    tags.tourism === 'guest_house'
  ) {
    type = 'commercial';
    color = '#e2d7c8';
    roofColor = '#3f3a35';
    accentColor = '#c9922b';
    floors = floors || (isDenseUrban ? 5 : 3);
  } else if (
    amenity === 'bank' || amenity === 'post_office' || amenity === 'library' ||
    amenity === 'cinema' || amenity === 'theatre' || amenity === 'community_centre' ||
    amenity === 'place_of_worship' || tags.place_of_worship || tags.historic
  ) {
    type = 'cultural_center';
    color = '#e2d9c8';
    roofColor = '#4a5568';
    accentColor = '#c9922b';
    floors = floors || (isDenseUrban ? 3 : 2);
  } else if (
    b === 'stadium' || b === 'sports_hall' || b === 'grandstand' || b === 'sports_centre' ||
    tags.leisure === 'sports_centre' || tags.leisure === 'stadium'
  ) {
    type = 'sports_stadium';
    color = '#cbd5e1';
    roofColor = '#475569';
    accentColor = '#0284c7';
    floors = floors || 2;
  } else if (amenity === 'car_wash') {
    type = 'car_wash_station';
    color = '#d7e2ea';
    roofColor = '#334155';
    accentColor = '#0ea5e9';
    floors = floors || 1;
  } else if (amenity === 'car_rental' || tags.shop === 'car' || tags.shop === 'car_repair' || tags.shop === 'tyres') {
    type = tags.shop === 'car' ? 'car_dealership' : 'auto_service_center';
    color = '#d2d8df';
    roofColor = '#334155';
    accentColor = '#f97316';
    floors = floors || 1;
  } else if (tags.office === 'estate_agent' || shop === 'estate_agent') {
    type = 'real_estate_agency';
    color = '#d4dbe4';
    roofColor = '#1e293b';
    accentColor = '#eab308';
    floors = floors || (isDenseUrban ? 3 : 2);
  } else if (shop === 'electronics' || shop === 'mobile_phone') {
    type = 'electronics_store';
    color = '#d8dee6';
    roofColor = '#334155';
    accentColor = '#38bdf8';
    floors = floors || 2;
  } else if (shop === 'sports' || shop === 'outdoor' || shop === 'bicycle') {
    type = 'sports_store';
    color = '#d8e2df';
    roofColor = '#334155';
    accentColor = '#16a34a';
    floors = floors || 1;
  } else if (shop) {
    type = 'shop';
    color = '#d8dee6';
    roofColor = '#334155';
    accentColor = '#d97706';
    floors = floors || (isDenseUrban ? 3 : 1);
  } else {
    // Generic building=yes: use explicit floors & neighborhood urban density (never blindly turn city blocks into cottages!)
    if (isDenseUrban) {
      if (areaM2 < 45 && !hasExplicitFloors) {
        type = 'garage_box';
        color = '#9ca3af';
        roofColor = '#4b5563';
        accentColor = '#6b7280';
        floors = 1;
      } else {
        const inferred = floors || (areaM2 > 900 ? 6 : areaM2 > 300 ? 5 : areaM2 > 120 ? 4 : 2);
        if (inferred >= 10) {
          type = 'modern_residential';
          color = '#d5dde6';
          roofColor = '#1e293b';
          accentColor = '#0ea5e9';
        } else if (inferred >= 6) {
          type = 'panel_apartment';
          color = '#c9d0d8';
          roofColor = '#334155';
          accentColor = '#94a3b8';
        } else if (historic || mat.includes('brick') || mat.includes('plaster') || inferred >= 3) {
          type = rand() > 0.35 ? 'brick_residential' : 'residential';
          color = type === 'brick_residential' ? '#d5b9a2' : '#d2d6dc';
          roofColor = '#3f464f';
          accentColor = '#9ca3af';
        } else if (tags['overture:ml'] === 'yes') {
          type = inferred >= 3 ? 'brick_residential' : 'residential';
          color = '#d3cec6';
          roofColor = '#47433e';
          accentColor = '#9ca3af';
        } else {
          type = 'commercial';
          color = '#cfd4db';
          roofColor = '#334155';
          accentColor = '#64748b';
        }
        floors = inferred;
      }
    } else {
      if (areaM2 < 180 && (!floors || floors <= 2)) {
        type = 'suburban';
        color = '#d6d1c8';
        roofColor = '#5a463c';
        accentColor = '#9ca3af';
        floors = floors || 2;
      } else {
        const inferred = floors || (areaM2 > 600 ? 5 : 3);
        type = inferred >= 6 ? 'panel_apartment' : 'brick_residential';
        color = type === 'panel_apartment' ? '#cbd5e1' : '#d2b6a2';
        roofColor = '#334155';
        accentColor = '#64748b';
        floors = inferred;
      }
    }
  }

  // Respect explicit OSM facade/roof colors when tagged!
  const osmWallColor = normalizeOsmHexColor(tags['building:colour'] || tags['building:color']);
  const osmRoofColor = normalizeOsmHexColor(tags['roof:colour'] || tags['roof:color']);
  if (osmWallColor) color = osmWallColor;
  if (osmRoofColor) roofColor = osmRoofColor;

  return {
    type,
    color,
    roofColor,
    accentColor,
    floorsCount: Math.max(1, floors),
    explicitFloors: true,
  };
}

interface RawSplitRoad {
  id: string;
  pts: Vector2D[];
  tags: Record<string, string>;
  spec: ReturnType<typeof classifyHighwaySpec>;
  startKey: string;
  endKey: string;
  segment: RoadSegment;
}

interface LaneEndpointRef {
  roadId: string;
  laneId: string;
  lane: RoadSegment['lanePaths'][0];
  endPt: Vector2D;
  dirAngle: number; // Heading vector direction at node (pointing INTO junction for incoming, OUT for outgoing)
  cardinal: 'north' | 'south' | 'east' | 'west';
  priorityRank: number;
  isService: boolean;
  isTinyAlley: boolean;
  aiRestricted: boolean;
  lanePosIdx: number; // 0 = leftmost/innermost travel lane, laneGroupCount - 1 = rightmost/outermost
  laneGroupCount: number;
  isRoundaboutRing: boolean;
  isOneWay: boolean;
  turnLaneHint?: string;
}

function getCardinalFromAngle(angle: number): 'north' | 'south' | 'east' | 'west' {
  // Approach vector direction: pointing from road INTO junction
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  if (Math.abs(cos) >= Math.abs(sin)) {
    return cos > 0 ? 'west' : 'east'; // Coming eastward -> approaching from west
  }
  return sin > 0 ? 'north' : 'south'; // Coming southward -> approaching from north
}

function polygonSignedArea(poly: Vector2D[]): number {
  let a = 0;
  for (let i = 0, n = poly.length; i < n; i++) {
    const p0 = poly[i];
    const p1 = poly[(i + 1) % n];
    a += p0.x * p1.y - p1.x * p0.y;
  }
  return a * 0.5;
}

function normalizePolygonCW(poly: Vector2D[]): Vector2D[] {
  let pts = poly.slice();
  // Drop duplicate closing vertex
  while (pts.length >= 2 && pointDist(pts[0], pts[pts.length - 1]) < 1.5) {
    pts.pop();
  }
  pts = dedupeConsecutive(pts, 2.0);
  if (pts.length < 3) return [];
  // Simplify lightly so corners stay sharp and true to OSM
  pts = simplifyPolyline([...pts, pts[0]], 1.4);
  if (pts.length >= 2 && pointDist(pts[0], pts[pts.length - 1]) < 1.5) pts.pop();
  if (pts.length < 3) return [];
  if (polygonSignedArea(pts) < 0) pts.reverse();
  return pts.map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 }));
}

function segmentsIntersect(a: Vector2D, b: Vector2D, c: Vector2D, d: Vector2D): boolean {
  const cross = (o: Vector2D, p: Vector2D, q: Vector2D) => (p.x - o.x) * (q.y - o.y) - (p.y - o.y) * (q.x - o.x);
  const d1 = cross(c, d, a);
  const d2 = cross(c, d, b);
  const d3 = cross(a, b, c);
  const d4 = cross(a, b, d);
  return ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) && ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0));
}

function polygonCentroid(poly: Vector2D[]): Vector2D {
  let cx = 0;
  let cy = 0;
  let aSum = 0;
  for (let i = 0, n = poly.length; i < n; i++) {
    const p0 = poly[i];
    const p1 = poly[(i + 1) % n];
    const cross = p0.x * p1.y - p1.x * p0.y;
    aSum += cross;
    cx += (p0.x + p1.x) * cross;
    cy += (p0.y + p1.y) * cross;
  }
  if (Math.abs(aSum) < 1e-4) {
    let sx = 0, sy = 0;
    for (const p of poly) { sx += p.x; sy += p.y; }
    return { x: sx / poly.length, y: sy / poly.length };
  }
  return { x: cx / (3 * aSum), y: cy / (3 * aSum) };
}

function polygonsInteriorOverlap(
  a: Vector2D[],
  b: Vector2D[],
  boxA: { minX: number; maxX: number; minY: number; maxY: number },
  boxB: { minX: number; maxX: number; minY: number; maxY: number }
): boolean {
  if (boxA.maxX <= boxB.minX + 2 || boxA.minX >= boxB.maxX - 2 || boxA.maxY <= boxB.minY + 2 || boxA.minY >= boxB.maxY - 2) {
    return false;
  }
  const ca = polygonCentroid(a);
  const cb = polygonCentroid(b);
  if (pointInPolygon(ca.x, ca.y, b) || pointInPolygon(cb.x, cb.y, a)) return true;

  // Check slightly inset vertices of smaller polygon inside larger (so shared party walls stay allowed)
  const shrink = (poly: Vector2D[], c: Vector2D): Vector2D[] =>
    poly.map((p) => {
      const dx = p.x - c.x;
      const dy = p.y - c.y;
      const len = Math.hypot(dx, dy) || 1;
      const step = Math.min(len * 0.25, 3.0);
      return { x: p.x - (dx / len) * step, y: p.y - (dy / len) * step };
    });

  const sa = shrink(a, ca);
  let hitsA = 0;
  for (let i = 0; i < sa.length; i++) {
    if (pointInPolygon(sa[i].x, sa[i].y, b)) hitsA++;
  }
  if (hitsA >= Math.max(2, Math.ceil(sa.length * 0.35))) return true;

  const sb = shrink(b, cb);
  let hitsB = 0;
  for (let i = 0; i < sb.length; i++) {
    if (pointInPolygon(sb[i].x, sb[i].y, a)) hitsB++;
  }
  if (hitsB >= Math.max(2, Math.ceil(sb.length * 0.35))) return true;

  return false;
}

function buildSpatialRoadIndex(roads: RoadSegment[], cellSize = 400) {
  interface SegEntry {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    halfW: number;
    width: number;
    angle: number;
    paved: boolean;
    roadId: string;
    isService: boolean;
  }
  const grid = new Map<string, SegEntry[]>();
  const add = (entry: SegEntry) => {
    const minCx = Math.floor((Math.min(entry.x1, entry.x2) - entry.halfW - 12) / cellSize);
    const maxCx = Math.floor((Math.max(entry.x1, entry.x2) + entry.halfW + 12) / cellSize);
    const minCy = Math.floor((Math.min(entry.y1, entry.y2) - entry.halfW - 12) / cellSize);
    const maxCy = Math.floor((Math.max(entry.y1, entry.y2) + entry.halfW + 12) / cellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const k = `${cx}_${cy}`;
        let list = grid.get(k);
        if (!list) {
          list = [];
          grid.set(k, list);
        }
        list.push(entry);
      }
    }
  };

  for (const r of roads) {
    const pts = r.curvePoints && r.curvePoints.length >= 2 ? r.curvePoints : [{ x: r.x1, y: r.y1 }, { x: r.x2, y: r.y2 }];
    const width = r.width || 56;
    const halfW = width * 0.5;
    const paved = !r.isDirt && !r.isGravel;
    const isService = Boolean(r.isService);
    for (let i = 1; i < pts.length; i++) {
      const x1 = pts[i - 1].x;
      const y1 = pts[i - 1].y;
      const x2 = pts[i].x;
      const y2 = pts[i].y;
      add({
        x1,
        y1,
        x2,
        y2,
        halfW,
        width,
        angle: Math.atan2(y2 - y1, x2 - x1),
        paved,
        roadId: r.id,
        isService,
      });
    }
  }

  const overlapsRect = (x: number, y: number, w: number, h: number, padding = 0): boolean => {
    const minX = x - padding;
    const maxX = x + w + padding;
    const minY = y - padding;
    const maxY = y + h + padding;
    const minCx = Math.floor(minX / cellSize);
    const maxCx = Math.floor(maxX / cellSize);
    const minCy = Math.floor(minY / cellSize);
    const maxCy = Math.floor(maxY / cellSize);
    const rectPts: Vector2D[] = [
      { x, y },
      { x: x + w, y },
      { x: x + w, y: y + h },
      { x, y: y + h },
    ];
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const list = grid.get(`${cx}_${cy}`);
        if (!list) continue;
        for (const s of list) {
          if (
            Math.max(s.x1, s.x2) + s.halfW < minX ||
            Math.min(s.x1, s.x2) - s.halfW > maxX ||
            Math.max(s.y1, s.y2) + s.halfW < minY ||
            Math.min(s.y1, s.y2) - s.halfW > maxY
          ) {
            continue;
          }
          const clearance = s.halfW + padding;
          if (s.x1 >= minX && s.x1 <= maxX && s.y1 >= minY && s.y1 <= maxY) return true;
          if (s.x2 >= minX && s.x2 <= maxX && s.y2 >= minY && s.y2 <= maxY) return true;
          const a = { x: s.x1, y: s.y1 };
          const b = { x: s.x2, y: s.y2 };
          for (let i = 0; i < 4; i++) {
            const p0 = rectPts[i];
            const p1 = rectPts[(i + 1) % 4];
            if (segmentsIntersect(a, b, p0, p1)) return true;
            if (pointToSegmentDist(p0.x, p0.y, s.x1, s.y1, s.x2, s.y2) < clearance) return true;
          }
        }
      }
    }
    return false;
  };

  const overlapsPoly = (
    poly: Vector2D[],
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    padding = 0,
    ignoreService = false
  ): boolean => {
    const pMinX = minX - padding;
    const pMaxX = maxX + padding;
    const pMinY = minY - padding;
    const pMaxY = maxY + padding;
    const minCx = Math.floor(pMinX / cellSize);
    const maxCx = Math.floor(pMaxX / cellSize);
    const minCy = Math.floor(pMinY / cellSize);
    const maxCy = Math.floor(pMaxY / cellSize);
    const n = poly.length;

    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const list = grid.get(`${cx}_${cy}`);
        if (!list) continue;
        for (const s of list) {
          if (ignoreService && s.isService) continue;
          const clearance = padding < 0 ? Math.max(8, s.halfW + padding) : s.halfW + padding;
          if (
            Math.max(s.x1, s.x2) + clearance < pMinX ||
            Math.min(s.x1, s.x2) - clearance > pMaxX ||
            Math.max(s.y1, s.y2) + clearance < pMinY ||
            Math.min(s.y1, s.y2) - clearance > pMaxY
          ) {
            continue;
          }
          const a = { x: s.x1, y: s.y1 };
          const b = { x: s.x2, y: s.y2 };
          // 1. Road segment endpoint or midpoint inside building polygon
          if (pointInPolygon(s.x1, s.y1, poly) || pointInPolygon(s.x2, s.y2, poly)) return true;
          if (pointInPolygon((s.x1 + s.x2) * 0.5, (s.y1 + s.y2) * 0.5, poly)) return true;
          // 2. Any polygon edge crosses road centerline OR vertex too close to road surface
          for (let i = 0; i < n; i++) {
            const p0 = poly[i];
            const p1 = poly[(i + 1) % n];
            if (segmentsIntersect(a, b, p0, p1)) return true;
            if (pointToSegmentDist(p0.x, p0.y, s.x1, s.y1, s.x2, s.y2) < clearance) return true;
            // Also check midpoint of long building walls against road width
            if (pointDist(p0, p1) > 40) {
              const mx = (p0.x + p1.x) * 0.5;
              const my = (p0.y + p1.y) * 0.5;
              if (pointToSegmentDist(mx, my, s.x1, s.y1, s.x2, s.y2) < clearance) return true;
            }
          }
        }
      }
    }
    return false;
  };

  const findNearestSegment = (
    px: number,
    py: number,
    maxDist: number,
    pavedOnly = true
  ): { x: number; y: number; dist: number; angle: number; width: number; halfW: number; roadId: string; isService: boolean } | null => {
    const minCx = Math.floor((px - maxDist) / cellSize);
    const maxCx = Math.floor((px + maxDist) / cellSize);
    const minCy = Math.floor((py - maxDist) / cellSize);
    const maxCy = Math.floor((py + maxDist) / cellSize);
    let best: { x: number; y: number; dist: number; angle: number; width: number; halfW: number; roadId: string; isService: boolean } | null = null;
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const list = grid.get(`${cx}_${cy}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const s = list[i];
          if (pavedOnly && !s.paved) continue;
          const dx = s.x2 - s.x1;
          const dy = s.y2 - s.y1;
          const lenSq = dx * dx + dy * dy;
          if (lenSq < 1e-6) continue;
          const t = Math.max(0, Math.min(1, ((px - s.x1) * dx + (py - s.y1) * dy) / lenSq));
          const qx = s.x1 + dx * t;
          const qy = s.y1 + dy * t;
          const d = Math.hypot(px - qx, py - qy);
          if (d <= maxDist && (!best || d < best.dist)) {
            best = { x: qx, y: qy, dist: d, angle: s.angle, width: s.width, halfW: s.halfW, roadId: s.roadId, isService: s.isService };
          }
        }
      }
    }
    return best;
  };

  const findSegmentIntersections = (
    a: Vector2D,
    b: Vector2D,
    pavedOnly = true
  ): Array<{ x: number; y: number; angle: number; width: number; halfW: number; roadId: string; isService: boolean }> => {
    const minX = Math.min(a.x, b.x);
    const maxX = Math.max(a.x, b.x);
    const minY = Math.min(a.y, b.y);
    const maxY = Math.max(a.y, b.y);
    const minCx = Math.floor(minX / cellSize);
    const maxCx = Math.floor(maxX / cellSize);
    const minCy = Math.floor(minY / cellSize);
    const maxCy = Math.floor(maxY / cellSize);
    const hits: Array<{ x: number; y: number; angle: number; width: number; halfW: number; roadId: string; isService: boolean }> = [];
    const seen = new Set<SegEntry>();
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const list = grid.get(`${cx}_${cy}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const s = list[i];
          if (seen.has(s)) continue;
          seen.add(s);
          if (pavedOnly && !s.paved) continue;
          if (
            Math.max(s.x1, s.x2) < minX ||
            Math.min(s.x1, s.x2) > maxX ||
            Math.max(s.y1, s.y2) < minY ||
            Math.min(s.y1, s.y2) > maxY
          ) {
            continue;
          }
          const dAx = b.x - a.x;
          const dAy = b.y - a.y;
          const dBx = s.x2 - s.x1;
          const dBy = s.y2 - s.y1;
          const denom = dAx * dBy - dAy * dBx;
          if (Math.abs(denom) < 1e-5) continue;
          const t = ((s.x1 - a.x) * dBy - (s.y1 - a.y) * dBx) / denom;
          const u = ((s.x1 - a.x) * dAy - (s.y1 - a.y) * dAx) / denom;
          if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
            hits.push({
              x: a.x + dAx * t,
              y: a.y + dAy * t,
              angle: s.angle,
              width: s.width,
              halfW: s.halfW,
              roadId: s.roadId,
              isService: s.isService,
            });
          }
        }
      }
    }
    return hits;
  };

  return { overlapsRect, overlapsPoly, findNearestSegment, findSegmentIntersections };
}

function buildSpatialBuildingIndex(buildings: Building[], cellSize = 400) {
  const grid = new Map<string, Building[]>();
  for (const b of buildings) {
    const minCx = Math.floor(b.x / cellSize);
    const maxCx = Math.floor((b.x + b.width) / cellSize);
    const minCy = Math.floor(b.y / cellSize);
    const maxCy = Math.floor((b.y + b.height) / cellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const k = `${cx}_${cy}`;
        let arr = grid.get(k);
        if (!arr) { arr = []; grid.set(k, arr); }
        arr.push(b);
      }
    }
  }

  const overlapsPoint = (x: number, y: number, r: number): boolean => {
    const minCx = Math.floor((x - r) / cellSize);
    const maxCx = Math.floor((x + r) / cellSize);
    const minCy = Math.floor((y - r) / cellSize);
    const maxCy = Math.floor((y + r) / cellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const list = grid.get(`${cx}_${cy}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const b = list[i];
          if (x + r <= b.x || x - r >= b.x + b.width || y + r <= b.y || y - r >= b.y + b.height) continue;
          if (b.polygon && b.polygon.length >= 3) {
            if (pointInPolygon(x, y, b.polygon)) return true;
            for (let pi = 0, n = b.polygon.length; pi < n; pi++) {
              const p0 = b.polygon[pi];
              const p1 = b.polygon[(pi + 1) % n];
              if (pointToSegmentDist(x, y, p0.x, p0.y, p1.x, p1.y) < r) return true;
            }
            continue;
          }
          return true;
        }
      }
    }
    return false;
  };

  const overlapsRect = (x: number, y: number, w: number, h: number): boolean => {
    const minCx = Math.floor(x / cellSize);
    const maxCx = Math.floor((x + w) / cellSize);
    const minCy = Math.floor(y / cellSize);
    const maxCy = Math.floor((y + h) / cellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const list = grid.get(`${cx}_${cy}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const b = list[i];
          if (!(b.x + b.width < x || b.x > x + w || b.y + b.height < y || b.y > y + h)) return true;
        }
      }
    }
    return false;
  };

  return { overlapsPoint, overlapsRect };
}

/**
 * Signalised junctions are merged into one hub only when they really overlap (two carriageways of one crossing, ~16 m apart).
 * Farther apart they stay separate junctions with their own stop lines, crosswalks and signals; merging them produced
 * 50 m hubs, diagonal crosswalks across the middle and turn paths running through the whole cluster.
 */
const CLUSTER_MAX_SEGMENT_PX = 160;
const CLUSTER_MAX_RADIUS_PX = 130;

/** Converts Overpass API elements into a complete, traffic-enabled GameWorld. */
export function convertOverpassToWorld(
  elements: OverpassElement[],
  cfg: OsmMapConfig
): { world: GameWorld; stats: OsmGenerationStats } {
  elements = expandBuildingRelations(elements);
  const area = getOsmAreaGeometry(cfg);
  if (area.polygon) elements = clipOsmElementsToPolygon(elements, area.polygon);
  const worldW = Math.round(area.widthM * PX_PER_METER) + WORLD_MARGIN_PX * 2;
  const worldH = Math.round(area.heightM * PX_PER_METER) + WORLD_MARGIN_PX * 2;
  const project = makeProjector(area.centerLat, area.centerLon, worldW, worldH);
  const rand = seededRand(Math.floor(Math.abs(cfg.lat * 100000 + cfg.lon * 10000)));
  // Large polygons / multi-km worlds hold proportionally more roads, buildings, trees and lights
  const capScale = Math.max(1, Math.min(35, area.areaM2 / 1_440_000));
  const areaPolyPx: Vector2D[] | null = area.polygon ? area.polygon.map((v) => project(v.lat, v.lon)) : null;
  const insideArea = (x: number, y: number) => !areaPolyPx || pointInPolygon(x, y, areaPolyPx);

  const roadWays: OverpassElement[] = [];
  const footwayWays: OverpassElement[] = [];
  const railwayWays: OverpassElement[] = [];
  const platformWays: OverpassElement[] = [];
  const buildingWays: OverpassElement[] = [];
  const buildingPartWays: OverpassElement[] = [];
  const greenWays: OverpassElement[] = [];
  const waterWays: OverpassElement[] = [];
  const waterLineWays: OverpassElement[] = [];
  const landZoneWays: OverpassElement[] = [];
  const barrierWays: OverpassElement[] = [];
  const buildingPoiNodes: Array<{ pt: Vector2D; tags: Record<string, string> }> = [];
  const entranceNodes: Array<{ pt: Vector2D; tags: Record<string, string> }> = [];
  const gateNodes: Array<{ id: number; pt: Vector2D; tags: Record<string, string> }> = [];
  const fountainWays: OverpassElement[] = [];
  const fountainPts: Vector2D[] = [];
  const treeRowWays: OverpassElement[] = [];
  const parkingWays: OverpassElement[] = [];
  const parkingPts: Array<{ id: number; pt: Vector2D; tags: Record<string, string> }> = [];
  const powerLineWays: OverpassElement[] = [];
  const powerAreaWays: OverpassElement[] = [];
  const powerNodes: Array<{ id: number; pt: Vector2D; tags: Record<string, string> }> = [];
  const waterPipelineWays: OverpassElement[] = [];
  const waterFacilityWays: OverpassElement[] = [];
  const waterFacilityNodes: Array<{ id: number; pt: Vector2D; tags: Record<string, string> }> = [];
  const trafficSignalPts: Vector2D[] = [];
  const crossingPts: Vector2D[] = [];
  const rawProps: { pt: Vector2D; tags: Record<string, string> }[] = [];
  const rawTreePts: Vector2D[] = [];
  const minimapMarkers: MinimapMarker[] = [];
  const mapLabels: MapLabel[] = [];
  const labelNameOf = (tags: Record<string, string>) => (tags['name:ru'] || tags.name || '').trim();
  const pushLabel = (label: MapLabel) => {
    if (!label.text || mapLabels.length >= Math.round(3200 * Math.sqrt(capScale))) return;
    // Street names repeat on every carriageway and every split segment of the same street: keep one per ~38 m of street
    const minGap = label.kind === 'road' ? 380 : 90;
    const near = mapLabels.some(
      (l) => l.kind === label.kind && l.text === label.text && Math.hypot(l.x - label.x, l.y - label.y) < minGap
    );
    if (!near) mapLabels.push(label);
  };
  const maxMinimapMarkers = Math.min(6000, Math.round(1800 * Math.sqrt(capScale)));
  const markerGrid = new Map<string, MinimapMarker[]>();
  const markerCellSize = 140;
  const pushMinimapMarker = (m: MinimapMarker): boolean => {
    if (!m.nameRu || minimapMarkers.length >= maxMinimapMarkers) return false;
    const norm = m.nameRu.trim().toLowerCase();
    const cx = Math.floor(m.x / markerCellSize);
    const cy = Math.floor(m.y / markerCellSize);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const list = markerGrid.get(`${cx + dx}_${cy + dy}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const ex = list[i];
          const d = Math.hypot(ex.x - m.x, ex.y - m.y);
          if (d < 10 && ex.iconKey === m.iconKey) return false;
          if (d < 110 && ex.nameRu.trim().toLowerCase() === norm && ex.iconKey === m.iconKey) return false;
        }
      }
    }
    const rounded: MinimapMarker = { ...m, x: Math.round(m.x), y: Math.round(m.y) };
    minimapMarkers.push(rounded);
    const key = `${cx}_${cy}`;
    let bucket = markerGrid.get(key);
    if (!bucket) { bucket = []; markerGrid.set(key, bucket); }
    bucket.push(rounded);
    return true;
  };
  const classifyOsmPoi = (tags: Record<string, string>): { iconKey: string; category: string; badgeColor: string } | null => {
    const amenity = (tags.amenity || '').toLowerCase();
    const shop = (tags.shop || '').toLowerCase();
    const tourism = (tags.tourism || '').toLowerCase();
    const leisure = (tags.leisure || '').toLowerCase();
    const historic = (tags.historic || '').toLowerCase();
    const healthcare = (tags.healthcare || '').toLowerCase();
    const railway = (tags.railway || '').toLowerCase();
    const pt = (tags.public_transport || '').toLowerCase();
    const highway = (tags.highway || '').toLowerCase();
    const natural = (tags.natural || '').toLowerCase();
    if (amenity === 'hospital' || healthcare === 'hospital' || amenity === 'clinic' || healthcare === 'clinic' || amenity === 'doctors' || healthcare === 'doctor') {
      return { iconKey: 'hospital', category: 'health', badgeColor: '#ef4444' };
    }
    if (amenity === 'dentist' || healthcare === 'dentist') return { iconKey: 'dentist', category: 'health', badgeColor: '#f87171' };
    if (amenity === 'veterinary' || healthcare === 'veterinary') return { iconKey: 'veterinary', category: 'health', badgeColor: '#fb7185' };
    if (amenity === 'pharmacy' || healthcare === 'pharmacy' || shop === 'pharmacy' || shop === 'chemist') return { iconKey: 'pharmacy', category: 'health', badgeColor: '#10b981' };
    if (amenity === 'police') return { iconKey: 'police', category: 'services', badgeColor: '#3b82f6' };
    if (amenity === 'fire_station') return { iconKey: 'fire', category: 'services', badgeColor: '#f97316' };
    if (amenity === 'fuel' || amenity === 'charging_station') return { iconKey: 'fuel', category: 'gas_stations', badgeColor: '#38bdf8' };
    if (amenity === 'car_wash' || amenity === 'car_repair' || amenity === 'car_rental' || shop === 'car_repair' || shop === 'tyres' || shop === 'car_parts') {
      return { iconKey: 'garage', category: 'services', badgeColor: '#d97706' };
    }
    if (shop === 'car' || shop === 'motorcycle') return { iconKey: 'car', category: 'services', badgeColor: '#e0ab45' };
    if (amenity === 'bank' || amenity === 'atm') return { iconKey: 'bank', category: 'services', badgeColor: '#eab308' };
    if (amenity === 'post_office' || amenity === 'post_box') return { iconKey: 'post', category: 'services', badgeColor: '#facc15' };
    if (amenity === 'library') return { iconKey: 'library', category: 'culture', badgeColor: '#a78bfa' };
    if (amenity === 'cinema') return { iconKey: 'cinema', category: 'culture', badgeColor: '#c084fc' };
    if (amenity === 'theatre' || amenity === 'arts_centre' || amenity === 'community_centre' || tourism === 'gallery' || tourism === 'art_gallery') {
      return { iconKey: 'theatre', category: 'culture', badgeColor: '#d946ef' };
    }
    if (amenity === 'cafe' || shop === 'bakery' || shop === 'coffee' || shop === 'pastry' || amenity === 'ice_cream') {
      return { iconKey: 'cafe', category: 'shops', badgeColor: '#f59e0b' };
    }
    if (amenity === 'restaurant' || amenity === 'fast_food' || amenity === 'bar' || amenity === 'pub' || amenity === 'biergarten' || amenity === 'nightclub' || amenity === 'food_court') {
      return { iconKey: 'food', category: 'shops', badgeColor: '#f59e0b' };
    }
    if (amenity === 'school' || amenity === 'kindergarten' || amenity === 'college' || amenity === 'university') {
      return { iconKey: 'education', category: 'education', badgeColor: '#f59e0b' };
    }
    if (amenity === 'place_of_worship' || tags.place_of_worship) return { iconKey: 'worship', category: 'worship', badgeColor: '#e0ab45' };
    if (railway === 'station' || railway === 'halt') return { iconKey: 'train', category: 'transport', badgeColor: '#0ea5e9' };
    if (
      amenity === 'bus_station' ||
      highway === 'bus_stop' ||
      pt === 'station' ||
      pt === 'platform' ||
      pt === 'stop_position' ||
      railway === 'tram_stop'
    ) {
      return { iconKey: 'bus', category: 'transport', badgeColor: '#0ea5e9' };
    }
    if (amenity === 'parking' || amenity === 'bicycle_parking') return { iconKey: 'parking', category: 'parking', badgeColor: '#60a5fa' };
    if (amenity === 'toilets') return { iconKey: 'toilets', category: 'services', badgeColor: '#94a3b8' };
    if (amenity === 'marketplace') return { iconKey: 'market', category: 'shops', badgeColor: '#f59e0b' };
    if (amenity === 'townhall' || amenity === 'courthouse' || amenity === 'embassy' || amenity === 'public_building') {
      return { iconKey: 'office', category: 'services', badgeColor: '#94a3b8' };
    }
    if (amenity === 'fountain') return { iconKey: 'water', category: 'tourism', badgeColor: '#38bdf8' };
    if (tourism === 'hotel' || tourism === 'hostel' || tourism === 'guest_house' || tourism === 'motel' || tourism === 'apartment') {
      return { iconKey: 'hotel', category: 'tourism', badgeColor: '#c9922b' };
    }
    if (tourism === 'museum') return { iconKey: 'museum', category: 'culture', badgeColor: '#a78bfa' };
    if (tourism === 'attraction' || tourism === 'zoo' || tourism === 'theme_park' || tourism === 'aquarium') {
      return { iconKey: 'attraction', category: 'tourism', badgeColor: '#f59e0b' };
    }
    if (tourism === 'artwork') return { iconKey: 'monument', category: 'culture', badgeColor: '#c9922b' };
    if (tourism === 'viewpoint') return { iconKey: 'viewpoint', category: 'tourism', badgeColor: '#38bdf8' };
    if (tourism === 'camp_site' || tourism === 'caravan_site') return { iconKey: 'camp', category: 'tourism', badgeColor: '#65a30d' };
    if (tourism === 'picnic_site' || leisure === 'picnic_table') return { iconKey: 'picnic', category: 'tourism', badgeColor: '#65a30d' };
    if (tourism === 'information' || tags.information) return { iconKey: 'information', category: 'tourism', badgeColor: '#0ea5e9' };
    if (leisure === 'sports_centre' || leisure === 'fitness_centre' || leisure === 'fitness_station' || leisure === 'stadium' || leisure === 'swimming_pool' || leisure === 'water_park' || leisure === 'ice_rink' || leisure === 'bowling_alley' || leisure === 'pitch' || leisure === 'sauna') {
      return { iconKey: leisure === 'swimming_pool' || leisure === 'water_park' ? 'swimming' : 'sport', category: 'sport', badgeColor: '#0284c7' };
    }
    if (leisure === 'playground') return { iconKey: 'playground', category: 'sport', badgeColor: '#22c55e' };
    if (leisure === 'beach_resort' || natural === 'beach') return { iconKey: 'beach', category: 'tourism', badgeColor: '#eab308' };
    if (leisure === 'marina') return { iconKey: 'water', category: 'tourism', badgeColor: '#0ea5e9' };
    if (leisure === 'park' || leisure === 'garden' || leisure === 'nature_reserve' || leisure === 'dog_park') {
      return { iconKey: 'nature', category: 'nature', badgeColor: '#16a34a' };
    }
    if (natural === 'peak' || natural === 'volcano') return { iconKey: 'mountain', category: 'nature', badgeColor: '#6fae6a' };
    if (natural === 'spring') return { iconKey: 'water', category: 'nature', badgeColor: '#38bdf8' };
    if (historic === 'monument' || historic === 'memorial' || historic === 'castle' || historic === 'ruins' || historic === 'archaeological_site' || historic === 'city_gate' || historic === 'cannon' || historic === 'aircraft') {
      return { iconKey: 'monument', category: 'culture', badgeColor: '#c9922b' };
    }
    if (historic) return { iconKey: 'monument', category: 'culture', badgeColor: '#c9922b' };
    if (shop === 'supermarket' || shop === 'convenience' || shop === 'mall' || shop === 'department_store') {
      return { iconKey: 'mall', category: 'shops', badgeColor: '#a855f7' };
    }
    if (shop) return { iconKey: 'shop', category: 'shops', badgeColor: '#a855f7' };
    if (tags.office) return { iconKey: 'office', category: 'services', badgeColor: '#94a3b8' };
    if (tags.craft) return { iconKey: 'shop', category: 'services', badgeColor: '#f97316' };
    if (tags.power === 'substation' || tags.power === 'plant') return { iconKey: 'power', category: 'services', badgeColor: '#eab308' };
    if (tags.man_made === 'water_works' || tags.man_made === 'pumping_station' || tags.man_made === 'water_tower') {
      return { iconKey: 'water', category: 'services', badgeColor: '#0ea5e9' };
    }
    if (tags.aeroway === 'aerodrome' || tags.aeroway === 'terminal' || tags.aeroway === 'helipad') {
      return { iconKey: 'airport', category: 'transport', badgeColor: '#0ea5e9' };
    }
    return null;
  };
  /** Russian fallback label for key unnamed OSM POIs so they still appear on the in-game map. */
  const fallbackOsmPoiName = (tags: Record<string, string>): string | null => {
    const amenity = (tags.amenity || '').toLowerCase();
    const tourism = (tags.tourism || '').toLowerCase();
    const leisure = (tags.leisure || '').toLowerCase();
    const historic = (tags.historic || '').toLowerCase();
    const railway = (tags.railway || '').toLowerCase();
    const highway = (tags.highway || '').toLowerCase();
    if (highway === 'bus_stop' || tags.public_transport === 'platform' || tags.public_transport === 'stop_position') return 'Остановка';
    if (railway === 'tram_stop') return 'Трамвайная остановка';
    if (railway === 'station' || railway === 'halt') return 'Станция';
    if (amenity === 'parking') return 'Парковка';
    if (amenity === 'fuel') return 'АЗС';
    if (amenity === 'charging_station') return 'Зарядка ЭМ';
    if (amenity === 'atm') return 'Банкомат';
    if (amenity === 'bank') return 'Банк';
    if (amenity === 'post_office') return 'Почта';
    if (amenity === 'post_box') return 'Почтовый ящик';
    if (amenity === 'toilets') return 'Туалет';
    if (amenity === 'pharmacy') return 'Аптека';
    if (amenity === 'hospital' || amenity === 'clinic') return 'Больница';
    if (amenity === 'police') return 'Полиция';
    if (amenity === 'fire_station') return 'Пожарная часть';
    if (amenity === 'school') return 'Школа';
    if (amenity === 'kindergarten') return 'Детский сад';
    if (amenity === 'university') return 'Университет';
    if (amenity === 'college') return 'Колледж';
    if (amenity === 'place_of_worship') return 'Храм';
    if (amenity === 'car_wash') return 'Автомойка';
    if (amenity === 'car_repair') return 'Автосервис';
    if (amenity === 'fountain') return 'Фонтан';
    if (amenity === 'marketplace') return 'Рынок';
    if (tourism === 'viewpoint') return 'Смотровая площадка';
    if (tourism === 'camp_site') return 'Кемпинг';
    if (tourism === 'picnic_site') return 'Зона отдыха';
    if (tourism === 'information') return 'Инфопункт';
    if (leisure === 'playground') return 'Детская площадка';
    if (leisure === 'swimming_pool') return 'Бассейн';
    if (historic === 'monument' || historic === 'memorial') return 'Памятник';
    return null;
  };

  for (const el of elements) {
    const tags = el.tags || {};
    if (el.type === 'way' && Array.isArray(el.geometry) && el.geometry.length >= 2) {
      const layerNum = parseFloat(tags.layer || '0');
      const isUnderground =
        tags.tunnel === 'yes' ||
        tags.location === 'underground' ||
        tags.indoor === 'yes' ||
        (Number.isFinite(layerNum) && layerNum < 0 && tags.building !== 'yes');

      if (tags.man_made === 'pipeline') {
        waterPipelineWays.push(el);
        continue;
      }

      if (tags.highway === 'pedestrian' && tags.area === 'yes') {
        if (!isUnderground) landZoneWays.push(el);
      } else if (tags.highway) {
        if (isUnderground || tags.area === 'yes') continue;
        if (DRIVEABLE_HIGHWAYS.has(tags.highway)) {
          roadWays.push(el);
        } else if (FOOTWAY_HIGHWAYS.has(tags.highway)) {
          footwayWays.push(el);
        }
      } else if (tags.building && tags.building !== 'no') {
        if (
          isUnderground ||
          tags.building === 'underground' ||
          tags.building === 'bridge'
        ) {
          continue;
        }
        buildingWays.push(el);
      } else if (tags['building:part'] && tags['building:part'] !== 'no') {
        if (!isUnderground && tags['building:part'] !== 'underground') buildingPartWays.push(el);
      } else if (tags.railway) {
        const rt = tags.railway;
        if (!isUnderground && rt === 'platform') {
          platformWays.push(el);
          continue;
        }
        const isSurfaceRail =
          rt === 'rail' ||
          rt === 'light_rail' ||
          rt === 'tram' ||
          rt === 'narrow_gauge' ||
          rt === 'preserved' ||
          rt === 'spur' ||
          rt === 'siding' ||
          rt === 'yard';
        if (!isUnderground && isSurfaceRail) {
          railwayWays.push(el);
        }
      } else if (tags.amenity === 'parking') {
        if (!isUnderground && tags.parking !== 'underground') parkingWays.push(el);
      } else if (tags.amenity === 'fountain') {
        if (!isUnderground) fountainWays.push(el);
      } else if (tags.barrier && tags.barrier !== 'no' && tags.barrier !== 'bollard' && tags.barrier !== 'entrance' && tags.area !== 'yes') {
        if (!isUnderground) barrierWays.push(el);
      } else if (tags.power === 'line' || tags.power === 'minor_line') {
        if (!isUnderground && tags.location !== 'underground' && tags.location !== 'underwater') {
          powerLineWays.push(el);
        }
      } else if (
        tags.power === 'substation' ||
        tags.power === 'plant' ||
        tags.power === 'transformer' ||
        (tags.power === 'generator' &&
          (tags['generator:source'] === 'solar' || tags['plant:source'] === 'solar'))
      ) {
        if (!isUnderground) powerAreaWays.push(el);
      } else if (
        tags.man_made === 'water_works' ||
        tags.man_made === 'pumping_station' ||
        tags.man_made === 'reservoir_covered' ||
        tags.man_made === 'storage_tank' ||
        tags.man_made === 'wastewater_plant' ||
        tags.man_made === 'water_tower'
      ) {
        if (!isUnderground) waterFacilityWays.push(el);
      } else if (
        tags.natural === 'water' ||
        tags.waterway === 'riverbank' ||
        tags.landuse === 'reservoir' ||
        tags.landuse === 'basin' ||
        tags.leisure === 'swimming_pool' ||
        tags.natural === 'bay' ||
        tags.natural === 'strait'
      ) {
        if (!isUnderground && tags.location !== 'indoor' && tags.indoor !== 'yes') waterWays.push(el);
      } else if (
        tags.waterway === 'river' ||
        tags.waterway === 'canal' ||
        tags.waterway === 'stream' ||
        tags.waterway === 'drain' ||
        tags.waterway === 'ditch'
      ) {
        if (!isUnderground) waterLineWays.push(el);
      } else if (tags.natural === 'tree_row') {
        if (!isUnderground) treeRowWays.push(el);
      } else if (
        tags.leisure || tags.landuse || tags.natural || tags.amenity || tags.shop || tags.tourism ||
        tags.historic || tags.office || tags.craft || tags.healthcare || tags.place_of_worship ||
        tags.military || tags.aeroway || tags.golf || tags.boundary || tags.place ||
        (tags.highway && tags.area === 'yes')
      ) {
        if (isUnderground) continue;
        const isGreenArea =
          tags.leisure === 'park' || tags.leisure === 'garden' || tags.leisure === 'playground' ||
          tags.leisure === 'nature_reserve' || tags.leisure === 'dog_park' ||
          tags.landuse === 'grass' || tags.landuse === 'forest' || tags.landuse === 'meadow' ||
          tags.landuse === 'recreation_ground' || tags.landuse === 'park' || tags.landuse === 'cemetery' ||
          tags.landuse === 'orchard' || tags.landuse === 'village_green' || tags.landuse === 'allotments' ||
          tags.landuse === 'forest' || tags.natural === 'wood' || tags.natural === 'scrub' ||
          tags.natural === 'grassland' || tags.natural === 'heath' || tags.natural === 'wetland' ||
          tags.landuse === 'farmland' || tags.landuse === 'farmyard';
        if (isGreenArea) greenWays.push(el);
        else landZoneWays.push(el);
      }
    } else if (el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
      const pt = project(el.lat, el.lon);
      if (pt.x < 100 || pt.x > worldW - 100 || pt.y < 100 || pt.y > worldH - 100) continue;
      if (BUILDING_POI_SHOPS.test(el.tags?.shop || '') || BUILDING_POI_AMENITIES.test(el.tags?.amenity || '') || el.tags?.office) {
        buildingPoiNodes.push({ pt, tags: el.tags || {} });
      }
      if (el.tags?.entrance && !/^(emergency|exit|no)$/.test(el.tags.entrance)) {
        entranceNodes.push({ pt, tags: el.tags });
      } else if (tags.door === 'yes' || tags.barrier === 'entrance') {
        entranceNodes.push({ pt, tags: { ...tags, entrance: tags.entrance || 'yes' } });
      }
      if (tags.barrier === 'gate' || tags.barrier === 'swing_gate' || tags.barrier === 'sliding_gate' || tags.barrier === 'rolling_gate') {
        gateNodes.push({ id: el.id, pt, tags });
      }

      if (tags.highway === 'traffic_signals') {
        trafficSignalPts.push(pt);
      } else if (tags.highway === 'crossing') {
        crossingPts.push(pt);
      } else if (tags.natural === 'tree') {
        rawTreePts.push(pt);
      } else if (tags.amenity === 'fountain') {
        fountainPts.push(pt);
      } else if (tags.amenity === 'parking') {
        if (tags.parking !== 'underground' && tags.parking !== 'street_side' && tags.parking !== 'lane') {
          parkingPts.push({ id: el.id, pt, tags });
        }
      } else if (
        (tags.power === 'tower' ||
          tags.power === 'pole' ||
          tags.power === 'portal' ||
          tags.power === 'transformer' ||
          tags.power === 'substation' ||
          tags.power === 'generator') &&
        tags.location !== 'underground' &&
        tags.location !== 'indoor'
      ) {
        powerNodes.push({ id: el.id, pt, tags });
      } else if (
        tags.man_made === 'manhole' ||
        tags.man_made === 'water_tower' ||
        tags.man_made === 'pumping_station' ||
        tags.man_made === 'water_works' ||
        tags.man_made === 'water_tap' ||
        tags.man_made === 'water_well' ||
        tags.pipeline === 'valve' ||
        tags.amenity === 'water_point' ||
        tags.amenity === 'drinking_water'
      ) {
        waterFacilityNodes.push({ id: el.id, pt, tags });
      } else if (
        tags.highway === 'street_lamp' ||
        tags.highway === 'bus_stop' ||
        tags.amenity === 'bench' ||
        tags.amenity === 'waste_basket' ||
        tags.amenity === 'post_box' ||
        tags.amenity === 'recycling' ||
        tags.amenity === 'atm' ||
        tags.amenity === 'vending_machine' ||
        tags.amenity === 'drinking_water' ||
        tags.amenity === 'toilets' ||
        tags.emergency === 'fire_hydrant' ||
        tags.barrier === 'bollard'
      ) {
        rawProps.push({ pt, tags });
      }

      const labelName = labelNameOf(tags);
      if (tags.place && labelName) {
        pushLabel({ kind: 'place', text: labelName, x: pt.x, y: pt.y, minZoom: 0.15, size: 14 });
      } else if ((tags.natural === 'peak' || tags.natural === 'volcano' || tags.natural === 'water' || tags.waterway) && labelName) {
        pushLabel({ kind: 'water', text: labelName, x: pt.x, y: pt.y, minZoom: 0.35 });
      }
      const poiType = classifyOsmPoi(tags);
      if (poiType) {
        const markerName = labelName || fallbackOsmPoiName(tags);
        if (markerName) {
          pushMinimapMarker({
            id: `osm_poi_${el.id}`,
            nameRu: markerName,
            nameEn: tags.name || undefined,
            x: pt.x,
            y: pt.y,
            iconKey: poiType.iconKey,
            category: poiType.category,
            badgeColor: poiType.badgeColor,
            description: [tags['addr:street'], tags['addr:housenumber']].filter(Boolean).join(', ') || tags.opening_hours || tags.phone || tags.website || undefined,
          });
        }
      }
    }
  }

  // 1. Project road ways & detect shared intersection nodes via real OSM node IDs when available
  const projectedWays = roadWays.map((w) => {
    const tags = w.tags || {};
    const spec = classifyHighwaySpec(tags);
    const geom = w.geometry || [];
    let pts = geom.map((g) => project(g.lat, g.lon));
    let keys =
      Array.isArray(w.nodes) && w.nodes.length === geom.length
        ? w.nodes.map((nid) => `n_${nid}`)
        : pts.map((p) => pointKey(p));
    if (spec.onewayDir === -1) {
      pts = pts.reverse();
      keys = keys.reverse();
    }
    return { wayId: w.id, tags, spec, pts, keys };
  });

  const nodeUsage = new Map<string, { count: number; pt: Vector2D; hasSignal: boolean; maxW: number; maxPrio: number; hasRoundabout: boolean; isSplitMerge: boolean; wayStats: Array<{ oneway: boolean; isStart: boolean; isEnd: boolean; outAngle: number; restricted: boolean }> }>();
  for (const pw of projectedWays) {
    const seenInWay = new Set<string>();
    for (let i = 0; i < pw.pts.length; i++) {
      const k = pw.keys[i];
      if (seenInWay.has(k)) continue;
      seenInWay.add(k);
      const isStart = i === 0;
      const isEnd = i === pw.pts.length - 1;
      const outAngle = isStart && pw.pts.length >= 2
        ? Math.atan2(pw.pts[1].y - pw.pts[0].y, pw.pts[1].x - pw.pts[0].x)
        : isEnd && pw.pts.length >= 2
          ? Math.atan2(pw.pts[i - 1].y - pw.pts[i].y, pw.pts[i - 1].x - pw.pts[i].x)
          : 0;
      const ws = { oneway: pw.spec.isOneWay, isStart, isEnd, outAngle, restricted: pw.spec.aiRestricted };
      const existing = nodeUsage.get(k);
      if (existing) {
        existing.count++;
        existing.maxW = Math.max(existing.maxW, pw.spec.width);
        existing.maxPrio = Math.max(existing.maxPrio, pw.spec.priorityRank);
        if (pw.spec.isRoundaboutRing) existing.hasRoundabout = true;
        if (existing.wayStats.length < 6) existing.wayStats.push(ws);
      } else {
        nodeUsage.set(k, {
          count: 1,
          pt: pw.pts[i],
          hasSignal: false,
          maxW: pw.spec.width,
          maxPrio: pw.spec.priorityRank,
          hasRoundabout: pw.spec.isRoundaboutRing,
          isSplitMerge: false,
          wayStats: [ws],
        });
      }
    }
  }
  // Detect pure 2-way <-> dual-oneway split/merge transitions (1 two-way road + 1 outgoing oneway + 1 incoming oneway)
  nodeUsage.forEach((info) => {
    if (info.hasRoundabout || info.count !== 3 || info.wayStats.length !== 3) return;
    const twoWays = info.wayStats.filter((w) => !w.oneway);
    const outOneWays = info.wayStats.filter((w) => w.oneway && w.isStart && !w.isEnd);
    const inOneWays = info.wayStats.filter((w) => w.oneway && w.isEnd && !w.isStart);
    if (twoWays.length === 1 && outOneWays.length === 1 && inOneWays.length === 1) {
      const pairDiff = Math.abs(normalizeAngleDiff(outOneWays[0].outAngle, inOneWays[0].outAngle));
      const twoWayOpp = twoWays[0].outAngle + Math.PI;
      const alignOut = Math.abs(normalizeAngleDiff(twoWayOpp, outOneWays[0].outAngle));
      const alignIn = Math.abs(normalizeAngleDiff(twoWayOpp, inOneWays[0].outAngle));
      if (pairDiff < 1.25 && alignOut < 1.15 && alignIn < 1.15) {
        info.isSplitMerge = true;
      }
    }
  });

  // Tag junction nodes near OSM traffic_signals nodes using spatial grid (O(signals) instead of O(signals*nodes))
  if (trafficSignalPts.length > 0) {
    const jCell = 100;
    const jGrid = new Map<string, Array<{ k: string; pt: Vector2D }>>();
    nodeUsage.forEach((info, k) => {
      if (info.count < 2) return;
      const gk = `${Math.floor(info.pt.x / jCell)}_${Math.floor(info.pt.y / jCell)}`;
      let arr = jGrid.get(gk);
      if (!arr) { arr = []; jGrid.set(gk, arr); }
      arr.push({ k, pt: info.pt });
    });
    for (const sp of trafficSignalPts) {
      let bestKey: string | null = null;
      let bestD = 95;
      const cx = Math.floor(sp.x / jCell);
      const cy = Math.floor(sp.y / jCell);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const list = jGrid.get(`${cx + dx}_${cy + dy}`);
          if (!list) continue;
          for (const item of list) {
            const d = pointDist(sp, item.pt);
            if (d < bestD) {
              bestD = d;
              bestKey = item.k;
            }
          }
        }
      }
      if (bestKey) {
        const entry = nodeUsage.get(bestKey);
        if (entry) entry.hasSignal = true;
      }
    }
  }

  // 1b. Merge one wide signalised crossing (dual carriageways, offset nodes) that OSM maps as several junction nodes
  // into a SINGLE junction cluster: one hub, one stop-line set, one signal phase machine.
  const clusterRepOf = new Map<string, string>();
  const clusterInfo = new Map<string, { cx: number; cy: number; cr: number }>();
  {
    const preSegs: Array<{ a: string; b: string; len: number; prio: number; restricted: boolean; isBridge: boolean; layer: number }> = [];
    const deg = new Map<string, number>();
    for (const pw of projectedWays) {
      const idxs: number[] = [0];
      for (let i = 1; i < pw.pts.length - 1; i++) {
        const info = nodeUsage.get(pw.keys[i]);
        if (info && info.count >= 2) idxs.push(i);
      }
      idxs.push(pw.pts.length - 1);
      for (let k = 0; k < idxs.length - 1; k++) {
        const a = pw.keys[idxs[k]];
        const b = pw.keys[idxs[k + 1]];
        deg.set(a, (deg.get(a) || 0) + 1);
        deg.set(b, (deg.get(b) || 0) + 1);
        preSegs.push({
          a,
          b,
          len: polylineLength(pw.pts.slice(idxs[k], idxs[k + 1] + 1)),
          prio: pw.spec.priorityRank,
          restricted: pw.spec.aiRestricted || pw.spec.isService,
          isBridge: pw.spec.isBridge,
          layer: pw.spec.layer,
        });
      }
    }
    const parent = new Map<string, string>();
    const find = (x: string): string => {
      let r = x;
      while (parent.has(r) && parent.get(r) !== r) r = parent.get(r)!;
      parent.set(x, r);
      return r;
    };
    for (const sg of preSegs) {
      if (sg.a === sg.b || sg.len > CLUSTER_MAX_SEGMENT_PX || sg.restricted || sg.prio < 1 || sg.isBridge || sg.layer !== 0) continue;
      if ((deg.get(sg.a) || 0) < 3 || (deg.get(sg.b) || 0) < 3) continue;
      const ua = nodeUsage.get(sg.a);
      const ub = nodeUsage.get(sg.b);
      if (!ua || !ub || !(ua.hasSignal || ub.hasSignal)) continue;
      const ra = find(sg.a);
      const rb = find(sg.b);
      if (ra !== rb) parent.set(ra, rb);
    }
    const groups = new Map<string, string[]>();
    parent.forEach((_v, k) => {
      const r = find(k);
      let g = groups.get(r);
      if (!g) { g = []; groups.set(r, g); }
      if (!g.includes(k)) g.push(k);
    });
    groups.forEach((members) => {
      if (members.length < 2) return;
      let cx = 0, cy = 0, maxW = 0, maxPrio = 0;
      for (const m of members) {
        const u = nodeUsage.get(m)!;
        cx += u.pt.x; cy += u.pt.y;
        maxW = Math.max(maxW, u.maxW);
        maxPrio = Math.max(maxPrio, u.maxPrio);
      }
      cx /= members.length; cy /= members.length;
      let cr = 0;
      for (const m of members) cr = Math.max(cr, pointDist(nodeUsage.get(m)!.pt, { x: cx, y: cy }));
      if (cr > CLUSTER_MAX_RADIUS_PX) return; // chained far-apart junctions are not one crossing
      const rep = `cl_${members.slice().sort()[0]}`;
      nodeUsage.set(rep, { count: 3, pt: { x: cx, y: cy }, hasSignal: true, maxW, maxPrio, hasRoundabout: false, isSplitMerge: false, wayStats: [] });
      clusterInfo.set(rep, { cx, cy, cr });
      for (const m of members) clusterRepOf.set(m, rep);
    });
  }

  // 2. Split ways at shared nodes (junctions) so AI Traffic can turn at every intersection
  const rawSplits: RawSplitRoad[] = [];
  const marginClip = WORLD_MARGIN_PX * 0.35;

  for (const pw of projectedWays) {
    const splitIndices: number[] = [0];
    for (let i = 1; i < pw.pts.length - 1; i++) {
      const info = nodeUsage.get(pw.keys[i]);
      if (info && info.count >= 2) {
        splitIndices.push(i);
      }
    }
    splitIndices.push(pw.pts.length - 1);

    for (let s = 0; s < splitIndices.length - 1; s++) {
      const i0 = splitIndices[s];
      const i1 = splitIndices[s + 1];
      let slice = pw.pts.slice(i0, i1 + 1);
      const startKey = clusterRepOf.get(pw.keys[i0]) ?? pw.keys[i0];
      const endKey = clusterRepOf.get(pw.keys[i1]) ?? pw.keys[i1];
      // Link road lying entirely inside a merged junction cluster: swallowed by the shared hub
      if (startKey === endKey && clusterInfo.has(startKey)) continue;
      // Skip segments completely outside the playable box
      const inside = slice.some(
        (p) => p.x >= marginClip && p.x <= worldW - marginClip && p.y >= marginClip && p.y <= worldH - marginClip
      );
      if (!inside) continue;

      // Clamp gently to world bounds
      slice = slice.map((p) => ({
        x: Math.max(80, Math.min(worldW - 80, p.x)),
        y: Math.max(80, Math.min(worldH - 80, p.y)),
      }));
      // Tight tolerance (2px) keeps real street curves and corners faithful to OSM
      slice = dedupeConsecutive(simplifyPolyline(slice, 2.0), 3.5);
      if (slice.length < 2) continue;
      const segLen = polylineLength(slice);
      // Avoid tiny micro-stubs that permanently deadlock AI downstream spillback checks
      const minSegLen = pw.spec.isService ? 40 : 30;
      if (segLen < minSegLen) continue;

      const roadId = `osm_r_${pw.wayId}_${s}`;
      const roadName = pw.tags['name:ru'] || pw.tags.name || pw.tags.ref || 'Улица';
      if (roadName !== 'Улица') {
        const midPt = slice[Math.floor(slice.length / 2)];
        const a = slice[0];
        const b = slice[slice.length - 1];
        let ang = Math.atan2(b.y - a.y, b.x - a.x);
        if (ang > Math.PI / 2 || ang < -Math.PI / 2) ang += Math.PI;
        pushLabel({
          kind: 'road',
          text: roadName,
          x: Math.round(midPt.x),
          y: Math.round(midPt.y),
          angle: ang,
          minZoom: 0.35,
          size: pw.spec.priorityRank >= 3 ? 12 : 10,
        });
      }

      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of slice) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }

      // Build lanes (right-hand traffic!)
      const lanePaths: RoadSegment['lanePaths'] = [];
      const forwardCount = pw.spec.onewayDir !== 0 ? pw.spec.lanes : Math.max(1, Math.floor(pw.spec.lanes / 2));
      const reverseCount = pw.spec.onewayDir !== 0 ? 0 : Math.max(1, Math.floor(pw.spec.lanes / 2));
      const slotWidth = pw.spec.width / (forwardCount + reverseCount);

      // Trim lane ends ONLY at real intersections (count >= 3 & maxPrio >= 1) so lanes stop cleanly at stop lines;
      // keep 0 trim at degree-2 road joins so lanes connect seamlessly along curved/renamed streets.
      const startInfo = nodeUsage.get(startKey);
      const endInfo = nodeUsage.get(endKey);
      const isRealStartJunction = Boolean(startInfo && startInfo.count >= 3 && startInfo.maxPrio >= 1 && !startInfo.isSplitMerge && !startInfo.hasRoundabout);
      const isRealEndJunction = Boolean(endInfo && endInfo.count >= 3 && endInfo.maxPrio >= 1 && !endInfo.isSplitMerge && !endInfo.hasRoundabout);
      // Merged junction clusters have a larger hub: trim lanes further so they stop at the cluster's stop lines
      const clStart = clusterInfo.get(startKey);
      const clEnd = clusterInfo.get(endKey);
      const extraStart = clStart ? Math.max(0, clStart.cr - pointDist(slice[0], { x: clStart.cx, y: clStart.cy })) : 0;
      const extraEnd = clEnd
        ? Math.max(0, clEnd.cr - pointDist(slice[slice.length - 1], { x: clEnd.cx, y: clEnd.cy }))
        : 0;
      const splitTrimStart = startInfo && (startInfo.isSplitMerge || startInfo.hasRoundabout) ? Math.min(20, startInfo.maxW * 0.24) : 0;
      const splitTrimEnd = endInfo && (endInfo.isSplitMerge || endInfo.hasRoundabout) ? Math.min(20, endInfo.maxW * 0.24) : 0;
      const rawStartTrim = isRealStartJunction ? (startInfo!.maxW * 0.56 + 22 + extraStart) : splitTrimStart;
      const rawEndTrim = isRealEndJunction ? (endInfo!.maxW * 0.56 + 22 + extraEnd) : splitTrimEnd;
      const maxTrimPerSide = segLen > 45 ? Math.max(segLen * 0.30, Math.min(segLen * 0.38, segLen * 0.5 - 12)) : segLen * 0.30;
      const trimStartDist = Math.min(rawStartTrim, maxTrimPerSide);
      const trimEndDist = Math.min(rawEndTrim, maxTrimPerSide);

      const trimBoth = (pts: Vector2D[], dStart: number, dEnd: number): Vector2D[] => {
        const out = pts.map((p) => ({ ...p }));
        if (dStart >= 4) {
          let rem = dStart;
          while (out.length > 2 && rem > 0) {
            const d = pointDist(out[0], out[1]);
            if (d <= rem) { rem -= d; out.shift(); } else break;
          }
          if (out.length >= 2 && rem > 0) {
            const d = pointDist(out[0], out[1]);
            if (d > rem + 4) {
              const r = rem / d;
              out[0] = { x: out[0].x + (out[1].x - out[0].x) * r, y: out[0].y + (out[1].y - out[0].y) * r };
            }
          }
        }
        if (dEnd >= 4) {
          let rem = dEnd;
          while (out.length > 2 && rem > 0) {
            const n = out.length;
            const d = pointDist(out[n - 1], out[n - 2]);
            if (d <= rem) { rem -= d; out.pop(); } else break;
          }
          const n = out.length;
          if (n >= 2 && rem > 0) {
            const d = pointDist(out[n - 1], out[n - 2]);
            if (d > rem + 4) {
              const r = rem / d;
              out[n - 1] = {
                x: out[n - 1].x + (out[n - 2].x - out[n - 1].x) * r,
                y: out[n - 1].y + (out[n - 2].y - out[n - 1].y) * r,
              };
            }
          }
        }
        return out;
      };

      const trimmedForward = trimBoth(slice, trimStartDist, trimEndDist);
      const laneTag = pw.spec.isRoundaboutRing ? '_ring_f' : '_f';
      for (let li = 0; li < forwardCount; li++) {
        // Right-hand side offsets: positive perpendicular offset for forward lanes
        const lateral =
          pw.spec.onewayDir !== 0
            ? (li - (forwardCount - 1) / 2) * slotWidth
            : slotWidth * (li + 0.5);
        const rawWps = offsetPolyline(trimmedForward, lateral);
        const wps = dedupeConsecutive(rawWps, 4);
        if (wps.length < 2) continue;
        const dir = Math.atan2(wps[1].y - wps[0].y, wps[1].x - wps[0].x);
        lanePaths.push({
          laneId: `${roadId}${laneTag}${li}`,
          laneIndex: li,
          direction: dir,
          waypoints: wps,
          connections: [],
        });
      }

      if (reverseCount > 0) {
        const revSlice = [...slice].reverse();
        const trimmedRev = trimBoth(revSlice, trimEndDist, trimStartDist);
        for (let li = 0; li < reverseCount; li++) {
          const lateral = slotWidth * (li + 0.5);
          const rawWps = offsetPolyline(trimmedRev, lateral);
          const wps = dedupeConsecutive(rawWps, 4);
          if (wps.length < 2) continue;
          const dir = Math.atan2(wps[1].y - wps[0].y, wps[1].x - wps[0].x);
          lanePaths.push({
            laneId: `${roadId}_r${li}`,
            laneIndex: forwardCount + li,
            direction: dir,
            waypoints: wps,
            connections: [],
          });
        }
      }

      const segment: RoadSegment = {
        id: roadId,
        x1: slice[0].x,
        y1: slice[0].y,
        x2: slice[slice.length - 1].x,
        y2: slice[slice.length - 1].y,
        lanes: pw.spec.lanes,
        width: pw.spec.width,
        speedLimit: pw.spec.speedLimit,
        isAvenue: pw.spec.isAvenue,
        isOneWay: pw.spec.isOneWay,
        isService: pw.spec.isService,
        aiRestricted: pw.spec.aiRestricted,
        isDirt: pw.spec.isDirt,
        isGravel: pw.spec.isGravel,
        isBridge: pw.spec.isBridge,
        layer: pw.spec.layer || undefined,
        surface: pw.spec.surface,
        roadRef: pw.spec.roadRef,
        maxspeedTag: pw.spec.maxspeedTag,
        destination: pw.spec.destination,
        lit: pw.spec.lit,
        sidewalk: pw.spec.sidewalk,
        access: pw.spec.access,
        direction: 'curved',
        curvePoints: slice,
        _minX: minX,
        _maxX: maxX,
        _minY: minY,
        _maxY: maxY,
        name: roadName,
        lanePaths,
      };

      rawSplits.push({ id: roadId, pts: slice, tags: pw.tags, spec: pw.spec, startKey, endKey, segment });
    }
  }

  if (rawSplits.length === 0) {
    throw new Error('В выбранной области нет автомобильных дорог. Попробуйте выбрать город или увеличить радиус.');
  }

  // 3. Build Intersections & Lane Connections (critical for AI traffic flow!)
  const nodeIncoming = new Map<string, LaneEndpointRef[]>();
  const nodeOutgoing = new Map<string, LaneEndpointRef[]>();
  const nodeRoadWidth = new Map<string, number>();
  const nodeRoadSet = new Map<string, Set<string>>();
  const nodePos = new Map<string, Vector2D>();

  const pushRef = (map: Map<string, LaneEndpointRef[]>, key: string, ref: LaneEndpointRef) => {
    let arr = map.get(key);
    if (!arr) { arr = []; map.set(key, arr); }
    arr.push(ref);
  };

  const nodeRawSplits = new Map<string, RawSplitRoad[]>();
  for (const rs of rawSplits) {
    const startPt = rs.pts[0];
    const endPt = rs.pts[rs.pts.length - 1];
    nodePos.set(rs.startKey, startPt);
    nodePos.set(rs.endKey, endPt);
    nodeRoadWidth.set(rs.startKey, Math.max(nodeRoadWidth.get(rs.startKey) || 0, rs.spec.width));
    nodeRoadWidth.set(rs.endKey, Math.max(nodeRoadWidth.get(rs.endKey) || 0, rs.spec.width));

    let sSet = nodeRoadSet.get(rs.startKey);
    if (!sSet) { sSet = new Set(); nodeRoadSet.set(rs.startKey, sSet); }
    sSet.add(rs.id);
    let sList = nodeRawSplits.get(rs.startKey);
    if (!sList) { sList = []; nodeRawSplits.set(rs.startKey, sList); }
    sList.push(rs);

    let eSet = nodeRoadSet.get(rs.endKey);
    if (!eSet) { eSet = new Set(); nodeRoadSet.set(rs.endKey, eSet); }
    eSet.add(rs.id);
    if (rs.endKey !== rs.startKey) {
      let eList = nodeRawSplits.get(rs.endKey);
      if (!eList) { eList = []; nodeRawSplits.set(rs.endKey, eList); }
      eList.push(rs);
    }

    const fwdLanes = rs.segment.lanePaths.filter((l) => l.laneId.includes('_f') || l.laneId.includes('_ring_f'));
    const revLanes = rs.segment.lanePaths.filter((l) => l.laneId.includes('_r') && !l.laneId.includes('_ring_f'));
    const fwdTurnHints = parseOsmTurnLaneTokens(rs.tags, true, rs.spec.onewayDir, fwdLanes.length);
    const revTurnHints = parseOsmTurnLaneTokens(rs.tags, false, rs.spec.onewayDir, revLanes.length);
    for (const lane of rs.segment.lanePaths) {
      const wps = lane.waypoints;
      if (wps.length < 2) continue;
      const laneStart = wps[0];
      const laneEnd = wps[wps.length - 1];

      const isForward = lane.laneId.includes('_f') || lane.laneId.includes('_ring_f');
      const group = isForward ? fwdLanes : revLanes;
      const lanePosIdx = Math.max(0, group.indexOf(lane));
      const laneGroupCount = Math.max(1, group.length);
      const outKey = isForward ? rs.startKey : rs.endKey;
      const inKey = isForward ? rs.endKey : rs.startKey;
      const turnLaneHint = (isForward ? fwdTurnHints : revTurnHints)[lanePosIdx] || undefined;

      const inAngle = Math.atan2(laneEnd.y - wps[wps.length - 2].y, laneEnd.x - wps[wps.length - 2].x);
      const outAngle = Math.atan2(wps[1].y - laneStart.y, wps[1].x - laneStart.x);

      pushRef(nodeIncoming, inKey, {
        roadId: rs.id,
        laneId: lane.laneId,
        lane,
        endPt: laneEnd,
        dirAngle: inAngle,
        cardinal: getCardinalFromAngle(inAngle),
        priorityRank: rs.spec.priorityRank,
        isService: rs.spec.isService,
        isTinyAlley: rs.spec.isTinyAlley,
        aiRestricted: rs.spec.aiRestricted,
        lanePosIdx,
        laneGroupCount,
        isRoundaboutRing: rs.spec.isRoundaboutRing,
        isOneWay: rs.spec.isOneWay,
        turnLaneHint,
      });
      pushRef(nodeOutgoing, outKey, {
        roadId: rs.id,
        laneId: lane.laneId,
        lane,
        endPt: laneStart,
        dirAngle: outAngle,
        cardinal: getCardinalFromAngle(outAngle),
        priorityRank: rs.spec.priorityRank,
        isService: rs.spec.isService,
        isTinyAlley: rs.spec.isTinyAlley,
        aiRestricted: rs.spec.aiRestricted,
        lanePosIdx,
        laneGroupCount,
        isRoundaboutRing: rs.spec.isRoundaboutRing,
        isOneWay: rs.spec.isOneWay,
      });
    }
  }

  // Merged junction clusters are positioned at their centroid, not at the end of whichever road was seen last
  clusterInfo.forEach((ci, rep) => nodePos.set(rep, { x: ci.cx, y: ci.cy }));

  const intersections: Intersection[] = [];
  const props: StreetProp[] = [];
  let intersectionIdx = 0;

  nodeRoadSet.forEach((roadIdSet, nodeKey) => {
    const pt = nodePos.get(nodeKey);
    if (!pt) return;
    const incoming = nodeIncoming.get(nodeKey) || [];
    const outgoing = nodeOutgoing.get(nodeKey) || [];
    const degree = roadIdSet.size;
    if (degree < 2 && incoming.length === 0) return;

    const clusterR = clusterInfo.get(nodeKey)?.cr ?? 0;
    const maxW = Math.max(48, nodeRoadWidth.get(nodeKey) || 64);
    const interId = `osm_int_${intersectionIdx++}`;

    // Determine traffic lights: explicit OSM signal node OR major 4-way urban junction
    // Never signalize pure 2-way <-> dual-oneway split/merge nodes or roundabout rings
    const usage = nodeUsage.get(nodeKey);
    const isSplitMergeNode = Boolean(usage?.isSplitMerge);
    const isRoundaboutNode = Boolean(usage?.hasRoundabout || incoming.some((r) => r.isRoundaboutRing) || outgoing.some((r) => r.isRoundaboutRing));
    const maxPrio = incoming.reduce((m, r) => Math.max(m, r.priorityRank), 0);
    const hasLights = !isSplitMergeNode && !isRoundaboutNode && degree >= 3 && maxPrio >= 1 && (Boolean(usage?.hasSignal) || (degree >= 4 && maxPrio >= 3));
    const isJunctionNode = !isSplitMergeNode && !isRoundaboutNode && degree >= 3 && maxPrio >= 1;

    const type: Intersection['type'] =
      isSplitMergeNode
        ? 'fork'
        : degree >= 4
          ? '4way'
          : degree === 3
            ? '3way'
            : degree === 2
              ? 'fork'
              : 'turnaround';

    // Collect distinct road arms connected to this node with their REAL outward angle & exact road width
    interface JunctionArm {
      armId: string;
      outAngle: number; // Direction pointing FROM junction center INTO the road
      roadWidth: number;
      cardinal: 'north' | 'south' | 'east' | 'west';
      priorityRank: number;
    }
    const arms: JunctionArm[] = [];
    for (const rs of (nodeRawSplits.get(nodeKey) || [])) {
      let outAngle: number | null = null;
      if (rs.startKey === nodeKey && rs.pts.length >= 2) {
        outAngle = Math.atan2(rs.pts[1].y - rs.pts[0].y, rs.pts[1].x - rs.pts[0].x);
      } else if (rs.endKey === nodeKey && rs.pts.length >= 2) {
        const n = rs.pts.length;
        outAngle = Math.atan2(rs.pts[n - 2].y - rs.pts[n - 1].y, rs.pts[n - 2].x - rs.pts[n - 1].x);
      }
      if (outAngle === null) continue;
      // Only collapse virtually overlapping stub arms (< ~14 deg); keep acute real streets distinct!
      const existing = arms.find((a) => Math.abs(normalizeAngleDiff(a.outAngle, outAngle!)) < 0.24);
      if (existing) {
        existing.roadWidth = Math.max(existing.roadWidth, rs.spec.width);
        existing.priorityRank = Math.max(existing.priorityRank, rs.spec.priorityRank);
      } else {
        arms.push({
          armId: `${interId}_arm_${arms.length}`,
          outAngle,
          roadWidth: rs.spec.width,
          cardinal: getCardinalFromAngle(outAngle + Math.PI),
          priorityRank: rs.spec.priorityRank,
        });
      }
    }

    // Rotated junctions: label approaches relative to the main road axis for legacy cardinal fallback
    {
      let mainArm: JunctionArm | null = null;
      for (const arm of arms) {
        if (!mainArm || arm.priorityRank > mainArm.priorityRank || (arm.priorityRank === mainArm.priorityRank && arm.roadWidth > mainArm.roadWidth)) {
          mainArm = arm;
        }
      }
      if (mainArm) {
        const q = Math.PI / 2;
        const axisDev = mainArm.outAngle - Math.round(mainArm.outAngle / q) * q;
        for (const arm of arms) arm.cardinal = getCardinalFromAngle(arm.outAngle + Math.PI - axisDev);
        for (const inc of incoming) inc.cardinal = getCardinalFromAngle(inc.dirAngle - axisDev);
      }
    }

    // Build rotated stop lines and zebra crosswalks aligned perpendicular to each REAL road arm
    const stopLines: Intersection['stopLines'] = [];
    const crosswalks: Intersection['crosswalks'] = [];

    // Only place intersection hubs/crosswalks where real intersecting streets meet (never on pure split/merge or roundabouts)
    if (isJunctionNode) {
      const hubR = maxW * 0.5 + clusterR;
      for (let ai = 0; ai < arms.length; ai++) {
        const arm = arms[ai];
        if (arm.priorityRank === 0 && arms.length >= 3) continue; // skip crosswalks across tiny courtyard service lanes
        const ux = Math.cos(arm.outAngle);
        const uy = Math.sin(arm.outAngle);
        // Right-hand perpendicular vector looking OUT from junction center: (-uy, ux)
        const px = -uy;
        const py = ux;
        const cwDist = hubR + 8;
        const cx = pt.x + ux * cwDist;
        const cy = pt.y + uy * cwDist;
        const cwDepth = 16;
        const cwLen = Math.max(36, arm.roadWidth - 4);
        // Rotation angle aligning local X across the road width
        const cwAngle = arm.outAngle + Math.PI * 0.5;

        crosswalks.push({
          id: `${interId}_cw_${ai}`,
          direction: arm.cardinal,
          armId: arm.armId,
          x: cx - cwLen * 0.5,
          y: cy - cwDepth * 0.5,
          width: cwLen,
          height: cwDepth,
          pedestrianSignal: 'wait',
          cx,
          cy,
          length: cwLen,
          depth: cwDepth,
          angle: cwAngle,
        });

        // Stop line sits just behind crosswalk on the incoming (right-hand looking INTO junction = left-hand looking OUT) side
        const slDist = cwDist + cwDepth * 0.5 + 4;
        const slx = pt.x + ux * slDist;
        const sly = pt.y + uy * slDist;
        const halfArm = arm.roadWidth * 0.5;
        stopLines.push({
          direction: arm.cardinal,
          armId: arm.armId,
          angle: arm.outAngle,
          x1: slx,
          y1: sly,
          x2: slx - px * halfArm,
          y2: sly - py * halfArm,
          lightState: hasLights ? 'red' : 'off',
        });

        // Place traffic light right at the approaching curb corner
        if (hasLights && cfg.includeProps) {
          const lx = slx - px * (halfArm + 8);
          const ly = sly - py * (halfArm + 8);
          props.push({
            id: `osm_tl_${interId}_${ai}`,
            x: lx,
            y: ly,
            type: 'traffic_light',
            // Lens faces the approaching traffic: from the junction outward along the arm (same as authored maps)
            angle: arm.outAngle,
            intersectionId: interId,
            direction: arm.cardinal,
            armId: arm.armId,
          });
        }
      }

      const phases = hasLights ? createArmGroupedPhases(arms, intersectionIdx) : createStandardPhases(intersectionIdx);
      intersections.push({
        id: interId,
        x: pt.x,
        y: pt.y,
        width: maxW + clusterR * 2,
        height: maxW + clusterR * 2,
        shape: 'circle',
        type,
        hasLights,
        currentPhaseIndex: 0,
        phaseTimer: rand() * 6,
        phases,
        stopLines,
        crosswalks,
      });
    }

    // Helper: match each incoming lane to its ACTUAL arm stop line by angle (not 4-bin cardinal)
    const armWithStopLine = arms.filter((a) => stopLines.some((sl) => sl.armId === a.armId));
    const findArmForIncoming = (inc: LaneEndpointRef): JunctionArm | undefined => {
      if (armWithStopLine.length === 0) return undefined;
      const incomingOutAngle = inc.dirAngle + Math.PI;
      let bestArm = armWithStopLine[0];
      let bestDiff = Infinity;
      for (const arm of armWithStopLine) {
        const d = Math.abs(normalizeAngleDiff(incomingOutAngle, arm.outAngle));
        if (d < bestDiff) {
          bestDiff = d;
          bestArm = arm;
        }
      }
      return bestArm;
    };

    // Precompute candidate paths for higher-priority incoming lanes so yieldToLaneIds only includes REAL trajectory conflicts
    const mainLanePathsById = new Map<string, Array<{ targetLaneId: string; path: Vector2D[] }>>();
    if (isJunctionNode) {
      for (const m of incoming) {
        if (m.priorityRank < maxPrio) continue;
        const mOuts = outgoing.filter((o) => o.roadId !== m.roadId && !o.aiRestricted);
        const list: Array<{ targetLaneId: string; path: Vector2D[] }> = [];
        for (const o of mOuts) {
          const d = Math.abs(normalizeAngleDiff(m.dirAngle, o.dirAngle));
          if (d > 2.1 && mOuts.length > 1) continue;
          list.push({
            targetLaneId: o.laneId,
            path: junctionTurnPath(m.endPt, m.dirAngle, o.endPt, o.dirAngle, pt, 6),
          });
        }
        mainLanePathsById.set(m.laneId, list);
      }
    }

    // Wire incoming lanes -> outgoing lanes with lane-matched, smooth Bezier turns
    for (const inc of incoming) {
      const conns = inc.lane.connections || (inc.lane.connections = []);
      const nonUTurnOuts = outgoing.filter((o) => o.roadId !== inc.roadId);
      // Public traffic never turns into yards, driveways or private roads. Only vehicles already on such a road may continue on it.
      const realStreetOuts = inc.aiRestricted ? nonUTurnOuts : nonUTurnOuts.filter((o) => !o.aiRestricted);
      const baseTargets =
        realStreetOuts.length > 0
          ? realStreetOuts
          : inc.aiRestricted
            ? nonUTurnOuts.length > 0
              ? nonUTurnOuts
              : outgoing.filter((o) => o.laneId !== inc.laneId)
            : outgoing.filter((o) => o.laneId !== inc.laneId && !o.aiRestricted);

      // SPECIAL CASE A: Pure 2-way <-> dual-oneway split/merge transition (NO stop lines, NO cross traffic!)
      if (isSplitMergeNode) {
        // Case A1: 2-way incoming diverging into outgoing 1-way carriageway (e.g. 1 lane -> 2 one-way lanes)
        if (!inc.isOneWay && baseTargets.length > 0) {
          const oneWayTargets = baseTargets.filter((o) => o.isOneWay && Math.abs(normalizeAngleDiff(inc.dirAngle, o.dirAngle)) < 1.5);
          const divergeTargets = oneWayTargets.length > 0 ? oneWayTargets : baseTargets;
          for (const out of divergeTargets) {
            const pathWaypoints = junctionTurnPath(inc.endPt, inc.dirAngle, out.endPt, out.dirAngle, pt, 6);
            conns.push({
              targetLaneId: out.laneId,
              turnType: 'straight',
              pathWaypoints,
              priority: 'main',
            });
          }
          continue;
        }
        // Case A2: Multi-lane 1-way incoming merging into fewer 2-way outgoing lanes (e.g. 2 lanes -> 1 lane)
        if (inc.isOneWay && baseTargets.length > 0) {
          const twoWayTargets = baseTargets.filter((o) => !o.isOneWay && Math.abs(normalizeAngleDiff(inc.dirAngle, o.dirAngle)) < 1.5);
          const mergeTargets = twoWayTargets.length > 0
            ? twoWayTargets
            : baseTargets.filter((o) => Math.abs(normalizeAngleDiff(inc.dirAngle, o.dirAngle)) < 1.5);
          const finalMergeTargets = mergeTargets.length > 0 ? mergeTargets : baseTargets;
          const sameGroupMergers = incoming.filter((m) => m.roadId === inc.roadId);
          for (const out of finalMergeTargets) {
            if (finalMergeTargets.length >= 2) {
              const desiredOutIdx = Math.min(finalMergeTargets.length - 1, inc.lanePosIdx);
              if (out.lanePosIdx !== desiredOutIdx && finalMergeTargets.some((t) => t.lanePosIdx === desiredOutIdx)) {
                continue;
              }
            }
            const pathWaypoints = junctionTurnPath(inc.endPt, inc.dirAngle, out.endPt, out.dirAngle, pt, 6);
            const isInnerMergeLane = sameGroupMergers.length >= 2 && inc.lanePosIdx < sameGroupMergers.length - 1 && finalMergeTargets.length < sameGroupMergers.length;
            const siblingMergers = isInnerMergeLane
              ? sameGroupMergers.filter((m) => m.laneId !== inc.laneId).map((m) => m.laneId)
              : [];
            conns.push({
              targetLaneId: out.laneId,
              turnType: 'straight',
              pathWaypoints,
              priority: isInnerMergeLane ? 'yield' : 'main',
              yieldRule: isInnerMergeLane ? 'zipper_merge' : undefined,
              yieldToLaneIds: siblingMergers.length > 0 ? siblingMergers : undefined,
            });
          }
          if (conns.length > 0) continue;
        }
      }

      // SPECIAL CASE B: Roundabout ring entry / circulation / exit
      if (isRoundaboutNode) {
        const ringIncomingIds = incoming.filter((m) => m.isRoundaboutRing && m.roadId !== inc.roadId).map((m) => m.laneId);
        const validRbTargets = baseTargets.filter((out) => {
          const diff = Math.abs(normalizeAngleDiff(inc.dirAngle, out.dirAngle));
          return !(diff > 1.9 && baseTargets.length > 1);
        });
        const rbTargets = validRbTargets.length > 0 ? validRbTargets : baseTargets;
        for (const out of rbTargets) {
          const diff = normalizeAngleDiff(inc.dirAngle, out.dirAngle);
          const turnType: 'straight' | 'left' | 'right' =
            inc.isRoundaboutRing && out.isRoundaboutRing
              ? 'straight'
              : Math.abs(diff) < 0.62
                ? 'straight'
                : diff > 0
                  ? 'right'
                  : 'left';
          const mustYieldToRing = !inc.isRoundaboutRing && out.isRoundaboutRing && ringIncomingIds.length > 0;
          conns.push({
            targetLaneId: out.laneId,
            turnType,
            pathWaypoints: junctionTurnPath(inc.endPt, inc.dirAngle, out.endPt, out.dirAngle, pt, 6),
            priority: mustYieldToRing ? 'yield' : 'main',
            yieldRule: mustYieldToRing ? 'yield_to_main' : undefined,
            yieldToLaneIds: mustYieldToRing ? ringIncomingIds : undefined,
          });
        }
        if (conns.length > 0) continue;
      }

      // Compute available turn types from this approach so multi-lane roads match lanes cleanly
      const validTargets = baseTargets.filter((out) => {
        if (out.roadId === inc.roadId) return nonUTurnOuts.length === 0;
        const diff = Math.abs(normalizeAngleDiff(inc.dirAngle, out.dirAngle));
        return !(diff > 2.1 && baseTargets.length > 1);
      });
      const activeTargets = validTargets.length > 0 ? validTargets : baseTargets;

      const matchedArm = findArmForIncoming(inc);
      const matchStopLineId = matchedArm?.armId;
      const matchStopLineDir = matchedArm?.cardinal ?? stopLines[0]?.direction;

      // Also support degree-2 road lane-count transitions (e.g. 2-lane widening to 3-lane or narrowing to 1-lane)
      const isLaneTransition = !isJunctionNode && degree === 2 && inc.laneGroupCount !== (activeTargets[0]?.laneGroupCount || inc.laneGroupCount);
      const sameRoadSiblings = isLaneTransition ? incoming.filter((m) => m.roadId === inc.roadId) : [];

      for (const out of activeTargets) {
        const diff = normalizeAngleDiff(inc.dirAngle, out.dirAngle);
        let turnType: 'straight' | 'left' | 'right' | 'turnaround' = 'straight';
        if (out.roadId === inc.roadId) turnType = 'turnaround';
        else if (Math.abs(diff) < 0.62) turnType = 'straight';
        else if (diff > 0) turnType = 'right';
        else turnType = 'left';

        // Respect explicit OSM turn:lanes tag when available on multi-lane junction approaches
        if (isJunctionNode && inc.turnLaneHint && activeTargets.length >= 2) {
          const hint = inc.turnLaneHint;
          const allowLeft = hint.includes('left');
          const allowRight = hint.includes('right');
          const allowThrough = hint.includes('through') || hint.includes('none') || hint.includes('merge');
          if (allowLeft || allowRight || allowThrough) {
            if (turnType === 'left' && !allowLeft) continue;
            if (turnType === 'right' && !allowRight) continue;
            if (turnType === 'straight' && !allowThrough && (allowLeft || allowRight)) continue;
          }
        } else if (inc.laneGroupCount >= 2 && activeTargets.length >= 2 && isJunctionNode) {
          // Only restrict non-outer lanes on real turns (>= ~41 deg), not gentle Y-branches
          const isLeftmost = inc.lanePosIdx === 0;
          const isRightmost = inc.lanePosIdx === inc.laneGroupCount - 1;
          if (turnType === 'right' && !isRightmost && Math.abs(diff) >= 0.72) continue;
          if (turnType === 'left' && !isLeftmost && Math.abs(diff) >= 0.72 && !hasOnlyLeftTurn(activeTargets, inc.dirAngle)) continue;
        }

        // Match lane index when entering multi-lane road so cars don't cross paths unnecessarily
        // (except on 1 -> N lane expansion where all target lanes should be reachable!)
        if (out.laneGroupCount >= 2 && inc.laneGroupCount >= 2) {
          const sameRoadGroup = activeTargets.filter((t) => t.roadId === out.roadId);
          if (sameRoadGroup.length >= 2) {
            const desiredOutIdx = Math.min(out.laneGroupCount - 1, inc.lanePosIdx);
            if (out.lanePosIdx !== desiredOutIdx && sameRoadGroup.some((t) => t.lanePosIdx === desiredOutIdx)) {
              continue;
            }
          }
        }

        const pathWaypoints = isJunctionNode
          ? junctionTurnPath(inc.endPt, inc.dirAngle, out.endPt, out.dirAngle, pt, 8)
          : turnType === 'turnaround'
            ? quadBezierCurve(inc.endPt, { x: pt.x + Math.cos(inc.dirAngle) * 28, y: pt.y + Math.sin(inc.dirAngle) * 28 }, out.endPt, 5)
            : pointDist(inc.endPt, out.endPt) < 12
              ? [inc.endPt, out.endPt]
              : junctionTurnPath(inc.endPt, inc.dirAngle, out.endPt, out.dirAngle, pt, 4);

        // Compute conflict-accurate yieldToLaneIds (only higher-priority lanes whose paths actually intersect or merge!)
        let connYieldTo: string[] = [];
        let connPriority: 'main' | 'yield' = 'main';
        let connYieldRule: 'zipper_merge' | undefined;
        if (isJunctionNode && inc.priorityRank < maxPrio) {
          connPriority = 'yield';
          for (const m of incoming) {
            if (m.roadId === inc.roadId || m.priorityRank < maxPrio) continue;
            const mPaths = mainLanePathsById.get(m.laneId);
            if (!mPaths) continue;
            const hasConflict = mPaths.some(
              (mp) => mp.targetLaneId === out.laneId || doLanePathsConflict(pathWaypoints, mp.path, 26)
            );
            if (hasConflict) connYieldTo.push(m.laneId);
          }
        } else if (isLaneTransition && sameRoadSiblings.length >= 2 && out.laneGroupCount < inc.laneGroupCount && inc.lanePosIdx < inc.laneGroupCount - 1) {
          connPriority = 'yield';
          connYieldRule = 'zipper_merge';
          connYieldTo = sameRoadSiblings.filter((m) => m.laneId !== inc.laneId).map((m) => m.laneId);
        }

        conns.push({
          targetLaneId: out.laneId,
          turnType,
          pathWaypoints,
          intersectionId: isJunctionNode ? interId : undefined,
          stopLineDirection: isJunctionNode ? matchStopLineDir : undefined,
          stopLineId: isJunctionNode ? matchStopLineId : undefined,
          priority: connPriority,
          yieldRule: connYieldRule,
          yieldToLaneIds: connYieldTo.length > 0 ? connYieldTo : undefined,
        });
      }

      // Safety net: never leave an incoming lane stranded when valid outgoing lanes exist
      if (conns.length === 0 && activeTargets.length > 0) {
        const best = activeTargets.reduce((acc, cand) =>
          Math.abs(normalizeAngleDiff(inc.dirAngle, cand.dirAngle)) < Math.abs(normalizeAngleDiff(inc.dirAngle, acc.dirAngle))
            ? cand
            : acc
        );
        const diff = normalizeAngleDiff(inc.dirAngle, best.dirAngle);
        const turnType =
          best.roadId === inc.roadId
            ? 'turnaround'
            : Math.abs(diff) < 0.62
              ? 'straight'
              : diff > 0
                ? 'right'
                : 'left';
        const fallbackPath =
          best.roadId === inc.roadId
            ? quadBezierCurve(inc.endPt, pt, best.endPt, isJunctionNode ? 8 : 4)
            : junctionTurnPath(inc.endPt, inc.dirAngle, best.endPt, best.dirAngle, pt, isJunctionNode ? 8 : 4);
        const fbYieldTo: string[] = [];
        if (isJunctionNode && inc.priorityRank < maxPrio) {
          for (const m of incoming) {
            if (m.roadId === inc.roadId || m.priorityRank < maxPrio) continue;
            const mPaths = mainLanePathsById.get(m.laneId);
            if (mPaths && mPaths.some((mp) => mp.targetLaneId === best.laneId || doLanePathsConflict(fallbackPath, mp.path, 26))) {
              fbYieldTo.push(m.laneId);
            }
          }
        }
        conns.push({
          targetLaneId: best.laneId,
          turnType,
          pathWaypoints: fallbackPath,
          intersectionId: isJunctionNode ? interId : undefined,
          stopLineDirection: isJunctionNode ? matchStopLineDir : undefined,
          stopLineId: isJunctionNode ? matchStopLineId : undefined,
          priority: isJunctionNode && maxPrio > inc.priorityRank ? 'yield' : 'main',
          yieldToLaneIds: fbYieldTo.length > 0 ? fbYieldTo : undefined,
        });
      }
    }
  });

  // Sanity pass over generated turns. Merged signalised junctions and staggered crossings otherwise wire every approach
  // to every exit of the whole cluster: 50 m right turns, S-bends on a straight road, paths cutting into the oncoming lane.
  // A connection is dropped when it is far longer than a normal turn for this road, or when a right/straight path swings
  // to the left of its own lane or of the target lane. An approach never loses its last connection: the shortest one stays.
  {
    const laneById = new Map<string, { waypoints: Vector2D[] }>();
    for (const rs of rawSplits) for (const l of rs.segment.lanePaths) laneById.set(l.laneId, l);
    const leftExcursion = (path: Vector2D[], o: Vector2D, hx: number, hy: number): number => {
      const hl = Math.hypot(hx, hy) || 1;
      let worst = 0;
      for (const p of path) {
        // Positive = right of heading in Y-down screen coordinates; we want the largest move to the LEFT.
        const lateral = ((p.x - o.x) * -hy + (p.y - o.y) * hx) / hl;
        if (-lateral > worst) worst = -lateral;
      }
      return worst;
    };
    for (const rs of rawSplits) {
      for (const lane of rs.segment.lanePaths) {
        const conns = lane.connections;
        if (!conns || conns.length < 2) continue;
        const wps = lane.waypoints;
        const e1 = wps[wps.length - 1];
        const e0 = wps[wps.length - 2];
        const maxChord = 160 + rs.spec.width * 1.5;
        const chordOf = (c: (typeof conns)[number]) => {
          const pw = c.pathWaypoints;
          return pw && pw.length >= 2 ? pointDist(pw[0], pw[pw.length - 1]) : 0;
        };
        const swingsWrong = (c: (typeof conns)[number]): boolean => {
          const pw = c.pathWaypoints;
          if (!pw || pw.length < 2 || (c.turnType !== 'right' && c.turnType !== 'straight')) return false;
          const t = laneById.get(c.targetLaneId);
          if (!t || t.waypoints.length < 2) return false;
          const swingIn = leftExcursion(pw, e1, e1.x - e0.x, e1.y - e0.y);
          const swingOut = leftExcursion(pw, t.waypoints[0], t.waypoints[1].x - t.waypoints[0].x, t.waypoints[1].y - t.waypoints[0].y);
          return swingIn > 6 || swingOut > 6;
        };
        const isBad = (c: (typeof conns)[number]): boolean => chordOf(c) > maxChord || swingsWrong(c);
        const good = conns.filter((c) => !isBad(c));
        if (good.length === conns.length) continue;
        if (good.length > 0) {
          lane.connections = good;
        } else {
          // Nothing is clean: keep the least bad one. A path that swings across its own lane (a jog across the hub)
          // is worse than a long but well-formed turn, so wrong-side paths rank last, then the shortest wins.
          const score = (c: (typeof conns)[number]) => chordOf(c) + (swingsWrong(c) ? 100000 : 0);
          lane.connections = [conns.reduce((a, b) => (score(b) < score(a) ? b : a))];
        }
      }
    }
  }

  function hasOnlyLeftTurn(targets: LaneEndpointRef[], incAngle: number): boolean {
    return targets.every((t) => normalizeAngleDiff(incAngle, t.dirAngle) < -0.62);
  }

  const roads = rawSplits.map((rs) => rs.segment);
  const roadIndex = buildSpatialRoadIndex(roads);
  const overlapsRoad = roadIndex.overlapsRect;

  // 4. Pedestrian Paths (OSM footways/sidewalks + parallel sidewalks + crosswalks where sidewalks meet roads)
  const pedestrianPaths: PedestrianPath[] = [];
  const crosswalkCenters: Vector2D[] = [];
  const cwCellSize = 90;
  const cwGrid = new Map<string, Vector2D[]>();
  const registerCrosswalkPos = (px: number, py: number) => {
    crosswalkCenters.push({ x: px, y: py });
    const k = `${Math.floor(px / cwCellSize)}_${Math.floor(py / cwCellSize)}`;
    let arr = cwGrid.get(k);
    if (!arr) { arr = []; cwGrid.set(k, arr); }
    arr.push({ x: px, y: py });
  };
  const hasNearbyCrosswalk = (px: number, py: number, minDist = 56): boolean => {
    const cx = Math.floor(px / cwCellSize);
    const cy = Math.floor(py / cwCellSize);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const list = cwGrid.get(`${cx + dx}_${cy + dy}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          if (Math.hypot(list[i].x - px, list[i].y - py) < minDist) return true;
        }
      }
    }
    return false;
  };

  for (const inter of intersections) {
    for (const cw of inter.crosswalks || []) {
      const cx = cw.cx ?? cw.x + cw.width * 0.5;
      const cy = cw.cy ?? cw.y + cw.height * 0.5;
      registerCrosswalkPos(cx, cy);
    }
  }

  const addRoadCrosswalkAt = (
    cx: number,
    cy: number,
    roadAngle: number,
    roadWidth: number,
    idPrefix: string
  ) => {
    if (hasNearbyCrosswalk(cx, cy, 56)) return;
    const halfSpan = Math.max(18, (roadWidth - 4) * 0.5);
    const nx = -Math.sin(roadAngle);
    const ny = Math.cos(roadAngle);
    pedestrianPaths.push({
      id: `${idPrefix}_${crosswalkCenters.length}`,
      waypoints: [
        { x: Math.round((cx - nx * halfSpan) * 10) / 10, y: Math.round((cy - ny * halfSpan) * 10) / 10 },
        { x: Math.round((cx + nx * halfSpan) * 10) / 10, y: Math.round((cy + ny * halfSpan) * 10) / 10 },
      ],
      width: 16,
      style: 'concrete',
      visual: true,
      isCrosswalk: true,
    });
    registerCrosswalkPos(cx, cy);
  };

  if (cfg.includeFootways) {
    for (const fw of footwayWays) {
      const tags = fw.tags || {};
      const hw = tags.highway || 'footway';
      // Skip private, indoor and otherwise non-public ways: they must not appear as city walkways
      if (tags.indoor || tags.access === 'private' || tags.access === 'no' || tags.foot === 'no' || tags.foot === 'private') continue;
      let pts = (fw.geometry || []).map((g) => project(g.lat, g.lon));
      pts = clipPolylineToWorld(pts, 80, worldW, worldH);
      pts = dedupeConsecutive(simplifyPolyline(pts, 2.5), 4);
      if (pts.length < 2) continue;

      const isExplicitCrossing = tags.footway === 'crossing' || tags.crossing === 'zebra' || tags.crossing === 'marked' || tags.crossing === 'traffic_signals';
      const style: PedestrianPath['style'] =
        hw === 'cycleway'
          ? 'cycleway'
          : hw === 'pedestrian'
            ? 'stone'
            : hw === 'path' || hw === 'bridleway'
              ? 'dirt'
              : 'concrete';
      // Match Flatbody real sidewalk proportions (public/map/flatbody uses ~26-32px sidewalks)
      const width = isExplicitCrossing
        ? 16
        : hw === 'pedestrian'
          ? 42
          : hw === 'cycleway'
            ? 22
            : hw === 'steps'
              ? 18
              : hw === 'path' || hw === 'bridleway'
                ? 18
                : 26;

      if (isExplicitCrossing) {
        const mid = pts[Math.floor(pts.length / 2)];
        const hitRoad = roadIndex.findNearestSegment(mid.x, mid.y, 85, true);
        if (hitRoad && !hitRoad.isService) {
          addRoadCrosswalkAt(hitRoad.x, hitRoad.y, hitRoad.angle, hitRoad.width, 'osm_cw_fw');
          continue;
        }
      }

      pedestrianPaths.push({
        id: `osm_fw_${fw.id}`,
        waypoints: pts,
        width,
        style,
        visual: true,
        isCrosswalk: isExplicitCrossing,
      });

      // Automatically place perpendicular zebra crosswalks wherever a footway/sidewalk crosses a paved road
      if (!isExplicitCrossing && hw !== 'steps') {
        for (let i = 1; i < pts.length; i++) {
          const hits = roadIndex.findSegmentIntersections(pts[i - 1], pts[i], true);
          for (let h = 0; h < hits.length; h++) {
            const hit = hits[h];
            if (hit.isService) continue;
            addRoadCrosswalkAt(hit.x, hit.y, hit.angle, hit.width, 'osm_cw_auto');
          }
        }
      }
    }

    // Parallel sidewalks ONLY where OSM says the street has them (sidewalk=both|left|right|yes).
    // Never invent walkways: streets without mapped sidewalks stay without them.
    for (const rs of rawSplits) {
      if (rs.spec.isDirt || rs.spec.isGravel || rs.spec.isService || rs.spec.hw === 'motorway' || rs.spec.hw === 'motorway_link') continue;
      if (polylineLength(rs.pts) < 60) continue;
      const t = rs.tags || {};
      const sw = (t.sidewalk || '').toLowerCase();
      const hasLeft = sw === 'both' || sw === 'left' || t['sidewalk:left'] === 'yes' || t['sidewalk:both'] === 'yes' || sw === 'yes';
      const hasRight = sw === 'both' || sw === 'right' || t['sidewalk:right'] === 'yes' || t['sidewalk:both'] === 'yes' || sw === 'yes';
      if (!hasLeft && !hasRight) continue;
      const swWidth = rs.spec.priorityRank >= 3 ? 30 : rs.spec.priorityRank >= 1 ? 26 : 22;
      const offsetDist = rs.spec.width * 0.5 + swWidth * 0.5 + 1;
      // OSM left/right is relative to the original way direction; points were reversed for oneway=-1
      const flip = rs.spec.onewayDir === -1 ? -1 : 1;
      const sides: (1 | -1)[] = [];
      if (hasRight) sides.push((1 * flip) as 1 | -1);
      if (hasLeft) sides.push((-1 * flip) as 1 | -1);
      for (const side of sides) {
        const swPts = dedupeConsecutive(offsetPolyline(rs.pts, side * offsetDist), 8);
        if (swPts.length < 2) continue;
        pedestrianPaths.push({
          id: `osm_sw_${rs.id}_${side > 0 ? 'r' : 'l'}`,
          waypoints: swPts,
          width: swWidth,
          style: 'concrete',
          visual: true,
        });
      }
    }

    // Also emit crosswalks for explicit OSM highway=crossing nodes snapped to the nearest paved road
    for (let i = 0; i < crossingPts.length; i++) {
      const cp = crossingPts[i];
      const hitRoad = roadIndex.findNearestSegment(cp.x, cp.y, 70, true);
      if (!hitRoad || hitRoad.isService) continue;
      addRoadCrosswalkAt(hitRoad.x, hitRoad.y, hitRoad.angle, hitRoad.width, 'osm_cw_node');
    }
  }

  // 5. Buildings (exact rotated/concave OSM + Overture polygons with canopy support, building:part enrichment & road clearance)
  const buildings: Building[] = [];
  const isDenseUrban = buildingWays.length >= 60 || rawSplits.length >= 80;

  if (cfg.includeBuildings) {
    interface BuildingPartMeta {
      bp: OverpassElement;
      poly: Vector2D[];
      minX: number;
      maxX: number;
      minY: number;
      maxY: number;
      absArea: number;
      cx: number;
      cy: number;
      height?: number;
      floors?: number;
      minHeight?: number;
      roofShape?: string;
      roofHeight?: number;
      facadeColor?: string;
      roofColor?: string;
      facadeMaterial?: string;
    }
    const partCellSize = 250;
    const partGrid = new Map<string, BuildingPartMeta[]>();
    const allParts: BuildingPartMeta[] = [];
    for (const bp of buildingPartWays) {
      const rawPts = (bp.geometry || []).map((g) => project(g.lat, g.lon));
      if (rawPts.length < 3) continue;
      const poly = normalizePolygonCW(rawPts);
      if (poly.length < 3) continue;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of poly) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const absArea = Math.abs(polygonSignedArea(poly));
      const c = polygonCentroid(poly);
      const t = bp.tags || {};
      const hNum = parseFloat(t.height || '');
      const mhNum = parseFloat(t.min_height || '');
      const rhNum = parseFloat(t['roof:height'] || '');
      const lvNum = parseInt(t['building:levels'] || t.levels || '', 10);
      const meta: BuildingPartMeta = {
        bp,
        poly,
        minX,
        maxX,
        minY,
        maxY,
        absArea,
        cx: c.x,
        cy: c.y,
        height: Number.isFinite(hNum) && hNum > 1 ? hNum : undefined,
        floors: Number.isFinite(lvNum) && lvNum >= 1 ? Math.min(80, lvNum) : undefined,
        minHeight: Number.isFinite(mhNum) && mhNum > 0 ? mhNum : undefined,
        roofShape: t['roof:shape'] || undefined,
        roofHeight: Number.isFinite(rhNum) && rhNum > 0.3 ? rhNum : undefined,
        facadeColor: normalizeOsmHexColor(t['building:colour'] || t['building:color']) || undefined,
        roofColor: normalizeOsmHexColor(t['roof:colour'] || t['roof:color']) || undefined,
        facadeMaterial: t['building:material'] || undefined,
      };
      allParts.push(meta);
      const k = `${Math.floor(c.x / partCellSize)}_${Math.floor(c.y / partCellSize)}`;
      let arr = partGrid.get(k);
      if (!arr) { arr = []; partGrid.set(k, arr); }
      arr.push(meta);
    }

    interface CandidateBld {
      bw: OverpassElement;
      poly: Vector2D[];
      minX: number;
      maxX: number;
      minY: number;
      maxY: number;
      cx: number;
      cy: number;
      absArea: number;
      tagScore: number;
      isCanopy: boolean;
    }

    const candidates: CandidateBld[] = [];
    for (const bw of buildingWays) {
      const rawPts = (bw.geometry || []).map((g) => project(g.lat, g.lon));
      if (rawPts.length < 3) continue;
      const poly = normalizePolygonCW(rawPts);
      if (poly.length < 3) continue;

      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of poly) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }

      const rawW = maxX - minX;
      const rawH = maxY - minY;
      const absArea = Math.abs(polygonSignedArea(poly));
      if (absArea < 120 || rawW < 11 || rawH < 11 || rawW > 6000 || rawH > 6000) continue;
      const c = polygonCentroid(poly);
      if (c.x < marginClip || c.x > worldW - marginClip || c.y < marginClip || c.y > worldH - marginClip) continue;

      const tags = bw.tags || {};
      const isCanopy = tags.building === 'roof' || tags.building === 'canopy';
      const isOvertureMl = tags['overture:ml'] === 'yes';
      const tagScore =
        (isOvertureMl ? 0 : 4) +
        (tags['building:levels'] || tags.height ? 3 : 0) +
        (tags.name || tags['name:ru'] ? 2 : 0) +
        (tags.building && tags.building !== 'yes' ? 2 : 0) +
        (tags.amenity || tags.shop || tags.office ? 1 : 0);

      candidates.push({ bw, poly, minX, maxX, minY, maxY, cx: c.x, cy: c.y, absArea, tagScore, isCanopy });
    }

    // Магазины и заведения, нарисованные точкой внутри здания, переносят свои теги на здание (тип, название, часы работы).
    // Жилые дома не перепрофилируются: у них перенимаются только название и часы.
    const GENERIC_BUILDING = /^(yes|retail|commercial|kiosk|service|public|civic)?$/;
    for (const poi of buildingPoiNodes) {
      const hit = candidates.find(
        (c) => poi.pt.x >= c.minX && poi.pt.x <= c.maxX && poi.pt.y >= c.minY && poi.pt.y <= c.maxY && pointInPolygon(poi.pt.x, poi.pt.y, c.poly)
      );
      if (!hit) continue;
      const bt = hit.bw.tags || {};
      const merged: Record<string, string> = { ...bt };
      const canRetype = GENERIC_BUILDING.test(bt.building || '') && !bt.shop && !bt.amenity && !bt.office;
      if (canRetype) {
        if (poi.tags.shop) merged.shop = poi.tags.shop;
        if (poi.tags.amenity) merged.amenity = poi.tags.amenity;
        if (poi.tags.office) merged.office = poi.tags.office;
      }
      for (const k of ['name', 'name:ru', 'opening_hours']) {
        if (!merged[k] && poi.tags[k]) merged[k] = poi.tags[k];
      }
      hit.bw = { ...hit.bw, tags: merged };
    }

    // Prefer native surveyed OSM & richly-tagged footprints first; Overture ML/extra fills gaps without replacing OSM polygons
    candidates.sort((a, b) => b.tagScore - a.tagScore || a.absArea - b.absArea);
    const maxBuildings = Math.round(4000 * capScale);
    let orderedCandidates = candidates;
    if (candidates.length > maxBuildings) {
      // Spatially distribute huge worlds across sectors so cap exhaustion never empties one corner of the map
      const bBuckets = new Map<string, CandidateBld[]>();
      const bTile = 3000;
      for (const c of candidates) {
        const bk = `${Math.floor(c.cx / bTile)}_${Math.floor(c.cy / bTile)}`;
        let arr = bBuckets.get(bk);
        if (!arr) { arr = []; bBuckets.set(bk, arr); }
        arr.push(c);
      }
      const bucketArrs = [...bBuckets.values()];
      const balanced: CandidateBld[] = [];
      let round = 0;
      while (balanced.length < candidates.length) {
        let added = false;
        for (const arr of bucketArrs) {
          if (round < arr.length) {
            balanced.push(arr[round]);
            added = true;
          }
        }
        if (!added) break;
        round++;
      }
      orderedCandidates = balanced;
    }

    const bldCellSize = 400;
    const placedGrid = new Map<string, CandidateBld[]>();
    const canPlaceBld = (cand: CandidateBld): boolean => {
      // Open-air canopies (building=roof) may sit above driveways / gas pumps
      if (cand.isCanopy) return true;
      const minCx = Math.floor(cand.minX / bldCellSize);
      const maxCx = Math.floor(cand.maxX / bldCellSize);
      const minCy = Math.floor(cand.minY / bldCellSize);
      const maxCy = Math.floor(cand.maxY / bldCellSize);
      const checked = new Set<CandidateBld>();
      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cy = minCy; cy <= maxCy; cy++) {
          const list = placedGrid.get(`${cx}_${cy}`);
          if (!list) continue;
          for (const other of list) {
            if (other.isCanopy || checked.has(other)) continue;
            checked.add(other);
            if (polygonsInteriorOverlap(cand.poly, other.poly, cand, other)) return false;
          }
        }
      }
      return true;
    };
    const registerPlacedBld = (cand: CandidateBld) => {
      const minCx = Math.floor(cand.minX / bldCellSize);
      const maxCx = Math.floor(cand.maxX / bldCellSize);
      const minCy = Math.floor(cand.minY / bldCellSize);
      const maxCy = Math.floor(cand.maxY / bldCellSize);
      for (let cx = minCx; cx <= maxCx; cx++) {
        for (let cy = minCy; cy <= maxCy; cy++) {
          const k = `${cx}_${cy}`;
          let arr = placedGrid.get(k);
          if (!arr) { arr = []; placedGrid.set(k, arr); }
          arr.push(cand);
        }
      }
    };

    const matchedParts = new Set<BuildingPartMeta>();

    const emitPlacedCandidate = (cand: CandidateBld, isPart = false) => {
      // Keep buildings outside driving-lane asphalt; ignoreService preserves courtyard arches/driveways
      if (!cand.isCanopy && roadIndex.overlapsPoly(cand.poly, cand.minX, cand.minY, cand.maxX, cand.maxY, 2, true)) return;

      // Exact polygon-vs-building interior overlap check: adjacent row houses stay, duplicates skipped!
      if (!canPlaceBld(cand)) return;
      registerPlacedBld(cand);

      const tags = cand.bw.tags || {};
      const fitW = cand.maxX - cand.minX;
      const fitH = cand.maxY - cand.minY;
      const style = classifyBuildingStyle(tags, cand.absArea, isDenseUrban, rand);
      const bldName = tags['name:ru'] || tags.name || undefined;
      const address = [
        tags['addr:city'] || tags['addr:town'] || tags['addr:village'],
        tags['addr:street'],
        tags['addr:housenumber'],
      ].filter(Boolean).join(', ') || undefined;
      if (bldName) {
        pushLabel({
          kind: 'building',
          text: bldName,
          x: Math.round(cand.cx),
          y: Math.round(cand.cy),
          minZoom: 0.65,
          size: 9,
        });
      }

      // Enrich building with any building:part lying inside its footprint (higher tower floors, roof shape, colors)
      let roofShape = tags['roof:shape'] || undefined;
      const rawRoofH = parseFloat(tags['roof:height'] || '');
      let roofHeight = Number.isFinite(rawRoofH) && rawRoofH > 0.3 ? rawRoofH : undefined;
      const rawMinH = parseFloat(tags.min_height || '');
      let minHeight = Number.isFinite(rawMinH) && rawMinH > 0 ? rawMinH : undefined;
      let facadeMaterial = tags['building:material'] || undefined;
      let facadeColor = style.color;
      let roofColor = style.roofColor;
      let floorsCount = cand.isCanopy ? 1 : style.floorsCount;
      let explicitFloors = cand.isCanopy ? true : style.explicitFloors;

      if (!isPart && !cand.isCanopy && partGrid.size > 0) {
        const pMinX = Math.floor(cand.minX / partCellSize);
        const pMaxX = Math.floor(cand.maxX / partCellSize);
        const pMinY = Math.floor(cand.minY / partCellSize);
        const pMaxY = Math.floor(cand.maxY / partCellSize);
        for (let px = pMinX; px <= pMaxX; px++) {
          for (let py = pMinY; py <= pMaxY; py++) {
            const list = partGrid.get(`${px}_${py}`);
            if (!list) continue;
            for (let pi = 0; pi < list.length; pi++) {
              const part = list[pi];
              if (part.cx < cand.minX || part.cx > cand.maxX || part.cy < cand.minY || part.cy > cand.maxY) continue;
              if (!pointInPolygon(part.cx, part.cy, cand.poly)) continue;
              matchedParts.add(part);
              const partFloors = part.floors ?? (part.height ? Math.max(1, Math.round(part.height / 3.1)) : undefined);
              if (partFloors && (!explicitFloors || partFloors > floorsCount)) {
                floorsCount = Math.min(40, partFloors);
                explicitFloors = true;
              }
              if (!roofShape && part.roofShape) roofShape = part.roofShape;
              if (!roofHeight && part.roofHeight) roofHeight = part.roofHeight;
              if (!minHeight && part.minHeight) minHeight = part.minHeight;
              if (!facadeMaterial && part.facadeMaterial) facadeMaterial = part.facadeMaterial;
              if (!tags['building:colour'] && !tags['building:color'] && part.facadeColor) facadeColor = part.facadeColor;
              if (!tags['roof:colour'] && !tags['roof:color'] && part.roofColor) roofColor = part.roofColor;
            }
          }
        }
      }

      const roofDetails: Building['roofDetails'] = [];
      if (!cand.isCanopy && cand.absArea > 4200 && fitW > 60 && fitH > 60) {
        roofDetails.push({ type: 'ac', rx: 0.35 + rand() * 0.25, ry: 0.35 + rand() * 0.25, rw: 16, rh: 12 });
        if (floorsCount >= 4) {
          roofDetails.push({ type: 'antenna', rx: 0.65, ry: 0.30, rw: 10, rh: 10 });
        }
        if (style.type === 'industrial' || style.type === 'shopping_mall') {
          roofDetails.push({ type: 'skylight', rx: 0.5, ry: 0.5, rw: Math.min(44, fitW * 0.28), rh: Math.min(24, fitH * 0.22) });
        }
      }

      buildings.push({
        id: isPart ? `osm_bp_${cand.bw.id}` : `osm_bld_${cand.bw.id}`,
        name: bldName,
        nameRu: bldName,
        nameEn: tags.name && tags.name !== bldName ? tags.name : undefined,
        address,
        phone: tags.phone || tags['contact:phone'] || undefined,
        website: tags.website || tags['contact:website'] || undefined,
        openingHours: tags.opening_hours || undefined,
        brand: tags.brand || undefined,
        operator: tags.operator || undefined,
        description: tags.description || tags['description:ru'] || undefined,
        roofMaterial: tags['roof:material'] || undefined,
        x: Math.round(cand.minX),
        y: Math.round(cand.minY),
        width: Math.round(fitW),
        height: Math.round(fitH),
        polygon: cand.poly,
        type: cand.isCanopy ? 'commercial' : style.type,
        color: facadeColor,
        roofColor: cand.isCanopy ? (normalizeOsmHexColor(tags['roof:colour'] || tags['roof:color']) || '#475569') : roofColor,
        accentColor: style.accentColor,
        floorsCount,
        explicitFloors,
        isCanopy: cand.isCanopy || undefined,
        roofShape,
        roofHeight,
        minHeight,
        facadeMaterial,
        roofDetails,
        windows: [],
      });

      // Add minimap marker for every named or strongly-typed POI building
      {
        const osmPoi = classifyOsmPoi(tags);
        const markerName = bldName || (osmPoi ? fallbackOsmPoiName(tags) : null);
        if (markerName) {
          let iconKey: string | null = osmPoi?.iconKey || null;
          let category: string = osmPoi?.category || 'shops';
          let badgeColor: string = osmPoi?.badgeColor || style.accentColor;
          if (!iconKey && bldName) {
            if (style.type === 'hospital') { iconKey = 'hospital'; category = 'health'; badgeColor = '#ef4444'; }
            else if (style.type === 'police_station') { iconKey = 'police'; category = 'services'; badgeColor = '#3b82f6'; }
            else if (style.type === 'fire_station') { iconKey = 'fire'; category = 'services'; badgeColor = '#f97316'; }
            else if (style.type === 'shopping_mall' || style.type === 'supermarket_store') { iconKey = 'mall'; category = 'shops'; badgeColor = '#a855f7'; }
            else if (style.type === 'pharmacy_store') { iconKey = 'pharmacy'; category = 'health'; badgeColor = '#10b981'; }
            else if (style.type === 'garage_substation') { iconKey = 'power'; category = 'services'; badgeColor = '#eab308'; }
            else if (style.type === 'school_kindergarten') { iconKey = 'education'; category = 'education'; badgeColor = '#f59e0b'; }
            else if (style.type === 'cultural_center' || style.type === 'sports_stadium') { iconKey = 'culture'; category = 'culture'; badgeColor = '#c9922b'; }
            else if (style.type === 'transit_hub') { iconKey = 'bus'; category = 'transport'; badgeColor = '#0ea5e9'; }
            else if (style.type === 'office' || style.type === 'business_center' || style.type === 'commercial') { iconKey = 'office'; category = 'services'; badgeColor = '#94a3b8'; }
            else if (style.type === 'shop' || style.type === 'commercial_gallery') { iconKey = 'shop'; category = 'shops'; badgeColor = '#a855f7'; }
          }
          if (iconKey) {
            pushMinimapMarker({
              id: `osm_bm_${cand.bw.id}`,
              nameRu: markerName,
              nameEn: tags.name && tags.name !== markerName ? tags.name : undefined,
              x: cand.cx,
              y: cand.cy,
              iconKey,
              category,
              badgeColor,
              description: address || tags.opening_hours || tags.phone || undefined,
            });
          }
        }
      }
    };

    for (const cand of orderedCandidates) {
      if (buildings.length >= maxBuildings) break;
      emitPlacedCandidate(cand, false);
    }

    // Standalone building:part fallback when parent building footprint is missing in OSM/Overture
    const orphanPartCandidates: CandidateBld[] = [];
    for (const part of allParts) {
      if (matchedParts.has(part)) continue;
      const rawW = part.maxX - part.minX;
      const rawH = part.maxY - part.minY;
      if (part.absArea < 120 || rawW < 11 || rawH < 11 || rawW > 6000 || rawH > 6000) continue;
      if (part.cx < marginClip || part.cx > worldW - marginClip || part.cy < marginClip || part.cy > worldH - marginClip) continue;
      const t = part.bp.tags || {};
      const isCanopy = t['building:part'] === 'roof' || t['building:part'] === 'canopy';
      orphanPartCandidates.push({
        bw: part.bp,
        poly: part.poly,
        minX: part.minX,
        maxX: part.maxX,
        minY: part.minY,
        maxY: part.maxY,
        cx: part.cx,
        cy: part.cy,
        absArea: part.absArea,
        tagScore: 1,
        isCanopy,
      });
    }
    orphanPartCandidates.sort((a, b) => b.absArea - a.absArea);
    for (const pc of orphanPartCandidates) {
      if (buildings.length >= maxBuildings) break;
      emitPlacedCandidate(pc, true);
    }
  }

  const buildingIndex = buildSpatialBuildingIndex(buildings);

  // Входы из OSM (entrance=*): привязываем к ближайшей стене здания.
  // Сохраняем точные координаты (x, y) на стене и внешнюю нормаль (nx, ny), чтобы
  // повёрнутые/непрямоугольные здания OSM отрисовывали и открывали двери ровно на стене.
  if (entranceNodes.length > 0) {
    type SnappedEnt = {
      x: number;
      y: number;
      nx: number;
      ny: number;
      side: 'north' | 'south' | 'east' | 'west';
      offsetRatio: number;
      main: boolean;
      kind: string;
      ref?: string;
    };
    const perBuilding = new Map<string, SnappedEnt[]>();
    for (const en of entranceNodes) {
      let bestB: (typeof buildings)[number] | null = null;
      let bestD = 72;
      let bestInside = false;
      let bestX = en.pt.x;
      let bestY = en.pt.y;
      let bestNx = 0;
      let bestNy = 0;
      for (const b of buildings) {
        if (b.isCanopy || b.type === 'park_monument') continue;
        if (!b.polygon || b.polygon.length < 3) continue;
        if (en.pt.x < b.x - bestD || en.pt.x > b.x + b.width + bestD || en.pt.y < b.y - bestD || en.pt.y > b.y + b.height + bestD) continue;
        const poly = b.polygon;
        const isIn = pointInPolygon(en.pt.x, en.pt.y, poly);
        for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
          const a = poly[j];
          const c = poly[i];
          const dx = c.x - a.x;
          const dy = c.y - a.y;
          const l2 = dx * dx + dy * dy;
          if (l2 < 1e-6) continue;
          let t = ((en.pt.x - a.x) * dx + (en.pt.y - a.y) * dy) / l2;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
          const sx = a.x + dx * t;
          const sy = a.y + dy * t;
          const d = Math.hypot(en.pt.x - sx, en.pt.y - sy);
          const better = isIn === bestInside ? d < bestD : isIn && d < 40;
          if (!better) continue;
          const len = Math.sqrt(l2);
          let nx = -dy / len;
          let ny = dx / len;
          // Нормаль должна смотреть наружу: проверяем точку чуть дальше середины стены.
          const mx = (a.x + c.x) / 2;
          const my = (a.y + c.y) / 2;
          if (pointInPolygon(mx + nx * 3, my + ny * 3, poly)) {
            nx = -nx;
            ny = -ny;
          }
          bestD = d;
          bestInside = isIn;
          bestB = b;
          bestX = sx;
          bestY = sy;
          bestNx = nx;
          bestNy = ny;
        }
      }
      if (!bestB) continue;
      const side: 'north' | 'south' | 'east' | 'west' =
        Math.abs(bestNx) > Math.abs(bestNy) ? (bestNx > 0 ? 'east' : 'west') : bestNy > 0 ? 'south' : 'north';
      const along = side === 'north' || side === 'south' ? (bestX - bestB.x) / Math.max(1, bestB.width) : (bestY - bestB.y) / Math.max(1, bestB.height);
      const list = perBuilding.get(bestB.id) || [];
      const refRaw = (en.tags.ref || '').trim();
      list.push({
        x: Math.round(bestX * 10) / 10,
        y: Math.round(bestY * 10) / 10,
        nx: Math.round(bestNx * 1000) / 1000,
        ny: Math.round(bestNy * 1000) / 1000,
        side,
        offsetRatio: Math.max(0.05, Math.min(0.95, along)),
        main: en.tags.entrance === 'main',
        kind: en.tags.entrance || 'yes',
        ref: refRaw || undefined,
      });
      perBuilding.set(bestB.id, list);
    }
    for (const b of buildings) {
      const list = perBuilding.get(b.id);
      if (!list || list.length === 0) continue;
      // Предпочитаем главные входы и входы с номером при схлопывании близких дублей (< 18px).
      list.sort((a, b2) => Number(b2.main) - Number(a.main) || Number(Boolean(b2.ref)) - Number(Boolean(a.ref)));
      const uniq: SnappedEnt[] = [];
      for (const e of list) {
        if (uniq.some((o) => Math.hypot(o.x - e.x, o.y - e.y) < 18)) continue;
        uniq.push(e);
        if (uniq.length >= 24) break;
      }
      uniq.sort((a, b2) => a.side.localeCompare(b2.side) || a.offsetRatio - b2.offsetRatio);
      const isApartments =
        b.type === 'residential' || b.type === 'panel_apartment' || b.type === 'brick_residential' || b.type === 'modern_residential';
      b.entrances = uniq.map((e, i) => {
        const refNum = e.ref && /^\d+$/.test(e.ref) ? parseInt(e.ref, 10) : undefined;
        return {
          side: e.side,
          offsetRatio: Math.round(e.offsetRatio * 1000) / 1000,
          x: e.x,
          y: e.y,
          nx: e.nx,
          ny: e.ny,
          kind: e.kind,
          ...(e.ref ? { ref: e.ref } : {}),
          ...(refNum !== undefined ? { number: refNum } : isApartments ? { number: i + 1 } : {}),
          hasCanopyLight: true,
        };
      });
      const main = uniq.find((e) => e.main) || uniq[0];
      b.entranceSide = main.side;
    }
  }

  // В OSM тег entrance=* есть у редких зданий. Остальным назначаем вход на реальной стене, ближайшей к дороге.
  for (const b of buildings) {
    if (b.isCanopy || b.type === 'park_monument' || (b.entrances && b.entrances.length > 0) || !b.polygon || b.polygon.length < 3) continue;
    const poly = b.polygon;
    let best: { x: number; y: number; nx: number; ny: number; score: number } | null = null;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[j];
      const c = poly[i];
      const len = Math.hypot(c.x - a.x, c.y - a.y);
      if (len < 1e-3) continue;
      const mx = (a.x + c.x) / 2;
      const my = (a.y + c.y) / 2;
      let nx = -(c.y - a.y) / len;
      let ny = (c.x - a.x) / len;
      if (pointInPolygon(mx + nx * 3, my + ny * 3, poly)) {
        nx = -nx;
        ny = -ny;
      }
      // Перед дверью должно быть свободное место: не соседний дом и не соседнее крыло.
      const px = mx + nx * 14;
      const py = my + ny * 14;
      if (buildingIndex.overlapsPoint(px, py, 6)) continue;
      const road = roadIndex.findNearestSegment(px, py, 600, false);
      // Короткие уступы стен получают штраф: дверь в них не помещается.
      const score = (road ? road.dist : 600) + (len < 22 ? 2000 : 0) - Math.min(len, 200) * 0.1;
      if (!best || score < best.score) best = { x: mx, y: my, nx, ny, score };
    }
    if (!best) continue;
    const side: 'north' | 'south' | 'east' | 'west' =
      Math.abs(best.nx) > Math.abs(best.ny) ? (best.nx > 0 ? 'east' : 'west') : best.ny > 0 ? 'south' : 'north';
    const along = side === 'north' || side === 'south' ? (best.x - b.x) / Math.max(1, b.width) : (best.y - b.y) / Math.max(1, b.height);
    b.entrances = [{
      side,
      offsetRatio: Math.round(Math.max(0, Math.min(1, along)) * 1000) / 1000,
      x: Math.round(best.x * 10) / 10,
      y: Math.round(best.y * 10) / 10,
      nx: Math.round(best.nx * 1000) / 1000,
      ny: Math.round(best.ny * 1000) / 1000,
      kind: 'main',
      hasCanopyLight: true,
    }];
    b.entranceSide = side;
  }

  // 5b. Fountains (amenity=fountain nodes & closed ways -> park_monument)
  for (let i = 0; i < fountainPts.length; i++) {
    const fp = fountainPts[i];
    if (overlapsRoad(fp.x - 16, fp.y - 16, 32, 32, 4)) continue;
    if (buildingIndex.overlapsPoint(fp.x, fp.y, 12)) continue;
    const size = 28;
    buildings.push({
      id: `osm_fnt_n_${i}`,
      nameRu: 'Фонтан',
      x: Math.round(fp.x - size * 0.5),
      y: Math.round(fp.y - size * 0.5),
      width: size,
      height: size,
      type: 'park_monument',
      color: '#cbd5e1',
      roofColor: '#38bdf8',
      accentColor: '#38bdf8',
      floorsCount: 1,
      explicitFloors: true,
      roofDetails: [],
      windows: [],
    });
  }
  for (let i = 0; i < fountainWays.length; i++) {
    const fw = fountainWays[i];
    const pts = (fw.geometry || []).map((g) => project(g.lat, g.lon));
    if (pts.length < 3) continue;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const sz = Math.max(22, Math.min(64, Math.min(maxX - minX, maxY - minY)));
    const cx = (minX + maxX) * 0.5;
    const cy = (minY + maxY) * 0.5;
    if (overlapsRoad(cx - sz * 0.5, cy - sz * 0.5, sz, sz, 4)) continue;
    buildings.push({
      id: `osm_fnt_w_${fw.id}`,
      nameRu: fw.tags?.['name:ru'] || fw.tags?.name || 'Фонтан',
      x: Math.round(cx - sz * 0.5),
      y: Math.round(cy - sz * 0.5),
      width: Math.round(sz),
      height: Math.round(sz),
      type: 'park_monument',
      color: '#cbd5e1',
      roofColor: '#38bdf8',
      accentColor: '#38bdf8',
      floorsCount: 1,
      explicitFloors: true,
      roofDetails: [],
      windows: [],
    });
    pushMinimapMarker({
      id: `osm_fnt_w_${fw.id}`,
      nameRu: fw.tags?.['name:ru'] || fw.tags?.name || 'Фонтан',
      x: cx,
      y: cy,
      iconKey: 'water',
      category: 'tourism',
      badgeColor: '#38bdf8',
    });
  }

  // 5c. Map Polygon Areas (water, rivers, parks, forests, grass, sand/beach, plazas, pitches, industrial/retail/residential/construction)
  const mapAreas: MapPolygonArea[] = [];
  const areaOrder: Record<MapPolygonArea['kind'], number> = {
    residential: 1, commercial: 1, retail: 1, industrial: 2, railway: 2, military: 2, aerodrome: 2, marina: 2,
    hospital_grounds: 2, education: 2, religious: 2,
    construction: 3, brownfield: 3, greenfield: 3, landfill: 3, quarry: 3,
    substation: 3, solar_farm: 3, water_works: 3,
    cemetery: 4, farmyard: 4, allotment: 4, orchard: 4,
    farmland: 5, meadow: 5, grass: 5, village_green: 5, recreation: 5, nature_reserve: 5, scrub: 5, heath: 5, wetland: 5,
    forest: 6, park: 7, garden: 7, dog_park: 7, playground: 8, sports: 8, pitch: 8,
    beach: 9, sand: 9, dune: 9, rock: 9,
    plaza: 10,
    swimming_pool: 11, water: 12,
  };
  const projectHoles = (el: OverpassElement): Vector2D[][] =>
    (el.holes || [])
      .map((h) => normalizePolygonCW(h.map((g) => project(g.lat, g.lon))))
      .filter((h) => h.length >= 3);
  // Всё, что выходит за карту дальше этого запаса, отрезается
  const clipRect = { minX: -400, minY: -400, maxX: worldW + 400, maxY: worldH + 400 };
  const pushMapArea = (
    id: string,
    kind: MapPolygonArea['kind'],
    rawPts: Vector2D[],
    name?: string,
    color?: string,
    holes?: Vector2D[][],
    extra?: Partial<Pick<MapPolygonArea, 'depthM' | 'centerline' | 'halfWidthPx' | 'flowSpeed'>>
  ) => {
    if (rawPts.length < 3) return;
    const poly = normalizePolygonCW(clipRingToRect(rawPts, clipRect));
    if (poly.length < 3) return;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of poly) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    if (maxX < 0 || minX > worldW || maxY < 0 || minY > worldH) return;
    if (Math.abs(polygonSignedArea(poly)) < 80) return;
    const cleanHoles = (holes && holes.length > 0 ? holes : [])
      .map((h) => normalizePolygonCW(clipRingToRect(h, clipRect)))
      .filter((h) => h.length >= 3);
    mapAreas.push({
      id,
      kind,
      polygon: poly.map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 })),
      holes: cleanHoles.length > 0 ? cleanHoles.map((h) => h.map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 }))) : undefined,
      name,
      color,
      minX: Math.round(minX),
      minY: Math.round(minY),
      maxX: Math.round(maxX),
      maxY: Math.round(maxY),
      ...(extra || {}),
    });
    if (name) {
      const c = polygonCentroid(poly);
      pushLabel({
        kind: kind === 'water' || kind === 'swimming_pool' ? 'water' : 'area',
        text: name,
        x: Math.round(c.x),
        y: Math.round(c.y),
        minZoom: 0.45,
      });
    }
  };
  const classifyAreaKind = (t: Record<string, string>): MapPolygonArea['kind'] | null => {
    const lu = (t.landuse || '').toLowerCase();
    const le = (t.leisure || '').toLowerCase();
    const na = (t.natural || '').toLowerCase();
    const am = (t.amenity || '').toLowerCase();
    if (t.highway === 'pedestrian' && t.area === 'yes') return 'plaza';
    if (le === 'swimming_pool') return 'swimming_pool';
    if (na === 'water' || na === 'bay' || t.waterway === 'riverbank' || lu === 'reservoir' || lu === 'basin') return 'water';
    if (lu === 'forest' || na === 'wood') return 'forest';
    if (le === 'garden') return 'garden';
    if (le === 'playground') return 'playground';
    if (le === 'dog_park') return 'dog_park';
    if (le === 'park') return 'park';
    if (le === 'nature_reserve' || t.boundary === 'protected_area' || t.boundary === 'national_park') return 'nature_reserve';
    if (le === 'recreation_ground' || le === 'common' || lu === 'recreation_ground') return 'recreation';
    if (le === 'pitch') return 'pitch';
    if (le === 'stadium' || le === 'sports_centre' || le === 'track' || le === 'fitness_centre' || le === 'sports_hall') return 'sports';
    if (le === 'golf_course' || t.golf) return 'recreation';
    if (le === 'marina') return 'marina';
    if (lu === 'meadow' || na === 'grassland') return 'meadow';
    if (lu === 'orchard') return 'orchard';
    if (lu === 'farmland' || lu === 'farm' || lu === 'vineyard' || lu === 'plant_nursery') return 'farmland';
    if (lu === 'allotments' || lu === 'allotment') return 'allotment';
    if (lu === 'farmyard') return 'farmyard';
    if (lu === 'village_green') return 'village_green';
    if (na === 'scrub') return 'scrub';
    if (na === 'heath') return 'heath';
    if (na === 'wetland' || na === 'marsh' || na === 'bog' || na === 'fen') return 'wetland';
    if (na === 'beach') return 'beach';
    if (na === 'sand') return 'sand';
    if (na === 'dune') return 'dune';
    if (na === 'rock' || na === 'bare_rock' || na === 'scree' || na === 'stone') return 'rock';
    if (lu === 'quarry') return 'quarry';
    if (lu === 'landfill') return 'landfill';
    if (lu === 'railway' || t.railway) return 'railway';
    if (lu === 'military' || t.military) return 'military';
    if (am === 'place_of_worship' || t.place_of_worship || lu === 'religious') return 'religious';
    if (lu === 'education' || am === 'school' || am === 'kindergarten' || am === 'college' || am === 'university') return 'education';
    if (lu === 'hospital' || am === 'hospital' || am === 'clinic' || t.healthcare) return 'hospital_grounds';
    if (lu === 'industrial' || am === 'industrial') return 'industrial';
    if (lu === 'commercial') return 'commercial';
    if (lu === 'retail' || t.shop) return 'retail';
    if (lu === 'residential') return 'residential';
    if (lu === 'construction' || t.construction) return 'construction';
    if (lu === 'brownfield') return 'brownfield';
    if (lu === 'greenfield') return 'greenfield';
    if (lu === 'cemetery') return 'cemetery';
    if (lu === 'grass' || na === 'grass' || lu === 'grassland') return 'grass';
    if (am === 'parking') return null;
    if (t.aeroway) return 'aerodrome';
    if (t.tourism || t.historic || t.shop || t.office) return 'commercial';
    return null;
  };
  const maxAreas = Math.round(2200 * capScale);
  // Вода идёт первой: лимит на число областей не должен вытеснять озёра и реки.
  const roundPt = (p: Vector2D): Vector2D => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 });
  for (const wl of waterLineWays) {
    if (mapAreas.length >= maxAreas) break;
    const t = wl.tags || {};
    const fullLine = dedupeConsecutive(simplifyPolyline((wl.geometry || []).map((g) => project(g.lat, g.lon)), 4), 6);
    if (fullLine.length < 2) continue;
    const widthM = parseFloat(String(t.width || '').replace(',', '.'));
    const defaultHw = t.waterway === 'river' ? 45 : t.waterway === 'canal' ? 28 : 8;
    const hw =
      Number.isFinite(widthM) && widthM > 0
        ? Math.max(6, Math.min(400, (widthM * PX_PER_METER) / 2))
        : defaultHw;
    const runs = clipPolylineToRect(fullLine, clipRect);
    for (let part = 0; part < runs.length; part++) {
      const rawPts = runs[part];
      // Русло рисуется и проверяется как осевая линия с радиусом, поэтому на крутых изгибах нет «галстуков» из самопересечений.
      // Полигон-лента нужен только для габаритов и миникарты.
      const leftSide = offsetPolyline(rawPts, -hw);
      const rightSide = offsetPolyline(rawPts, hw).reverse();
      pushMapArea(part === 0 ? `osm_wln_${wl.id}` : `osm_wln_${wl.id}_${part}`, 'water', [...leftSide, ...rightSide], t['name:ru'] || t.name, undefined, undefined, {
        centerline: rawPts.map(roundPt),
        halfWidthPx: hw,
        depthM: t.waterway === 'river' ? 1.8 : t.waterway === 'canal' ? 2.2 : 0.4,
        flowSpeed: t.waterway === 'river' ? 20 : t.waterway === 'canal' ? 6 : 14,
      });
    }
  }
  for (const ww of waterWays) {
    if (mapAreas.length >= maxAreas) break;
    const t = ww.tags || {};
    const kind: MapPolygonArea['kind'] = t.leisure === 'swimming_pool' ? 'swimming_pool' : 'water';
    const depthM =
      t.water === 'pond' || t.landuse === 'basin' ? 1.6 : t.water === 'river' || t.waterway === 'riverbank' ? 2.2 : 3.6;
    pushMapArea(`osm_wt_${ww.id}`, kind, (ww.geometry || []).map((g) => project(g.lat, g.lon)), t['name:ru'] || t.name, undefined, projectHoles(ww), {
      depthM,
    });
  }
  for (const lw of landZoneWays) {
    if (mapAreas.length >= maxAreas) break;
    const t = lw.tags || {};
    const kind = classifyAreaKind(t);
    if (!kind) continue;
    const areaPts = clipRingToRect((lw.geometry || []).map((g) => project(g.lat, g.lon)), clipRect);
    const areaName = t['name:ru'] || t.name;
    pushMapArea(`osm_lz_${lw.id}`, kind, areaPts, areaName, undefined, projectHoles(lw));
    const poi = classifyOsmPoi(t);
    const mName = areaName || (poi ? fallbackOsmPoiName(t) : null);
    if (poi && mName && areaPts.length >= 3) {
      const c = polygonCentroid(normalizePolygonCW(areaPts));
      pushMinimapMarker({
        id: `osm_lzm_${lw.id}`,
        nameRu: mName,
        nameEn: t.name && t.name !== mName ? t.name : undefined,
        x: c.x,
        y: c.y,
        iconKey: poi.iconKey,
        category: poi.category,
        badgeColor: poi.badgeColor,
        description: t.opening_hours || t.phone || undefined,
      });
    }
  }
  for (const gw of greenWays) {
    if (mapAreas.length >= maxAreas) break;
    const t = gw.tags || {};
    const kind = classifyAreaKind(t) || 'grass';
    const areaPts = clipRingToRect((gw.geometry || []).map((g) => project(g.lat, g.lon)), clipRect);
    const areaName = t['name:ru'] || t.name;
    pushMapArea(`osm_gr_${gw.id}`, kind, areaPts, areaName, undefined, projectHoles(gw));
    const poi = classifyOsmPoi(t);
    const mName = areaName || (t.leisure === 'playground' ? 'Детская площадка' : null);
    if (poi && mName && areaPts.length >= 3 && (areaName || t.leisure === 'playground')) {
      const c = polygonCentroid(normalizePolygonCW(areaPts));
      pushMinimapMarker({
        id: `osm_grm_${gw.id}`,
        nameRu: mName,
        nameEn: t.name && t.name !== mName ? t.name : undefined,
        x: c.x,
        y: c.y,
        iconKey: poi.iconKey,
        category: poi.category,
        badgeColor: poi.badgeColor,
      });
    }
  }
  const powerAreaPolys: Array<{
    id: number;
    kind: 'substation' | 'solar_farm';
    poly: Vector2D[];
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    cx: number;
    cy: number;
    name?: string;
    voltageKv?: number;
  }> = [];
  for (const paw of powerAreaWays) {
    if (mapAreas.length >= maxAreas) break;
    const t = paw.tags || {};
    const rawPts = (paw.geometry || []).map((g) => project(g.lat, g.lon));
    if (rawPts.length < 3) continue;
    const poly = normalizePolygonCW(rawPts);
    if (poly.length < 3 || Math.abs(polygonSignedArea(poly)) < 160) continue;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, sx = 0, sy = 0;
    for (const p of poly) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
      sx += p.x;
      sy += p.y;
    }
    const cx = sx / poly.length;
    const cy = sy / poly.length;
    const isSolar =
      t.power === 'generator' ||
      t['generator:source'] === 'solar' ||
      t['plant:source'] === 'solar';
    const areaKind: 'substation' | 'solar_farm' = isSolar ? 'solar_farm' : 'substation';
    const areaName = t['name:ru'] || t.name;
    const voltageRaw = t.voltage ? parseFloat(String(t.voltage).split(/[;,\s]+/)[0]) : NaN;
    const voltageKv =
      Number.isFinite(voltageRaw) && voltageRaw > 0
        ? voltageRaw >= 100
          ? Math.round((voltageRaw / 1000) * 100) / 100
          : voltageRaw
        : undefined;
    pushMapArea(`osm_pw_${paw.id}`, areaKind, poly, areaName);
    powerAreaPolys.push({
      id: paw.id,
      kind: areaKind,
      poly,
      minX,
      minY,
      maxX,
      maxY,
      cx,
      cy,
      name: areaName,
      voltageKv,
    });
    if (areaKind === 'substation' && areaName) {
      pushMinimapMarker({
        id: `osm_pws_${paw.id}`,
        nameRu: areaName,
        x: Math.round(cx),
        y: Math.round(cy),
        iconKey: 'power',
        category: 'services',
        badgeColor: '#eab308',
      });
    }
  }
  const NON_WATER_PIPE_SUB = new Set([
    'gas', 'natural_gas', 'oil', 'fuel', 'petroleum', 'lpg', 'lng', 'cng',
    'hydrogen', 'nitrogen', 'oxygen', 'chemical', 'ammonia', 'chlorine',
    'slurry', 'compressed_air', 'brine', 'heat_pump_brine',
  ]);
  const waterAreaPolys: Array<{
    id: number;
    manMade: string;
    poly: Vector2D[];
    minX: number;
    minY: number;
    maxX: number;
    maxY: number;
    cx: number;
    cy: number;
    name?: string;
  }> = [];
  const waterWayTankSpots: Array<{ id: number; x: number; y: number; kind: 'water_tower' | 'silo_tank'; r: number; name?: string }> = [];
  for (const wfw of waterFacilityWays) {
    const t = wfw.tags || {};
    const rawSub = (t.substance || t.content || '').toLowerCase();
    if (rawSub && NON_WATER_PIPE_SUB.has(rawSub)) continue;
    const rawPts = (wfw.geometry || []).map((g) => project(g.lat, g.lon));
    if (rawPts.length < 3) continue;
    const poly = normalizePolygonCW(rawPts);
    if (poly.length < 3 || Math.abs(polygonSignedArea(poly)) < 80) continue;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, sx = 0, sy = 0;
    for (const p of poly) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
      sx += p.x;
      sy += p.y;
    }
    const cx = sx / poly.length;
    const cy = sy / poly.length;
    const span = Math.max(maxX - minX, maxY - minY);
    const areaName = t['name:ru'] || t.name;
    const mm = t.man_made || 'water_works';
    if (mm === 'water_tower' && span < 90) {
      waterWayTankSpots.push({ id: wfw.id, x: cx, y: cy, kind: 'water_tower', r: span * 0.5, name: areaName });
      continue;
    }
    if ((mm === 'storage_tank' || mm === 'reservoir_covered') && span < 78) {
      waterWayTankSpots.push({ id: wfw.id, x: cx, y: cy, kind: 'silo_tank', r: span * 0.5, name: areaName });
      continue;
    }
    if (mapAreas.length >= maxAreas) continue;
    pushMapArea(`osm_ww_${wfw.id}`, 'water_works', poly, areaName);
    waterAreaPolys.push({
      id: wfw.id,
      manMade: mm,
      poly,
      minX,
      minY,
      maxX,
      maxY,
      cx,
      cy,
      name: areaName,
    });
    if (areaName) {
      pushMinimapMarker({
        id: `osm_wwm_${wfw.id}`,
        nameRu: areaName,
        x: Math.round(cx),
        y: Math.round(cy),
        iconKey: 'water',
        category: 'services',
        badgeColor: '#0ea5e9',
      });
    }
  }
  mapAreas.sort((a, b) => areaOrder[a.kind] - areaOrder[b.kind]);

  // 6. Parking Areas from OSM/Overture (preserving exact polygon shape, allowing internal aisles & large mall lots)
  const parkings: ParkingArea[] = [];
  interface ParkingCandidate {
    pw: OverpassElement;
    poly: Vector2D[];
    minX: number;
    maxX: number;
    minY: number;
    maxY: number;
    rawW: number;
    rawH: number;
    absArea: number;
  }
  const parkingCandidates: ParkingCandidate[] = [];
  for (const pw of parkingWays) {
    const rawPts = (pw.geometry || []).map((g) => project(g.lat, g.lon));
    if (rawPts.length < 3) continue;
    const poly = normalizePolygonCW(rawPts);
    if (poly.length < 3) continue;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of poly) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const rawW = maxX - minX;
    const rawH = maxY - minY;
    const absArea = Math.abs(polygonSignedArea(poly));
    if (rawW < 28 || rawH < 24 || absArea < 700 || rawW > 6000 || rawH > 6000) continue;
    if (maxX < 20 || minX > worldW - 20 || maxY < 20 || minY > worldH - 20) continue;
    parkingCandidates.push({ pw, poly, minX, maxX, minY, maxY, rawW, rawH, absArea });
  }
  parkingCandidates.sort((a, b) => b.absArea - a.absArea);
  const maxParkings = Math.min(1200, Math.round(180 * capScale));

  for (const pc of parkingCandidates) {
    if (parkings.length >= maxParkings) break;
    const { pw, poly, minX, maxX, minY, maxY, rawW, rawH } = pc;
    const spots: ParkingSpot[] = [];

    if (rawW >= 54 && rawH >= 46) {
      const horiz = rawW >= rawH;
      if (horiz) {
        const stepY = rawH >= 135 ? 105 : 64;
        const stepX = 34;
        let rowIdx = 0;
        for (let ry = minY + 30; ry <= maxY - 26 && spots.length < 90; ry += stepY) {
          const offsets = rawH >= 135 && ry + 52 <= maxY - 26 ? [0, 52] : [0];
          for (let oi = 0; oi < offsets.length && spots.length < 90; oi++) {
            const sy = ry + offsets[oi];
            const angle = (rowIdx + oi) % 2 === 0 ? Math.PI / 2 : -Math.PI / 2;
            for (let sx = minX + 24; sx <= maxX - 24 && spots.length < 90; sx += stepX) {
              if (!pointInPolygon(sx, sy, poly)) continue;
              if (buildingIndex.overlapsPoint(sx, sy, 14)) continue;
              if (roadIndex.overlapsRect(sx - 13, sy - 22, 26, 44, 2)) continue;
              spots.push({
                id: `osm_ps_${pw.id}_${spots.length}`,
                x: Math.round(sx),
                y: Math.round(sy),
                angle,
                width: 24,
                length: 48,
                occupied: false,
              });
            }
          }
          rowIdx++;
        }
      } else {
        const stepX = rawW >= 135 ? 105 : 64;
        const stepY = 34;
        let colIdx = 0;
        for (let rx = minX + 30; rx <= maxX - 26 && spots.length < 90; rx += stepX) {
          const offsets = rawW >= 135 && rx + 52 <= maxX - 26 ? [0, 52] : [0];
          for (let oi = 0; oi < offsets.length && spots.length < 90; oi++) {
            const sx = rx + offsets[oi];
            const angle = (colIdx + oi) % 2 === 0 ? 0 : Math.PI;
            for (let sy = minY + 24; sy <= maxY - 24 && spots.length < 90; sy += stepY) {
              if (!pointInPolygon(sx, sy, poly)) continue;
              if (buildingIndex.overlapsPoint(sx, sy, 14)) continue;
              if (roadIndex.overlapsRect(sx - 22, sy - 13, 44, 26, 2)) continue;
              spots.push({
                id: `osm_ps_${pw.id}_${spots.length}`,
                x: Math.round(sx),
                y: Math.round(sy),
                angle,
                width: 24,
                length: 48,
                occupied: false,
              });
            }
          }
          colIdx++;
        }
      }
    }

    parkings.push({
      id: `osm_park_${pw.id}`,
      name: pw.tags?.['name:ru'] || pw.tags?.name || undefined,
      surface: pw.tags?.surface || undefined,
      access: pw.tags?.access || undefined,
      x: Math.round(minX),
      y: Math.round(minY),
      width: Math.round(rawW),
      height: Math.round(rawH),
      polygon: poly.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })),
      spots,
    });
    const pkCenter = polygonCentroid(poly);
    pushMinimapMarker({
      id: `osm_pkm_${pw.id}`,
      nameRu: pw.tags?.['name:ru'] || pw.tags?.name || 'Парковка',
      x: pkCenter.x,
      y: pkCenter.y,
      iconKey: 'parking',
      category: 'parking',
      badgeColor: '#60a5fa',
    });
  }

  // Fallback compact parking pads for node["amenity"="parking"] not covered by an existing polygon parking
  for (const pp of parkingPts) {
    if (parkings.length >= maxParkings) break;
    const { x: px, y: py } = pp.pt;
    const alreadyCovered = parkings.some((pk) => {
      if (px < pk.x - 32 || px > pk.x + pk.width + 32 || py < pk.y - 32 || py > pk.y + pk.height + 32) {
        return false;
      }
      return pk.polygon && pk.polygon.length >= 3 ? pointInPolygon(px, py, pk.polygon) : true;
    });
    if (alreadyCovered) continue;
    if (buildingIndex.overlapsPoint(px, py, 28)) continue;
    if (roadIndex.overlapsRect(px - 26, py - 20, 52, 40, 2)) continue;

    const w = 64;
    const h = 48;
    const x0 = Math.round(px - w * 0.5);
    const y0 = Math.round(py - h * 0.5);
    parkings.push({
      id: `osm_park_n_${pp.id}`,
      name: pp.tags['name:ru'] || pp.tags.name || undefined,
      surface: pp.tags.surface || undefined,
      access: pp.tags.access || undefined,
      x: x0,
      y: y0,
      width: w,
      height: h,
      polygon: [
        { x: x0, y: y0 },
        { x: x0 + w, y: y0 },
        { x: x0 + w, y: y0 + h },
        { x: x0, y: y0 + h },
      ],
      spots: [
        { id: `osm_psn_${pp.id}_0`, x: x0 + 18, y: y0 + 24, angle: Math.PI / 2, width: 22, length: 42, occupied: false },
        { id: `osm_psn_${pp.id}_1`, x: x0 + 46, y: y0 + 24, angle: Math.PI / 2, width: 22, length: 42, occupied: false },
      ],
    });
  }

  // 6b. Barriers (guard_rail, wall, retaining_wall, fence -> GuardrailSegment[], skipping road crossings)
  // Ворота: сначала собираем их все, чтобы затем оставить в заборах проёмы
  const isGateType = (v?: string) => v === 'gate' || v === 'swing_gate' || v === 'sliding_gate' || v === 'rolling_gate';
  const gateGaps: GateGap[] = [];
  const clampGateWidth = (px: number) => Math.max(40, Math.min(120, Math.round(px)));
  const addGate = (id: string, x: number, y: number, angle: number, width: number, access?: string) => {
    if (x < 80 || x > worldW - 80 || y < 80 || y > worldH - 80 || !insideArea(x, y)) return;
    if (gateGaps.some((g) => Math.hypot(g.x - x, g.y - y) < (g.width + width) / 2)) return;
    gateGaps.push({ x, y, width });
    if (!cfg.includeProps || props.length >= Math.round(700 * capScale)) return;
    // Ворота поперёк проезжей улицы стоят открытыми, иначе в них врезается трафик
    const road = roadIndex.findNearestSegment(x, y, 120, true);
    const onStreet = Boolean(road && !road.isService && road.dist <= road.halfW);
    props.push({
      id,
      x: Math.round(x),
      y: Math.round(y),
      type: 'cottage_gate',
      angle,
      gateWidth: width,
      isOpen: onStreet || access === 'yes' || undefined,
    });
  };

  const fenceSegs: Array<{ ax: number; ay: number; bx: number; by: number }> = [];
  for (const bw of barrierWays) {
    const gp = (bw.geometry || []).map((g) => project(g.lat, g.lon));
    if (isGateType(bw.tags?.barrier)) {
      if (gp.length < 2) continue;
      const a = gp[0];
      const b = gp[gp.length - 1];
      addGate(`osm_gate_w_${bw.id}`, (a.x + b.x) * 0.5, (a.y + b.y) * 0.5,
        Math.atan2(b.y - a.y, b.x - a.x), clampGateWidth(pointDist(a, b)), bw.tags?.access);
    } else {
      for (let i = 1; i < gp.length; i++) fenceSegs.push({ ax: gp[i - 1].x, ay: gp[i - 1].y, bx: gp[i].x, by: gp[i].y });
    }
  }

  for (const gn of gateNodes) {
    let { x, y } = gn.pt;
    let angle: number | null = null;
    let bestD = GATE_SNAP_PX;
    for (const s of fenceSegs) {
      const dx = s.bx - s.ax;
      const dy = s.by - s.ay;
      const t = Math.max(0, Math.min(1, ((gn.pt.x - s.ax) * dx + (gn.pt.y - s.ay) * dy) / (dx * dx + dy * dy || 1)));
      const d = Math.hypot(gn.pt.x - s.ax - dx * t, gn.pt.y - s.ay - dy * t);
      if (d < bestD) {
        bestD = d;
        x = s.ax + dx * t;
        y = s.ay + dy * t;
        angle = Math.atan2(dy, dx);
      }
    }
    if (angle === null) {
      const nr = roadIndex.findNearestSegment(x, y, 160, true) || roadIndex.findNearestSegment(x, y, 160, false);
      angle = nr ? nr.angle + Math.PI / 2 : 0;
    }
    const taggedWidth = parseFloat(gn.tags.width || gn.tags.maxwidth || '');
    addGate(`osm_gate_${gn.id}`, x, y, angle,
      clampGateWidth(taggedWidth > 0 ? taggedWidth * PX_PER_METER : 60), gn.tags.access);
  }

  // Отбойники вдоль трассы не должны заезжать на асфальт даже одним концом
  const raceways = rawSplits.filter((rs) => rs.spec.hw === 'raceway');
  const onRaceway = (p: Vector2D) =>
    raceways.some((rs) =>
      rs.pts.some((b, i) => {
        if (i === 0) return false;
        const a = rs.pts[i - 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
        return Math.hypot(p.x - a.x - dx * t, p.y - a.y - dy * t) < rs.spec.width / 2;
      })
    );

  const guardrails: GuardrailSegment[] = [];
  const maxBarriers = Math.round(350 * capScale);
  for (const bw of barrierWays) {
    if (guardrails.length >= maxBarriers) break;
    const bt = bw.tags?.barrier || 'fence';
    if (isGateType(bt)) continue;
    const gType: GuardrailSegment['type'] =
      bt === 'guard_rail'
        ? 'w_beam'
        : bt === 'wall' || bt === 'retaining_wall'
          ? 'concrete_jersey'
          : 'cable_barrier';
    // Не выбрасываем точки за границами мира: иначе оставшиеся точки соединяются прямой хордой
    // через всю карту. Линию режем на отрезки, а крайние сегменты обрезаем по границе.
    let pts = (bw.geometry || []).map((g) => project(g.lat, g.lon));
    pts = dedupeConsecutive(simplifyPolyline(pts, 3.0), 8);
    if (pts.length < 2) continue;

    let run: Vector2D[] = [];
    const flushBarrier = () => {
      if (run.length >= 2 && polylineLength(run) >= 24 && guardrails.length < maxBarriers) {
        guardrails.push({
          id: `osm_gr_${bw.id}_${guardrails.length}`,
          x1: Math.round(run[0].x),
          y1: Math.round(run[0].y),
          x2: Math.round(run[run.length - 1].x),
          y2: Math.round(run[run.length - 1].y),
          curvePoints: run.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })),
          width: gType === 'concrete_jersey' ? 6 : 4,
          type: gType,
          hasStartAttenuator: false,
          hasEndAttenuator: false,
          startAttenuatorCompression: 0,
          endAttenuatorCompression: 0,
          deformations: [],
          isSideBarrier: gType === 'w_beam',
        });
      }
      run = [];
    };
    for (const piece of cutGateGaps(pts, gateGaps)) {
      for (let i = 1; i < piece.length; i++) {
        const clipped = clipSegmentToRect(piece[i - 1], piece[i], 80, 80, worldW - 80, worldH - 80);
        if (!clipped) {
          flushBarrier();
          continue;
        }
        const [a, b] = clipped;
        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5;
        // Свободная форма области: отрезок целиком должен лежать внутри контура.
        if (!insideArea(a.x, a.y) || !insideArea(b.x, b.y) || !insideArea(mx, my)) {
          flushBarrier();
          continue;
        }
        const hitsRoad =
          roadIndex.findSegmentIntersections(a, b, true).length > 0 ||
          overlapsRoad(mx - 4, my - 4, 8, 8, 2) ||
          onRaceway(a) ||
          onRaceway(b);
        const hitsBld = buildingIndex.overlapsPoint(mx, my, 4);
        if (hitsRoad || hitsBld) {
          flushBarrier();
        } else {
          // Обрезка могла сдвинуть начало сегмента: если он не продолжает текущую цепочку, начинаем новую.
          const last = run.length > 0 ? run[run.length - 1] : null;
          if (last && pointDist(last, a) > 1.5) flushBarrier();
          if (run.length === 0) run.push(a);
          run.push(b);
        }
      }
      flushBarrier();
    }
  }

  // 7. Trees & Street Props (from OSM + tasteful spacing along main roads & parks)
  const trees: Tree[] = [];
  if (cfg.includeProps) {
    const treeColors = ['#2d5a27', '#35682d', '#3f7332', '#264d21', '#4a7c38'];
    for (const tp of rawTreePts) {
      if (trees.length >= Math.round(900 * capScale)) break;
      if (overlapsRoad(tp.x - 10, tp.y - 10, 20, 20, 4)) continue;
      if (buildingIndex.overlapsPoint(tp.x, tp.y, 12)) continue;
      trees.push({
        id: `osm_tree_${trees.length}`,
        x: Math.round(tp.x),
        y: Math.round(tp.y),
        radius: 18 + Math.round(rand() * 14),
        color: treeColors[Math.floor(rand() * treeColors.length)],
        shadowOffset: 8,
        type: rand() < 0.25 ? 'pine' : rand() < 0.45 ? 'birch' : 'deciduous',
      });
    }

    // Mapped tree rows (alleys, boulevards): evenly spaced trees along the line
    for (const tr of treeRowWays) {
      if (trees.length >= Math.round(1200 * capScale)) break;
      const rowPts = (tr.geometry || []).map((g) => project(g.lat, g.lon));
      for (let i = 1; i < rowPts.length && trees.length < Math.round(1200 * capScale); i++) {
        const a = rowPts[i - 1];
        const b = rowPts[i];
        const segLen = pointDist(a, b);
        const n = Math.max(1, Math.floor(segLen / 65));
        for (let k = 0; k <= n && trees.length < Math.round(1200 * capScale); k++) {
          const tt = n === 0 ? 0 : k / n;
          const tx = a.x + (b.x - a.x) * tt;
          const ty = a.y + (b.y - a.y) * tt;
          if (tx < 100 || tx > worldW - 100 || ty < 100 || ty > worldH - 100) continue;
          if (overlapsRoad(tx - 10, ty - 10, 20, 20, 4)) continue;
          if (buildingIndex.overlapsPoint(tx, ty, 12)) continue;
          trees.push({
            id: `osm_row_tree_${trees.length}`,
            x: Math.round(tx),
            y: Math.round(ty),
            radius: 18 + Math.round(rand() * 10),
            color: treeColors[Math.floor(rand() * treeColors.length)],
            shadowOffset: 8,
            type: 'deciduous',
          });
        }
      }
    }

    // Scatter trees in OSM parks/meadows/forests where none were individually mapped
    for (const gw of greenWays) {
      if (trees.length >= Math.round(900 * capScale)) break;
      const poly = (gw.geometry || []).map((g) => project(g.lat, g.lon));
      if (poly.length < 3) continue;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of poly) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      const area = (maxX - minX) * (maxY - minY);
      const count = Math.min(28, Math.max(3, Math.floor(area / 28000)));
      for (let i = 0; i < count && trees.length < Math.round(900 * capScale); i++) {
        const tx = minX + rand() * (maxX - minX);
        const ty = minY + rand() * (maxY - minY);
        if (!pointInPolygon(tx, ty, poly)) continue;
        if (!insideArea(tx, ty)) continue;
        if (overlapsRoad(tx - 16, ty - 16, 32, 32, 8)) continue;
        if (buildingIndex.overlapsPoint(tx, ty, 20)) continue;
        trees.push({
          id: `osm_gtree_${trees.length}`,
          x: Math.round(tx),
          y: Math.round(ty),
          radius: 20 + Math.round(rand() * 16),
          color: treeColors[Math.floor(rand() * treeColors.length)],
          shadowOffset: 9,
          type: gw.tags?.landuse === 'forest' || gw.tags?.natural === 'wood' ? 'pine' : rand() < 0.3 ? 'birch' : 'deciduous',
        });
      }
    }

    // Real OSM street props oriented accurately toward/along nearest road
    for (const rp of rawProps) {
      if (props.length >= Math.round(700 * capScale)) break;
      const t = rp.tags;
      let type: StreetProp['type'] | null = null;
      if (t.highway === 'street_lamp') type = 'street_lamp';
      else if (t.highway === 'bus_stop') type = 'bus_stop';
      else if (t.amenity === 'bench') type = 'bench';
      else if (t.amenity === 'waste_basket') type = 'trash_can';
      else if (t.amenity === 'post_box') type = 'mailbox';
      else if (t.amenity === 'recycling') type = 'dumpster';
      else if (t.amenity === 'atm' || t.amenity === 'vending_machine') type = 'kiosk';
      else if (t.amenity === 'drinking_water') type = 'hydrant';
      else if (t.amenity === 'toilets') type = 'kiosk';
      else if (t.emergency === 'fire_hydrant') type = 'hydrant';
      else if (t.barrier === 'bollard') type = 'bollard';
      if (!type) continue;

      let px = rp.pt.x;
      let py = rp.pt.y;
      let angle = 0;
      const nearestRoad = roadIndex.findNearestSegment(px, py, 160, true) || roadIndex.findNearestSegment(px, py, 160, false);
      if (nearestRoad) {
        let toRoadX = nearestRoad.x - px;
        let toRoadY = nearestRoad.y - py;
        const dToCenter = Math.hypot(toRoadX, toRoadY);
        if (dToCenter < 1e-3) {
          toRoadX = -Math.sin(nearestRoad.angle);
          toRoadY = Math.cos(nearestRoad.angle);
        } else {
          toRoadX /= dToCenter;
          toRoadY /= dToCenter;
        }
        const toRoadAngle = Math.atan2(toRoadY, toRoadX);
        if (type === 'street_lamp') {
          // Lamp arm extends along local +X toward the road centerline
          angle = toRoadAngle;
        } else if (type === 'bus_stop') {
          // Shelter yellow tactile boarding edge sits at local +Y facing the road
          angle = toRoadAngle - Math.PI * 0.5;
        } else if (type === 'bench' || type === 'mailbox' || type === 'hydrant') {
          // Align bench slats / mailbox front parallel to the curb facing the road
          angle = toRoadAngle - Math.PI * 0.5;
        } else {
          angle = toRoadAngle;
        }

        // Push mapped curb props outward if they land inside the road asphalt edge
        const minCurbDist = nearestRoad.halfW + (type === 'bus_stop' ? 14 : type === 'kiosk' || type === 'dumpster' ? 12 : 8);
        if (dToCenter < minCurbDist) {
          px = nearestRoad.x - toRoadX * (minCurbDist + 2);
          py = nearestRoad.y - toRoadY * (minCurbDist + 2);
        }
      } else {
        angle = 0;
      }

      const propPad = type === 'kiosk' || type === 'dumpster' || type === 'bus_stop' ? 6 : 3;
      if (overlapsRoad(px - propPad, py - propPad, propPad * 2, propPad * 2, 2)) continue;
      if (buildingIndex.overlapsPoint(px, py, 4)) continue;
      props.push({
        id: `osm_prop_${props.length}`,
        x: Math.round(px),
        y: Math.round(py),
        type,
        angle,
      });
    }

  }

  // 7b. Auto-generated streetlamps along ALL paved roads with proper inward arm angle (runs regardless of extra props toggle)
  const lampLimit = Math.round(650 * capScale);
  let addedLamps = 0;
  const lampCell = 95;
  const lampGrid = new Map<string, Vector2D[]>();
  const interCell = 220;
  const interGrid = new Map<string, Intersection[]>();
  for (const it of intersections) {
    const ik = `${Math.floor(it.x / interCell)}_${Math.floor(it.y / interCell)}`;
    let arr = interGrid.get(ik);
    if (!arr) { arr = []; interGrid.set(ik, arr); }
    arr.push(it);
  }
  const canPlaceLamp = (lx: number, ly: number): boolean => {
    const cx = Math.floor(lx / lampCell);
    const cy = Math.floor(ly / lampCell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const list = lampGrid.get(`${cx + dx}_${cy + dy}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          if (Math.hypot(list[i].x - lx, list[i].y - ly) < 88) return false;
        }
      }
    }
    const ix = Math.floor(lx / interCell);
    const iy = Math.floor(ly / interCell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const list = interGrid.get(`${ix + dx}_${iy + dy}`);
        if (!list) continue;
        for (let i = 0; i < list.length; i++) {
          const it = list[i];
          if (Math.hypot(it.x - lx, it.y - ly) < it.width * 0.58 + 26) return false;
        }
      }
    }
    if (buildingIndex.overlapsPoint(lx, ly, 8)) return false;
    if (overlapsRoad(lx - 4, ly - 4, 8, 8, 5)) return false;
    return true;
  };
  const registerLamp = (lx: number, ly: number) => {
    const k = `${Math.floor(lx / lampCell)}_${Math.floor(ly / lampCell)}`;
    let arr = lampGrid.get(k);
    if (!arr) { arr = []; lampGrid.set(k, arr); }
    arr.push({ x: lx, y: ly });
  };
  for (const p of props) {
    if (p.type === 'street_lamp' || p.type === 'lamp_highway' || p.type === 'lamp_concrete') {
      registerLamp(p.x, p.y);
    }
  }

  for (const rs of rawSplits) {
    if (addedLamps >= lampLimit) break;
    if (rs.spec.isDirt || rs.spec.isTinyAlley || rs.spec.hw === 'raceway') continue;
    const len = polylineLength(rs.pts);
    const minLen = rs.spec.priorityRank >= 1 ? 95 : 120;
    if (len < minLen) continue;
    const step = rs.spec.priorityRank >= 3 ? 180 : rs.spec.priorityRank >= 1 ? 220 : 260;
    const off = rs.spec.width * 0.5 + 16;
    const lampType: StreetProp['type'] =
      rs.spec.priorityRank >= 3 ? 'lamp_highway' : rs.spec.priorityRank >= 1 ? 'street_lamp' : 'lamp_concrete';
    let accum = step * 0.45;
    let placedOnRoad = 0;
    for (let i = 1; i < rs.pts.length && addedLamps < lampLimit; i++) {
      const a = rs.pts[i - 1];
      const b = rs.pts[i];
      const segLen = pointDist(a, b);
      if (segLen < 1) continue;
      while (accum <= segLen && addedLamps < lampLimit) {
        const t = accum / segLen;
        const dx = (b.x - a.x) / segLen;
        const dy = (b.y - a.y) / segLen;
        const sides: (1 | -1)[] = rs.spec.priorityRank >= 4 && rs.spec.lanes >= 4 ? [1, -1] : [placedOnRoad % 2 === 0 ? 1 : -1];
        for (const side of sides) {
          if (addedLamps >= lampLimit) break;
          // side=+1 places lamp at right curb (-dy, dx); inward arm points back to road (+dy, -dx) -> atan2(-dx, dy)
          // side=-1 places lamp at left curb (+dy, -dx); inward arm points back to road (-dy, +dx) -> atan2(dx, -dy)
          const lx = a.x + (b.x - a.x) * t - dy * off * side;
          const ly = a.y + (b.y - a.y) * t + dx * off * side;
          if (!canPlaceLamp(lx, ly)) continue;
          const armAngle = side === 1 ? Math.atan2(-dx, dy) : Math.atan2(dx, -dy);
          props.push({
            id: `osm_lamp_${addedLamps}`,
            x: Math.round(lx),
            y: Math.round(ly),
            type: lampType,
            angle: armAngle,
            armType: rs.spec.priorityRank >= 4 && rs.spec.lanes >= 4 ? 'single' : undefined,
          });
          registerLamp(lx, ly);
          addedLamps++;
          placedOnRoad++;
        }
        accum += step;
      }
      accum -= segLen;
    }
  }

  // 7c. Transfer surface OSM railways directly into native RailwayTrackSegment[]
  const railwayTracks: RailwayTrackSegment[] = [];
  for (const rw of railwayWays) {
    if (railwayTracks.length >= Math.round(250 * capScale)) break;
    const rt = rw.tags?.railway || 'rail';
    let pts = (rw.geometry || []).map((g) => project(g.lat, g.lon));
    pts = clipPolylineToWorld(pts, 60, worldW, worldH);
    pts = dedupeConsecutive(simplifyPolyline(pts, 2.5), 4);
    if (pts.length < 2 || polylineLength(pts) < 28) continue;
    const isLight = rt === 'tram' || rt === 'narrow_gauge';
    const trackType: RailwayTrackSegment['trackType'] =
      rt === 'siding' || rt === 'spur' || rt === 'yard' ? 'siding' : 'mainline';
    const railName = rw.tags?.['name:ru'] || rw.tags?.name || (isLight ? 'Трамвайные пути' : 'Ж/Д путь');
    const gaugeMmRaw = parseFloat(rw.tags?.gauge || '');
    const gaugeMm = Number.isFinite(gaugeMmRaw) && gaugeMmRaw > 0 ? Math.round(gaugeMmRaw) : undefined;
    const railMaxSpeedRaw = parseOsmMaxspeed(rw.tags?.maxspeed || '');
    railwayTracks.push({
      id: `osm_rail_${rw.id}`,
      name: railName,
      x1: pts[0].x,
      y1: pts[0].y,
      x2: pts[pts.length - 1].x,
      y2: pts[pts.length - 1].y,
      curvePoints: pts,
      trackType,
      gauge: isLight ? 14 : 16,
      ballastWidth: isLight ? 24 : 38,
      sleepersType: 'concrete',
      isElectrified: rw.tags?.electrified === 'contact_line' || rw.tags?.electrified === 'yes' || isLight,
      isTram: rt === 'tram',
      service: rw.tags?.service || undefined,
      usage: rw.tags?.usage || undefined,
      gaugeMm,
      maxSpeed: railMaxSpeedRaw > 0 ? railMaxSpeedRaw : undefined,
    });
    if (rw.tags?.name) {
      const mid = pts[Math.floor(pts.length / 2)];
      pushLabel({ kind: 'rail', text: rw.tags.name, x: Math.round(mid.x), y: Math.round(mid.y), minZoom: 0.6, size: 9 });
    }
  }

  // 7d. Railway platforms
  const railwayPlatforms: RailwayPlatform[] = [];
  for (let i = 0; i < platformWays.length && railwayPlatforms.length < 120; i++) {
    const pw = platformWays[i];
    const pts = (pw.geometry || []).map((g) => project(g.lat, g.lon));
    if (pts.length < 2) continue;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of pts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const w = Math.max(24, maxX - minX);
    const h = Math.max(18, maxY - minY);
    if (w < 30 && h < 30) continue;
    if (w > 1200 || h > 1200) continue;
    const platName = pw.tags?.['name:ru'] || pw.tags?.name || `Платформа ${railwayPlatforms.length + 1}`;
    railwayPlatforms.push({
      id: `osm_plat_${pw.id}`,
      name: platName,
      x: Math.round(minX),
      y: Math.round(minY),
      width: Math.round(w),
      height: Math.round(h),
      platformNumber: railwayPlatforms.length + 1,
      trackSide: 'island',
    });
    if (pw.tags?.['name:ru'] || pw.tags?.name) {
      const isBusPlat = pw.tags?.highway === 'platform' || pw.tags?.bus === 'yes';
      pushMinimapMarker({
        id: `osm_plat_m_${pw.id}`,
        nameRu: platName,
        nameEn: pw.tags?.['name:en'] || pw.tags?.name,
        x: Math.round((minX + maxX) * 0.5),
        y: Math.round((minY + maxY) * 0.5),
        iconKey: isBusPlat ? 'bus' : 'train',
        category: 'transport',
        badgeColor: '#0ea5e9',
        description: isBusPlat ? 'Остановочная платформа' : 'Железнодорожная платформа',
      });
    }
  }

  // 7e. Coherent Electrical Grid: Power lines, aligned towers/poles, intermediate support synthesis, substation yards, transformers & generators
  const parsePowerVoltageKv = (raw?: string): number | undefined => {
    if (!raw) return undefined;
    const tok = String(raw).split(/[;,\s/]+/)[0]?.replace(/[^\d.]/g, '');
    if (!tok) return undefined;
    const val = parseFloat(tok);
    if (!Number.isFinite(val) || val <= 0) return undefined;
    return val >= 100 ? Math.round((val / 1000) * 100) / 100 : val;
  };
  const parsePowerCount = (raw?: string): number | undefined => {
    if (!raw) return undefined;
    const val = parseInt(String(raw).split(/[;,\s]+/)[0], 10);
    if (!Number.isFinite(val) || val <= 0) return undefined;
    return Math.min(12, val);
  };

  interface PowerSupport {
    id: string;
    x: number;
    y: number;
    rawPower: string;
    material?: string;
    voltageKv?: number;
    isHv: boolean;
    dirX: number;
    dirY: number;
    dirWeight: number;
    isMapped: boolean;
  }

  const supports: PowerSupport[] = [];
  const supportGridCell = 48;
  const supportGrid = new Map<string, PowerSupport[]>();
  const registerSupport = (sup: PowerSupport) => {
    supports.push(sup);
    const gx = Math.floor(sup.x / supportGridCell);
    const gy = Math.floor(sup.y / supportGridCell);
    const key = `${gx}_${gy}`;
    let arr = supportGrid.get(key);
    if (!arr) { arr = []; supportGrid.set(key, arr); }
    arr.push(sup);
  };
  const findNearestSupport = (x: number, y: number, maxDist: number): PowerSupport | null => {
    const gx = Math.floor(x / supportGridCell);
    const gy = Math.floor(y / supportGridCell);
    const radCells = Math.max(1, Math.ceil(maxDist / supportGridCell));
    let best: PowerSupport | null = null;
    let bestD = maxDist;
    for (let dx = -radCells; dx <= radCells; dx++) {
      for (let dy = -radCells; dy <= radCells; dy++) {
        const arr = supportGrid.get(`${gx + dx}_${gy + dy}`);
        if (!arr) continue;
        for (const s of arr) {
          const d = Math.hypot(s.x - x, s.y - y);
          if (d < bestD) {
            bestD = d;
            best = s;
          }
        }
      }
    }
    return best;
  };
  const addDirectionToSupport = (sup: PowerSupport, dx: number, dy: number) => {
    const len = Math.hypot(dx, dy);
    if (len < 1e-4) return;
    let ux = dx / len;
    let uy = dy / len;
    if (sup.dirWeight > 0 && ux * sup.dirX + uy * sup.dirY < 0) {
      ux = -ux;
      uy = -uy;
    }
    sup.dirX += ux;
    sup.dirY += uy;
    sup.dirWeight++;
  };

  for (const pn of powerNodes) {
    const pTag = pn.tags.power || '';
    if (pTag !== 'tower' && pTag !== 'pole' && pTag !== 'portal') continue;
    const dup = findNearestSupport(pn.pt.x, pn.pt.y, 14);
    if (dup) {
      if (pTag === 'tower' && dup.rawPower === 'pole') {
        dup.rawPower = 'tower';
        dup.isHv = true;
      }
      continue;
    }
    const vKv = parsePowerVoltageKv(pn.tags.voltage);
    const isHv = pTag === 'tower' || pTag === 'portal' || (vKv !== undefined && vKv >= 25);
    registerSupport({
      id: `osm_psup_${pn.id}`,
      x: pn.pt.x,
      y: pn.pt.y,
      rawPower: pTag,
      material: pn.tags.material,
      voltageKv: vKv,
      isHv,
      dirX: 0,
      dirY: 0,
      dirWeight: 0,
      isMapped: true,
    });
  }

  const powerLines: PowerLine[] = [];
  const maxPowerLines = Math.round(320 * capScale);
  const maxPowerSupports = Math.round(700 * capScale);

  const canPlaceSynthSupport = (sx: number, sy: number): boolean => {
    if (supports.length >= maxPowerSupports) return false;
    if (sx < 80 || sx > worldW - 80 || sy < 80 || sy > worldH - 80) return false;
    if (!insideArea(sx, sy)) return false;
    if (overlapsRoad(sx - 8, sy - 8, 16, 16, 4)) return false;
    if (buildingIndex.overlapsPoint(sx, sy, 10)) return false;
    if (findNearestSupport(sx, sy, 68)) return false;
    return true;
  };

  for (const pw of powerLineWays) {
    if (powerLines.length >= maxPowerLines) break;
    const tags = pw.tags || {};
    let pts = (pw.geometry || []).map((g) => project(g.lat, g.lon));
    pts = clipPolylineToWorld(pts, 40, worldW, worldH);
    pts = dedupeConsecutive(pts, 10);
    if (pts.length < 2 || polylineLength(pts) < 24) continue;

    const voltageKv = parsePowerVoltageKv(tags.voltage);
    const kind: PowerLine['kind'] =
      tags.power === 'minor_line' || (voltageKv !== undefined && voltageKv < 25)
        ? 'minor_line'
        : 'transmission';
    const cables = parsePowerCount(tags.cables);
    const circuits = parsePowerCount(tags.circuits);

    // 1. Snap existing line vertices onto mapped towers/poles so spans meet crossarms cleanly
    const snappedSupports: (PowerSupport | null)[] = pts.map((pt) => {
      const sup = findNearestSupport(pt.x, pt.y, kind === 'transmission' ? 42 : 28);
      if (sup) {
        pt.x = sup.x;
        pt.y = sup.y;
        if (voltageKv !== undefined && sup.voltageKv === undefined) sup.voltageKv = voltageKv;
        if (kind === 'transmission') sup.isHv = true;
      }
      return sup;
    });

    // 2. Compute smooth wire direction & synthesize missing supports on bends or long bare spans
    const targetSpan = kind === 'transmission' ? 540 : 230;
    const maxBareSpan = kind === 'transmission' ? 660 : 290;

    for (let i = 0; i < pts.length; i++) {
      const prev = i > 0 ? pts[i - 1] : null;
      const cur = pts[i];
      const next = i < pts.length - 1 ? pts[i + 1] : null;
      let tx = 0;
      let ty = 0;
      if (prev) {
        const d = pointDist(prev, cur);
        if (d > 1) { tx += (cur.x - prev.x) / d; ty += (cur.y - prev.y) / d; }
      }
      if (next) {
        const d = pointDist(cur, next);
        if (d > 1) { tx += (next.x - cur.x) / d; ty += (next.y - cur.y) / d; }
      }
      let sup = snappedSupports[i];
      if (!sup && canPlaceSynthSupport(cur.x, cur.y)) {
        const isCornerOrEnd = !prev || !next;
        const turnDot =
          prev && next
            ? ((cur.x - prev.x) / Math.max(1, pointDist(prev, cur))) *
                ((next.x - cur.x) / Math.max(1, pointDist(cur, next))) +
              ((cur.y - prev.y) / Math.max(1, pointDist(prev, cur))) *
                ((next.y - cur.y) / Math.max(1, pointDist(cur, next)))
            : 0;
        if (isCornerOrEnd || turnDot < 0.96) {
          sup = {
            id: `osm_psyn_${pw.id}_${i}`,
            x: cur.x,
            y: cur.y,
            rawPower: kind === 'transmission' ? 'tower' : 'pole',
            voltageKv,
            isHv: kind === 'transmission',
            dirX: 0,
            dirY: 0,
            dirWeight: 0,
            isMapped: false,
          };
          registerSupport(sup);
          snappedSupports[i] = sup;
        }
      }
      if (sup) {
        addDirectionToSupport(sup, tx, ty);
      }

      if (next) {
        const segLen = pointDist(cur, next);
        if (segLen > maxBareSpan) {
          const count = Math.min(8, Math.max(1, Math.floor(segLen / targetSpan)));
          const sdx = (next.x - cur.x) / segLen;
          const sdy = (next.y - cur.y) / segLen;
          for (let k = 1; k <= count; k++) {
            const frac = k / (count + 1);
            const sx = cur.x + (next.x - cur.x) * frac;
            const sy = cur.y + (next.y - cur.y) * frac;
            if (!canPlaceSynthSupport(sx, sy)) continue;
            const midSup: PowerSupport = {
              id: `osm_psyn_${pw.id}_${i}_${k}`,
              x: sx,
              y: sy,
              rawPower: kind === 'transmission' ? 'tower' : 'pole',
              voltageKv,
              isHv: kind === 'transmission',
              dirX: sdx,
              dirY: sdy,
              dirWeight: 1,
              isMapped: false,
            };
            registerSupport(midSup);
          }
        }
      }
    }

    powerLines.push({
      id: `osm_pwl_${pw.id}`,
      points: pts.map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 })),
      kind,
      voltageKv,
      cables,
      circuits,
      name: tags['name:ru'] || tags.name,
    });
  }

  // Place final tower/pole props with coherent wire angles
  for (const sup of supports) {
    if (props.length >= Math.round(1450 * capScale)) break;
    if (buildingIndex.overlapsPoint(sup.x, sup.y, sup.isMapped ? 5 : 8)) continue;
    if (overlapsRoad(sup.x - 4, sup.y - 4, 8, 8, 3)) continue;

    let angle = 0;
    if (sup.dirWeight > 0 && Math.hypot(sup.dirX, sup.dirY) > 1e-4) {
      angle = Math.atan2(sup.dirY, sup.dirX);
    } else {
      const nr = roadIndex.findNearestSegment(sup.x, sup.y, 150, false);
      if (nr) angle = nr.angle;
    }

    let propType: StreetProp['type'];
    if (sup.rawPower === 'tower' || sup.rawPower === 'portal' || sup.isHv) {
      propType = 'power_pylon_hv';
    } else if (sup.material === 'wood') {
      propType = 'power_pole';
    } else {
      propType = 'power_pole_concrete';
    }

    props.push({
      id: sup.id,
      x: Math.round(sup.x),
      y: Math.round(sup.y),
      type: propType,
      angle,
      voltageKv: sup.voltageKv,
      hasWarningSign: true,
    });
  }

  // Substation yards: perimeter fencing & electrical transformers / solar panel farms
  const isInsidePowerArea = (px: number, py: number): boolean =>
    powerAreaPolys.some(
      (pa) =>
        px >= pa.minX &&
        px <= pa.maxX &&
        py >= pa.minY &&
        py <= pa.maxY &&
        pointInPolygon(px, py, pa.poly)
    );

  for (const pa of powerAreaPolys) {
    if (pa.kind === 'substation') {
      // Perimeter fence with entrance gap facing nearest road
      if (guardrails.length < Math.round(360 * capScale) && pa.poly.length >= 3) {
        const nr = roadIndex.findNearestSegment(pa.cx, pa.cy, 260, false);
        const roadDirX = nr ? nr.x - pa.cx : 0;
        const roadDirY = nr ? nr.y - pa.cy : 1;
        const roadDirLen = Math.hypot(roadDirX, roadDirY) || 1;
        const rux = roadDirX / roadDirLen;
        const ruy = roadDirY / roadDirLen;

        let fenceRun: Vector2D[] = [];
        const flushSubFence = () => {
          if (fenceRun.length >= 2 && polylineLength(fenceRun) >= 24 && guardrails.length < Math.round(360 * capScale)) {
            guardrails.push({
              id: `osm_subf_${pa.id}_${guardrails.length}`,
              x1: Math.round(fenceRun[0].x),
              y1: Math.round(fenceRun[0].y),
              x2: Math.round(fenceRun[fenceRun.length - 1].x),
              y2: Math.round(fenceRun[fenceRun.length - 1].y),
              curvePoints: fenceRun.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })),
              width: 4,
              type: 'cable_barrier',
              hasStartAttenuator: false,
              hasEndAttenuator: false,
              startAttenuatorCompression: 0,
              endAttenuatorCompression: 0,
              deformations: [],
              isSideBarrier: false,
            });
          }
          fenceRun = [];
        };

        for (let vi = 0; vi < pa.poly.length; vi++) {
          const a = pa.poly[vi];
          const b = pa.poly[(vi + 1) % pa.poly.length];
          const mx = (a.x + b.x) * 0.5;
          const my = (a.y + b.y) * 0.5;
          const md = Math.hypot(mx - pa.cx, my - pa.cy) || 1;
          const facingRoad = ((mx - pa.cx) / md) * rux + ((my - pa.cy) / md) * ruy;
          const hitsRoad =
            roadIndex.findSegmentIntersections(a, b, true).length > 0 ||
            overlapsRoad(mx - 4, my - 4, 8, 8, 2);
          const hitsBld = buildingIndex.overlapsPoint(mx, my, 4);
          // Leave small entrance on the side facing nearest road when it matches the gate edge
          const isGateEdge = facingRoad > 0.72 && pointDist(a, b) < 120;
          if (hitsRoad || hitsBld || isGateEdge) {
            flushSubFence();
          } else {
            if (fenceRun.length === 0) fenceRun.push(a);
            fenceRun.push(b);
          }
        }
        flushSubFence();
      }

      // Equipment bays: neat rows of transformers inside fenced yard
      const areaW = pa.maxX - pa.minX;
      const areaH = pa.maxY - pa.minY;
      if (areaW >= 32 && areaH >= 32) {
        const horiz = areaW >= areaH;
        const step = 46;
        let placed = 0;
        for (let gx = pa.minX + 24; gx <= pa.maxX - 24 && placed < 8; gx += step) {
          for (let gy = pa.minY + 24; gy <= pa.maxY - 24 && placed < 8; gy += step) {
            if (!pointInPolygon(gx, gy, pa.poly)) continue;
            if (buildingIndex.overlapsPoint(gx, gy, 14)) continue;
            if (overlapsRoad(gx - 12, gy - 12, 24, 24, 4)) continue;
            props.push({
              id: `osm_subeq_${pa.id}_${placed}`,
              x: Math.round(gx),
              y: Math.round(gy),
              type: 'transformer_kiosk',
              angle: horiz ? 0 : Math.PI * 0.5,
              voltageKv: pa.voltageKv,
              hasWarningSign: true,
            });
            placed++;
          }
        }
      }
    } else if (pa.kind === 'solar_farm') {
      let placed = 0;
      for (let gx = pa.minX + 20; gx <= pa.maxX - 20 && placed < 48; gx += 30) {
        for (let gy = pa.minY + 18; gy <= pa.maxY - 18 && placed < 48; gy += 28) {
          if (!pointInPolygon(gx, gy, pa.poly)) continue;
          if (buildingIndex.overlapsPoint(gx, gy, 10)) continue;
          if (overlapsRoad(gx - 10, gy - 10, 20, 20, 4)) continue;
          props.push({
            id: `osm_solar_${pa.id}_${placed}`,
            x: Math.round(gx),
            y: Math.round(gy),
            type: 'solar_panel_array',
            angle: 0,
          });
          placed++;
        }
      }
    }
  }

  // Standalone transformer / substation / wind & solar generator nodes
  const genGrid = new Map<string, Vector2D[]>();
  const hasNearbyGen = (gx: number, gy: number, minD: number): boolean => {
    const cx = Math.floor(gx / 60);
    const cy = Math.floor(gy / 60);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const arr = genGrid.get(`${cx + dx}_${cy + dy}`);
        if (!arr) continue;
        if (arr.some((p) => Math.hypot(p.x - gx, p.y - gy) < minD)) return true;
      }
    }
    return false;
  };
  const registerGen = (gx: number, gy: number) => {
    const k = `${Math.floor(gx / 60)}_${Math.floor(gy / 60)}`;
    let arr = genGrid.get(k);
    if (!arr) { arr = []; genGrid.set(k, arr); }
    arr.push({ x: gx, y: gy });
  };

  for (const pn of powerNodes) {
    if (props.length >= Math.round(1550 * capScale)) break;
    const pTag = pn.tags.power || '';
    if (pTag !== 'transformer' && pTag !== 'substation' && pTag !== 'generator') continue;
    const px = pn.pt.x;
    const py = pn.pt.y;
    if (buildingIndex.overlapsPoint(px, py, 8)) continue;
    if (overlapsRoad(px - 10, py - 10, 20, 20, 3)) continue;

    if (pTag === 'transformer' || pTag === 'substation') {
      if (isInsidePowerArea(px, py)) continue;
      if (hasNearbyGen(px, py, 22)) continue;
      const nr = roadIndex.findNearestSegment(px, py, 160, false);
      const angle = nr ? nr.angle : 0;
      props.push({
        id: `osm_ktp_${pn.id}`,
        x: Math.round(px),
        y: Math.round(py),
        type: 'transformer_kiosk',
        angle,
        voltageKv: parsePowerVoltageKv(pn.tags.voltage),
        hasWarningSign: true,
      });
      registerGen(px, py);
    } else if (pTag === 'generator') {
      const gSrc = pn.tags['generator:source'] || '';
      if (gSrc === 'wind') {
        if (hasNearbyGen(px, py, 48)) continue;
        props.push({
          id: `osm_wind_${pn.id}`,
          x: Math.round(px),
          y: Math.round(py),
          type: 'wind_turbine',
          angle: -Math.PI * 0.25,
        });
        registerGen(px, py);
      } else if (gSrc === 'solar' && !isInsidePowerArea(px, py)) {
        if (hasNearbyGen(px, py, 22)) continue;
        props.push({
          id: `osm_soln_${pn.id}`,
          x: Math.round(px),
          y: Math.round(py),
          type: 'solar_panel_array',
          angle: 0,
        });
        registerGen(px, py);
      }
    }
  }

  // 7f. Coherent Water Pipelines & Hydraulic Infrastructure (Overground/Overhead bridges, underground manholes, valves, water towers & standpipes)
  const waterPipelines: WaterPipeline[] = [];
  const maxWaterPipes = Math.round(280 * capScale);
  const waterPropCap = Math.round(2150 * capScale);

  const classifyPipeSubstance = (tags: Record<string, string>): WaterPipeline['substance'] | null => {
    const raw = (tags.substance || tags.content || tags.utility || '').toLowerCase();
    if (raw && NON_WATER_PIPE_SUB.has(raw)) return null;
    if (raw === 'hot_water' || raw === 'heating' || raw === 'district_heating') return 'hot_water';
    if (raw === 'steam') return 'steam';
    if (raw === 'sewage' || raw === 'wastewater' || raw === 'drainage' || raw === 'rainwater') {
      return raw === 'rainwater' ? 'water' : 'sewage';
    }
    if (raw === 'coolant') return 'coolant';
    return 'water';
  };

  const parsePipeDiameterPx = (raw?: string): number | undefined => {
    if (!raw) return undefined;
    const tok = String(raw).split(/[;,\s]+/)[0]?.replace(/[^\d.]/g, '');
    if (!tok) return undefined;
    const val = parseFloat(tok);
    if (!Number.isFinite(val) || val <= 0) return undefined;
    const meters = val >= 25 ? val / 1000 : val;
    return Math.round(Math.max(3.2, Math.min(9.5, meters * PX_PER_METER * 0.65)) * 10) / 10;
  };

  const placedPipePropsGrid = new Map<string, Vector2D[]>();
  const hasNearWaterProp = (x: number, y: number, minD: number): boolean => {
    const cell = 56;
    const cx = Math.floor(x / cell);
    const cy = Math.floor(y / cell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const arr = placedPipePropsGrid.get(`${cx + dx}_${cy + dy}`);
        if (!arr) continue;
        if (arr.some((p) => Math.hypot(p.x - x, p.y - y) < minD)) return true;
      }
    }
    return false;
  };
  const regWaterProp = (x: number, y: number) => {
    const cell = 56;
    const k = `${Math.floor(x / cell)}_${Math.floor(y / cell)}`;
    let arr = placedPipePropsGrid.get(k);
    if (!arr) { arr = []; placedPipePropsGrid.set(k, arr); }
    arr.push({ x, y });
  };
  for (const p of props) {
    if (p.type === 'manhole' || p.type === 'drain_grate' || p.type === 'hydrant') {
      regWaterProp(p.x, p.y);
    }
  }

  const pushPipeSupport = (id: string, x: number, y: number, angle: number, sub: WaterPipeline['substance'], isOverheadPortal: boolean) => {
    if (props.length >= waterPropCap) return;
    if (!insideArea(x, y)) return;
    if (buildingIndex.overlapsPoint(x, y, 6)) return;
    if (overlapsRoad(x - 4, y - 4, 8, 8, 3)) return;
    if (hasNearWaterProp(x, y, isOverheadPortal ? 18 : 34)) return;
    props.push({
      id,
      x: Math.round(x),
      y: Math.round(y),
      type: 'pipeline_support',
      angle,
      pipelineSubstance: sub,
      variant: isOverheadPortal ? 1 : 0,
    });
    regWaterProp(x, y);
  };

  for (const wpw of waterPipelineWays) {
    if (waterPipelines.length >= maxWaterPipes) break;
    const tags = wpw.tags || {};
    const substance = classifyPipeSubstance(tags);
    if (!substance) continue;

    let pts = (wpw.geometry || []).map((g) => project(g.lat, g.lon));
    pts = clipPolylineToWorld(pts, 40, worldW, worldH);
    pts = dedupeConsecutive(simplifyPolyline(pts, 2.5), 10);
    if (pts.length < 2 || polylineLength(pts) < 18) continue;

    const layerNum = parseFloat(tags.layer || '0');
    const loc = (tags.location || '').toLowerCase();
    const rawKind: WaterPipeline['kind'] =
      loc === 'underground' || tags.buried === 'yes' || (Number.isFinite(layerNum) && layerNum < 0)
        ? 'underground'
        : loc === 'overhead' || (Number.isFinite(layerNum) && layerNum > 0) || tags.bridge === 'yes'
          ? 'overhead'
          : 'overground';

    const pipeCount = parsePowerCount(tags.count) ?? (substance === 'hot_water' ? 2 : 1);
    const clampedCount = Math.max(1, Math.min(3, pipeCount));
    const diameterPx = parsePipeDiameterPx(tags.diameter);
    const pipeName = tags['name:ru'] || tags.name;

    if (rawKind === 'underground') {
      waterPipelines.push({
        id: `osm_wp_${wpw.id}`,
        points: pts.map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 })),
        kind: 'underground',
        substance,
        diameterPx,
        pipeCount: clampedCount,
        name: pipeName,
      });
      // Synthesize surface inspection manholes along mapped underground pipelines
      let nextMhDist = 140;
      for (let i = 1; i < pts.length && props.length < waterPropCap; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const segLen = pointDist(a, b);
        if (segLen < 1) continue;
        while (nextMhDist <= segLen && props.length < waterPropCap) {
          const t = nextMhDist / segLen;
          const mx = a.x + (b.x - a.x) * t;
          const my = a.y + (b.y - a.y) * t;
          if (insideArea(mx, my) && !buildingIndex.overlapsPoint(mx, my, 8) && !hasNearWaterProp(mx, my, 120)) {
            props.push({
              id: `osm_wpmh_${wpw.id}_${i}_${Math.round(nextMhDist)}`,
              x: Math.round(mx),
              y: Math.round(my),
              type: 'manhole',
              angle: Math.atan2(b.y - a.y, b.x - a.x),
              pipelineSubstance: substance,
            });
            regWaterProp(mx, my);
          }
          nextMhDist += 280;
        }
        nextMhDist -= segLen;
      }
      continue;
    }

    // Surface ('overground') & Elevated ('overhead') pipelines:
    // Automatically raise any road crossing to an 'overhead' pipe bridge flanked by portal supports so traffic passes freely!
    let curRunKind: WaterPipeline['kind'] = rawKind;
    let curRunPts: Vector2D[] = [];
    let partSeq = 0;

    const flushPipeRun = () => {
      if (waterPipelines.length >= maxWaterPipes) {
        curRunPts = [];
        return;
      }
      const clean = dedupeConsecutive(curRunPts, 6);
      if (clean.length >= 2 && polylineLength(clean) >= 12) {
        waterPipelines.push({
          id: `osm_wp_${wpw.id}_${partSeq++}`,
          points: clean.map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 })),
          kind: curRunKind,
          substance,
          diameterPx,
          pipeCount: clampedCount,
          name: pipeName,
        });
        if (curRunKind === 'overground') {
          let supDist = 65;
          for (let si = 1; si < clean.length; si++) {
            const p0 = clean[si - 1];
            const p1 = clean[si];
            const sLen = pointDist(p0, p1);
            const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
            while (supDist <= sLen) {
              const frac = supDist / sLen;
              pushPipeSupport(
                `osm_wps_${wpw.id}_${partSeq}_${si}_${Math.round(supDist)}`,
                p0.x + (p1.x - p0.x) * frac,
                p0.y + (p1.y - p0.y) * frac,
                ang,
                substance,
                false
              );
              supDist += 110;
            }
            supDist -= sLen;
          }
        }
      }
      curRunPts = [];
    };

    const appendSubSpan = (k: WaterPipeline['kind'], p0: Vector2D, p1: Vector2D) => {
      if (pointDist(p0, p1) < 6) return;
      if (curRunPts.length > 0 && curRunKind !== k) {
        flushPipeRun();
      }
      curRunKind = k;
      if (curRunPts.length === 0) curRunPts.push(p0);
      curRunPts.push(p1);
    };

    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const segLen = pointDist(a, b);
      if (segLen < 2) continue;
      const segAng = Math.atan2(b.y - a.y, b.x - a.x);

      if (rawKind === 'overhead') {
        appendSubSpan('overhead', a, b);
        pushPipeSupport(`osm_wpo_${wpw.id}_${i}`, a.x, a.y, segAng, substance, true);
        continue;
      }

      const hits = roadIndex.findSegmentIntersections(a, b, true);
      if (hits.length === 0) {
        const midX = (a.x + b.x) * 0.5;
        const midY = (a.y + b.y) * 0.5;
        const midOnRoad = overlapsRoad(midX - 3, midY - 3, 6, 6, 2);
        appendSubSpan(midOnRoad ? 'overhead' : 'overground', a, b);
        continue;
      }

      // Compute t-intervals [t0, t1] where the segment crosses paved road corridors (+18px curb shoulder pad)
      const intervals: Array<[number, number]> = [];
      for (const h of hits) {
        const hitT = Math.max(0, Math.min(1, pointDist(a, { x: h.x, y: h.y }) / segLen));
        const sinRel = Math.max(0.28, Math.abs(Math.sin(segAng - h.angle)));
        const padT = Math.min(0.49, (h.halfW + 18) / (segLen * sinRel));
        intervals.push([Math.max(0, hitT - padT), Math.min(1, hitT + padT)]);
      }
      intervals.sort((u, v) => u[0] - v[0]);
      const merged: Array<[number, number]> = [];
      for (const iv of intervals) {
        const last = merged[merged.length - 1];
        if (last && iv[0] <= last[1] + 0.02) {
          last[1] = Math.max(last[1], iv[1]);
        } else {
          merged.push([iv[0], iv[1]]);
        }
      }

      let cursorT = 0;
      const ptAt = (t: number): Vector2D => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      for (const [t0, t1] of merged) {
        if (t0 - cursorT > 0.02) {
          appendSubSpan('overground', ptAt(cursorT), ptAt(t0));
        }
        const pEnter = ptAt(t0);
        const pExit = ptAt(t1);
        appendSubSpan('overhead', pEnter, pExit);
        pushPipeSupport(`osm_wpb_a_${wpw.id}_${i}_${Math.round(t0 * 100)}`, pEnter.x, pEnter.y, segAng, substance, true);
        pushPipeSupport(`osm_wpb_b_${wpw.id}_${i}_${Math.round(t1 * 100)}`, pExit.x, pExit.y, segAng, substance, true);
        cursorT = t1;
      }
      if (1 - cursorT > 0.02) {
        appendSubSpan('overground', ptAt(cursorT), b);
      }
    }
    flushPipeRun();

    // Synthesize terminal shutoff valve chamber at non-road endpoints
    for (const epIdx of [0, pts.length - 1]) {
      if (props.length >= waterPropCap) break;
      const ep = pts[epIdx];
      if (!insideArea(ep.x, ep.y)) continue;
      if (buildingIndex.overlapsPoint(ep.x, ep.y, 6)) continue;
      if (overlapsRoad(ep.x - 6, ep.y - 6, 12, 12, 4)) continue;
      if (hasNearWaterProp(ep.x, ep.y, 44)) continue;
      const nextPt = pts[epIdx === 0 ? 1 : pts.length - 2];
      const ang = Math.atan2(nextPt.y - ep.y, nextPt.x - ep.x);
      props.push({
        id: `osm_wpv_${wpw.id}_${epIdx}`,
        x: Math.round(ep.x),
        y: Math.round(ep.y),
        type: 'pipeline_valve',
        angle: ang,
        pipelineSubstance: substance,
      });
      regWaterProp(ep.x, ep.y);
    }
  }

  // Water facility yards (water_works, pumping_station, wastewater_plant, covered reservoirs): fencing, tanks & valves
  for (const wa of waterAreaPolys) {
    if (guardrails.length < Math.round(420 * capScale) && wa.poly.length >= 3) {
      const nr = roadIndex.findNearestSegment(wa.cx, wa.cy, 260, false);
      const roadDirX = nr ? nr.x - wa.cx : 0;
      const roadDirY = nr ? nr.y - wa.cy : 1;
      const roadDirLen = Math.hypot(roadDirX, roadDirY) || 1;
      const rux = roadDirX / roadDirLen;
      const ruy = roadDirY / roadDirLen;
      let fenceRun: Vector2D[] = [];
      const flushWaterFence = () => {
        if (fenceRun.length >= 2 && polylineLength(fenceRun) >= 24 && guardrails.length < Math.round(420 * capScale)) {
          guardrails.push({
            id: `osm_wwf_${wa.id}_${guardrails.length}`,
            x1: Math.round(fenceRun[0].x),
            y1: Math.round(fenceRun[0].y),
            x2: Math.round(fenceRun[fenceRun.length - 1].x),
            y2: Math.round(fenceRun[fenceRun.length - 1].y),
            curvePoints: fenceRun.map((p) => ({ x: Math.round(p.x), y: Math.round(p.y) })),
            width: 4,
            type: 'concrete_jersey',
            hasStartAttenuator: false,
            hasEndAttenuator: false,
            startAttenuatorCompression: 0,
            endAttenuatorCompression: 0,
            deformations: [],
            isSideBarrier: false,
          });
        }
        fenceRun = [];
      };
      for (let vi = 0; vi < wa.poly.length; vi++) {
        const a = wa.poly[vi];
        const b = wa.poly[(vi + 1) % wa.poly.length];
        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5;
        const md = Math.hypot(mx - wa.cx, my - wa.cy) || 1;
        const facingRoad = ((mx - wa.cx) / md) * rux + ((my - wa.cy) / md) * ruy;
        const hitsRoad =
          roadIndex.findSegmentIntersections(a, b, true).length > 0 ||
          overlapsRoad(mx - 4, my - 4, 8, 8, 2);
        const hitsBld = buildingIndex.overlapsPoint(mx, my, 4);
        const isGateEdge = facingRoad > 0.72 && pointDist(a, b) < 120;
        if (hitsRoad || hitsBld || isGateEdge) {
          flushWaterFence();
        } else {
          if (fenceRun.length === 0) fenceRun.push(a);
          fenceRun.push(b);
        }
      }
      flushWaterFence();
    }

    const areaW = wa.maxX - wa.minX;
    const areaH = wa.maxY - wa.minY;
    if (areaW >= 42 && areaH >= 42 && props.length < waterPropCap) {
      let placed = 0;
      for (let gx = wa.minX + 28; gx <= wa.maxX - 28 && placed < 4 && props.length < waterPropCap; gx += 62) {
        for (let gy = wa.minY + 28; gy <= wa.maxY - 28 && placed < 4 && props.length < waterPropCap; gy += 62) {
          if (!pointInPolygon(gx, gy, wa.poly)) continue;
          if (buildingIndex.overlapsPoint(gx, gy, 18)) continue;
          if (overlapsRoad(gx - 16, gy - 16, 32, 32, 4)) continue;
          if (hasNearWaterProp(gx, gy, 32)) continue;
          props.push({
            id: `osm_wwt_${wa.id}_${placed}`,
            x: Math.round(gx),
            y: Math.round(gy),
            type: placed === 0 ? 'pipeline_valve' : 'silo_tank',
            angle: 0,
            pipelineSubstance: wa.manMade === 'wastewater_plant' ? 'sewage' : 'water',
          });
          regWaterProp(gx, gy);
          placed++;
        }
      }
    }
  }

  // Mapped water tower & compact cylindrical tank polygons
  for (const wt of waterWayTankSpots) {
    if (props.length >= waterPropCap) break;
    if (!insideArea(wt.x, wt.y)) continue;
    if (buildingIndex.overlapsPoint(wt.x, wt.y, 10)) continue;
    if (overlapsRoad(wt.x - 10, wt.y - 10, 20, 20, 4)) continue;
    if (hasNearWaterProp(wt.x, wt.y, 26)) continue;
    props.push({
      id: `osm_wtw_${wt.id}`,
      x: Math.round(wt.x),
      y: Math.round(wt.y),
      type: wt.kind,
      angle: 0,
      pipelineSubstance: 'water',
    });
    regWaterProp(wt.x, wt.y);
  }

  // Mapped water utility nodes (manholes, drains, water towers, standpipes, pipeline valves)
  for (const wn of waterFacilityNodes) {
    if (props.length >= waterPropCap) break;
    const t = wn.tags;
    const px = wn.pt.x;
    const py = wn.pt.y;
    if (!insideArea(px, py)) continue;
    if (buildingIndex.overlapsPoint(px, py, 6)) continue;

    if (t.man_made === 'manhole') {
      if (hasNearWaterProp(px, py, 24)) continue;
      const isDrain = t.manhole === 'drain' || t.manhole === 'stormwater' || t.manhole === 'rainwater';
      props.push({
        id: `osm_mh_${wn.id}`,
        x: Math.round(px),
        y: Math.round(py),
        type: isDrain ? 'drain_grate' : 'manhole',
        angle: 0,
        pipelineSubstance: t.manhole === 'sewer' ? 'sewage' : t.utility === 'heating' ? 'hot_water' : 'water',
      });
      regWaterProp(px, py);
    } else if (t.man_made === 'water_tower') {
      if (overlapsRoad(px - 10, py - 10, 20, 20, 4)) continue;
      if (hasNearWaterProp(px, py, 28)) continue;
      props.push({
        id: `osm_wtn_${wn.id}`,
        x: Math.round(px),
        y: Math.round(py),
        type: 'water_tower',
        angle: 0,
      });
      regWaterProp(px, py);
    } else if (t.pipeline === 'valve') {
      const sub = classifyPipeSubstance(t);
      if (!sub) continue;
      if (overlapsRoad(px - 5, py - 5, 10, 10, 3)) continue;
      if (hasNearWaterProp(px, py, 20)) continue;
      const nr = roadIndex.findNearestSegment(px, py, 140, false);
      props.push({
        id: `osm_pvn_${wn.id}`,
        x: Math.round(px),
        y: Math.round(py),
        type: 'pipeline_valve',
        angle: nr ? nr.angle : 0,
        pipelineSubstance: sub,
      });
      regWaterProp(px, py);
    } else if (t.man_made === 'water_tap' || t.man_made === 'water_well' || t.amenity === 'water_point' || t.amenity === 'drinking_water') {
      if (overlapsRoad(px - 5, py - 5, 10, 10, 3)) continue;
      if (hasNearWaterProp(px, py, 18)) continue;
      const nr = roadIndex.findNearestSegment(px, py, 140, false);
      let ang = 0;
      if (nr) ang = Math.atan2(nr.y - py, nr.x - px);
      props.push({
        id: `osm_wsp_${wn.id}`,
        x: Math.round(px),
        y: Math.round(py),
        type: t.man_made === 'water_well' ? 'village_well' : 'water_standpipe',
        angle: ang,
      });
      regWaterProp(px, py);
    } else if (t.man_made === 'pumping_station' || t.man_made === 'water_works') {
      if (overlapsRoad(px - 8, py - 8, 16, 16, 4)) continue;
      if (hasNearWaterProp(px, py, 28)) continue;
      const nr = roadIndex.findNearestSegment(px, py, 140, false);
      props.push({
        id: `osm_wpn_${wn.id}`,
        x: Math.round(px),
        y: Math.round(py),
        type: 'pipeline_valve',
        angle: nr ? nr.angle : 0,
        pipelineSubstance: t.substance === 'sewage' ? 'sewage' : 'water',
      });
      regWaterProp(px, py);
    }
  }

  // 8. Pick Spawn Points right on the nearest driveable road to center + 4 surrounding spots
  const center: Vector2D = { x: worldW / 2, y: worldH / 2 };
  let bestRoad = roads[0];
  let bestPt: Vector2D = center;
  let bestDist = Infinity;
  for (const r of roads) {
    const lane = r.lanePaths[0];
    const pts = lane ? lane.waypoints : r.curvePoints || [{ x: r.x1, y: r.y1 }];
    for (const p of pts) {
      const d = pointDist(p, center);
      if (d < bestDist) {
        bestDist = d;
        bestPt = p;
        bestRoad = r;
      }
    }
  }

  const spawnPoints: MapSpawnPoint[] = [
    {
      id: 'osm_center',
      nameRu: cfg.label || 'Центр области',
      nameEn: cfg.label || 'Selected Center',
      x: Math.round(bestPt.x),
      y: Math.round(bestPt.y),
      description: `${bestRoad.name || 'Улица'} · ${cfg.lat.toFixed(4)}, ${cfg.lon.toFixed(4)}`,
      iconKey: 'spawn',
    },
  ];

  // Add up to 4 compass-quadrant spawns on major roads
  const offsets: [string, string, number, number][] = [
    ['osm_north', 'Север сектора', 0, -area.heightM * PX_PER_METER * 0.25],
    ['osm_east', 'Восток сектора', area.widthM * PX_PER_METER * 0.25, 0],
    ['osm_south', 'Юг сектора', 0, area.heightM * PX_PER_METER * 0.25],
    ['osm_west', 'Запад сектора', -area.widthM * PX_PER_METER * 0.25, 0],
  ];
  for (const [id, nameRu, ox, oy] of offsets) {
    const target = { x: center.x + ox, y: center.y + oy };
    let nearR = roads[0];
    let nearPt = bestPt;
    let nd = Infinity;
    for (const r of roads) {
      if (r.isDirt) continue;
      const wps = r.lanePaths[0]?.waypoints || [];
      if (wps.length === 0) continue;
      const mid = wps[Math.floor(wps.length / 2)];
      const d = pointDist(mid, target);
      if (d < nd) {
        nd = d;
        nearPt = mid;
        nearR = r;
      }
    }
    if (pointDist(nearPt, bestPt) > 220) {
      spawnPoints.push({
        id,
        nameRu: nearR.name && nearR.name !== 'Улица' ? `${nameRu} (${nearR.name})` : nameRu,
        x: Math.round(nearPt.x),
        y: Math.round(nearPt.y),
        description: `Точка на дороге ${nearR.name || 'сектора'}`,
        iconKey: 'car',
      });
    }
  }

  // crossingPts are consumed above during crosswalk generation

  // Мосты и дамбы: дороги, тропы и рельсы поверх воды. Под ними вода есть, но ехать и идти по ним можно.
  {
    const crossers: Array<{ points: Vector2D[]; halfWidth: number; minX: number; minY: number; maxX: number; maxY: number }> = [];
    const addCrosser = (points: Vector2D[], width: number) => {
      if (points.length < 2) return;
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (const p of points) {
        if (p.x < minX) minX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.x > maxX) maxX = p.x;
        if (p.y > maxY) maxY = p.y;
      }
      const halfWidth = Math.max(4, width / 2 + 2);
      crossers.push({ points, halfWidth, minX: minX - halfWidth, minY: minY - halfWidth, maxX: maxX + halfWidth, maxY: maxY + halfWidth });
    };
    for (const r of roads) {
      const pts = r.curvePoints && r.curvePoints.length >= 2 ? r.curvePoints : [{ x: r.x1, y: r.y1 }, { x: r.x2, y: r.y2 }];
      addCrosser(pts, r.width || 40);
    }
    for (const pp of pedestrianPaths) addCrosser(pp.waypoints, pp.width || 12);
    for (const rt of railwayTracks) {
      const pts = rt.curvePoints && rt.curvePoints.length >= 2 ? rt.curvePoints : [{ x: rt.x1, y: rt.y1 }, { x: rt.x2, y: rt.y2 }];
      addCrosser(pts, rt.ballastWidth || 38);
    }
    for (const area of mapAreas) {
      if (area.kind !== 'water') continue;
      const list = crossers
        .filter((c) => c.maxX >= area.minX && c.minX <= area.maxX && c.maxY >= area.minY && c.minY <= area.maxY)
        .map((c) => ({ points: c.points.map((p) => ({ x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 })), halfWidth: c.halfWidth }));
      if (list.length > 0) area.crossings = list;
    }
  }

  const world: GameWorld = {
    metersPerPx: 1 / PX_PER_METER,
    features: {
      ...NEUTRAL_FEATURES,
      bounds: { minX: 0, minY: 0 },
    },
    width: worldW,
    height: worldH,
    roads,
    intersections,
    roundabouts: [],
    sidewalks: [],
    buildings,
    parkings,
    driveways: [],
    trees,
    props,
    vehicles: [],
    pedestrians: [],
    birds: [],
    animals: [],
    puddles: [],
    litter: [],
    skidMarks: [],
    footprints: [],
    stains: [],
    particles: [],
    weather: 'clear',
    pedestrianPaths,
    mapAreas,
    mapLabels: mapLabels.length > 0 ? mapLabels : undefined,
    powerLines,
    waterPipelines,
    guardrails,
    gasPumps: [],
    groundItems: [],
    railwayTracks,
    railwayPlatforms,
    rollingStock: [],
    railwaySignals: [],
    trainSchedules: [],
    minimapMarkers,
    spawnPoints,
    aiTrafficEnabled: cfg.enableTraffic,
    aiPedestriansEnabled: cfg.includeFootways && cfg.enableTraffic,
  };

  const trafficLights = intersections.filter((i) => i.hasLights).length;
  const stats: OsmGenerationStats = {
    roads: roads.length,
    intersections: intersections.length,
    trafficLights,
    buildings: buildings.length,
    footways: pedestrianPaths.length,
    props: props.length,
    trees: trees.length,
    parkings: parkings.length,
  };

  return { world, stats };
}

/**
 * Fetches live OpenStreetMap data for the selected coordinates and builds a playable GameWorld.
 * Caches generated worlds in IndexedDB for instant reload of the same area.
 */
export async function generateOsmWorld(
  cfg: OsmMapConfig,
  onProgress?: (text: string, pct: number) => void
): Promise<{ world: GameWorld; stats: OsmGenerationStats; fromCache: boolean; config: OsmMapConfig }> {
  if (cfg.polygon) {
    const polyError = validateOsmPolygon(cfg.polygon);
    if (polyError) throw new Error(polyError);
    cfg = { ...cfg, radiusM: getOsmAreaGeometry(cfg).radiusM };
  }
  const source = cfg.source || 'hybrid';
  const cacheKey = buildOsmCacheKey(cfg);
  onProgress?.('Проверка локального кэша карты...', 10);
  const cached = await readOsmCache(cacheKey);
  if (cached && Array.isArray(cached.roads) && cached.roads.length > 0) {
    cached.aiTrafficEnabled = cfg.enableTraffic;
    cached.aiPedestriansEnabled = cfg.includeFootways && cfg.enableTraffic;
    // Рельеф не загрузился в прошлый раз: дороги и дома остаются как были, пробуем только высоты.
    if (cached.heightfield?.source === 'flat') {
      const relief = await fetchOsmHeightfield(getOsmAreaGeometry(cfg), cached.width, cached.height, PX_PER_METER);
      if (relief.source !== 'flat') {
        cached.heightfield = relief;
        void writeOsmCache(cacheKey, cached);
      }
    }
    setCachedOsmWorldTemplate(cached, cfg);
    setPendingOsmConfig(cfg);
    onProgress?.('Карта загружена из кэша', 95);
    return {
      world: cached,
      stats: {
        roads: cached.roads.length,
        intersections: cached.intersections.length,
        trafficLights: cached.intersections.filter((i) => i.hasLights).length,
        buildings: cached.buildings.length,
        footways: cached.pedestrianPaths?.length || 0,
        props: cached.props.length,
        trees: cached.trees.length,
        parkings: cached.parkings.length,
        source,
      },
      fromCache: true,
      config: cfg,
    };
  }

  const sourceProgressLabel =
    source === 'overture'
      ? 'Overture Maps'
      : source === 'osm'
        ? 'OpenStreetMap'
        : 'OpenStreetMap + Overture Maps';
  onProgress?.(`Загрузка дорог, домов и ландшафта из ${sourceProgressLabel}...`, 16);
  const { elements, meta } = await fetchOverpassElements(getOsmAreaGeometry(cfg), source, onProgress, cfg.overture);
  if (elements.length === 0) {
    throw new Error('Картографический сервис не вернул объектов для этой области. Выберите другой район.');
  }

  const actualSource = meta?.source || source;
  const buildLabel =
    actualSource === 'hybrid'
      ? `Построение мира (${elements.length} объектов OSM + Overture)...`
      : actualSource === 'overture'
        ? `Построение мира (${elements.length} объектов Overture Maps)...`
        : `Построение мира (${elements.length} объектов OSM)...`;
  onProgress?.(buildLabel, 68);
  const { world, stats } = convertOverpassToWorld(elements, cfg);
  onProgress?.('Загрузка реального рельефа...', 82);
  const areaGeo = getOsmAreaGeometry(cfg);
  world.heightfield = await fetchOsmHeightfield(areaGeo, world.width, world.height, PX_PER_METER);
  stats.source = actualSource;
  if (meta) {
    stats.overtureBuildings = meta.overtureBuildingsAdded;
    stats.osmEnriched = meta.osmEnriched;
    stats.overturePlaces = meta.overturePlacesAdded;
    stats.overtureRelease = meta.release;
  }

  // Мир без части Overture тоже сохраняется, иначе после перезагрузки под игроком вырастут другие дома.
  if (meta?.overtureFailed) cfg = { ...cfg, cacheTag: `d${Date.now().toString(36)}` };
  setCachedOsmWorldTemplate(world, cfg);
  setPendingOsmConfig(cfg);
  void writeOsmCache(buildOsmCacheKey(cfg), world);
  onProgress?.('Готово к запуску', 96);

  return { world, stats, fromCache: false, config: cfg };
}
