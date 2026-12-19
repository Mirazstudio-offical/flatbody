/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type {
  Building,
  GameWorld,
  Intersection,
  MapSpawnPoint,
  MinimapMarker,
  ParkingArea,
  ParkingSpot,
  PedestrianPath,
  RoadSegment,
  StreetProp,
  TrafficLightPhase,
  Tree,
  Vector2D,
} from './types';
import { NEUTRAL_FEATURES } from './mapFeatures';

export const OSM_MAP_ID = 'osm_experimental';
const PX_PER_METER = 10;
const WORLD_MARGIN_PX = 600;
const OSM_CACHE_DB = 'FlatbodyOsmDB';
const OSM_CACHE_STORE = 'worlds';

export interface OsmMapConfig {
  lat: number;
  lon: number;
  radiusM: number; // 400 | 600 | 800 | 1000
  label: string;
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
}

interface OverpassResponse {
  elements: OverpassElement[];
}

let activeOsmConfig: OsmMapConfig | null = null;
let activeOsmWorldTemplate: GameWorld | null = null;

export function setPendingOsmConfig(cfg: OsmMapConfig | null): void {
  activeOsmConfig = cfg ? { ...cfg } : null;
}

export function getPendingOsmConfig(): OsmMapConfig | null {
  return activeOsmConfig ? { ...activeOsmConfig } : null;
}

export function setCachedOsmWorldTemplate(world: GameWorld | null): void {
  activeOsmWorldTemplate = world;
}

export function getCachedOsmWorldTemplate(): GameWorld | null {
  return activeOsmWorldTemplate;
}

export function buildOsmCacheKey(cfg: OsmMapConfig): string {
  return [
    'osm_v1',
    cfg.lat.toFixed(4),
    cfg.lon.toFixed(4),
    Math.round(cfg.radiusM),
    cfg.includeBuildings ? 'b1' : 'b0',
    cfg.includeFootways ? 'f1' : 'f0',
    cfg.includeProps ? 'p1' : 'p0',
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

const DIRECT_OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

async function fetchOverpassElements(lat: number, lon: number, radiusM: number): Promise<OverpassElement[]> {
  // Primary: server-side caching proxy (handles CORS, User-Agent, and mirror failover)
  try {
    const res = await fetch(
      `/api/osm/map?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lon)}&radius=${encodeURIComponent(radiusM)}`,
      { headers: { Accept: 'application/json' } }
    );
    if (res.ok) {
      const data = (await res.json()) as OverpassResponse;
      if (data && Array.isArray(data.elements)) {
        return data.elements;
      }
    } else if (res.status !== 404) {
      const errBody = await res.json().catch(() => null);
      if (errBody?.error) {
        throw new Error(String(errBody.error));
      }
    }
  } catch (err: any) {
    // Only fall back to direct fetch on network/404 issues
    if (err?.message && !String(err.message).includes('Failed to fetch')) {
      throw err;
    }
  }

  // Fallback: direct Overpass API query
  const dLat = radiusM / 111320;
  const cosLat = Math.max(0.15, Math.cos((lat * Math.PI) / 180));
  const dLon = radiusM / (111320 * cosLat);
  const south = (lat - dLat).toFixed(6);
  const north = (lat + dLat).toFixed(6);
  const west = (lon - dLon).toFixed(6);
  const east = (lon + dLon).toFixed(6);
  const bbox = `${south},${west},${north},${east}`;
  const query = `[out:json][timeout:12];
(
  way["highway"](${bbox});
  way["building"](${bbox});
  way["leisure"~"^(park|garden|playground)$"](${bbox});
  way["landuse"~"^(grass|forest|meadow|recreation_ground|park)$"](${bbox});
  way["amenity"="parking"](${bbox});
  node["natural"="tree"](${bbox});
  node["highway"~"^(street_lamp|traffic_signals|bus_stop|crossing)$"](${bbox});
  node["amenity"~"^(bench|waste_basket|post_box|fountain|hospital|pharmacy|cafe|fast_food|restaurant|fuel|school|kindergarten|police|fire_station)$"](${bbox});
  node["emergency"="fire_hydrant"](${bbox});
  node["barrier"="bollard"](${bbox});
  node["shop"~"^(supermarket|convenience|bakery|car_repair|electronics|sports)$"](${bbox});
);
out geom;`;

  let lastErr = 'Не удалось загрузить данные OpenStreetMap.';
  for (const mirror of DIRECT_OVERPASS_MIRRORS) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      const res = await fetch(mirror, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8', Accept: 'application/json' },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      }).finally(() => clearTimeout(timer));
      const text = await res.text();
      if (!res.ok) {
        lastErr = `Overpass HTTP ${res.status}`;
        continue;
      }
      if (!text.trimStart().startsWith('{')) {
        lastErr = 'Сервер Overpass временно перегружен.';
        continue;
      }
      const data = JSON.parse(text) as OverpassResponse;
      if (data && Array.isArray(data.elements)) return data.elements;
    } catch (e: any) {
      lastErr = e?.name === 'AbortError' ? 'Таймаут Overpass API.' : String(e?.message || e);
    }
  }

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
      const raw = JSON.parse(text) as { elements?: OverpassElement[] };
      if (raw && Array.isArray(raw.elements)) {
        const nodeCoords = new Map<number, OverpassGeomPt>();
        for (const el of raw.elements) {
          if (el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
            nodeCoords.set(el.id, { lat: el.lat, lon: el.lon });
          }
        }
        const converted: OverpassElement[] = [];
        for (const el of raw.elements) {
          if (!el.tags) continue;
          if (el.type === 'way' && Array.isArray(el.nodes) && el.nodes.length >= 2) {
            const geometry: OverpassGeomPt[] = [];
            for (const nid of el.nodes) {
              const pt = nodeCoords.get(nid);
              if (pt) geometry.push(pt);
            }
            if (geometry.length >= 2) converted.push({ ...el, geometry });
          } else if (el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
            converted.push(el);
          }
        }
        return converted;
      }
    }
  } catch (e: any) {
    lastErr = e?.name === 'AbortError' ? 'Таймаут резервного API OpenStreetMap.' : String(e?.message || e);
  }
  throw new Error(lastErr);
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

function polylineLength(pts: Vector2D[]): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += pointDist(pts[i - 1], pts[i]);
  }
  return total;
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

function classifyHighwaySpec(tags: Record<string, string>) {
  const hw = tags.highway || 'residential';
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

  const parsedLanes = parseInt(tags.lanes || '', 10);
  let lanes = Number.isFinite(parsedLanes) && parsedLanes >= 1 ? Math.min(6, parsedLanes) : 0;
  let speedLimit = parseInt(tags.maxspeed || '', 10);
  if (!Number.isFinite(speedLimit) || speedLimit <= 0) speedLimit = 0;

  let priorityRank = 1;
  let isAvenue = false;

  switch (hw) {
    case 'motorway':
    case 'trunk':
      if (!lanes) lanes = onewayDir !== 0 ? 2 : 4;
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
      if (!lanes) lanes = 2;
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
      if (!speedLimit) speedLimit = 25;
      priorityRank = 0;
      break;
    case 'track':
      lanes = 2;
      speedLimit = 30;
      priorityRank = 0;
      break;
    default:
      if (!lanes) lanes = 2;
      if (!speedLimit) speedLimit = 40;
  }

  // Keep lane count sensible for 2D vehicle width (~20px) and clean visuals
  if (onewayDir === 0 && lanes === 1) lanes = 2;
  if (onewayDir === 0 && lanes % 2 === 1) lanes = Math.min(4, lanes + 1);
  if (onewayDir !== 0) lanes = Math.min(3, Math.max(1, lanes));
  else lanes = Math.min(4, Math.max(2, lanes));

  // Road widths tuned for Flatbody's 10px/m vehicles (sedan ~20x46px)
  const laneWidthPx =
    hw === 'service' || hw === 'living_street' ? 34 : hw === 'track' ? 36 : hw === 'motorway' || hw === 'trunk' ? 44 : 44;
  const width = Math.max(46, lanes * laneWidthPx);

  return { hw, lanes, width, speedLimit, isAvenue, isDirt, isGravel, onewayDir, priorityRank };
}

function classifyBuildingStyle(
  tags: Record<string, string>,
  w: number,
  h: number,
  rand: () => number
): {
  type: Building['type'];
  color: string;
  roofColor: string;
  accentColor: string;
  floorsCount: number;
} {
  const b = (tags.building || '').toLowerCase();
  const amenity = (tags.amenity || '').toLowerCase();
  const shop = (tags.shop || '').toLowerCase();
  const rawLevels = parseInt(tags['building:levels'] || '', 10);
  let floors = Number.isFinite(rawLevels) && rawLevels >= 1 ? Math.min(16, rawLevels) : 0;

  let type: Building['type'] = 'residential';
  let color = '#cbd5e1';
  let roofColor = '#334155';
  let accentColor = '#64748b';

  if (amenity === 'hospital' || amenity === 'clinic' || b === 'hospital') {
    type = 'hospital';
    color = '#e2e8f0';
    roofColor = '#475569';
    accentColor = '#ef4444';
    floors = floors || 4;
  } else if (amenity === 'police') {
    type = 'police_station';
    color = '#cbd5e1';
    roofColor = '#334155';
    accentColor = '#3b82f6';
    floors = floors || 3;
  } else if (amenity === 'fire_station') {
    type = 'fire_station';
    color = '#e2e8f0';
    roofColor = '#7f1d1d';
    accentColor = '#dc2626';
    floors = floors || 2;
  } else if (amenity === 'school' || amenity === 'kindergarten' || amenity === 'university' || b === 'school' || b === 'university') {
    type = 'school_kindergarten';
    color = '#fde68a';
    roofColor = '#475569';
    accentColor = '#f59e0b';
    floors = floors || 3;
  } else if (amenity === 'pharmacy' || shop === 'chemist' || shop === 'pharmacy') {
    type = 'pharmacy_store';
    color = '#f1f5f9';
    roofColor = '#0f766e';
    accentColor = '#10b981';
    floors = floors || 2;
  } else if (shop === 'supermarket' || shop === 'mall' || b === 'supermarket') {
    type = 'supermarket_store';
    color = '#e2e8f0';
    roofColor = '#334155';
    accentColor = '#22c55e';
    floors = floors || 2;
  } else if (shop === 'department_store' || b === 'retail' || b === 'commercial') {
    type = w * h > 16000 ? 'shopping_mall' : 'commercial';
    color = '#cbd5e1';
    roofColor = '#1e293b';
    accentColor = '#eab308';
    floors = floors || (w * h > 20000 ? 3 : 2);
  } else if (amenity === 'cafe' || shop === 'bakery') {
    type = amenity === 'cafe' ? 'coffee_bistro' : 'bakery_cafe';
    color = '#fed7aa';
    roofColor = '#451a03';
    accentColor = '#c2410c';
    floors = floors || 1;
  } else if (amenity === 'fast_food' || amenity === 'restaurant') {
    type = amenity === 'fast_food' ? 'fast_food_restaurant' : 'pizzeria_restaurant';
    color = '#fef3c7';
    roofColor = '#7c2d12';
    accentColor = '#ea580c';
    floors = floors || 1;
  } else if (b === 'industrial' || b === 'warehouse' || b === 'manufacture' || b === 'factory') {
    type = 'industrial';
    color = '#94a3b8';
    roofColor = '#334155';
    accentColor = '#f59e0b';
    floors = floors || 2;
  } else if (b === 'garage' || b === 'garages') {
    type = 'garage_box';
    color = '#9ca3af';
    roofColor = '#4b5563';
    accentColor = '#6b7280';
    floors = 1;
  } else if (b === 'house' || b === 'detached' || b === 'semidetached_house' || b === 'bungalow' || b === 'cabin') {
    type = 'suburban';
    const palettes = [
      ['#e7e5e4', '#7c2d12', '#d97706'],
      ['#fef3c7', '#44403c', '#b45309'],
      ['#e2e8f0', '#3f6212', '#65a30d'],
    ];
    const p = palettes[Math.floor(rand() * palettes.length)];
    [color, roofColor, accentColor] = p;
    floors = floors || (rand() > 0.5 ? 2 : 1);
  } else if (b === 'office' || b === 'civic' || b === 'public' || b === 'hotel') {
    type = floors >= 6 || w * h > 14000 ? 'business_center' : 'office';
    color = rand() > 0.5 ? '#cbd5e1' : '#94a3b8';
    roofColor = '#1e293b';
    accentColor = '#38bdf8';
    floors = floors || (w * h > 12000 ? 6 : 4);
  } else if (b === 'apartments' || b === 'dormitory') {
    const roll = rand();
    if (roll < 0.35) {
      type = 'panel_apartment';
      color = '#cbd5e1';
      roofColor = '#334155';
      accentColor = '#94a3b8';
    } else if (roll < 0.7) {
      type = 'brick_residential';
      color = '#d6b4a1';
      roofColor = '#44403c';
      accentColor = '#b45309';
    } else {
      type = 'modern_residential';
      color = '#e2e8f0';
      roofColor = '#1e293b';
      accentColor = '#0ea5e9';
    }
    floors = floors || (4 + Math.floor(rand() * 5));
  } else if (shop) {
    type = 'shop';
    color = '#e2e8f0';
    roofColor = '#334155';
    accentColor = '#eab308';
    floors = floors || 2;
  } else {
    // Generic "yes" building: choose based on footprint area
    const area = w * h;
    if (area < 9000) {
      type = 'suburban';
      color = '#d6d3d1';
      roofColor = '#57534e';
      accentColor = '#a8a29e';
      floors = floors || 2;
    } else if (area < 28000) {
      type = rand() > 0.45 ? 'brick_residential' : 'residential';
      color = rand() > 0.5 ? '#cbd5e1' : '#d6c1b4';
      roofColor = '#334155';
      accentColor = '#64748b';
      floors = floors || (3 + Math.floor(rand() * 3));
    } else {
      type = rand() > 0.4 ? 'panel_apartment' : 'modern_residential';
      color = '#cbd5e1';
      roofColor = '#1e293b';
      accentColor = '#0ea5e9';
      floors = floors || (5 + Math.floor(rand() * 4));
    }
  }

  return { type, color, roofColor, accentColor, floorsCount: floors };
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

function buildSpatialRoadSegments(roads: RoadSegment[], cellSize = 400) {
  interface SegEntry {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    halfW: number;
  }
  const grid = new Map<string, SegEntry[]>();
  const add = (entry: SegEntry) => {
    const minCx = Math.floor((Math.min(entry.x1, entry.x2) - entry.halfW) / cellSize);
    const maxCx = Math.floor((Math.max(entry.x1, entry.x2) + entry.halfW) / cellSize);
    const minCy = Math.floor((Math.min(entry.y1, entry.y2) - entry.halfW) / cellSize);
    const maxCy = Math.floor((Math.max(entry.y1, entry.y2) + entry.halfW) / cellSize);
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
    const halfW = (r.width || 60) * 0.5;
    for (let i = 1; i < pts.length; i++) {
      add({ x1: pts[i - 1].x, y1: pts[i - 1].y, x2: pts[i].x, y2: pts[i].y, halfW });
    }
  }

  return (x: number, y: number, w: number, h: number, padding = 0): boolean => {
    const minX = x - padding;
    const maxX = x + w + padding;
    const minY = y - padding;
    const maxY = y + h + padding;
    const minCx = Math.floor(minX / cellSize);
    const maxCx = Math.floor(maxX / cellSize);
    const minCy = Math.floor(minY / cellSize);
    const maxCy = Math.floor(maxY / cellSize);
    for (let cx = minCx; cx <= maxCx; cx++) {
      for (let cy = minCy; cy <= maxCy; cy++) {
        const list = grid.get(`${cx}_${cy}`);
        if (!list) continue;
        for (const s of list) {
          // Fast bbox reject
          if (
            Math.max(s.x1, s.x2) + s.halfW < minX ||
            Math.min(s.x1, s.x2) - s.halfW > maxX ||
            Math.max(s.y1, s.y2) + s.halfW < minY ||
            Math.min(s.y1, s.y2) - s.halfW > maxY
          ) {
            continue;
          }
          // Check rect center & corners vs segment distance
          const rcx = x + w * 0.5;
          const rcy = y + h * 0.5;
          const clearance = s.halfW + padding;
          if (pointToSegmentDist(rcx, rcy, s.x1, s.y1, s.x2, s.y2) < clearance + Math.min(w, h) * 0.42) {
            return true;
          }
          if (
            pointToSegmentDist(x, y, s.x1, s.y1, s.x2, s.y2) < clearance ||
            pointToSegmentDist(x + w, y, s.x1, s.y1, s.x2, s.y2) < clearance ||
            pointToSegmentDist(x, y + h, s.x1, s.y1, s.x2, s.y2) < clearance ||
            pointToSegmentDist(x + w, y + h, s.x1, s.y1, s.x2, s.y2) < clearance
          ) {
            return true;
          }
        }
      }
    }
    return false;
  };
}

function buildSpatialPointOverlap(x: number, y: number, r: number, rects: { x: number; y: number; width: number; height: number }[]): boolean {
  for (let i = 0; i < rects.length; i++) {
    const b = rects[i];
    if (x + r > b.x && x - r < b.x + b.width && y + r > b.y && y - r < b.y + b.height) return true;
  }
  return false;
}

/** Converts Overpass API elements into a complete, traffic-enabled GameWorld. */
function convertOverpassToWorld(
  elements: OverpassElement[],
  cfg: OsmMapConfig
): { world: GameWorld; stats: OsmGenerationStats } {
  const diameterPx = Math.round(cfg.radiusM * 2 * PX_PER_METER);
  const worldW = diameterPx + WORLD_MARGIN_PX * 2;
  const worldH = diameterPx + WORLD_MARGIN_PX * 2;
  const project = makeProjector(cfg.lat, cfg.lon, worldW, worldH);
  const rand = seededRand(Math.floor(Math.abs(cfg.lat * 100000 + cfg.lon * 10000)));

  const roadWays: OverpassElement[] = [];
  const footwayWays: OverpassElement[] = [];
  const buildingWays: OverpassElement[] = [];
  const greenWays: OverpassElement[] = [];
  const parkingWays: OverpassElement[] = [];
  const trafficSignalPts: Vector2D[] = [];
  const crossingPts: Vector2D[] = [];
  const rawProps: { pt: Vector2D; tags: Record<string, string> }[] = [];
  const rawTreePts: Vector2D[] = [];
  const minimapMarkers: MinimapMarker[] = [];

  for (const el of elements) {
    const tags = el.tags || {};
    if (el.type === 'way' && Array.isArray(el.geometry) && el.geometry.length >= 2) {
      if (tags.highway) {
        if (DRIVEABLE_HIGHWAYS.has(tags.highway)) {
          roadWays.push(el);
        } else if (FOOTWAY_HIGHWAYS.has(tags.highway)) {
          footwayWays.push(el);
        }
      } else if (tags.building && tags.building !== 'no') {
        buildingWays.push(el);
      } else if (tags.amenity === 'parking') {
        parkingWays.push(el);
      } else if (
        tags.leisure === 'park' ||
        tags.leisure === 'garden' ||
        tags.leisure === 'playground' ||
        tags.landuse === 'grass' ||
        tags.landuse === 'forest' ||
        tags.landuse === 'meadow' ||
        tags.landuse === 'recreation_ground' ||
        tags.landuse === 'park'
      ) {
        greenWays.push(el);
      }
    } else if (el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
      const pt = project(el.lat, el.lon);
      if (pt.x < 100 || pt.x > worldW - 100 || pt.y < 100 || pt.y > worldH - 100) continue;

      if (tags.highway === 'traffic_signals') {
        trafficSignalPts.push(pt);
      } else if (tags.highway === 'crossing') {
        crossingPts.push(pt);
      } else if (tags.natural === 'tree') {
        rawTreePts.push(pt);
      } else if (
        tags.highway === 'street_lamp' ||
        tags.highway === 'bus_stop' ||
        tags.amenity === 'bench' ||
        tags.amenity === 'waste_basket' ||
        tags.amenity === 'post_box' ||
        tags.emergency === 'fire_hydrant' ||
        tags.barrier === 'bollard'
      ) {
        rawProps.push({ pt, tags });
      }

      // Collect named points of interest for minimap
      const poiName = tags['name:ru'] || tags.name;
      if (poiName && minimapMarkers.length < 40) {
        const amenity = tags.amenity || '';
        const shop = tags.shop || '';
        let iconKey: string | null = null;
        let category: string = 'shops';
        let badgeColor = '#e0ab45';
        if (amenity === 'hospital') { iconKey = 'hospital'; category = 'services'; badgeColor = '#ef4444'; }
        else if (amenity === 'police') { iconKey = 'police'; category = 'services'; badgeColor = '#3b82f6'; }
        else if (amenity === 'fire_station') { iconKey = 'fire'; category = 'services'; badgeColor = '#f97316'; }
        else if (amenity === 'fuel') { iconKey = 'fuel'; category = 'gas_stations'; badgeColor = '#38bdf8'; }
        else if (amenity === 'pharmacy') { iconKey = 'pharmacy'; category = 'shops'; badgeColor = '#10b981'; }
        else if (amenity === 'cafe' || amenity === 'restaurant' || amenity === 'fast_food') { iconKey = 'food'; category = 'shops'; badgeColor = '#f59e0b'; }
        else if (shop === 'supermarket' || shop === 'convenience') { iconKey = 'mall'; category = 'shops'; badgeColor = '#a855f7'; }
        if (iconKey) {
          minimapMarkers.push({
            id: `osm_poi_${el.id}`,
            nameRu: poiName,
            x: pt.x,
            y: pt.y,
            iconKey,
            category,
            badgeColor,
          });
        }
      }
    }
  }

  // 1. Project road ways & detect shared intersection nodes
  const projectedWays = roadWays.map((w) => {
    const tags = w.tags || {};
    const spec = classifyHighwaySpec(tags);
    let pts = (w.geometry || []).map((g) => project(g.lat, g.lon));
    if (spec.onewayDir === -1) pts = pts.reverse();
    return { wayId: w.id, tags, spec, pts };
  });

  const nodeUsage = new Map<string, { count: number; pt: Vector2D; hasSignal: boolean }>();
  for (const pw of projectedWays) {
    const seenInWay = new Set<string>();
    for (let i = 0; i < pw.pts.length; i++) {
      const k = pointKey(pw.pts[i]);
      if (seenInWay.has(k)) continue;
      seenInWay.add(k);
      const existing = nodeUsage.get(k);
      if (existing) {
        existing.count++;
      } else {
        nodeUsage.set(k, { count: 1, pt: pw.pts[i], hasSignal: false });
      }
    }
  }

  // Tag junction nodes near OSM traffic_signals nodes
  for (const sp of trafficSignalPts) {
    let bestKey: string | null = null;
    let bestD = 90;
    nodeUsage.forEach((info, k) => {
      if (info.count < 2) return;
      const d = pointDist(sp, info.pt);
      if (d < bestD) {
        bestD = d;
        bestKey = k;
      }
    });
    if (bestKey) {
      const entry = nodeUsage.get(bestKey);
      if (entry) entry.hasSignal = true;
    }
  }

  // 2. Split ways at shared nodes (junctions) so AI Traffic can turn at every intersection
  const rawSplits: RawSplitRoad[] = [];
  const marginClip = WORLD_MARGIN_PX * 0.4;

  for (const pw of projectedWays) {
    const splitIndices: number[] = [0];
    for (let i = 1; i < pw.pts.length - 1; i++) {
      const info = nodeUsage.get(pointKey(pw.pts[i]));
      if (info && info.count >= 2) {
        splitIndices.push(i);
      }
    }
    splitIndices.push(pw.pts.length - 1);

    for (let s = 0; s < splitIndices.length - 1; s++) {
      const i0 = splitIndices[s];
      const i1 = splitIndices[s + 1];
      let slice = pw.pts.slice(i0, i1 + 1);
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
      slice = dedupeConsecutive(simplifyPolyline(slice, 5), 6);
      if (slice.length < 2) continue;
      if (polylineLength(slice) < 28) continue;

      const startKey = pointKey(slice[0]);
      const endKey = pointKey(slice[slice.length - 1]);
      const roadId = `osm_r_${pw.wayId}_${s}`;
      const roadName = pw.tags['name:ru'] || pw.tags.name || pw.tags.ref || 'Улица';

      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const p of slice) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }

      // Build lanes (right-hand traffic!)
      const lanePaths: RoadSegment['lanePaths'] = [];
      const halfW = pw.spec.width / 2;
      const forwardCount = pw.spec.onewayDir !== 0 ? pw.spec.lanes : Math.max(1, Math.floor(pw.spec.lanes / 2));
      const reverseCount = pw.spec.onewayDir !== 0 ? 0 : Math.max(1, Math.floor(pw.spec.lanes / 2));
      const slotWidth = pw.spec.width / (forwardCount + reverseCount);

      // Trim lane ends slightly back from junctions for cleaner turn curves
      const trimmedLen = polylineLength(slice);
      const trim = trimmedLen > 120 ? Math.min(28, halfW * 0.55) : trimmedLen * 0.14;
      const trimStart = (pts: Vector2D[]): Vector2D[] => {
        if (trim < 4) return pts;
        let out = pts.map((p) => ({ ...p }));
        const d0 = pointDist(out[0], out[1]);
        if (d0 > trim + 4) {
          const r = trim / d0;
          out[0] = { x: out[0].x + (out[1].x - out[0].x) * r, y: out[0].y + (out[1].y - out[0].y) * r };
        }
        const n = out.length;
        const d1 = pointDist(out[n - 1], out[n - 2]);
        if (d1 > trim + 4) {
          const r = trim / d1;
          out[n - 1] = {
            x: out[n - 1].x + (out[n - 2].x - out[n - 1].x) * r,
            y: out[n - 1].y + (out[n - 2].y - out[n - 1].y) * r,
          };
        }
        return out;
      };

      for (let li = 0; li < forwardCount; li++) {
        // Right-hand side offsets: positive perpendicular offset for forward lanes
        const lateral =
          pw.spec.onewayDir !== 0
            ? (li - (forwardCount - 1) / 2) * slotWidth
            : slotWidth * (li + 0.5);
        const rawWps = offsetPolyline(trimStart(slice), lateral);
        const wps = dedupeConsecutive(rawWps, 4);
        if (wps.length < 2) continue;
        const dir = Math.atan2(wps[1].y - wps[0].y, wps[1].x - wps[0].x);
        lanePaths.push({
          laneId: `${roadId}_f${li}`,
          laneIndex: li,
          direction: dir,
          waypoints: wps,
          connections: [],
        });
      }

      if (reverseCount > 0) {
        const revSlice = [...slice].reverse();
        const trimmedRev = trimStart(revSlice);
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
        isDirt: pw.spec.isDirt,
        isGravel: pw.spec.isGravel,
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

    let eSet = nodeRoadSet.get(rs.endKey);
    if (!eSet) { eSet = new Set(); nodeRoadSet.set(rs.endKey, eSet); }
    eSet.add(rs.id);

    for (const lane of rs.segment.lanePaths) {
      const wps = lane.waypoints;
      if (wps.length < 2) continue;
      const laneStart = wps[0];
      const laneEnd = wps[wps.length - 1];

      const isForward = lane.laneId.includes('_f');
      const outKey = isForward ? rs.startKey : rs.endKey;
      const inKey = isForward ? rs.endKey : rs.startKey;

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
      });
      pushRef(nodeOutgoing, outKey, {
        roadId: rs.id,
        laneId: lane.laneId,
        lane,
        endPt: laneStart,
        dirAngle: outAngle,
        cardinal: getCardinalFromAngle(outAngle),
        priorityRank: rs.spec.priorityRank,
      });
    }
  }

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

    const maxW = Math.max(64, nodeRoadWidth.get(nodeKey) || 88);
    const interId = `osm_int_${intersectionIdx++}`;

    // Determine traffic lights: explicit OSM signal node OR major 4-way urban junction
    const usage = nodeUsage.get(nodeKey);
    const maxPrio = incoming.reduce((m, r) => Math.max(m, r.priorityRank), 0);
    const hasLights = degree >= 3 && (Boolean(usage?.hasSignal) || (degree >= 4 && maxPrio >= 3));

    const type: Intersection['type'] =
      degree >= 4 ? '4way' : degree === 3 ? '3way' : degree === 2 ? 'fork' : 'turnaround';

    // Build stop lines and crosswalks on cardinal approaches for 3+/4+ way junctions
    const stopLines: Intersection['stopLines'] = [];
    const crosswalks: Intersection['crosswalks'] = [];
    const seenCard = new Set<'north' | 'south' | 'east' | 'west'>();
    const half = maxW * 0.52;

    if (degree >= 3) {
      for (const inc of incoming) {
        if (seenCard.has(inc.cardinal)) continue;
        seenCard.add(inc.cardinal);
        if (inc.cardinal === 'north') {
          stopLines.push({ direction: 'north', x1: pt.x - half, y1: pt.y - half, x2: pt.x, y2: pt.y - half, lightState: hasLights ? 'red' : 'off' });
          crosswalks.push({ id: `${interId}_cw_n`, direction: 'north', x: pt.x - half, y: pt.y - half - 14, width: maxW, height: 14, pedestrianSignal: 'wait' });
        } else if (inc.cardinal === 'south') {
          stopLines.push({ direction: 'south', x1: pt.x, y1: pt.y + half, x2: pt.x + half, y2: pt.y + half, lightState: hasLights ? 'red' : 'off' });
          crosswalks.push({ id: `${interId}_cw_s`, direction: 'south', x: pt.x - half, y: pt.y + half, width: maxW, height: 14, pedestrianSignal: 'wait' });
        } else if (inc.cardinal === 'west') {
          stopLines.push({ direction: 'west', x1: pt.x - half, y1: pt.y, x2: pt.x - half, y2: pt.y + half, lightState: hasLights ? 'red' : 'off' });
          crosswalks.push({ id: `${interId}_cw_w`, direction: 'west', x: pt.x - half - 14, y: pt.y - half, width: 14, height: maxW, pedestrianSignal: 'wait' });
        } else {
          stopLines.push({ direction: 'east', x1: pt.x + half, y1: pt.y - half, x2: pt.x + half, y2: pt.y, lightState: hasLights ? 'red' : 'off' });
          crosswalks.push({ id: `${interId}_cw_e`, direction: 'east', x: pt.x + half, y: pt.y - half, width: 14, height: maxW, pedestrianSignal: 'wait' });
        }
      }

      intersections.push({
        id: interId,
        x: pt.x,
        y: pt.y,
        width: maxW,
        height: maxW,
        type,
        hasLights,
        currentPhaseIndex: 0,
        phaseTimer: rand() * 6,
        phases: createStandardPhases(intersectionIdx),
        stopLines,
        crosswalks,
      });

      if (hasLights && cfg.includeProps) {
        const off = half + 10;
        const corners: { dx: number; dy: number; dir: 'north' | 'south' | 'east' | 'west'; angle: number }[] = [
          { dx: -off, dy: -off, dir: 'north', angle: -Math.PI / 2 },
          { dx: off, dy: off, dir: 'south', angle: Math.PI / 2 },
          { dx: off, dy: -off, dir: 'east', angle: 0 },
          { dx: -off, dy: off, dir: 'west', angle: Math.PI },
        ];
        for (const c of corners) {
          if (!seenCard.has(c.dir)) continue;
          props.push({
            id: `osm_tl_${interId}_${c.dir}`,
            x: pt.x + c.dx,
            y: pt.y + c.dy,
            type: 'traffic_light',
            angle: c.angle,
            intersectionId: interId,
            direction: c.dir,
          });
        }
      }
    }

    // Wire incoming lanes -> outgoing lanes with smooth Bezier turns
    for (const inc of incoming) {
      const conns = inc.lane.connections || (inc.lane.connections = []);
      const nonUTurnOuts = outgoing.filter((o) => o.roadId !== inc.roadId);
      const targets = nonUTurnOuts.length > 0 ? nonUTurnOuts : outgoing.filter((o) => o.laneId !== inc.laneId);

      for (const out of targets) {
        const diff = normalizeAngleDiff(inc.dirAngle, out.dirAngle);
        let turnType: 'straight' | 'left' | 'right' | 'turnaround' = 'straight';
        if (out.roadId === inc.roadId) turnType = 'turnaround';
        else if (Math.abs(diff) < 0.55) turnType = 'straight';
        else if (diff > 0) turnType = 'right';
        else turnType = 'left';

        // Skip sharp near-U-turns onto other roads if plenty of options exist
        if (turnType !== 'turnaround' && Math.abs(diff) > 2.55 && nonUTurnOuts.length > 1) continue;

        const pathWaypoints = quadBezierCurve(inc.endPt, pt, out.endPt, degree >= 3 ? 6 : 4);
        conns.push({
          targetLaneId: out.laneId,
          turnType,
          pathWaypoints,
          intersectionId: degree >= 3 ? interId : undefined,
          stopLineDirection: degree >= 3 ? inc.cardinal : undefined,
          priority: maxPrio > inc.priorityRank ? 'yield' : 'main',
        });
      }
    }
  });

  const roads = rawSplits.map((rs) => rs.segment);
  const overlapsRoad = buildSpatialRoadSegments(roads);

  // 4. Pedestrian Paths (OSM footways/sidewalks + parallel sidewalks along urban streets)
  const pedestrianPaths: PedestrianPath[] = [];
  if (cfg.includeFootways) {
    for (const fw of footwayWays) {
      const tags = fw.tags || {};
      const hw = tags.highway || 'footway';
      let pts = (fw.geometry || []).map((g) => project(g.lat, g.lon));
      pts = pts.filter((p) => p.x >= 80 && p.x <= worldW - 80 && p.y >= 80 && p.y <= worldH - 80);
      pts = dedupeConsecutive(simplifyPolyline(pts, 5), 6);
      if (pts.length < 2) continue;

      const style: PedestrianPath['style'] =
        hw === 'cycleway'
          ? 'cycleway'
          : hw === 'pedestrian'
            ? 'stone'
            : hw === 'path' || hw === 'bridleway'
              ? 'dirt'
              : 'concrete';
      const width = hw === 'pedestrian' ? 32 : hw === 'cycleway' ? 22 : hw === 'steps' ? 18 : 16;

      pedestrianPaths.push({
        id: `osm_fw_${fw.id}`,
        waypoints: pts,
        width,
        style,
        visual: true,
        isCrosswalk: tags.footway === 'crossing',
      });
    }

    // Add neat parallel sidewalks along main urban streets where no overlapping footway exists
    for (const rs of rawSplits) {
      if (rs.spec.isDirt || rs.spec.isGravel || rs.spec.hw === 'motorway' || rs.spec.hw === 'motorway_link') continue;
      if (rs.spec.hw === 'service' || rs.spec.hw === 'track') continue;
      if (polylineLength(rs.pts) < 90) continue;
      const offsetDist = rs.spec.width * 0.5 + 18;
      for (const side of [-1, 1] as const) {
        const swPts = dedupeConsecutive(offsetPolyline(rs.pts, side * offsetDist), 10);
        if (swPts.length < 2) continue;
        pedestrianPaths.push({
          id: `osm_sw_${rs.id}_${side > 0 ? 'r' : 'l'}`,
          waypoints: swPts,
          width: 20,
          style: 'concrete',
          visual: true,
        });
      }
    }
  }

  // 5. Buildings (axis-aligned footprints with smart road clearance!)
  const buildings: Building[] = [];
  if (cfg.includeBuildings) {
    for (const bw of buildingWays) {
      if (buildings.length >= 650) break;
      const rawPts = (bw.geometry || []).map((g) => project(g.lat, g.lon));
      if (rawPts.length < 3) continue;

      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      let sumX = 0, sumY = 0;
      for (const p of rawPts) {
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
        sumX += p.x;
        sumY += p.y;
      }

      const rawW = maxX - minX;
      const rawH = maxY - minY;
      if (rawW < 28 || rawH < 28 || rawW > 950 || rawH > 950) continue;
      const cx = sumX / rawPts.length;
      const cy = sumY / rawPts.length;
      if (cx < marginClip || cx > worldW - marginClip || cy < marginClip || cy > worldH - marginClip) continue;

      // Shrink slightly inward when polygon is rotated/diagonal so AABB won't swallow roads
      let fitX = minX;
      let fitY = minY;
      let fitW = rawW;
      let fitH = rawH;
      let clear = !overlapsRoad(fitX, fitY, fitW, fitH, 2);
      if (!clear) {
        for (const scale of [0.8, 0.65, 0.52]) {
          fitW = rawW * scale;
          fitH = rawH * scale;
          fitX = cx - fitW * 0.5;
          fitY = cy - fitH * 0.5;
          if (fitW >= 26 && fitH >= 26 && !overlapsRoad(fitX, fitY, fitW, fitH, 2)) {
            clear = true;
            break;
          }
        }
      }
      if (!clear) continue;

      const tags = bw.tags || {};
      const style = classifyBuildingStyle(tags, fitW, fitH, rand);
      const bldName = tags['name:ru'] || tags.name || undefined;

      const roofDetails: Building['roofDetails'] = [];
      if (fitW > 70 && fitH > 70) {
        roofDetails.push({ type: 'ac', rx: 0.25 + rand() * 0.2, ry: 0.25 + rand() * 0.2, rw: 18, rh: 14 });
        if (style.floorsCount >= 4) {
          roofDetails.push({ type: 'antenna', rx: 0.72, ry: 0.22, rw: 10, rh: 10 });
        }
        if (style.type === 'industrial' || style.type === 'shopping_mall') {
          roofDetails.push({ type: 'skylight', rx: 0.5, ry: 0.55, rw: Math.min(48, fitW * 0.35), rh: Math.min(28, fitH * 0.2) });
        }
      }

      buildings.push({
        id: `osm_bld_${bw.id}`,
        name: bldName,
        nameRu: bldName,
        x: Math.round(fitX),
        y: Math.round(fitY),
        width: Math.round(fitW),
        height: Math.round(fitH),
        type: style.type,
        color: style.color,
        roofColor: style.roofColor,
        accentColor: style.accentColor,
        floorsCount: style.floorsCount,
        entrances: [
          { side: fitW >= fitH ? 'south' : 'east', offsetRatio: 0.5, number: 1, hasCanopyLight: style.floorsCount >= 2 },
        ],
        roofDetails,
        windows: [],
      });

      // Add minimap marker for named special buildings
      if (bldName && minimapMarkers.length < 48) {
        let iconKey: string | null = null;
        if (style.type === 'hospital') iconKey = 'hospital';
        else if (style.type === 'police_station') iconKey = 'police';
        else if (style.type === 'fire_station') iconKey = 'fire';
        else if (style.type === 'shopping_mall' || style.type === 'supermarket_store') iconKey = 'mall';
        else if (style.type === 'pharmacy_store') iconKey = 'pharmacy';
        if (iconKey) {
          minimapMarkers.push({
            id: `osm_bm_${bw.id}`,
            nameRu: bldName,
            x: cx,
            y: cy,
            iconKey,
            category: iconKey === 'hospital' || iconKey === 'police' || iconKey === 'fire' ? 'services' : 'shops',
            badgeColor: style.accentColor,
          });
        }
      }
    }
  }

  // 6. Parking Areas from OSM
  const parkings: ParkingArea[] = [];
  for (const pw of parkingWays) {
    if (parkings.length >= 25) break;
    const rawPts = (pw.geometry || []).map((g) => project(g.lat, g.lon));
    if (rawPts.length < 3) continue;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const p of rawPts) {
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    const w = Math.min(360, maxX - minX);
    const h = Math.min(260, maxY - minY);
    if (w < 80 || h < 60) continue;
    if (overlapsRoad(minX, minY, w, h, -4)) continue;
    if (buildings.some((b) => !(b.x + b.width < minX || b.x > minX + w || b.y + b.height < minY || b.y > minY + h))) continue;

    const spots: ParkingSpot[] = [];
    const cols = Math.floor((w - 20) / 36);
    const rows = h >= 130 ? 2 : 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < Math.min(cols, 10); c++) {
        spots.push({
          id: `osm_ps_${pw.id}_${r}_${c}`,
          x: minX + 26 + c * 36,
          y: r === 0 ? minY + 30 : minY + h - 30,
          angle: r === 0 ? Math.PI / 2 : -Math.PI / 2,
          width: 24,
          length: 48,
          occupied: false,
        });
      }
    }
    parkings.push({
      id: `osm_park_${pw.id}`,
      x: Math.round(minX),
      y: Math.round(minY),
      width: Math.round(w),
      height: Math.round(h),
      spots,
    });
  }

  // 7. Trees & Street Props (from OSM + tasteful spacing along main roads & parks)
  const trees: Tree[] = [];
  if (cfg.includeProps) {
    const treeColors = ['#2d5a27', '#35682d', '#3f7332', '#264d21', '#4a7c38'];
    for (const tp of rawTreePts) {
      if (trees.length >= 900) break;
      if (overlapsRoad(tp.x - 10, tp.y - 10, 20, 20, 4)) continue;
      if (buildSpatialPointOverlap(tp.x, tp.y, 12, buildings)) continue;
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

    // Scatter trees in OSM parks/meadows/forests where none were individually mapped
    for (const gw of greenWays) {
      if (trees.length >= 900) break;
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
      for (let i = 0; i < count && trees.length < 900; i++) {
        const tx = minX + rand() * (maxX - minX);
        const ty = minY + rand() * (maxY - minY);
        if (!pointInPolygon(tx, ty, poly)) continue;
        if (overlapsRoad(tx - 16, ty - 16, 32, 32, 8)) continue;
        if (buildSpatialPointOverlap(tx, ty, 20, buildings)) continue;
        trees.push({
          id: `osm_gtree_${trees.length}`,
          x: Math.round(tx),
          y: Math.round(ty),
          radius: 20 + Math.round(rand() * 16),
          color: treeColors[Math.floor(rand() * treeColors.length)],
          shadowOffset: 9,
          type: gw.tags?.landuse === 'forest' ? 'pine' : rand() < 0.3 ? 'birch' : 'deciduous',
        });
      }
    }

    // Real OSM street props
    for (const rp of rawProps) {
      if (props.length >= 700) break;
      const t = rp.tags;
      let type: StreetProp['type'] | null = null;
      if (t.highway === 'street_lamp') type = 'street_lamp';
      else if (t.highway === 'bus_stop') type = 'bus_stop';
      else if (t.amenity === 'bench') type = 'bench';
      else if (t.amenity === 'waste_basket') type = 'trash_can';
      else if (t.amenity === 'post_box') type = 'mailbox';
      else if (t.emergency === 'fire_hydrant') type = 'hydrant';
      else if (t.barrier === 'bollard') type = 'bollard';
      if (!type) continue;
      if (buildSpatialPointOverlap(rp.pt.x, rp.pt.y, 4, buildings)) continue;
      props.push({
        id: `osm_prop_${props.length}`,
        x: Math.round(rp.pt.x),
        y: Math.round(rp.pt.y),
        type,
        angle: rand() * Math.PI * 2,
      });
    }

    // Add sparse street lamps along major roads for crisp night driving
    const lampLimit = 220;
    let addedLamps = 0;
    for (const rs of rawSplits) {
      if (addedLamps >= lampLimit) break;
      if (rs.spec.isDirt || rs.spec.priorityRank < 1) continue;
      const len = polylineLength(rs.pts);
      if (len < 160) continue;
      const step = rs.spec.priorityRank >= 3 ? 280 : 380;
      const off = rs.spec.width * 0.5 + 12;
      let accum = step * 0.5;
      for (let i = 1; i < rs.pts.length && addedLamps < lampLimit; i++) {
        const a = rs.pts[i - 1];
        const b = rs.pts[i];
        const segLen = pointDist(a, b);
        if (segLen < 1) continue;
        while (accum <= segLen && addedLamps < lampLimit) {
          const t = accum / segLen;
          const dx = (b.x - a.x) / segLen;
          const dy = (b.y - a.y) / segLen;
          const side = addedLamps % 2 === 0 ? 1 : -1;
          const lx = a.x + (b.x - a.x) * t - dy * off * side;
          const ly = a.y + (b.y - a.y) * t + dx * off * side;
          if (!buildSpatialPointOverlap(lx, ly, 8, buildings)) {
            props.push({
              id: `osm_lamp_${addedLamps}`,
              x: Math.round(lx),
              y: Math.round(ly),
              type: rs.spec.priorityRank >= 4 ? 'lamp_highway' : 'street_lamp',
              angle: Math.atan2(dy, dx),
            });
            addedLamps++;
          }
          accum += step;
        }
        accum -= segLen;
      }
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
    ['osm_north', 'Север сектора', 0, -cfg.radiusM * PX_PER_METER * 0.5],
    ['osm_east', 'Восток сектора', cfg.radiusM * PX_PER_METER * 0.5, 0],
    ['osm_south', 'Юг сектора', 0, cfg.radiusM * PX_PER_METER * 0.5],
    ['osm_west', 'Запад сектора', -cfg.radiusM * PX_PER_METER * 0.5, 0],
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

  // Silence unused crossingPts lint while keeping query ready
  void crossingPts;

  const world: GameWorld = {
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
    guardrails: [],
    gasPumps: [],
    groundItems: [],
    railwayTracks: [],
    railwayPlatforms: [],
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
): Promise<{ world: GameWorld; stats: OsmGenerationStats; fromCache: boolean }> {
  const cacheKey = buildOsmCacheKey(cfg);
  onProgress?.('Проверка локального кэша карты...', 10);
  const cached = await readOsmCache(cacheKey);
  if (cached && Array.isArray(cached.roads) && cached.roads.length > 0) {
    cached.aiTrafficEnabled = cfg.enableTraffic;
    cached.aiPedestriansEnabled = cfg.includeFootways && cfg.enableTraffic;
    setCachedOsmWorldTemplate(cached);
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
      },
      fromCache: true,
    };
  }

  onProgress?.('Загрузка дорог, домов и тротуаров из OpenStreetMap...', 28);
  const elements = await fetchOverpassElements(cfg.lat, cfg.lon, cfg.radiusM);
  if (elements.length === 0) {
    throw new Error('OpenStreetMap не вернул объектов для этой области. Выберите другой район.');
  }

  onProgress?.(`Построение мира (${elements.length} объектов OSM)...`, 68);
  const { world, stats } = convertOverpassToWorld(elements, cfg);

  setCachedOsmWorldTemplate(world);
  setPendingOsmConfig(cfg);
  void writeOsmCache(cacheKey, world);
  onProgress?.('Готово к запуску', 96);

  return { world, stats, fromCache: false };
}
