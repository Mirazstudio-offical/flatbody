/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { PMTiles } from 'pmtiles';
import { VectorTile, type VectorTileFeature } from '@mapbox/vector-tile';
import { PbfReader } from 'pbf';

export type OvertureMapSourceMode = 'hybrid' | 'overture' | 'osm';

export interface OvertureGeomPt {
  lat: number;
  lon: number;
}

export interface OverpassCompatElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  tags?: Record<string, string>;
  nodes?: number[];
  geometry?: OvertureGeomPt[];
  holes?: OvertureGeomPt[][];
  members?: Array<{ type: string; ref: number; role?: string; geometry?: OvertureGeomPt[] }>;
}

interface OvertureBuildingMeta {
  height?: number;
  minHeight?: number;
  numFloors?: number;
  subtype?: string;
  bclass?: string;
  facadeColor?: string;
  roofColor?: string;
  roofShape?: string;
  roofHeight?: number;
  facadeMaterial?: string;
  roofMaterial?: string;
  name?: string;
}

interface OvertureParsedBuilding {
  overtureId: string;
  areaApprox: number;
  osmWayIds: number[];
  osmRelIds: number[];
  sourceName: string;
  ring: OvertureGeomPt[];
  holes?: OvertureGeomPt[][];
  tags: Record<string, string>;
  meta: OvertureBuildingMeta;
}

interface OvertureParsedSegment {
  overtureId: string;
  lenApprox: number;
  coords: OvertureGeomPt[];
  nodes: number[];
  tags: Record<string, string>;
}

interface OvertureParsedPoi {
  overtureId: string;
  lat: number;
  lon: number;
  tags: Record<string, string>;
  confidence: number;
}

interface OvertureParsedGreen {
  overtureId: string;
  areaApprox: number;
  ring: OvertureGeomPt[];
  holes?: OvertureGeomPt[][];
  tags: Record<string, string>;
  osmWayIds?: number[];
  osmRelIds?: number[];
}

export interface OvertureBundle {
  release: string;
  /** Сколько тайлов не скачалось. Пустая область сюда не входит. */
  failedTiles: number;
  osmBuildingEnrichments: Map<number, OvertureBuildingMeta>;
  osmRelationBuildingEnrichments: Map<number, OvertureBuildingMeta>;
  buildingOsmWayIds: Map<number, number[]>;
  buildingOsmRelIds: Map<number, number[]>;
  elementOsmRefs: Map<number, { wayIds: number[]; relIds: number[] }>;
  buildings: OverpassCompatElement[];
  mlBuildings: OverpassCompatElement[];
  buildingParts: OverpassCompatElement[];
  roadsAndRails: OverpassCompatElement[];
  places: OverpassCompatElement[];
  greens: OverpassCompatElement[];
  waters: OverpassCompatElement[];
  landZones: OverpassCompatElement[];
  parkings: OverpassCompatElement[];
  platforms: OverpassCompatElement[];
  fountains: OverpassCompatElement[];
  treeRows: OverpassCompatElement[];
  barriers: OverpassCompatElement[];
  powerLines: OverpassCompatElement[];
  powerAreas: OverpassCompatElement[];
  waterPipelines: OverpassCompatElement[];
  waterAreas: OverpassCompatElement[];
  infraNodes: OverpassCompatElement[];
}

const DEFAULT_OVERTURE_RELEASE = '2026-12-16.0';
const OVERTURE_BUCKET_URL = 'https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com';
const OVERTURE_TILES_BASE = `${OVERTURE_BUCKET_URL}/tiles`;
// Список выпусков берётся из самого хранилища тайлов: он открыт из браузера, и в нём только те выпуски, что реально скачиваются.
const RELEASE_LIST_URL = `${OVERTURE_BUCKET_URL}/?list-type=2&prefix=tiles/&delimiter=/`;

let cachedRelease: { value: string; expiresAt: number } | null = null;
const pmArchiveCache = new Map<string, PMTiles>();

function hashStringToId(str: string, negative = false): number {
  let h1 = 2166136261;
  let h2 = 3735928559;
  for (let i = 0; i < str.length; i++) {
    const ch = str.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 16777619);
    h2 ^= ch;
    h2 = Math.imul(h2, 2246822507);
  }
  const combined = ((h1 >>> 0) % 900_000_000) * 10 + ((h2 >>> 0) % 10) + 1_000_000_000;
  return negative ? -combined : combined;
}

function latLonToTileXY(lat: number, lon: number, zoom: number): { tx: number; ty: number } {
  const n = 2 ** zoom;
  const tx = Math.max(0, Math.min(n - 1, Math.floor(((lon + 180) / 360) * n)));
  const clampedLat = Math.max(-85.0511, Math.min(85.0511, lat));
  const rad = (clampedLat * Math.PI) / 180;
  const ty = Math.max(
    0,
    Math.min(n - 1, Math.floor(((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n))
  );
  return { tx, ty };
}

function tilesForBbox(
  south: number,
  west: number,
  north: number,
  east: number,
  zoom: number,
  maxTiles = 64
): Array<{ tx: number; ty: number; z: number }> {
  const minT = latLonToTileXY(north, west, zoom);
  const maxT = latLonToTileXY(south, east, zoom);
  const out: Array<{ tx: number; ty: number; z: number }> = [];
  for (let ty = minT.ty; ty <= maxT.ty; ty++) {
    for (let tx = minT.tx; tx <= maxT.tx; tx++) {
      out.push({ tx, ty, z: zoom });
    }
  }
  if (out.length > maxTiles) {
    const cx = (minT.tx + maxT.tx) * 0.5;
    const cy = (minT.ty + maxT.ty) * 0.5;
    out.sort((a, b) => (a.tx - cx) ** 2 + (a.ty - cy) ** 2 - ((b.tx - cx) ** 2 + (b.ty - cy) ** 2));
    return out.slice(0, maxTiles);
  }
  return out;
}

export async function getLatestOvertureRelease(timeoutMs = 3500): Promise<string> {
  if (cachedRelease && cachedRelease.expiresAt > Date.now()) {
    return cachedRelease.value;
  }
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const res = await fetch(RELEASE_LIST_URL, { signal: controller.signal }).finally(() => clearTimeout(timer));
    if (res.ok) {
      const releases = [...(await res.text()).matchAll(/<Prefix>tiles\/(\d{4}-\d{2}-\d{2}\.\d+)\/<\/Prefix>/g)].map((m) => m[1]);
      const latest = releases.sort().pop();
      if (latest) {
        cachedRelease = { value: latest, expiresAt: Date.now() + 6 * 60 * 60 * 1000 };
        return latest;
      }
    }
  } catch {
    // Fall back to known recent stable release
  }
  cachedRelease = { value: DEFAULT_OVERTURE_RELEASE, expiresAt: Date.now() + 30 * 60 * 1000 };
  return DEFAULT_OVERTURE_RELEASE;
}

function getPmArchive(release: string, theme: 'buildings' | 'transportation' | 'base' | 'places'): PMTiles {
  const key = `${release}/${theme}`;
  let archive = pmArchiveCache.get(key);
  if (!archive) {
    if (pmArchiveCache.size > 16) pmArchiveCache.clear();
    archive = new PMTiles(`${OVERTURE_TILES_BASE}/${release}/${theme}.pmtiles`);
    pmArchiveCache.set(key, archive);
  }
  return archive;
}

async function decodeTile(
  archive: PMTiles,
  z: number,
  tx: number,
  ty: number,
  timeoutMs: number,
  onFail: () => void
): Promise<VectorTile | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    // pmtiles сам распаковывает тайл по заголовку архива, и в браузере, и в Node.
    const resp = await archive.getZxy(z, tx, ty, controller.signal).finally(() => clearTimeout(timer));
    if (!resp || !resp.data) return null;
    return new VectorTile(new PbfReader(new Uint8Array(resp.data)));
  } catch {
    onFail();
    return null;
  }
}

function safeParseJson<T>(raw: unknown): T | null {
  if (typeof raw !== 'string' || !raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function phraseLike(haystack: string, needle: string): boolean {
  return haystack.toLowerCase().includes(needle.toLowerCase());
}

function substCheck(a: string, b: string, target: string): boolean {
  return a === target || b === target;
}

function extractName(props: Record<string, string | number | boolean>): string | undefined {
  if (typeof props['@name'] === 'string' && props['@name'].trim()) {
    return props['@name'].trim();
  }
  const namesObj = safeParseJson<{
    primary?: string;
    common?: Record<string, string>;
  }>(props.names);
  if (namesObj?.common?.ru) return namesObj.common.ru.trim();
  if (namesObj?.primary) return namesObj.primary.trim();
  return undefined;
}

function extractOsmRefsFromSources(rawSources: unknown): {
  wayIds: number[];
  relIds: number[];
  anyOsm: boolean;
} {
  const arr = safeParseJson<Array<{ provider?: string; dataset?: string; record_id?: string }>>(rawSources);
  const wayIds: number[] = [];
  const relIds: number[] = [];
  let anyOsm = false;
  if (!Array.isArray(arr)) return { wayIds, relIds, anyOsm };
  for (const s of arr) {
    const isOsm = s.provider === 'osm' || s.dataset === 'OpenStreetMap';
    if (!isOsm) continue;
    anyOsm = true;
    if (typeof s.record_id !== 'string') continue;
    const wm = s.record_id.match(/^(?:w|way\/?)(\d+)/);
    if (wm) {
      const idNum = Number(wm[1]);
      if (Number.isFinite(idNum) && idNum > 0 && !wayIds.includes(idNum)) wayIds.push(idNum);
      continue;
    }
    const rm = s.record_id.match(/^(?:r|relation\/?)(\d+)/);
    if (rm) {
      const idNum = Number(rm[1]);
      if (Number.isFinite(idNum) && idNum > 0 && !relIds.includes(idNum)) relIds.push(idNum);
    }
  }
  return { wayIds, relIds, anyOsm };
}

function coordsBboxOverlaps(
  pts: OvertureGeomPt[],
  south: number,
  west: number,
  north: number,
  east: number
): boolean {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    if (p.lat < minLat) minLat = p.lat;
    if (p.lat > maxLat) maxLat = p.lat;
    if (p.lon < minLon) minLon = p.lon;
    if (p.lon > maxLon) maxLon = p.lon;
  }
  return maxLat >= south && minLat <= north && maxLon >= west && minLon <= east;
}

function ringAreaDegSq(ring: OvertureGeomPt[]): number {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    sum += a.lon * b.lat - b.lon * a.lat;
  }
  return Math.abs(sum) * 0.5;
}

function lineLengthDeg(pts: OvertureGeomPt[]): number {
  let total = 0;
  for (let i = 1; i < pts.length; i++) {
    total += Math.hypot(pts[i].lon - pts[i - 1].lon, pts[i].lat - pts[i - 1].lat);
  }
  return total;
}

function mapOvertureBuildingToOsmTag(subtype?: string, bclass?: string): string {
  const c = (bclass || '').toLowerCase();
  const s = (subtype || '').toLowerCase();
  const knownClasses = new Set([
    'apartments',
    'house',
    'detached',
    'semidetached_house',
    'terrace',
    'dormitory',
    'office',
    'retail',
    'commercial',
    'supermarket',
    'kiosk',
    'hotel',
    'industrial',
    'warehouse',
    'manufacture',
    'garage',
    'garages',
    'hangar',
    'school',
    'kindergarten',
    'university',
    'college',
    'hospital',
    'clinic',
    'church',
    'cathedral',
    'chapel',
    'mosque',
    'civic',
    'public',
    'government',
    'fire_station',
    'police',
    'train_station',
    'transportation',
    'stadium',
    'sports_centre',
    'shed',
    'barn',
    'farm',
    'greenhouse',
  ]);
  if (knownClasses.has(c)) return c;
  if (s === 'residential') return 'residential';
  if (s === 'commercial') return 'commercial';
  if (s === 'industrial') return 'industrial';
  if (s === 'education') return 'school';
  if (s === 'medical') return 'hospital';
  if (s === 'religious') return 'church';
  if (s === 'civic') return 'public';
  if (s === 'transportation') return 'transportation';
  if (s === 'agricultural') return 'farm_auxiliary';
  if (s === 'outbuilding') return 'shed';
  return 'yes';
}

interface OverturePolygonPart {
  outer: OvertureGeomPt[];
  holes: OvertureGeomPt[][];
}

function ringCoordsToLatLon(ring: number[][]): OvertureGeomPt[] {
  const pts: OvertureGeomPt[] = [];
  for (const pt of ring) {
    if (Array.isArray(pt) && pt.length >= 2) pts.push({ lat: pt[1], lon: pt[0] });
  }
  return pts;
}

function featurePolygonParts(feature: VectorTileFeature, tx: number, ty: number, z: number): OverturePolygonPart[] {
  const geo = feature.toGeoJSON(tx, ty, z);
  const g = geo.geometry;
  if (!g) return [];
  const parts: OverturePolygonPart[] = [];
  const pushPoly = (poly: number[][][]) => {
    if (!Array.isArray(poly) || poly.length === 0) return;
    const outer = ringCoordsToLatLon(poly[0]);
    if (outer.length < 4) return;
    const holes: OvertureGeomPt[][] = [];
    for (let hi = 1; hi < poly.length; hi++) {
      const h = ringCoordsToLatLon(poly[hi]);
      if (h.length >= 4) holes.push(h);
    }
    parts.push({ outer, holes });
  };
  if (g.type === 'Polygon' && Array.isArray(g.coordinates)) {
    pushPoly(g.coordinates as number[][][]);
  } else if (g.type === 'MultiPolygon' && Array.isArray(g.coordinates)) {
    for (const poly of g.coordinates as number[][][][]) pushPoly(poly);
  }
  return parts;
}

function featureLinesToLatLon(feature: VectorTileFeature, tx: number, ty: number, z: number): OvertureGeomPt[][] {
  const geo = feature.toGeoJSON(tx, ty, z);
  const g = geo.geometry;
  if (!g) return [];
  const lines: OvertureGeomPt[][] = [];
  if (g.type === 'LineString' && Array.isArray(g.coordinates) && g.coordinates.length >= 2) {
    lines.push(g.coordinates.map(([lon, lat]) => ({ lat, lon })));
  } else if (g.type === 'MultiLineString' && Array.isArray(g.coordinates)) {
    for (const ln of g.coordinates) {
      if (Array.isArray(ln) && ln.length >= 2) {
        lines.push(ln.map(([lon, lat]) => ({ lat, lon })));
      }
    }
  }
  return lines;
}

function extractOverturePlaceContacts(props: Record<string, string | number | boolean>): Record<string, string> {
  const out: Record<string, string> = {};
  const addresses = safeParseJson<Array<{ freeform?: string; locality?: string; postcode?: string; region?: string; country?: string }>>(props.addresses);
  if (Array.isArray(addresses) && addresses[0]) {
    const a = addresses[0];
    if (a.freeform) out['addr:full'] = a.freeform;
    if (a.locality) out['addr:city'] = a.locality;
    if (a.postcode) out['addr:postcode'] = a.postcode;
    if (a.region) out['addr:state'] = a.region;
    if (a.country) out['addr:country'] = a.country;
  }
  const phones = safeParseJson<string[]>(props.phones);
  if (Array.isArray(phones) && typeof phones[0] === 'string') out.phone = phones[0];
  const websites = safeParseJson<string[]>(props.websites);
  if (Array.isArray(websites) && typeof websites[0] === 'string') out.website = websites[0];
  const emails = safeParseJson<string[]>(props.emails);
  if (Array.isArray(emails) && typeof emails[0] === 'string') out.email = emails[0];
  const socials = safeParseJson<Array<string | { url?: string }>>(props.socials);
  if (!out.website && Array.isArray(socials) && socials[0]) {
    const url = typeof socials[0] === 'string' ? socials[0] : socials[0].url;
    if (typeof url === 'string' && url) out['contact:website'] = url;
  }
  if (typeof props.opening_hours === 'string' && props.opening_hours) out.opening_hours = props.opening_hours;
  const brand = safeParseJson<{ names?: { primary?: string } }>(props.brand);
  if (brand?.names?.primary) out.brand = brand.names.primary;
  else if (typeof props.brand === 'string' && props.brand && !props.brand.startsWith('{')) out.brand = props.brand;
  return out;
}

function mapOverturePlaceTags(
  basicCat: string | undefined,
  taxonomyPrimary: string | undefined,
  name: string | undefined
): Record<string, string> | null {
  const raw = `${basicCat || ''} ${taxonomyPrimary || ''}`.toLowerCase();
  const toks = new Set(raw.split(/[^a-z0-9]+/).filter(Boolean));
  const has = (...keys: string[]) => keys.some((k) => toks.has(k));
  const phrase = (s: string) => raw.includes(s);
  const tags: Record<string, string> = {};
  if (name) tags.name = name;

  if (has('hospital') || phrase('medical_center') || phrase('medical_centre') || has('clinic') || has('medical') || has('health')) {
    tags.amenity = has('clinic') ? 'clinic' : 'hospital';
  } else if (has('dentist') || has('dental') || phrase('dental_clinic')) {
    tags.amenity = 'dentist';
  } else if (has('veterinary') || has('veterinarian') || phrase('animal_hospital')) {
    tags.amenity = 'veterinary';
  } else if (has('pharmacy') || has('drugstore') || has('chemist')) {
    tags.amenity = 'pharmacy';
  } else if (has('police')) {
    tags.amenity = 'police';
  } else if (has('fire_station') || phrase('fire_station') || phrase('fire_department')) {
    tags.amenity = 'fire_station';
  } else if (has('post_office') || phrase('post_office') || has('postal')) {
    tags.amenity = 'post_office';
  } else if (has('atm')) {
    tags.amenity = 'atm';
  } else if (has('bank') || has('financial') || has('finance') || has('credit_union')) {
    tags.amenity = 'bank';
  } else if (has('library')) {
    tags.amenity = 'library';
  } else if (has('cinema') || phrase('movie_theater') || phrase('movie_theatre')) {
    tags.amenity = 'cinema';
  } else if (has('theatre') || has('theater') || phrase('performing_arts')) {
    tags.amenity = 'theatre';
  } else if (has('museum')) {
    tags.tourism = 'museum';
  } else if (phrase('art_gallery') || (has('gallery') && !has('grocery'))) {
    tags.tourism = 'art_gallery';
  } else if (has('community_center') || phrase('community_center') || phrase('community_centre') || has('civic') || has('cultural') || phrase('cultural_center')) {
    tags.amenity = 'community_centre';
  } else if (phrase('place_of_worship') || has('church') || has('cathedral') || has('chapel') || has('mosque') || has('synagogue') || has('temple') || has('religious') || has('religion')) {
    tags.amenity = 'place_of_worship';
  } else if (has('kindergarten') || has('preschool') || has('childcare') || has('daycare')) {
    tags.amenity = 'kindergarten';
  } else if (has('university') || has('college')) {
    tags.amenity = has('university') ? 'university' : 'college';
  } else if (has('school') || has('education') || has('academy') || phrase('high_school') || phrase('elementary_school') || phrase('primary_school')) {
    tags.amenity = 'school';
  } else if (has('fuel') || phrase('gas_station') || has('petrol') || phrase('filling_station')) {
    tags.amenity = 'fuel';
  } else if (phrase('ev_charging') || phrase('charging_station') || phrase('electric_vehicle_charging') || has('charging')) {
    tags.amenity = 'charging_station';
  } else if (has('parking') || phrase('parking_lot') || phrase('parking_garage')) {
    tags.amenity = 'parking';
  } else if (phrase('bus_station') || (has('bus') && has('station'))) {
    tags.amenity = 'bus_station';
  } else if (has('bus_stop') || phrase('bus_stop')) {
    tags.highway = 'bus_stop';
  } else if (phrase('train_station') || phrase('railway_station') || phrase('railroad_station') || has('railway')) {
    tags.railway = 'station';
  } else if (has('airport') || has('aerodrome') || has('helipad') || phrase('airport_terminal')) {
    tags.aeroway = 'aerodrome';
  } else if (has('hotel')) {
    tags.tourism = 'hotel';
  } else if (has('motel')) {
    tags.tourism = 'motel';
  } else if (has('hostel')) {
    tags.tourism = 'hostel';
  } else if (phrase('guest_house') || phrase('bed_and_breakfast') || has('guesthouse')) {
    tags.tourism = 'guest_house';
  } else if (has('accommodation') || has('lodging') || has('resort')) {
    tags.tourism = 'hotel';
  } else if (has('zoo')) {
    tags.tourism = 'zoo';
  } else if (has('aquarium')) {
    tags.tourism = 'aquarium';
  } else if (has('theme_park') || phrase('theme_park') || phrase('amusement_park')) {
    tags.tourism = 'theme_park';
  } else if (has('water_park') || phrase('water_park')) {
    tags.tourism = 'attraction';
  } else if (has('viewpoint') || phrase('scenic_lookout') || phrase('observation_deck')) {
    tags.tourism = 'viewpoint';
  } else if (has('camp_site') || phrase('camp_site') || has('campground') || has('camping')) {
    tags.tourism = 'camp_site';
  } else if (has('caravan_site') || phrase('caravan_site') || phrase('rv_park')) {
    tags.tourism = 'caravan_site';
  } else if (has('picnic') || phrase('picnic_site') || phrase('picnic_area')) {
    tags.tourism = 'picnic_site';
  } else if (has('information') || phrase('visitor_center') || phrase('visitor_centre') || phrase('tourist_information')) {
    tags.tourism = 'information';
  } else if (has('attraction') || has('landmark') || has('monument') || phrase('tourist_attraction') || has('castle') || has('ruins')) {
    tags.tourism = 'attraction';
  } else if (has('cafe') || has('coffee') || has('coffee_shop') || phrase('coffee_shop')) {
    tags.amenity = 'cafe';
  } else if (has('fast_food') || phrase('fast_food') || has('burger') || has('pizza') || phrase('quick_service')) {
    tags.amenity = 'fast_food';
  } else if (has('restaurant') || has('bistro') || has('dining') || has('eatery') || has('food') || has('bakery') && has('cafe')) {
    tags.amenity = 'restaurant';
  } else if (has('pub') || has('brewery') || has('brewpub')) {
    tags.amenity = 'pub';
  } else if (has('bar') || has('nightclub') || has('cocktail')) {
    tags.amenity = 'bar';
  } else if (has('ice_cream') || phrase('ice_cream')) {
    tags.amenity = 'ice_cream';
  } else if (has('supermarket') || has('grocery') || has('groceries') || phrase('grocery_store')) {
    tags.shop = 'supermarket';
  } else if (has('convenience') || phrase('convenience_store') || phrase('mini_mart') || phrase('corner_store')) {
    tags.shop = 'convenience';
  } else if (has('department_store') || phrase('department_store')) {
    tags.shop = 'department_store';
  } else if (has('mall') || phrase('shopping_mall') || phrase('shopping_center') || phrase('shopping_centre')) {
    tags.shop = 'mall';
  } else if (has('bakery')) {
    tags.shop = 'bakery';
  } else if (phrase('auto_repair') || phrase('car_repair') || phrase('tire_shop') || has('automotive') || has('mechanic') || phrase('auto_shop')) {
    tags.shop = 'car_repair';
  } else if (phrase('car_wash') || phrase('carwash')) {
    tags.amenity = 'car_wash';
  } else if (phrase('car_dealer') || phrase('car_dealership') || phrase('new_car_dealer')) {
    tags.shop = 'car';
  } else if (phrase('car_rental') || phrase('rent_a_car')) {
    tags.amenity = 'car_rental';
  } else if (has('electronics') || phrase('electronics_store')) {
    tags.shop = 'electronics';
  } else if (phrase('mobile_phone') || phrase('cell_phone') || phrase('phone_store')) {
    tags.shop = 'mobile_phone';
  } else if (has('sports') || (has('sport') && !phrase('transport')) || phrase('sporting_goods')) {
    tags.shop = 'sports';
  } else if (has('bicycle') || has('bike') || phrase('bike_shop')) {
    tags.shop = 'bicycle';
  } else if (has('outdoor') || phrase('outdoor_gear')) {
    tags.shop = 'outdoor';
  } else if (has('clothing') || has('apparel') || has('fashion') || has('shoe') || has('shoes') || has('boutique')) {
    tags.shop = 'clothes';
  } else if (has('jewelry') || has('jewellery') || has('jeweler')) {
    tags.shop = 'jewelry';
  } else if (has('florist') || has('flower') || has('flowers')) {
    tags.shop = 'florist';
  } else if (has('bookstore') || has('books') || has('bookshop')) {
    tags.shop = 'books';
  } else if (has('hardware') || phrase('home_improvement') || phrase('hardware_store')) {
    tags.shop = 'doityourself';
  } else if (has('furniture') || phrase('home_goods') || phrase('home_furnishing')) {
    tags.shop = 'furniture';
  } else if (has('toy') || has('toys')) {
    tags.shop = 'toys';
  } else if (has('pet') || has('pets') || phrase('pet_store')) {
    tags.shop = 'pet';
  } else if (has('beauty') || has('cosmetics') || has('hairdresser') || has('barber') || has('salon') || has('spa') || has('nail')) {
    tags.shop = 'beauty';
  } else if (has('laundry') || phrase('dry_cleaning') || phrase('dry_cleaner')) {
    tags.shop = 'laundry';
  } else if (has('optical') || has('optician') || has('eyewear')) {
    tags.shop = 'optician';
  } else if (has('tobacco') || phrase('tobacco_shop')) {
    tags.shop = 'tobacco';
  } else if (has('alcohol') || has('liquor') || has('wine') || phrase('wine_shop') || phrase('liquor_store')) {
    tags.shop = 'alcohol';
  } else if (has('gift') || phrase('gift_shop')) {
    tags.shop = 'gift';
  } else if (has('stationery') || phrase('stationery_store')) {
    tags.shop = 'stationery';
  } else if (phrase('real_estate') || has('realtor')) {
    tags.office = 'estate_agent';
  } else if (phrase('travel_agency') || phrase('travel_agent')) {
    tags.shop = 'travel_agency';
  } else if (phrase('sports_centre') || phrase('sports_center') || has('gym') || has('fitness') || phrase('fitness_centre') || has('stadium') || has('arena')) {
    tags.leisure = has('stadium') ? 'stadium' : has('gym') || has('fitness') ? 'fitness_centre' : 'sports_centre';
  } else if (has('swimming') || phrase('swimming_pool') || phrase('pool')) {
    tags.leisure = 'swimming_pool';
  } else if (has('playground')) {
    tags.leisure = 'playground';
  } else if (has('golf') || phrase('golf_course')) {
    tags.leisure = 'golf_course';
  } else if (has('bowling') || phrase('bowling_alley')) {
    tags.leisure = 'bowling_alley';
  } else if (phrase('nature_reserve') || phrase('nature_preserve')) {
    tags.leisure = 'nature_reserve';
  } else if (has('garden') || phrase('botanical_garden')) {
    tags.leisure = 'garden';
  } else if (has('park')) {
    tags.leisure = 'park';
  } else if (has('office') || phrase('office') || has('company') || phrase('professional_services') || has('corporate') || phrase('coworking') || has('insurance') || has('lawyer') || has('accounting') || has('consulting')) {
    tags.office = 'yes';
  } else if (has('retail') || has('shop') || has('store')) {
    tags.shop = 'convenience';
  } else if (has('restaurant') || has('meal')) {
    tags.amenity = 'restaurant';
  } else {
    return null;
  }

  return tags;
}

function buildConnectorNodeArray(
  coords: OvertureGeomPt[],
  rawConnectors: unknown
): number[] {
  const n = coords.length;
  const nodes: number[] = new Array(n);
  for (let i = 0; i < n; i++) {
    nodes[i] = hashStringToId(`${coords[i].lat.toFixed(6)},${coords[i].lon.toFixed(6)}`, false);
  }
  const parsed = safeParseJson<Array<{ connector_id?: string; at?: number }>>(rawConnectors);
  if (!Array.isArray(parsed) || n < 2) return nodes;

  const cumDist: number[] = [0];
  let total = 0;
  for (let i = 1; i < n; i++) {
    total += Math.hypot(coords[i].lon - coords[i - 1].lon, coords[i].lat - coords[i - 1].lat);
    cumDist.push(total);
  }
  if (total <= 1e-12) return nodes;

  for (const conn of parsed) {
    if (!conn.connector_id || typeof conn.at !== 'number') continue;
    const cidNum = hashStringToId(`ovc_${conn.connector_id}`, false);
    const targetDist = Math.max(0, Math.min(1, conn.at)) * total;
    let bestIdx = 0;
    let bestDiff = Infinity;
    for (let i = 0; i < n; i++) {
      const diff = Math.abs(cumDist[i] - targetDist);
      if (diff < bestDiff) {
        bestDiff = diff;
        bestIdx = i;
      }
    }
    nodes[bestIdx] = cidNum;
  }
  return nodes;
}

function buildTransportSegmentTags(props: Record<string, string | number | boolean>): Record<string, string> | null {
  const subtype = String(props.subtype || '');
  const cls = String(props.class || '');
  const subclass = String(props.subclass || '');
  const name = extractName(props);

  if (subtype === 'rail') {
    const railFlags = safeParseJson<Array<{ values?: string[] }>>(props.rail_flags);
    const flagSet = new Set<string>();
    if (Array.isArray(railFlags)) {
      for (const rf of railFlags) {
        for (const v of rf.values || []) flagSet.add(v);
      }
    }
    if (props.is_underground === true || cls === 'subway' || subclass === 'subway' || flagSet.has('is_tunnel') || flagSet.has('is_underground')) return null;
    const tags: Record<string, string> = { 'overture:source': 'overture' };
    if (cls === 'tram' || subclass === 'tram') tags.railway = 'tram';
    else if (cls === 'light_rail' || subclass === 'light_rail') tags.railway = 'light_rail';
    else if (cls === 'narrow_gauge' || subclass === 'narrow_gauge') tags.railway = 'narrow_gauge';
    else if (cls === 'funicular' || subclass === 'funicular') tags.railway = 'funicular';
    else if (cls === 'monorail' || subclass === 'monorail') tags.railway = 'monorail';
    else tags.railway = 'rail';
    if (name) tags.name = name;
    const serviceMap: Record<string, string> = {
      spur: 'spur', siding: 'siding', yard: 'yard', crossover: 'crossover',
      main: 'main', industrial: 'industrial', siding_yard: 'yard',
    };
    if (serviceMap[subclass]) tags.service = serviceMap[subclass];
    else if (typeof props.service === 'string' && props.service) tags.service = props.service;
    const usage = typeof props.rail_usage === 'string' ? props.rail_usage : typeof props.usage === 'string' ? props.usage : '';
    if (usage) tags.usage = usage;
    const gauge = typeof props.gauge === 'number' ? props.gauge : typeof props.rail_gauge === 'number' ? props.rail_gauge : undefined;
    if (typeof gauge === 'number' && gauge > 0) tags.gauge = String(Math.round(gauge));
    if (flagSet.has('is_electrified') || flagSet.has('electrified')) tags.electrified = 'yes';
    if (flagSet.has('is_bridge') || flagSet.has('is_viaduct')) tags.bridge = 'yes';
    const railSpeeds = safeParseJson<Array<{ max_speed?: { value?: number; unit?: string } }>>(props.speed_limits);
    if (Array.isArray(railSpeeds) && typeof railSpeeds[0]?.max_speed?.value === 'number') {
      const v = railSpeeds[0].max_speed.value;
      const kmh = railSpeeds[0].max_speed.unit === 'mph' ? Math.round(v * 1.60934) : Math.round(v);
      if (kmh >= 5) tags.maxspeed = String(kmh);
    }
    return tags;
  }

  if (subtype !== 'road') return null;
  if (props.is_underground === true) return null;

  const roadFlags = safeParseJson<Array<{ values?: string[] }>>(props.road_flags);
  const flagSet = new Set<string>();
  if (Array.isArray(roadFlags)) {
    for (const rf of roadFlags) {
      for (const v of rf.values || []) flagSet.add(v);
    }
  }
  if (flagSet.has('is_tunnel') || flagSet.has('is_underground')) return null;

  const hwClassMap: Record<string, string> = {
    motorway: 'motorway',
    trunk: 'trunk',
    primary: 'primary',
    secondary: 'secondary',
    tertiary: 'tertiary',
    unclassified: 'unclassified',
    residential: 'residential',
    living_street: 'living_street',
    service: 'service',
    track: 'track',
    footway: 'footway',
    pedestrian: 'pedestrian',
    cycleway: 'cycleway',
    path: 'path',
    steps: 'steps',
    bridleway: 'bridleway',
  };
  let hw = hwClassMap[cls] || 'unclassified';
  if (subclass === 'link' && (hw === 'motorway' || hw === 'trunk' || hw === 'primary' || hw === 'secondary' || hw === 'tertiary')) {
    hw = `${hw}_link`;
  }

  const tags: Record<string, string> = {
    highway: hw,
    'overture:source': 'overture',
  };
  if (name) tags.name = name;
  if (subclass === 'alley' || subclass === 'driveway' || subclass === 'parking_aisle') {
    tags.service = subclass;
  }

  const routes = safeParseJson<Array<{ ref?: string; name?: string }>>(props.routes);
  if (Array.isArray(routes) && routes[0]) {
    if (routes[0].ref) tags.ref = routes[0].ref;
    if (!tags.name && routes[0].name) tags.name = routes[0].name;
  }

  const surfaces = safeParseJson<Array<{ value?: string }>>(props.road_surface);
  if (Array.isArray(surfaces) && surfaces[0]?.value) {
    const sv = surfaces[0].value;
    if (sv === 'paved' || sv === 'asphalt') tags.surface = 'asphalt';
    else if (
      sv === 'concrete' || sv === 'paving_stones' || sv === 'cobblestone' || sv === 'sett' ||
      sv === 'compacted' || sv === 'unpaved' || sv === 'gravel' || sv === 'dirt' || sv === 'ground' ||
      sv === 'sand' || sv === 'grass' || sv === 'stone' || sv === 'bricks' || sv === 'wood' || sv === 'metal'
    ) {
      tags.surface = sv;
    }
  }

  const widths = safeParseJson<Array<{ value?: number }>>(props.width_rules);
  if (Array.isArray(widths) && typeof widths[0]?.value === 'number' && widths[0].value > 1.5) {
    tags.width = String(Math.round(widths[0].value * 10) / 10);
  }

  const speeds = safeParseJson<Array<{ max_speed?: { value?: number; unit?: string } }>>(props.speed_limits);
  if (Array.isArray(speeds) && typeof speeds[0]?.max_speed?.value === 'number') {
    const v = speeds[0].max_speed.value;
    const kmh = speeds[0].max_speed.unit === 'mph' ? Math.round(v * 1.60934) : Math.round(v);
    if (kmh >= 5 && kmh <= 150) tags.maxspeed = String(kmh);
  }

  const access = safeParseJson<Array<{ access_type?: string; when?: { heading?: string; mode?: string[] } }>>(
    props.access_restrictions
  );
  if (Array.isArray(access)) {
    for (const rule of access) {
      if (rule.access_type !== 'denied') continue;
      if (rule.when?.heading === 'backward' && (!rule.when.mode || rule.when.mode.includes('motor_vehicle'))) {
        tags.oneway = 'yes';
      } else if (rule.when?.heading === 'forward' && (!rule.when.mode || rule.when.mode.includes('motor_vehicle'))) {
        tags.oneway = '-1';
      }
    }
  }

  if (flagSet.has('is_bridge') || flagSet.has('is_viaduct')) {
    tags.bridge = 'yes';
  }
  if (flagSet.has('is_roundabout')) {
    tags.junction = 'roundabout';
  }
  if (flagSet.has('is_private') || flagSet.has('is_restricted')) {
    tags.access = 'private';
  }
  if (subclass === 'ramp') {
    tags.highway = 'service';
  }
  if (typeof props.sidewalk === 'boolean' && props.sidewalk) {
    tags.sidewalk = 'yes';
  }

  return tags;
}

export async function fetchOvertureBundle(params: {
  south: number;
  west: number;
  north: number;
  east: number;
  includeTransport: boolean;
  includeBuildings: boolean;
  includeBase: boolean;
  includePlaces: boolean;
  timeoutMs?: number;
}): Promise<OvertureBundle> {
  const { south, west, north, east, includeTransport, includeBuildings, includeBase, includePlaces } = params;
  const timeoutMs = params.timeoutMs ?? 8000;
  const release = await getLatestOvertureRelease(3000);

  let failedTiles = 0;
  const onFail = () => {
    failedTiles++;
  };

  const z14Tiles = tilesForBbox(south, west, north, east, 14, 196);
  const z13Tiles = tilesForBbox(south, west, north, east, 13, 81);

  const padLat = Math.max(0.0008, (north - south) * 0.15);
  const padLon = Math.max(0.0012, (east - west) * 0.15);
  const pSouth = south - padLat;
  const pNorth = north + padLat;
  const pWest = west - padLon;
  const pEast = east + padLon;

  const [bTiles, tTiles, pTiles, baseTiles] = await Promise.all([
    includeBuildings
      ? Promise.all(z14Tiles.map(async (t) => ({ ...t, vt: await decodeTile(getPmArchive(release, 'buildings'), t.z, t.tx, t.ty, timeoutMs, onFail) })))
      : Promise.resolve([]),
    includeTransport
      ? Promise.all(z14Tiles.map(async (t) => ({ ...t, vt: await decodeTile(getPmArchive(release, 'transportation'), t.z, t.tx, t.ty, timeoutMs, onFail) })))
      : Promise.resolve([]),
    includePlaces
      ? Promise.all(z14Tiles.map(async (t) => ({ ...t, vt: await decodeTile(getPmArchive(release, 'places'), t.z, t.tx, t.ty, timeoutMs, onFail) })))
      : Promise.resolve([]),
    includeBase
      ? Promise.all(z13Tiles.map(async (t) => ({ ...t, vt: await decodeTile(getPmArchive(release, 'base'), t.z, t.tx, t.ty, timeoutMs, onFail) })))
      : Promise.resolve([]),
  ]);

  // 1. Buildings + OSM enrichments (both ways and multipolygon relations)
  const osmBuildingEnrichments = new Map<number, OvertureBuildingMeta>();
  const osmRelationBuildingEnrichments = new Map<number, OvertureBuildingMeta>();
  const bestBuildingById = new Map<string, OvertureParsedBuilding>();
  const mergeBuildingMeta = (prev: OvertureBuildingMeta | undefined, next: OvertureBuildingMeta): OvertureBuildingMeta => ({
    height: next.height ?? prev?.height,
    minHeight: next.minHeight ?? prev?.minHeight,
    numFloors: next.numFloors ?? prev?.numFloors,
    subtype: next.subtype ?? prev?.subtype,
    bclass: next.bclass ?? prev?.bclass,
    facadeColor: next.facadeColor ?? prev?.facadeColor,
    roofColor: next.roofColor ?? prev?.roofColor,
    roofShape: next.roofShape ?? prev?.roofShape,
    roofHeight: next.roofHeight ?? prev?.roofHeight,
    facadeMaterial: next.facadeMaterial ?? prev?.facadeMaterial,
    roofMaterial: next.roofMaterial ?? prev?.roofMaterial,
    name: next.name ?? prev?.name,
  });

  for (const tile of bTiles) {
    const layer = tile.vt?.layers.building;
    if (!layer) continue;
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i);
      const props = f.properties;
      if (props.is_underground === true) continue;

      const overtureId = String(props.id || `${tile.tx}_${tile.ty}_${i}`);
      const osmRefs = extractOsmRefsFromSources(props.sources);
      const hasOsmRef = osmRefs.wayIds.length > 0 || osmRefs.relIds.length > 0 || osmRefs.anyOsm;
      const sourceName = String(props['@geometry_source'] || (hasOsmRef ? 'OpenStreetMap' : 'Overture ML'));
      const height = typeof props.height === 'number' && props.height > 1 ? props.height : undefined;
      const minHeight = typeof props.min_height === 'number' && props.min_height > 0 ? props.min_height : undefined;
      const numFloors = typeof props.num_floors === 'number' && props.num_floors >= 1 ? Math.round(props.num_floors) : undefined;
      const subtype = typeof props.subtype === 'string' ? props.subtype : undefined;
      const bclass = typeof props.class === 'string' ? props.class : undefined;
      const facadeColor = typeof props.facade_color === 'string' ? props.facade_color : undefined;
      const roofColor = typeof props.roof_color === 'string' ? props.roof_color : undefined;
      const roofShape = typeof props.roof_shape === 'string' ? props.roof_shape : undefined;
      const roofHeight = typeof props.roof_height === 'number' && props.roof_height > 0.3 ? props.roof_height : undefined;
      const facadeMaterial = typeof props.facade_material === 'string' ? props.facade_material : undefined;
      const roofMaterial = typeof props.roof_material === 'string' ? props.roof_material : undefined;
      const name = extractName(props);
      const meta: OvertureBuildingMeta = {
        height,
        minHeight,
        numFloors,
        subtype,
        bclass,
        facadeColor,
        roofColor,
        roofShape,
        roofHeight,
        facadeMaterial,
        roofMaterial,
        name,
      };

      for (const wid of osmRefs.wayIds) {
        osmBuildingEnrichments.set(wid, mergeBuildingMeta(osmBuildingEnrichments.get(wid), meta));
      }
      for (const rid of osmRefs.relIds) {
        osmRelationBuildingEnrichments.set(rid, mergeBuildingMeta(osmRelationBuildingEnrichments.get(rid), meta));
      }

      const parts = featurePolygonParts(f, tile.tx, tile.ty, tile.z);
      for (let ri = 0; ri < parts.length; ri++) {
        const ring = parts[ri].outer;
        if (!coordsBboxOverlaps(ring, pSouth, pWest, pNorth, pEast)) continue;
        const areaApprox = ringAreaDegSq(ring);
        const key = parts.length > 1 ? `${overtureId}_${ri}` : overtureId;
        const existing = bestBuildingById.get(key);
        if (existing && existing.areaApprox >= areaApprox) continue;

        const tags: Record<string, string> = {
          building: mapOvertureBuildingToOsmTag(subtype, bclass),
          'overture:source': sourceName,
        };
        if (!hasOsmRef || sourceName !== 'OpenStreetMap') {
          tags['overture:ml'] = 'yes';
        }
        if (height !== undefined) tags.height = String(Math.round(height * 10) / 10);
        if (minHeight !== undefined) tags.min_height = String(Math.round(minHeight * 10) / 10);
        if (numFloors !== undefined) tags['building:levels'] = String(numFloors);
        if (facadeColor) tags['building:colour'] = facadeColor;
        if (roofColor) tags['roof:colour'] = roofColor;
        if (roofShape) tags['roof:shape'] = roofShape;
        if (roofHeight !== undefined) tags['roof:height'] = String(Math.round(roofHeight * 10) / 10);
        if (facadeMaterial) tags['building:material'] = facadeMaterial;
        if (roofMaterial) tags['roof:material'] = roofMaterial;
        if (name) tags.name = name;

        bestBuildingById.set(key, {
          overtureId: key,
          areaApprox,
          osmWayIds: osmRefs.wayIds,
          osmRelIds: osmRefs.relIds,
          sourceName,
          ring,
          holes: parts[ri].holes.length > 0 ? parts[ri].holes : undefined,
          tags,
          meta,
        });
      }
    }
  }

  // 1b. Building parts (multi-tier heights, domes, spires, towers)
  const bestPartById = new Map<string, { areaApprox: number; ring: OvertureGeomPt[]; holes?: OvertureGeomPt[][]; tags: Record<string, string> }>();
  for (const tile of bTiles) {
    const partLayer = tile.vt?.layers.building_part;
    if (!partLayer) continue;
    for (let i = 0; i < partLayer.length; i++) {
      const f = partLayer.feature(i);
      const props = f.properties;
      if (props.is_underground === true) continue;
      const partId = String(props.id || `bp_${tile.tx}_${tile.ty}_${i}`);
      const height = typeof props.height === 'number' && props.height > 1 ? props.height : undefined;
      const minHeight = typeof props.min_height === 'number' && props.min_height > 0 ? props.min_height : undefined;
      const numFloors = typeof props.num_floors === 'number' && props.num_floors >= 1 ? Math.round(props.num_floors) : undefined;
      const facadeColor = typeof props.facade_color === 'string' ? props.facade_color : undefined;
      const roofColor = typeof props.roof_color === 'string' ? props.roof_color : undefined;
      const roofShape = typeof props.roof_shape === 'string' ? props.roof_shape : undefined;
      const roofHeight = typeof props.roof_height === 'number' && props.roof_height > 0.3 ? props.roof_height : undefined;
      const facadeMaterial = typeof props.facade_material === 'string' ? props.facade_material : undefined;
      const roofMaterial = typeof props.roof_material === 'string' ? props.roof_material : undefined;
      if (!height && !numFloors && !roofShape && !facadeColor && !roofColor && !facadeMaterial && !roofMaterial) continue;
      const parts = featurePolygonParts(f, tile.tx, tile.ty, tile.z);
      for (let ri = 0; ri < parts.length; ri++) {
        const ring = parts[ri].outer;
        if (!coordsBboxOverlaps(ring, pSouth, pWest, pNorth, pEast)) continue;
        const areaApprox = ringAreaDegSq(ring);
        const key = parts.length > 1 ? `${partId}_${ri}` : partId;
        const existing = bestPartById.get(key);
        if (existing && existing.areaApprox >= areaApprox) continue;
        const tags: Record<string, string> = { 'building:part': 'yes', 'overture:source': 'overture' };
        if (height !== undefined) tags.height = String(Math.round(height * 10) / 10);
        if (minHeight !== undefined) tags.min_height = String(Math.round(minHeight * 10) / 10);
        if (numFloors !== undefined) tags['building:levels'] = String(numFloors);
        if (facadeColor) tags['building:colour'] = facadeColor;
        if (roofColor) tags['roof:colour'] = roofColor;
        if (roofShape) tags['roof:shape'] = roofShape;
        if (roofHeight !== undefined) tags['roof:height'] = String(Math.round(roofHeight * 10) / 10);
        if (facadeMaterial) tags['building:material'] = facadeMaterial;
        if (roofMaterial) tags['roof:material'] = roofMaterial;
        bestPartById.set(key, { areaApprox, ring, holes: parts[ri].holes.length > 0 ? parts[ri].holes : undefined, tags });
      }
    }
  }
  const buildingParts: OverpassCompatElement[] = [];
  for (const [key, bp] of bestPartById.entries()) {
    buildingParts.push({
      type: 'way',
      id: hashStringToId(`ovbp_${key}`, true),
      tags: bp.tags,
      geometry: bp.ring,
      holes: bp.holes,
    });
  }

  const buildings: OverpassCompatElement[] = [];
  const mlBuildings: OverpassCompatElement[] = [];
  const buildingOsmWayIds = new Map<number, number[]>();
  const buildingOsmRelIds = new Map<number, number[]>();
  for (const b of bestBuildingById.values()) {
    const id = hashStringToId(`ovb_${b.overtureId}`, true);
    const el: OverpassCompatElement = {
      type: 'way',
      id,
      tags: b.tags,
      geometry: b.ring,
      holes: b.holes,
    };
    buildings.push(el);
    if (b.osmWayIds.length > 0) {
      buildingOsmWayIds.set(id, b.osmWayIds);
    }
    if (b.osmRelIds.length > 0) {
      buildingOsmRelIds.set(id, b.osmRelIds);
    }
    if ((b.osmWayIds.length === 0 && b.osmRelIds.length === 0) || b.sourceName !== 'OpenStreetMap') {
      mlBuildings.push(el);
    }
  }

  // 2. Transportation (for Overture standalone & fallback)
  const bestSegById = new Map<string, OvertureParsedSegment>();
  for (const tile of tTiles) {
    const layer = tile.vt?.layers.segment;
    if (!layer) continue;
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i);
      const props = f.properties;
      const tags = buildTransportSegmentTags(props);
      if (!tags) continue;
      const lines = featureLinesToLatLon(f, tile.tx, tile.ty, tile.z);
      const segId = String(props.id || `${tile.tx}_${tile.ty}_${i}`);
      for (let li = 0; li < lines.length; li++) {
        const coords = lines[li];
        if (!coordsBboxOverlaps(coords, pSouth, pWest, pNorth, pEast)) continue;
        const lenApprox = lineLengthDeg(coords);
        const key = lines.length > 1 ? `${segId}_${li}` : segId;
        const prev = bestSegById.get(key);
        if (prev && prev.lenApprox >= lenApprox) continue;
        bestSegById.set(key, {
          overtureId: key,
          lenApprox,
          coords,
          nodes: buildConnectorNodeArray(coords, props.connectors),
          tags,
        });
      }
    }
  }
  const roadsAndRails: OverpassCompatElement[] = [];
  for (const seg of bestSegById.values()) {
    roadsAndRails.push({
      type: 'way',
      id: hashStringToId(`ovr_${seg.overtureId}`, true),
      tags: seg.tags,
      nodes: seg.nodes,
      geometry: seg.coords,
    });
  }

  // 3. Places (POIs from Meta/Microsoft)
  const seenPoiIds = new Set<string>();
  const places: OverpassCompatElement[] = [];
  const parsedPois: OvertureParsedPoi[] = [];
  for (const tile of pTiles) {
    const layer = tile.vt?.layers.place;
    if (!layer) continue;
    for (let i = 0; i < layer.length; i++) {
      const f = layer.feature(i);
      const props = f.properties;
      const overtureId = String(props.id || `${tile.tx}_${tile.ty}_${i}`);
      if (seenPoiIds.has(overtureId)) continue;
      const confidence = typeof props.confidence === 'number' ? props.confidence : 0.5;
      if (confidence < 0.2) continue;

      const geo = f.toGeoJSON(tile.tx, tile.ty, tile.z).geometry;
      if (!geo || geo.type !== 'Point' || !Array.isArray(geo.coordinates)) continue;
      const [lon, lat] = geo.coordinates;
      if (lat < south || lat > north || lon < west || lon > east) continue;

      const tax = safeParseJson<{ primary?: string; alternates?: string[] }>(props.taxonomy);
      const name = extractName(props);
      const tags = mapOverturePlaceTags(
        typeof props.basic_category === 'string' ? props.basic_category : undefined,
        tax?.primary,
        name
      );
      if (!tags) continue;
      Object.assign(tags, extractOverturePlaceContacts(props));
      if (!tags.name && tags.brand) tags.name = tags.brand;
      seenPoiIds.add(overtureId);
      parsedPois.push({ overtureId, lat, lon, tags, confidence });
    }
  }
  parsedPois.sort((a, b) => b.confidence - a.confidence);
  for (const poi of parsedPois.slice(0, 2400)) {
    places.push({
      type: 'node',
      id: hashStringToId(`ovp_${poi.overtureId}`, true),
      lat: poi.lat,
      lon: poi.lon,
      tags: poi.tags,
    });
  }

  // 4. Base layer (water, parks/forests, landuse zones, parkings, platforms, fountains, barriers, trees, props)
  const bestGreenById = new Map<string, OvertureParsedGreen>();
  const bestWaterById = new Map<string, OvertureParsedGreen>();
  const bestWaterLineById = new Map<string, { overtureId: string; lenApprox: number; coords: OvertureGeomPt[]; tags: Record<string, string>; osmWayIds: number[]; osmRelIds: number[] }>();
  const bestLandZoneById = new Map<string, OvertureParsedGreen>();
  const bestParkingById = new Map<string, OvertureParsedGreen>();
  const bestPlatformById = new Map<string, OvertureParsedGreen>();
  const bestFountainById = new Map<string, OvertureParsedGreen>();
  const bestTreeRowById = new Map<string, { overtureId: string; lenApprox: number; coords: OvertureGeomPt[]; tags: Record<string, string>; osmWayIds: number[]; osmRelIds: number[] }>();
  const bestBarrierById = new Map<string, { lenApprox: number; coords: OvertureGeomPt[]; tags: Record<string, string>; osmWayIds: number[]; osmRelIds: number[] }>();
  const bestPowerLineById = new Map<string, { overtureId: string; lenApprox: number; coords: OvertureGeomPt[]; tags: Record<string, string>; osmWayIds: number[]; osmRelIds: number[] }>();
  const bestPowerAreaById = new Map<string, OvertureParsedGreen>();
  const bestWaterPipeById = new Map<string, { overtureId: string; lenApprox: number; coords: OvertureGeomPt[]; tags: Record<string, string>; osmWayIds: number[]; osmRelIds: number[] }>();
  const bestWaterAreaById = new Map<string, OvertureParsedGreen>();
  const parkingNodes: Array<{ el: OverpassCompatElement; osmRefs: { wayIds: number[]; relIds: number[] } }> = [];
  const infraNodes: OverpassCompatElement[] = [];
  const seenInfraIds = new Set<string>();
  const elementOsmRefs = new Map<number, { wayIds: number[]; relIds: number[] }>();

  for (const tile of baseTiles) {
    if (!tile.vt) continue;

    // 4a. Water polygons & linear waterways (lakes, rivers, ponds, reservoirs, canals, streams)
    const waterLayer = tile.vt.layers.water;
    if (waterLayer) {
      for (let i = 0; i < waterLayer.length; i++) {
        const f = waterLayer.feature(i);
        const props = f.properties;
        const subtype = String(props.subtype || '');
        const cls = String(props.class || '');
        const srcTags = safeParseJson<Record<string, string>>(props.source_tags);
        if (props.is_underground === true || props.is_indoor === true) continue;
        const isPool = cls === 'swimming_pool' || subtype === 'swimming_pool' || srcTags?.leisure === 'swimming_pool';
        if (isPool && (srcTags?.indoor === 'yes' || srcTags?.location === 'indoor' || srcTags?.location === 'underground')) continue;
        const wid = String(props.id || `w_${tile.tx}_${tile.ty}_${i}`);
        const waterName = extractName(props);
        const osmRefs = extractOsmRefsFromSources(props.sources);

        const parts = featurePolygonParts(f, tile.tx, tile.ty, tile.z);
        if (parts.length > 0) {
          const wTags: Record<string, string> = isPool ? { leisure: 'swimming_pool' } : { natural: 'water' };
          if (!isPool && (cls || subtype)) wTags.water = cls || subtype;
          if (waterName) wTags.name = waterName;
          for (let ri = 0; ri < parts.length; ri++) {
            const ring = parts[ri].outer;
            if (!coordsBboxOverlaps(ring, pSouth, pWest, pNorth, pEast)) continue;
            const areaApprox = ringAreaDegSq(ring);
            const key = parts.length > 1 ? `${wid}_${ri}` : wid;
            const prev = bestWaterById.get(key);
            if (prev && prev.areaApprox >= areaApprox) continue;
            bestWaterById.set(key, {
              overtureId: key,
              areaApprox,
              ring,
              holes: parts[ri].holes.length > 0 ? parts[ri].holes : undefined,
              tags: wTags,
              osmWayIds: osmRefs.wayIds,
              osmRelIds: osmRefs.relIds,
            });
          }
          continue;
        }

        const wwKind =
          cls === 'river' || subtype === 'river'
            ? 'river'
            : cls === 'canal' || subtype === 'canal'
              ? 'canal'
              : cls === 'stream' || subtype === 'stream'
                ? 'stream'
                : cls === 'drain' || subtype === 'drain'
                  ? 'drain'
                  : cls === 'ditch' || subtype === 'ditch'
                    ? 'ditch'
                    : null;
        if (wwKind) {
          const lines = featureLinesToLatLon(f, tile.tx, tile.ty, tile.z);
          const wlTags: Record<string, string> = { waterway: wwKind };
          if (waterName) wlTags.name = waterName;
          for (let li = 0; li < lines.length; li++) {
            const coords = lines[li];
            if (!coordsBboxOverlaps(coords, pSouth, pWest, pNorth, pEast)) continue;
            const lenApprox = lineLengthDeg(coords);
            const key = lines.length > 1 ? `${wid}_${li}` : wid;
            const prev = bestWaterLineById.get(key);
            if (prev && prev.lenApprox >= lenApprox) continue;
            bestWaterLineById.set(key, {
              overtureId: key,
              lenApprox,
              coords,
              tags: wlTags,
              osmWayIds: osmRefs.wayIds,
              osmRelIds: osmRefs.relIds,
            });
          }
        }
      }
    }

    // 4b. Land use, land cover & land polygons / trees / tree_rows
    for (const layerName of ['land_use', 'land', 'land_cover'] as const) {
      const layer = tile.vt.layers[layerName];
      if (!layer) continue;
      for (let i = 0; i < layer.length; i++) {
        const f = layer.feature(i);
        const props = f.properties;
        const subtype = String(props.subtype || '');
        const cls = String(props.class || '');
        const name = extractName(props);
        const lid = String(props.id || `${layerName}_${tile.tx}_${tile.ty}_${i}`);
        const osmRefs = extractOsmRefsFromSources(props.sources);

        if (subtype === 'tree' && cls === 'tree') {
          if (seenInfraIds.has(`lt_${lid}`)) continue;
          const geo = f.toGeoJSON(tile.tx, tile.ty, tile.z).geometry;
          if (geo && geo.type === 'Point' && Array.isArray(geo.coordinates)) {
            const [lon, lat] = geo.coordinates;
            if (lat >= south && lat <= north && lon >= west && lon <= east) {
              seenInfraIds.add(`lt_${lid}`);
              infraNodes.push({
                type: 'node',
                id: hashStringToId(`ovlt_${lid}`, true),
                lat,
                lon,
                tags: { natural: 'tree' },
              });
            }
          }
          continue;
        }

        if (subtype === 'tree' && cls === 'tree_row') {
          const lines = featureLinesToLatLon(f, tile.tx, tile.ty, tile.z);
          for (let li = 0; li < lines.length; li++) {
            const coords = lines[li];
            if (!coordsBboxOverlaps(coords, pSouth, pWest, pNorth, pEast)) continue;
            const lenApprox = lineLengthDeg(coords);
            const key = lines.length > 1 ? `${lid}_${li}` : lid;
            const prev = bestTreeRowById.get(key);
            if (!prev || prev.lenApprox < lenApprox) {
              bestTreeRowById.set(key, {
                overtureId: key,
                lenApprox,
                coords,
                tags: { natural: 'tree_row' },
                osmWayIds: osmRefs.wayIds,
                osmRelIds: osmRefs.relIds,
              });
            }
          }
          continue;
        }

        let greenTag: Record<string, string> | null = null;
        let zoneTag: Record<string, string> | null = null;
        let waterTag: Record<string, string> | null = null;
        let parkingTag: Record<string, string> | null = null;
        const subOrCls = subtype || cls;
        const landKind = cls && subtype && cls !== subtype ? `${cls}:${subtype}` : subOrCls;

        if (props.is_underground === true || props.is_indoor === true) continue;
        if (subtype === 'water' || cls === 'water' || cls === 'basin' || cls === 'reservoir' || cls === 'pond' || cls === 'lake') {
          waterTag = { natural: 'water', water: cls || subtype };
        } else if (cls === 'swimming_pool' || subtype === 'swimming_pool') {
          greenTag = { leisure: 'swimming_pool' };
        } else if (subtype === 'forest' || cls === 'wood' || cls === 'forest') {
          greenTag = { landuse: 'forest' };
        } else if (cls === 'garden' || subtype === 'garden') {
          greenTag = { leisure: 'garden' };
        } else if (cls === 'playground' || subtype === 'playground' || (cls === 'recreation' && subtype === 'playground')) {
          greenTag = { leisure: 'playground' };
        } else if (cls === 'dog_park' || subtype === 'dog_park') {
          greenTag = { leisure: 'dog_park' };
        } else if (cls === 'park' || subtype === 'park') {
          greenTag = { leisure: 'park' };
        } else if (cls === 'nature_reserve' || cls === 'protected_area' || cls === 'national_park' || phraseLike(landKind, 'nature_reserve')) {
          greenTag = { leisure: 'nature_reserve' };
        } else if (cls === 'recreation_ground' || cls === 'village_green' || cls === 'common' || subtype === 'recreation_ground') {
          greenTag = { landuse: cls === 'village_green' ? 'village_green' : 'recreation_ground' };
        } else if (cls === 'orchard' || subtype === 'orchard') {
          greenTag = { landuse: 'orchard' };
        } else if (cls === 'allotments' || cls === 'allotment' || subtype === 'allotments') {
          greenTag = { landuse: 'allotments' };
        } else if (cls === 'farmland' || cls === 'farm' || cls === 'vineyard' || cls === 'plant_nursery' || subtype === 'farmland') {
          greenTag = { landuse: 'farmland' };
        } else if (cls === 'farmyard' || subtype === 'farmyard') {
          greenTag = { landuse: 'farmyard' };
        } else if (cls === 'meadow' || subtype === 'meadow') {
          greenTag = { landuse: 'meadow' };
        } else if (cls === 'grass' || cls === 'grassland' || cls === 'lawn' || subtype === 'grass' || subtype === 'grassland') {
          greenTag = { landuse: 'grass' };
        } else if (cls === 'scrub' || substCheck(cls, subtype, 'scrub')) {
          greenTag = { natural: 'scrub' };
        } else if (cls === 'heath' || substCheck(cls, subtype, 'heath')) {
          greenTag = { natural: 'heath' };
        } else if (cls === 'wetland' || cls === 'marsh' || cls === 'bog' || cls === 'fen' || substCheck(cls, subtype, 'wetland')) {
          greenTag = { natural: 'wetland' };
        } else if (cls === 'cemetery' || subtype === 'cemetery') {
          greenTag = { landuse: 'cemetery' };
        } else if (cls === 'pitch' || cls === 'stadium' || cls === 'sports_centre' || cls === 'sports' || cls === 'sports_field' || cls === 'golf_course' || subtype === 'sports' || subtype === 'pitch' || subtype === 'golf_course') {
          if (cls === 'stadium') zoneTag = { leisure: 'stadium' };
          else if (cls === 'sports_centre' || cls === 'sports') zoneTag = { leisure: 'sports_centre' };
          else if (cls === 'golf_course' || subtype === 'golf_course') zoneTag = { leisure: 'golf_course' };
          else zoneTag = { leisure: 'pitch' };
        } else if (cls === 'beach' || subtype === 'beach') {
          zoneTag = { natural: 'beach' };
        } else if (cls === 'sand' || subtype === 'sand') {
          zoneTag = { natural: 'sand' };
        } else if (cls === 'dune' || substCheck(cls, subtype, 'dune')) {
          zoneTag = { natural: 'dune' };
        } else if (cls === 'rock' || cls === 'bare_rock' || cls === 'scree' || cls === 'stone' || substCheck(cls, subtype, 'rock')) {
          zoneTag = { natural: 'rock' };
        } else if (cls === 'industrial' || subtype === 'industrial') {
          zoneTag = { landuse: 'industrial' };
        } else if (cls === 'commercial' || subtype === 'commercial') {
          zoneTag = { landuse: 'commercial' };
        } else if (cls === 'retail' || subtype === 'retail') {
          zoneTag = { landuse: 'retail' };
        } else if (cls === 'residential' || subtype === 'residential') {
          zoneTag = { landuse: 'residential' };
        } else if (cls === 'construction' || cls === 'brownfield' || cls === 'greenfield' || cls === 'landfill' || cls === 'quarry' || cls === 'railway' || cls === 'military' || cls === 'religious' || cls === 'education' || cls === 'hospital' || cls === 'hospital_grounds' || cls === 'aerodrome' || cls === 'airport' || cls === 'marina' || cls === 'parking' || cls === 'parking_lot' || subtype === 'construction') {
          if (cls === 'parking' || cls === 'parking_lot') parkingTag = { amenity: 'parking' };
          else if (cls === 'aerodrome' || cls === 'airport') zoneTag = { aeroway: 'aerodrome' };
          else if (cls === 'marina') zoneTag = { leisure: 'marina' };
          else if (cls === 'hospital' || cls === 'hospital_grounds') zoneTag = { landuse: 'hospital' };
          else if (cls === 'education') zoneTag = { landuse: 'education' };
          else if (cls === 'religious') zoneTag = { landuse: 'religious' };
          else if (cls === 'military') zoneTag = { landuse: 'military' };
          else if (cls === 'railway') zoneTag = { landuse: 'railway' };
          else if (cls === 'quarry') zoneTag = { landuse: 'quarry' };
          else if (cls === 'landfill') zoneTag = { landuse: 'landfill' };
          else if (cls === 'brownfield') zoneTag = { landuse: 'brownfield' };
          else if (cls === 'greenfield') zoneTag = { landuse: 'greenfield' };
          else zoneTag = { landuse: 'construction' };
        } else if (cls === 'plaza' || cls === 'pedestrian' || subtype === 'pedestrian' || cls === 'square') {
          zoneTag = { highway: 'pedestrian', area: 'yes' };
        } else if (cls === 'parking' || cls === 'parking_lot') {
          if (props.is_underground === true) continue;
          parkingTag = { amenity: 'parking' };
        } else {
          continue;
        }

        const parts = featurePolygonParts(f, tile.tx, tile.ty, tile.z);
        for (let ri = 0; ri < parts.length; ri++) {
          const ring = parts[ri].outer;
          if (!coordsBboxOverlaps(ring, pSouth, pWest, pNorth, pEast)) continue;
          const areaApprox = ringAreaDegSq(ring);
          const key = parts.length > 1 ? `${lid}_${ri}` : lid;
          const holes = parts[ri].holes.length > 0 ? parts[ri].holes : undefined;
          if (waterTag) {
            if (name) waterTag = { ...waterTag, name };
            const prev = bestWaterById.get(key);
            if (!prev || prev.areaApprox < areaApprox) {
              bestWaterById.set(key, {
                overtureId: key,
                areaApprox,
                ring,
                holes,
                tags: waterTag,
                osmWayIds: osmRefs.wayIds,
                osmRelIds: osmRefs.relIds,
              });
            }
          } else if (greenTag) {
            if (name) greenTag = { ...greenTag, name };
            const prev = bestGreenById.get(key);
            if (!prev || prev.areaApprox < areaApprox) {
              bestGreenById.set(key, {
                overtureId: key,
                areaApprox,
                ring,
                holes,
                tags: greenTag,
                osmWayIds: osmRefs.wayIds,
                osmRelIds: osmRefs.relIds,
              });
            }
          } else if (parkingTag) {
            if (name) parkingTag = { ...parkingTag, name };
            const prev = bestParkingById.get(key);
            if (!prev || prev.areaApprox < areaApprox) {
              bestParkingById.set(key, {
                overtureId: key,
                areaApprox,
                ring,
                holes,
                tags: parkingTag,
                osmWayIds: osmRefs.wayIds,
                osmRelIds: osmRefs.relIds,
              });
            }
          } else if (zoneTag) {
            if (name) zoneTag = { ...zoneTag, name };
            const prev = bestLandZoneById.get(key);
            if (!prev || prev.areaApprox < areaApprox) {
              bestLandZoneById.set(key, {
                overtureId: key,
                areaApprox,
                ring,
                holes,
                tags: zoneTag,
                osmWayIds: osmRefs.wayIds,
                osmRelIds: osmRefs.relIds,
              });
            }
          }
        }
      }
    }

    // 4c. Infrastructure polygons (parking lots, railway platforms, fountains, closed fences, power & water utilities), lines, and points
    const infra = tile.vt.layers.infrastructure;
    if (infra) {
      const NON_WATER_SUBSTANCES = new Set([
        'gas', 'natural_gas', 'oil', 'fuel', 'petroleum', 'lpg', 'lng', 'cng',
        'hydrogen', 'nitrogen', 'oxygen', 'chemical', 'ammonia', 'chlorine',
        'slurry', 'compressed_air', 'brine', 'heat_pump_brine',
      ]);
      for (let i = 0; i < infra.length; i++) {
        const f = infra.feature(i);
        const props = f.properties;
        const iid = String(props.id || `${tile.tx}_${tile.ty}_${i}`);
        const srcTags = safeParseJson<Record<string, string>>(props.source_tags);
        const subtype = String(props.subtype || '');
        const cls = String(props.class || '');
        const isUndergroundPipe =
          props.is_underground === true &&
          subtype === 'utility' &&
          (cls === 'pipeline' || srcTags?.man_made === 'pipeline');
        const isManholeFeature = subtype === 'manhole' || srcTags?.man_made === 'manhole';
        if (props.is_underground === true && !isUndergroundPipe && !isManholeFeature) continue;
        const name = extractName(props);
        const osmRefs = extractOsmRefsFromSources(props.sources);
        const geo = f.toGeoJSON(tile.tx, tile.ty, tile.z).geometry;
        if (!geo) continue;

        if (geo.type === 'Polygon' || geo.type === 'MultiPolygon') {
          const parts = featurePolygonParts(f, tile.tx, tile.ty, tile.z);
          if (parts.length === 0) continue;

          if (cls === 'parking' || cls === 'parking_lot') {
            if (srcTags?.parking === 'underground') continue;
            const pTags: Record<string, string> = { amenity: 'parking' };
            if (srcTags?.parking) pTags.parking = srcTags.parking;
            if (srcTags?.surface) pTags.surface = srcTags.surface;
            if (srcTags?.access) pTags.access = srcTags.access;
            if (srcTags?.orientation) pTags.orientation = srcTags.orientation;
            if (srcTags?.layer) pTags.layer = srcTags.layer;
            if (name) pTags.name = name;
            for (let ri = 0; ri < parts.length; ri++) {
              const ring = parts[ri].outer;
              if (!coordsBboxOverlaps(ring, pSouth, pWest, pNorth, pEast)) continue;
              const areaApprox = ringAreaDegSq(ring);
              const key = parts.length > 1 ? `${iid}_${ri}` : iid;
              const prev = bestParkingById.get(key);
              if (!prev || prev.areaApprox < areaApprox) {
                bestParkingById.set(key, {
                  overtureId: key,
                  areaApprox,
                  ring,
                  holes: parts[ri].holes.length > 0 ? parts[ri].holes : undefined,
                  tags: pTags,
                  osmWayIds: osmRefs.wayIds,
                  osmRelIds: osmRefs.relIds,
                });
              }
            }
            continue;
          }

          if (cls === 'platform' && subtype === 'transit') {
            const plTags: Record<string, string> = { railway: 'platform' };
            if (name) plTags.name = name;
            for (let ri = 0; ri < parts.length; ri++) {
              const ring = parts[ri].outer;
              if (!coordsBboxOverlaps(ring, pSouth, pWest, pNorth, pEast)) continue;
              const areaApprox = ringAreaDegSq(ring);
              const key = parts.length > 1 ? `${iid}_${ri}` : iid;
              const prev = bestPlatformById.get(key);
              if (!prev || prev.areaApprox < areaApprox) {
                bestPlatformById.set(key, {
                  overtureId: key,
                  areaApprox,
                  ring,
                  holes: parts[ri].holes.length > 0 ? parts[ri].holes : undefined,
                  tags: plTags,
                  osmWayIds: osmRefs.wayIds,
                  osmRelIds: osmRefs.relIds,
                });
              }
            }
            continue;
          }

          if (cls === 'fountain') {
            const fTags: Record<string, string> = { amenity: 'fountain' };
            if (name) fTags.name = name;
            for (let ri = 0; ri < parts.length; ri++) {
              const ring = parts[ri].outer;
              if (!coordsBboxOverlaps(ring, pSouth, pWest, pNorth, pEast)) continue;
              const areaApprox = ringAreaDegSq(ring);
              const key = parts.length > 1 ? `${iid}_${ri}` : iid;
              const prev = bestFountainById.get(key);
              if (!prev || prev.areaApprox < areaApprox) {
                bestFountainById.set(key, {
                  overtureId: key,
                  areaApprox,
                  ring,
                  holes: parts[ri].holes.length > 0 ? parts[ri].holes : undefined,
                  tags: fTags,
                  osmWayIds: osmRefs.wayIds,
                  osmRelIds: osmRefs.relIds,
                });
              }
            }
            continue;
          }

          if (subtype === 'power') {
            if (srcTags?.location === 'underground' || srcTags?.location === 'indoor') {
              continue;
            }
            const rawPower = srcTags?.power || '';
            const isSolarGen =
              (cls === 'generator' || rawPower === 'generator') &&
              (srcTags?.['generator:source'] === 'solar' || srcTags?.['plant:source'] === 'solar');
            const isSubstationOrPlant =
              cls === 'substation' ||
              rawPower === 'substation' ||
              cls === 'plant' ||
              rawPower === 'plant' ||
              isSolarGen;
            if (isSubstationOrPlant) {
              const paTags: Record<string, string> = {
                power: isSolarGen
                  ? 'generator'
                  : cls === 'plant' || rawPower === 'plant'
                    ? 'plant'
                    : 'substation',
              };
              if (srcTags?.voltage) paTags.voltage = srcTags.voltage;
              if (srcTags?.substation) paTags.substation = srcTags.substation;
              if (srcTags?.['generator:source']) paTags['generator:source'] = srcTags['generator:source'];
              if (srcTags?.['plant:source']) paTags['plant:source'] = srcTags['plant:source'];
              if (name) paTags.name = name;
              for (let ri = 0; ri < parts.length; ri++) {
                const ring = parts[ri].outer;
                if (!coordsBboxOverlaps(ring, pSouth, pWest, pNorth, pEast)) continue;
                const areaApprox = ringAreaDegSq(ring);
                const key = parts.length > 1 ? `${iid}_${ri}` : iid;
                const prev = bestPowerAreaById.get(key);
                if (!prev || prev.areaApprox < areaApprox) {
                  bestPowerAreaById.set(key, {
                    overtureId: key,
                    areaApprox,
                    ring,
                    holes: parts[ri].holes.length > 0 ? parts[ri].holes : undefined,
                    tags: paTags,
                    osmWayIds: osmRefs.wayIds,
                    osmRelIds: osmRefs.relIds,
                  });
                }
              }
              continue;
            }
          }

          const rawManMade = srcTags?.man_made || '';
          const rawSub = (srcTags?.substance || srcTags?.content || '').toLowerCase();
          const isWaterFacilityPoly =
            cls === 'water_works' ||
            rawManMade === 'water_works' ||
            cls === 'pumping_station' ||
            rawManMade === 'pumping_station' ||
            cls === 'reservoir_covered' ||
            rawManMade === 'reservoir_covered' ||
            cls === 'wastewater_plant' ||
            rawManMade === 'wastewater_plant' ||
            cls === 'water_tower' ||
            rawManMade === 'water_tower' ||
            ((cls === 'storage_tank' || rawManMade === 'storage_tank') &&
              !NON_WATER_SUBSTANCES.has(rawSub));
          if (isWaterFacilityPoly && srcTags?.location !== 'underground') {
            const waTags: Record<string, string> = {
              man_made:
                rawManMade ||
                (cls === 'water_works' ||
                cls === 'pumping_station' ||
                cls === 'reservoir_covered' ||
                cls === 'wastewater_plant' ||
                cls === 'water_tower' ||
                cls === 'storage_tank'
                  ? cls
                  : 'water_works'),
            };
            if (srcTags?.substance) waTags.substance = srcTags.substance;
            if (srcTags?.content) waTags.content = srcTags.content;
            if (srcTags?.building) waTags.building = srcTags.building;
            if (name) waTags.name = name;
            for (let ri = 0; ri < parts.length; ri++) {
              const ring = parts[ri].outer;
              if (!coordsBboxOverlaps(ring, pSouth, pWest, pNorth, pEast)) continue;
              const areaApprox = ringAreaDegSq(ring);
              const key = parts.length > 1 ? `${iid}_${ri}` : iid;
              const prev = bestWaterAreaById.get(key);
              if (!prev || prev.areaApprox < areaApprox) {
                bestWaterAreaById.set(key, {
                  overtureId: key,
                  areaApprox,
                  ring,
                  holes: parts[ri].holes.length > 0 ? parts[ri].holes : undefined,
                  tags: waTags,
                  osmWayIds: osmRefs.wayIds,
                  osmRelIds: osmRefs.relIds,
                });
              }
            }
            continue;
          }

          const barrierPolyType =
            srcTags?.barrier ||
            (['fence', 'wall', 'retaining_wall', 'guard_rail', 'city_wall', 'hedge', 'jersey_barrier', 'kerb'].includes(cls) ? cls : '');
          if (
            barrierPolyType === 'fence' ||
            barrierPolyType === 'wall' ||
            barrierPolyType === 'retaining_wall' ||
            barrierPolyType === 'guard_rail' ||
            barrierPolyType === 'city_wall' ||
            barrierPolyType === 'hedge' ||
            barrierPolyType === 'jersey_barrier' ||
            barrierPolyType === 'kerb'
          ) {
            for (let ri = 0; ri < parts.length; ri++) {
              const coords = parts[ri].outer;
              if (!coordsBboxOverlaps(coords, pSouth, pWest, pNorth, pEast)) continue;
              const lenApprox = lineLengthDeg(coords);
              const key = parts.length > 1 ? `${iid}_${ri}` : iid;
              const prev = bestBarrierById.get(key);
              if (!prev || prev.lenApprox < lenApprox) {
                bestBarrierById.set(key, {
                  lenApprox,
                  coords,
                  tags: { barrier: barrierPolyType },
                  osmWayIds: osmRefs.wayIds,
                  osmRelIds: osmRefs.relIds,
                });
              }
            }
          }
          continue;
        }

        if (geo.type === 'LineString' || geo.type === 'MultiLineString') {
          if (subtype === 'power') {
            const rawPower = srcTags?.power || '';
            if (
              cls === 'cable' ||
              rawPower === 'cable' ||
              srcTags?.location === 'underground' ||
              srcTags?.location === 'underwater'
            ) {
              continue;
            }
            if (
              cls === 'power_line' ||
              cls === 'minor_line' ||
              rawPower === 'line' ||
              rawPower === 'minor_line'
            ) {
              const powerKind = cls === 'minor_line' || rawPower === 'minor_line' ? 'minor_line' : 'line';
              const plTags: Record<string, string> = { power: powerKind };
              if (srcTags?.voltage) plTags.voltage = srcTags.voltage;
              if (srcTags?.cables) plTags.cables = srcTags.cables;
              if (srcTags?.wires) plTags.wires = srcTags.wires;
              if (srcTags?.circuits) plTags.circuits = srcTags.circuits;
              if (name) plTags.name = name;
              const lines = featureLinesToLatLon(f, tile.tx, tile.ty, tile.z);
              for (let li = 0; li < lines.length; li++) {
                const coords = lines[li];
                if (!coordsBboxOverlaps(coords, pSouth, pWest, pNorth, pEast)) continue;
                const lenApprox = lineLengthDeg(coords);
                const key = lines.length > 1 ? `${iid}_${li}` : iid;
                const prev = bestPowerLineById.get(key);
                if (!prev || prev.lenApprox < lenApprox) {
                  bestPowerLineById.set(key, {
                    overtureId: key,
                    lenApprox,
                    coords,
                    tags: plTags,
                    osmWayIds: osmRefs.wayIds,
                    osmRelIds: osmRefs.relIds,
                  });
                }
              }
              continue;
            }
          }

          if ((subtype === 'utility' && cls === 'pipeline') || srcTags?.man_made === 'pipeline') {
            const rawSub = (srcTags?.substance || srcTags?.content || '').toLowerCase();
            if (rawSub && NON_WATER_SUBSTANCES.has(rawSub)) {
              continue;
            }
            const pipeTags: Record<string, string> = { man_made: 'pipeline' };
            if (srcTags?.substance) pipeTags.substance = srcTags.substance;
            if (srcTags?.content) pipeTags.content = srcTags.content;
            if (srcTags?.location) pipeTags.location = srcTags.location;
            else if (props.is_underground === true) pipeTags.location = 'underground';
            if (srcTags?.count) pipeTags.count = srcTags.count;
            if (srcTags?.diameter) pipeTags.diameter = srcTags.diameter;
            if (srcTags?.layer) pipeTags.layer = srcTags.layer;
            if (srcTags?.usage) pipeTags.usage = srcTags.usage;
            if (name) pipeTags.name = name;
            const lines = featureLinesToLatLon(f, tile.tx, tile.ty, tile.z);
            for (let li = 0; li < lines.length; li++) {
              const coords = lines[li];
              if (!coordsBboxOverlaps(coords, pSouth, pWest, pNorth, pEast)) continue;
              const lenApprox = lineLengthDeg(coords);
              const key = lines.length > 1 ? `${iid}_${li}` : iid;
              const prev = bestWaterPipeById.get(key);
              if (!prev || prev.lenApprox < lenApprox) {
                bestWaterPipeById.set(key, {
                  overtureId: key,
                  lenApprox,
                  coords,
                  tags: pipeTags,
                  osmWayIds: osmRefs.wayIds,
                  osmRelIds: osmRefs.relIds,
                });
              }
            }
            continue;
          }

          const barrierType =
            srcTags?.barrier || (['fence', 'wall', 'retaining_wall', 'guard_rail', 'city_wall', 'hedge', 'jersey_barrier', 'kerb'].includes(cls) ? cls : '');
          if (
            !barrierType ||
            !['fence', 'wall', 'retaining_wall', 'guard_rail', 'city_wall', 'hedge', 'jersey_barrier', 'kerb'].includes(barrierType)
          ) {
            continue;
          }
          const lines = featureLinesToLatLon(f, tile.tx, tile.ty, tile.z);
          for (let li = 0; li < lines.length; li++) {
            const coords = lines[li];
            if (!coordsBboxOverlaps(coords, pSouth, pWest, pNorth, pEast)) continue;
            const lenApprox = lineLengthDeg(coords);
            const key = lines.length > 1 ? `${iid}_${li}` : iid;
            const prev = bestBarrierById.get(key);
            if (!prev || prev.lenApprox < lenApprox) {
              bestBarrierById.set(key, {
                lenApprox,
                coords,
                tags: { barrier: barrierType },
                osmWayIds: osmRefs.wayIds,
                osmRelIds: osmRefs.relIds,
              });
            }
          }
          continue;
        }

        if (seenInfraIds.has(iid)) continue;
        if (geo.type !== 'Point' || !Array.isArray(geo.coordinates)) continue;
        const [lon, lat] = geo.coordinates;
        if (lat < south || lat > north || lon < west || lon > east) continue;

        if (cls === 'parking' || cls === 'parking_lot') {
          if (srcTags?.parking === 'underground' || srcTags?.parking === 'street_side' || srcTags?.parking === 'lane') {
            continue;
          }
          seenInfraIds.add(iid);
          const pTags: Record<string, string> = { amenity: 'parking' };
          if (srcTags?.parking) pTags.parking = srcTags.parking;
          if (srcTags?.surface) pTags.surface = srcTags.surface;
          if (srcTags?.access) pTags.access = srcTags.access;
          if (srcTags?.orientation) pTags.orientation = srcTags.orientation;
          if (name) pTags.name = name;
          parkingNodes.push({
            el: {
              type: 'node',
              id: hashStringToId(`ovpkp_${iid}`, true),
              lat,
              lon,
              tags: pTags,
            },
            osmRefs: { wayIds: osmRefs.wayIds, relIds: osmRefs.relIds },
          });
          continue;
        }

        const tags: Record<string, string> = {};
        if (srcTags?.highway === 'traffic_signals' || cls === 'traffic_signals') tags.highway = 'traffic_signals';
        else if (srcTags?.highway === 'street_lamp' || cls === 'street_lamp') tags.highway = 'street_lamp';
        else if (srcTags?.highway === 'bus_stop' || cls === 'bus_stop') tags.highway = 'bus_stop';
        else if (srcTags?.highway === 'crossing' || cls === 'crossing') tags.highway = 'crossing';
        else if (srcTags?.amenity === 'bench' || cls === 'bench') tags.amenity = 'bench';
        else if (srcTags?.amenity === 'fountain' || cls === 'fountain') tags.amenity = 'fountain';
        else if (srcTags?.amenity === 'waste_basket' || srcTags?.amenity === 'waste_disposal' || cls === 'waste_basket' || cls === 'waste_disposal') tags.amenity = 'waste_basket';
        else if (srcTags?.amenity === 'post_box' || cls === 'post_box') tags.amenity = 'post_box';
        else if (srcTags?.amenity === 'recycling' || cls === 'recycling' || cls === 'recycling_container') tags.amenity = 'recycling';
        else if (srcTags?.amenity === 'atm' || cls === 'atm') tags.amenity = 'atm';
        else if (srcTags?.amenity === 'vending_machine' || cls === 'vending_machine') tags.amenity = 'vending_machine';
        else if (srcTags?.amenity === 'toilets' || cls === 'toilets') tags.amenity = 'toilets';
        else if (srcTags?.amenity === 'bicycle_parking' || cls === 'bicycle_parking') tags.amenity = 'bicycle_parking';
        else if (srcTags?.amenity === 'bicycle_rental' || cls === 'bicycle_rental' || cls === 'bike_share_station') tags.amenity = 'bicycle_rental';
        else if (srcTags?.amenity === 'charging_station' || cls === 'charging_station' || cls === 'ev_charging_station') tags.amenity = 'charging_station';
        else if (srcTags?.tourism === 'information' || cls === 'information' || cls === 'information_board') tags.tourism = 'information';
        else if (srcTags?.barrier === 'gate' || cls === 'gate') tags.barrier = 'gate';
        else if (srcTags?.barrier === 'kerb' || cls === 'kerb') tags.barrier = 'kerb';
        else if (srcTags?.emergency === 'fire_hydrant' || cls === 'fire_hydrant') tags.emergency = 'fire_hydrant';
        else if (srcTags?.barrier === 'bollard' || cls === 'bollard') tags.barrier = 'bollard';
        else if (srcTags?.railway === 'level_crossing' || cls === 'level_crossing') tags.railway = 'level_crossing';
        else if (srcTags?.natural === 'tree' || cls === 'tree') tags.natural = 'tree';
        else if (srcTags?.amenity === 'drinking_water' || cls === 'drinking_water') tags.amenity = 'drinking_water';
        else if (subtype === 'power') {
          if (srcTags?.location === 'underground' || srcTags?.location === 'indoor') continue;
          const rawPower = srcTags?.power || '';
          if (cls === 'power_tower' || rawPower === 'tower') tags.power = 'tower';
          else if (cls === 'power_pole' || rawPower === 'pole') tags.power = 'pole';
          else if (cls === 'portal' || rawPower === 'portal') tags.power = 'portal';
          else if (cls === 'transformer' || rawPower === 'transformer') tags.power = 'transformer';
          else if (cls === 'substation' || rawPower === 'substation') tags.power = 'substation';
          else if (cls === 'generator' || rawPower === 'generator') tags.power = 'generator';
          else continue;
          if (srcTags?.voltage) tags.voltage = srcTags.voltage;
          if (srcTags?.structure) tags.structure = srcTags.structure;
          if (srcTags?.material) tags.material = srcTags.material;
          if (srcTags?.substation) tags.substation = srcTags.substation;
          if (srcTags?.['generator:source']) tags['generator:source'] = srcTags['generator:source'];
          if (srcTags?.['generator:method']) tags['generator:method'] = srcTags['generator:method'];
          if (name) tags.name = name;
        } else if (
          isManholeFeature ||
          cls === 'drain' ||
          cls === 'sewer' ||
          cls === 'manhole'
        ) {
          tags.man_made = 'manhole';
          if (srcTags?.manhole) tags.manhole = srcTags.manhole;
          else if (cls === 'drain' || cls === 'sewer') tags.manhole = cls;
          if (srcTags?.substance) tags.substance = srcTags.substance;
          if (srcTags?.utility) tags.utility = srcTags.utility;
        } else if (cls === 'water_tower' || srcTags?.man_made === 'water_tower') {
          tags.man_made = 'water_tower';
          if (name) tags.name = name;
        } else if (cls === 'pumping_station' || srcTags?.man_made === 'pumping_station') {
          tags.man_made = 'pumping_station';
          if (srcTags?.substance) tags.substance = srcTags.substance;
          if (name) tags.name = name;
        } else if (cls === 'water_works' || srcTags?.man_made === 'water_works') {
          tags.man_made = 'water_works';
          if (name) tags.name = name;
        } else if (cls === 'drinking_water' || srcTags?.amenity === 'drinking_water' || srcTags?.amenity === 'water_point') {
          tags.amenity = srcTags?.amenity === 'water_point' ? 'water_point' : 'drinking_water';
        } else if (srcTags?.man_made === 'water_tap' || cls === 'water_tap') {
          tags.man_made = 'water_tap';
        } else if (srcTags?.man_made === 'water_well' || cls === 'water_well') {
          tags.man_made = 'water_well';
        } else if (srcTags?.pipeline === 'valve' || cls === 'valve') {
          const rawSub = (srcTags?.substance || '').toLowerCase();
          if (rawSub && NON_WATER_SUBSTANCES.has(rawSub)) continue;
          tags.pipeline = 'valve';
          if (srcTags?.substance) tags.substance = srcTags.substance;
        } else continue;

        seenInfraIds.add(iid);
        infraNodes.push({
          type: 'node',
          id: hashStringToId(`ovi_${iid}`, true),
          lat,
          lon,
          tags,
        });
      }
    }
  }

  const greens: OverpassCompatElement[] = [];
  for (const g of bestGreenById.values()) {
    const id = hashStringToId(`ovg_${g.overtureId}`, true);
    if (g.osmWayIds?.length || g.osmRelIds?.length) {
      elementOsmRefs.set(id, { wayIds: g.osmWayIds || [], relIds: g.osmRelIds || [] });
    }
    greens.push({ type: 'way', id, tags: g.tags, geometry: g.ring, holes: g.holes });
  }
  const waters: OverpassCompatElement[] = [];
  for (const w of bestWaterById.values()) {
    const id = hashStringToId(`ovw_${w.overtureId}`, true);
    if (w.osmWayIds?.length || w.osmRelIds?.length) {
      elementOsmRefs.set(id, { wayIds: w.osmWayIds || [], relIds: w.osmRelIds || [] });
    }
    waters.push({ type: 'way', id, tags: w.tags, geometry: w.ring, holes: w.holes });
  }
  for (const wl of bestWaterLineById.values()) {
    const id = hashStringToId(`ovwl_${wl.overtureId}`, true);
    if (wl.osmWayIds.length || wl.osmRelIds.length) {
      elementOsmRefs.set(id, { wayIds: wl.osmWayIds, relIds: wl.osmRelIds });
    }
    waters.push({ type: 'way', id, tags: wl.tags, geometry: wl.coords });
  }
  const landZones: OverpassCompatElement[] = [];
  for (const z of bestLandZoneById.values()) {
    const id = hashStringToId(`ovz_${z.overtureId}`, true);
    if (z.osmWayIds?.length || z.osmRelIds?.length) {
      elementOsmRefs.set(id, { wayIds: z.osmWayIds || [], relIds: z.osmRelIds || [] });
    }
    landZones.push({ type: 'way', id, tags: z.tags, geometry: z.ring, holes: z.holes });
  }
  const parkings: OverpassCompatElement[] = [];
  for (const p of bestParkingById.values()) {
    const id = hashStringToId(`ovpk_${p.overtureId}`, true);
    if (p.osmWayIds?.length || p.osmRelIds?.length) {
      elementOsmRefs.set(id, { wayIds: p.osmWayIds || [], relIds: p.osmRelIds || [] });
    }
    parkings.push({ type: 'way', id, tags: p.tags, geometry: p.ring, holes: p.holes });
  }
  for (const pn of parkingNodes) {
    if (pn.osmRefs.wayIds.length || pn.osmRefs.relIds.length) {
      elementOsmRefs.set(pn.el.id, pn.osmRefs);
    }
    parkings.push(pn.el);
  }
  const platforms: OverpassCompatElement[] = [];
  for (const pl of bestPlatformById.values()) {
    const id = hashStringToId(`ovpl_${pl.overtureId}`, true);
    if (pl.osmWayIds?.length || pl.osmRelIds?.length) {
      elementOsmRefs.set(id, { wayIds: pl.osmWayIds || [], relIds: pl.osmRelIds || [] });
    }
    platforms.push({ type: 'way', id, tags: pl.tags, geometry: pl.ring, holes: pl.holes });
  }
  const fountains: OverpassCompatElement[] = [];
  for (const fn of bestFountainById.values()) {
    const id = hashStringToId(`ovfn_${fn.overtureId}`, true);
    if (fn.osmWayIds?.length || fn.osmRelIds?.length) {
      elementOsmRefs.set(id, { wayIds: fn.osmWayIds || [], relIds: fn.osmRelIds || [] });
    }
    fountains.push({ type: 'way', id, tags: fn.tags, geometry: fn.ring, holes: fn.holes });
  }
  const treeRows: OverpassCompatElement[] = [];
  for (const tr of bestTreeRowById.values()) {
    const id = hashStringToId(`ovtr_${tr.overtureId}`, true);
    if (tr.osmWayIds.length || tr.osmRelIds.length) {
      elementOsmRefs.set(id, { wayIds: tr.osmWayIds, relIds: tr.osmRelIds });
    }
    treeRows.push({ type: 'way', id, tags: tr.tags, geometry: tr.coords });
  }
  const barriers: OverpassCompatElement[] = [];
  for (const [key, b] of bestBarrierById.entries()) {
    const id = hashStringToId(`ovbr_${key}`, true);
    if (b.osmWayIds.length || b.osmRelIds.length) {
      elementOsmRefs.set(id, { wayIds: b.osmWayIds, relIds: b.osmRelIds });
    }
    barriers.push({ type: 'way', id, tags: b.tags, geometry: b.coords });
  }
  const powerLines: OverpassCompatElement[] = [];
  for (const pl of bestPowerLineById.values()) {
    const id = hashStringToId(`ovpwl_${pl.overtureId}`, true);
    if (pl.osmWayIds.length || pl.osmRelIds.length) {
      elementOsmRefs.set(id, { wayIds: pl.osmWayIds, relIds: pl.osmRelIds });
    }
    powerLines.push({ type: 'way', id, tags: pl.tags, geometry: pl.coords });
  }
  const powerAreas: OverpassCompatElement[] = [];
  for (const pa of bestPowerAreaById.values()) {
    const id = hashStringToId(`ovpwa_${pa.overtureId}`, true);
    if (pa.osmWayIds?.length || pa.osmRelIds?.length) {
      elementOsmRefs.set(id, { wayIds: pa.osmWayIds || [], relIds: pa.osmRelIds || [] });
    }
    powerAreas.push({ type: 'way', id, tags: pa.tags, geometry: pa.ring, holes: pa.holes });
  }

  const waterPipelines: OverpassCompatElement[] = [];
  for (const wp of bestWaterPipeById.values()) {
    const id = hashStringToId(`ovwp_${wp.overtureId}`, true);
    if (wp.osmWayIds.length || wp.osmRelIds.length) {
      elementOsmRefs.set(id, { wayIds: wp.osmWayIds, relIds: wp.osmRelIds });
    }
    waterPipelines.push({ type: 'way', id, tags: wp.tags, geometry: wp.coords });
  }
  const waterAreas: OverpassCompatElement[] = [];
  for (const wa of bestWaterAreaById.values()) {
    const id = hashStringToId(`ovwa_${wa.overtureId}`, true);
    if (wa.osmWayIds?.length || wa.osmRelIds?.length) {
      elementOsmRefs.set(id, { wayIds: wa.osmWayIds || [], relIds: wa.osmRelIds || [] });
    }
    waterAreas.push({ type: 'way', id, tags: wa.tags, geometry: wa.ring, holes: wa.holes });
  }

  return {
    release,
    failedTiles,
    osmBuildingEnrichments,
    osmRelationBuildingEnrichments,
    buildingOsmWayIds,
    buildingOsmRelIds,
    elementOsmRefs,
    buildings,
    mlBuildings,
    buildingParts,
    roadsAndRails,
    places,
    greens,
    waters,
    landZones,
    parkings,
    platforms,
    fountains,
    treeRows,
    barriers,
    powerLines,
    powerAreas,
    waterPipelines,
    waterAreas,
    infraNodes,
  };
}

export function buildStandaloneOvertureElements(bundle: OvertureBundle): OverpassCompatElement[] {
  return [
    ...(bundle.roadsAndRails || []),
    ...(bundle.waters || []),
    ...(bundle.landZones || []),
    ...(bundle.greens || []),
    ...(bundle.parkings || []),
    ...(bundle.platforms || []),
    ...(bundle.fountains || []),
    ...(bundle.powerAreas || []),
    ...(bundle.waterAreas || []),
    ...(bundle.buildings || []),
    ...(bundle.buildingParts || []),
    ...(bundle.barriers || []),
    ...(bundle.powerLines || []),
    ...(bundle.waterPipelines || []),
    ...(bundle.treeRows || []),
    ...(bundle.infraNodes || []),
    ...(bundle.places || []),
  ];
}

interface LatLonBoxSummary {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
  cLat: number;
  cLon: number;
}

function summarizeElementBox(el: OverpassCompatElement): LatLonBoxSummary | null {
  let minLat = Infinity;
  let maxLat = -Infinity;
  let minLon = Infinity;
  let maxLon = -Infinity;
  let sumLat = 0;
  let sumLon = 0;
  let count = 0;
  const addPts = (pts?: OvertureGeomPt[]) => {
    if (!Array.isArray(pts)) return;
    for (const p of pts) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lon < minLon) minLon = p.lon;
      if (p.lon > maxLon) maxLon = p.lon;
      sumLat += p.lat;
      sumLon += p.lon;
      count++;
    }
  };
  if (el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
    return { minLat: el.lat, maxLat: el.lat, minLon: el.lon, maxLon: el.lon, cLat: el.lat, cLon: el.lon };
  }
  addPts(el.geometry);
  if (el.type === 'relation' && Array.isArray(el.members)) {
    for (const m of el.members) addPts(m.geometry);
  }
  if (count === 0) return null;
  return { minLat, maxLat, minLon, maxLon, cLat: sumLat / count, cLon: sumLon / count };
}

function boxesSubstantiallyOverlap(a: LatLonBoxSummary, b: LatLonBoxSummary): boolean {
  const iMinLat = Math.max(a.minLat, b.minLat);
  const iMaxLat = Math.min(a.maxLat, b.maxLat);
  const iMinLon = Math.max(a.minLon, b.minLon);
  const iMaxLon = Math.min(a.maxLon, b.maxLon);
  if (iMaxLat <= iMinLat || iMaxLon <= iMinLon) return false;
  const iArea = (iMaxLat - iMinLat) * (iMaxLon - iMinLon);
  const aArea = Math.max(1e-12, (a.maxLat - a.minLat) * (a.maxLon - a.minLon));
  const bArea = Math.max(1e-12, (b.maxLat - b.minLat) * (b.maxLon - b.minLon));
  const ratio = iArea / Math.min(aArea, bArea);
  if (ratio >= 0.48) return true;
  const aCentInB = a.cLat >= b.minLat && a.cLat <= b.maxLat && a.cLon >= b.minLon && a.cLon <= b.maxLon;
  const bCentInA = b.cLat >= a.minLat && b.cLat <= a.maxLat && b.cLon >= a.minLon && b.cLon <= a.maxLon;
  return aCentInB && bCentInA && ratio >= 0.25;
}

export function enrichOsmElementsWithOverture(
  osmElements: OverpassCompatElement[],
  bundle: OvertureBundle
): {
  elements: OverpassCompatElement[];
  overtureBuildingsAdded: number;
  osmEnriched: number;
  overturePlacesAdded: number;
} {
  let osmEnriched = 0;
  const existingOsmPoiCoords: Array<{ lat: number; lon: number }> = [];
  const existingOsmWayIds = new Set<number>();
  const existingOsmRelIds = new Set<number>();
  const existingOsmBuildingWayIds = new Set<number>();
  const existingOsmBuildingRelIds = new Set<number>();
  const osmGreenBoxes: LatLonBoxSummary[] = [];
  const osmWaterBoxes: LatLonBoxSummary[] = [];
  const osmZoneBoxes: LatLonBoxSummary[] = [];
  const osmParkingBoxes: LatLonBoxSummary[] = [];
  const osmPlatformBoxes: LatLonBoxSummary[] = [];
  const osmFountainBoxes: LatLonBoxSummary[] = [];
  const osmBarrierBoxes: LatLonBoxSummary[] = [];
  const osmTreeRowBoxes: LatLonBoxSummary[] = [];
  const osmPowerLineBoxes: LatLonBoxSummary[] = [];
  const osmPowerAreaBoxes: LatLonBoxSummary[] = [];
  const osmWaterPipeBoxes: LatLonBoxSummary[] = [];
  const osmWaterAreaBoxes: LatLonBoxSummary[] = [];
  const osmTreePts: Array<{ lat: number; lon: number }> = [];
  const osmPowerPts: Array<{ lat: number; lon: number }> = [];
  const osmWaterInfraPts: Array<{ lat: number; lon: number }> = [];

  const applyMetaToBuildingTags = (tags: Record<string, string>, meta: OvertureBuildingMeta): { tags: Record<string, string>; changed: boolean } => {
    const nextTags = { ...tags };
    let changed = false;
    if (!nextTags['building:levels'] && !nextTags.levels && meta.numFloors) {
      nextTags['building:levels'] = String(meta.numFloors);
      changed = true;
    }
    if (!nextTags.height && meta.height) {
      nextTags.height = String(Math.round(meta.height * 10) / 10);
      changed = true;
    }
    if (!nextTags.min_height && meta.minHeight) {
      nextTags.min_height = String(Math.round(meta.minHeight * 10) / 10);
      changed = true;
    }
    if ((!nextTags.building || nextTags.building === 'yes') && meta.bclass) {
      const mapped = mapOvertureBuildingToOsmTag(meta.subtype, meta.bclass);
      if (mapped !== 'yes') {
        nextTags.building = mapped;
        changed = true;
      }
    }
    if (!nextTags['building:colour'] && meta.facadeColor) {
      nextTags['building:colour'] = meta.facadeColor;
      changed = true;
    }
    if (!nextTags['roof:colour'] && meta.roofColor) {
      nextTags['roof:colour'] = meta.roofColor;
      changed = true;
    }
    if (!nextTags['roof:shape'] && meta.roofShape) {
      nextTags['roof:shape'] = meta.roofShape;
      changed = true;
    }
    if (!nextTags['roof:height'] && meta.roofHeight) {
      nextTags['roof:height'] = String(Math.round(meta.roofHeight * 10) / 10);
      changed = true;
    }
    if (!nextTags['building:material'] && meta.facadeMaterial) {
      nextTags['building:material'] = meta.facadeMaterial;
      changed = true;
    }
    if (!nextTags['roof:material'] && meta.roofMaterial) {
      nextTags['roof:material'] = meta.roofMaterial;
      changed = true;
    }
    if (!nextTags.name && !nextTags['name:ru'] && meta.name) {
      nextTags.name = meta.name;
      changed = true;
    }
    return { tags: nextTags, changed };
  };

  const out: OverpassCompatElement[] = osmElements.map((el) => {
    const tags = el.tags || {};
    if (el.type === 'way') {
      existingOsmWayIds.add(el.id);
    } else if (el.type === 'relation') {
      existingOsmRelIds.add(el.id);
      if (Array.isArray(el.members)) {
        for (const m of el.members) {
          if (m.type === 'way' && typeof m.ref === 'number') existingOsmWayIds.add(m.ref);
        }
      }
    }

    if (el.type === 'node' && typeof el.lat === 'number' && typeof el.lon === 'number') {
      if (
        tags.amenity || tags.shop || tags.tourism || tags.leisure || tags.historic ||
        tags.office || tags.craft || tags.healthcare || tags.railway === 'station' ||
        tags.railway === 'halt' || tags.public_transport || tags.place_of_worship || tags.aeroway
      ) {
        existingOsmPoiCoords.push({ lat: el.lat, lon: el.lon });
      }
      if (tags.natural === 'tree') {
        osmTreePts.push({ lat: el.lat, lon: el.lon });
      }
      if (tags.power) {
        osmPowerPts.push({ lat: el.lat, lon: el.lon });
      }
      if (
        tags.man_made === 'manhole' ||
        tags.man_made === 'water_tower' ||
        tags.man_made === 'pumping_station' ||
        tags.man_made === 'water_works' ||
        tags.man_made === 'water_tap' ||
        tags.man_made === 'water_well' ||
        tags.pipeline === 'valve' ||
        tags.emergency === 'fire_hydrant' ||
        tags.amenity === 'water_point' ||
        tags.amenity === 'drinking_water'
      ) {
        osmWaterInfraPts.push({ lat: el.lat, lon: el.lon });
      }
      if (tags.amenity === 'fountain') {
        osmFountainBoxes.push({ minLat: el.lat, maxLat: el.lat, minLon: el.lon, maxLon: el.lon, cLat: el.lat, cLon: el.lon });
      }
      return el;
    }

    if (el.type === 'way' || el.type === 'relation') {
      if (
        tags.leisure === 'park' ||
        tags.leisure === 'garden' ||
        tags.leisure === 'playground' ||
        tags.leisure === 'dog_park' ||
        tags.leisure === 'nature_reserve' ||
        tags.leisure === 'golf_course' ||
        tags.landuse === 'grass' ||
        tags.landuse === 'forest' ||
        tags.landuse === 'meadow' ||
        tags.landuse === 'farmland' ||
        tags.landuse === 'orchard' ||
        tags.landuse === 'allotments' ||
        tags.landuse === 'farmyard' ||
        tags.landuse === 'recreation_ground' ||
        tags.landuse === 'park' ||
        tags.landuse === 'cemetery' ||
        tags.landuse === 'village_green' ||
        tags.natural === 'wood' ||
        tags.natural === 'scrub' ||
        tags.natural === 'grassland' ||
        tags.natural === 'heath' ||
        tags.natural === 'wetland'
      ) {
        const b = summarizeElementBox(el);
        if (b) osmGreenBoxes.push(b);
      } else if (
        tags.natural === 'water' ||
        tags.waterway === 'riverbank' ||
        tags.waterway === 'river' ||
        tags.waterway === 'canal' ||
        tags.waterway === 'stream' ||
        tags.waterway === 'drain' ||
        tags.waterway === 'ditch' ||
        tags.landuse === 'reservoir' ||
        tags.landuse === 'basin' ||
        tags.leisure === 'swimming_pool'
      ) {
        const b = summarizeElementBox(el);
        if (b) osmWaterBoxes.push(b);
      } else if (
        tags.landuse === 'industrial' ||
        tags.landuse === 'retail' ||
        tags.landuse === 'commercial' ||
        tags.landuse === 'residential' ||
        tags.landuse === 'construction' ||
        tags.landuse === 'brownfield' ||
        tags.landuse === 'greenfield' ||
        tags.landuse === 'landfill' ||
        tags.landuse === 'quarry' ||
        tags.landuse === 'railway' ||
        tags.landuse === 'military' ||
        tags.landuse === 'religious' ||
        tags.landuse === 'education' ||
        tags.landuse === 'hospital' ||
        tags.leisure === 'pitch' ||
        tags.leisure === 'stadium' ||
        tags.leisure === 'sports_centre' ||
        tags.natural === 'sand' ||
        tags.natural === 'beach' ||
        tags.natural === 'dune' ||
        tags.natural === 'rock' ||
        tags.aeroway ||
        (tags.highway === 'pedestrian' && tags.area === 'yes')
      ) {
        const b = summarizeElementBox(el);
        if (b) osmZoneBoxes.push(b);
      } else if (tags.amenity === 'parking') {
        const b = summarizeElementBox(el);
        if (b) osmParkingBoxes.push(b);
      } else if (tags.railway === 'platform') {
        const b = summarizeElementBox(el);
        if (b) osmPlatformBoxes.push(b);
      } else if (tags.amenity === 'fountain') {
        const b = summarizeElementBox(el);
        if (b) osmFountainBoxes.push(b);
      } else if (tags.barrier) {
        const b = summarizeElementBox(el);
        if (b) osmBarrierBoxes.push(b);
      } else if (tags.natural === 'tree_row') {
        const b = summarizeElementBox(el);
        if (b) osmTreeRowBoxes.push(b);
      } else if (tags.power === 'line' || tags.power === 'minor_line') {
        const b = summarizeElementBox(el);
        if (b) osmPowerLineBoxes.push(b);
      } else if (
        (tags.power === 'substation' ||
          tags.power === 'plant' ||
          tags.power === 'generator' ||
          tags.power === 'transformer') &&
        !tags.building
      ) {
        const b = summarizeElementBox(el);
        if (b) osmPowerAreaBoxes.push(b);
      } else if (tags.man_made === 'pipeline') {
        const b = summarizeElementBox(el);
        if (b) osmWaterPipeBoxes.push(b);
      } else if (
        tags.man_made === 'water_works' ||
        tags.man_made === 'pumping_station' ||
        tags.man_made === 'reservoir_covered' ||
        tags.man_made === 'storage_tank' ||
        tags.man_made === 'wastewater_plant' ||
        tags.man_made === 'water_tower'
      ) {
        const b = summarizeElementBox(el);
        if (b) osmWaterAreaBoxes.push(b);
      }
    }

    if ((el.type === 'way' || el.type === 'relation') && tags.building && tags.building !== 'no') {
      if (el.type === 'way') {
        existingOsmBuildingWayIds.add(el.id);
      } else {
        existingOsmBuildingRelIds.add(el.id);
        if (Array.isArray(el.members)) {
          for (const m of el.members) {
            if (m.type === 'way' && typeof m.ref === 'number') existingOsmBuildingWayIds.add(m.ref);
          }
        }
      }
      const meta =
        el.type === 'way'
          ? bundle.osmBuildingEnrichments.get(el.id)
          : bundle.osmRelationBuildingEnrichments.get(el.id);
      if (meta) {
        const applied = applyMetaToBuildingTags(tags, meta);
        if (applied.changed) {
          applied.tags['overture:enriched'] = 'yes';
          osmEnriched++;
          return { ...el, tags: applied.tags };
        }
      }
    }
    return el;
  });

  // Include ALL Overture buildings whose OSM way/relation ID was NOT returned by Overpass
  let overtureBuildingsAdded = 0;
  for (const b of bundle.buildings) {
    const linkedWayIds = bundle.buildingOsmWayIds.get(b.id);
    if (linkedWayIds && linkedWayIds.some((wid) => existingOsmBuildingWayIds.has(wid))) {
      continue;
    }
    const linkedRelIds = bundle.buildingOsmRelIds.get(b.id);
    if (linkedRelIds && linkedRelIds.some((rid) => existingOsmBuildingRelIds.has(rid))) {
      continue;
    }
    out.push(b);
    overtureBuildingsAdded++;
  }

  // Always bring in Overture building parts so multi-tier heights / roof shapes enrich buildings or fill orphan parts
  if (bundle.buildingParts.length > 0) {
    out.push(...bundle.buildingParts);
  }

  // Deduplicate Overture places (~30m radius) against OSM named POIs
  let overturePlacesAdded = 0;
  for (const p of bundle.places) {
    if (typeof p.lat !== 'number' || typeof p.lon !== 'number') continue;
    const tooClose = existingOsmPoiCoords.some(
      (o) => Math.abs(o.lat - p.lat!) < 0.00028 && Math.abs(o.lon - p.lon!) < 0.00042
    );
    if (tooClose) continue;
    out.push(p);
    existingOsmPoiCoords.push({ lat: p.lat, lon: p.lon });
    overturePlacesAdded++;
  }

  const isOvertureFeatureDup = (
    el: OverpassCompatElement,
    existingBoxes: LatLonBoxSummary[],
    lineProximityOnly = false
  ): boolean => {
    const refs = bundle.elementOsmRefs.get(el.id);
    if (refs) {
      if (refs.wayIds.some((wid) => existingOsmWayIds.has(wid))) return true;
      if (refs.relIds.some((rid) => existingOsmRelIds.has(rid))) return true;
    }
    const box = summarizeElementBox(el);
    if (!box) return false;
    if (el.type === 'node') {
      return existingBoxes.some(
        (ob) => Math.abs(ob.cLat - box.cLat) < 0.00022 && Math.abs(ob.cLon - box.cLon) < 0.00032
      );
    }
    if (lineProximityOnly) {
      return existingBoxes.some(
        (ob) =>
          ob.maxLat >= box.minLat - 0.00014 &&
          ob.minLat <= box.maxLat + 0.00014 &&
          ob.maxLon >= box.minLon - 0.00020 &&
          ob.minLon <= box.maxLon + 0.00020 &&
          Math.abs(ob.cLat - box.cLat) < 0.00018 &&
          Math.abs(ob.cLon - box.cLon) < 0.00026
      );
    }
    return existingBoxes.some((ob) => boxesSubstantiallyOverlap(box, ob));
  };

  for (const g of bundle.greens) {
    if (!isOvertureFeatureDup(g, osmGreenBoxes)) out.push(g);
  }
  for (const w of bundle.waters) {
    const isLine = Boolean(w.tags?.waterway && w.tags.waterway !== 'riverbank');
    if (!isOvertureFeatureDup(w, osmWaterBoxes, isLine)) out.push(w);
  }
  for (const z of bundle.landZones) {
    if (!isOvertureFeatureDup(z, osmZoneBoxes)) out.push(z);
  }
  for (const pk of bundle.parkings) {
    if (!isOvertureFeatureDup(pk, osmParkingBoxes)) out.push(pk);
  }
  for (const pl of bundle.platforms) {
    if (!isOvertureFeatureDup(pl, osmPlatformBoxes)) out.push(pl);
  }
  for (const fn of bundle.fountains) {
    if (!isOvertureFeatureDup(fn, osmFountainBoxes)) out.push(fn);
  }
  for (const tr of bundle.treeRows) {
    if (!isOvertureFeatureDup(tr, osmTreeRowBoxes, true)) out.push(tr);
  }
  for (const br of bundle.barriers) {
    if (!isOvertureFeatureDup(br, osmBarrierBoxes, true)) out.push(br);
  }
  for (const pa of bundle.powerAreas) {
    if (!isOvertureFeatureDup(pa, osmPowerAreaBoxes)) out.push(pa);
  }
  for (const pl of bundle.powerLines) {
    if (!isOvertureFeatureDup(pl, osmPowerLineBoxes, true)) out.push(pl);
  }
  for (const wa of bundle.waterAreas) {
    if (!isOvertureFeatureDup(wa, osmWaterAreaBoxes)) out.push(wa);
  }
  for (const wp of bundle.waterPipelines) {
    if (!isOvertureFeatureDup(wp, osmWaterPipeBoxes, true)) out.push(wp);
  }

  // Fill missing individual trees, power nodes, and water utility nodes from Overture when OSM didn't map them
  const treeCells = new Set<string>();
  for (const tp of osmTreePts) {
    treeCells.add(`${Math.round(tp.lat * 10000)}_${Math.round(tp.lon * 7000)}`);
  }
  const powerCells = new Set<string>();
  for (const pp of osmPowerPts) {
    powerCells.add(`${Math.round(pp.lat * 9000)}_${Math.round(pp.lon * 6000)}`);
  }
  const waterNodeCells = new Set<string>();
  for (const wp of osmWaterInfraPts) {
    waterNodeCells.add(`${Math.round(wp.lat * 9000)}_${Math.round(wp.lon * 6000)}`);
  }
  let addedOvertureTrees = 0;
  for (const node of bundle.infraNodes) {
    if (typeof node.lat !== 'number' || typeof node.lon !== 'number') continue;
    if (node.tags?.power) {
      const pk = `${Math.round(node.lat * 9000)}_${Math.round(node.lon * 6000)}`;
      if (powerCells.has(pk)) continue;
      powerCells.add(pk);
      out.push(node);
      continue;
    }
    if (
      node.tags?.man_made ||
      node.tags?.pipeline ||
      node.tags?.emergency === 'fire_hydrant' ||
      node.tags?.amenity === 'water_point' ||
      node.tags?.amenity === 'drinking_water'
    ) {
      const wk = `${Math.round(node.lat * 9000)}_${Math.round(node.lon * 6000)}`;
      if (waterNodeCells.has(wk)) continue;
      waterNodeCells.add(wk);
      out.push(node);
      continue;
    }
    if (node.tags?.natural !== 'tree') continue;
    if (addedOvertureTrees >= 600) continue;
    const ck = `${Math.round(node.lat * 10000)}_${Math.round(node.lon * 7000)}`;
    if (treeCells.has(ck)) continue;
    treeCells.add(ck);
    out.push(node);
    addedOvertureTrees++;
  }

  return {
    elements: out,
    overtureBuildingsAdded,
    osmEnriched,
    overturePlacesAdded,
  };
}
