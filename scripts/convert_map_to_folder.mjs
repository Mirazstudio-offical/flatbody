/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';

/**
 * Converts a monolithic map.json file into the modular folder format:
 *   public/map/<mapId>/
 *     manifest.json
 *     roads.json
 *     buildings.json
 *     interiors.json
 *     trees.json
 *     props.json
 *     vehicles.json
 *     actors.json
 *     environment.json
 *     railway.json
 *     spawns.json
 *     shops.json
 * Also updates public/map/maps.json and performs a strict lossless deep-equality check.
 *
 * Usage:
 *   node scripts/convert_map_to_folder.mjs [inputJsonPath] [mapId]
 */

const args = process.argv.slice(2);
const inputPath = path.resolve(args[0] || 'public/map.json');
const mapId = (args[1] || 'flatbody').replace(/[^a-zA-Z0-9_-]/g, '');
const outRoot = path.resolve('public/map');
const outDir = path.join(outRoot, mapId);

if (!fs.existsSync(inputPath)) {
  console.error(`[convert_map] Input file not found: ${inputPath}`);
  process.exit(1);
}

console.log(`[convert_map] Reading ${inputPath}...`);
const rawText = fs.readFileSync(inputPath, 'utf8');
const src = JSON.parse(rawText);

const PART_FILES = {
  roads: 'roads.json',
  buildings: 'buildings.json',
  interiors: 'interiors.json',
  trees: 'trees.json',
  props: 'props.json',
  vehicles: 'vehicles.json',
  actors: 'actors.json',
  environment: 'environment.json',
  railway: 'railway.json',
  spawns: 'spawns.json',
  shops: 'shops.json',
};

const KNOWN_TOP_KEYS = new Set([
  'width',
  'height',
  'weather',
  'roads',
  'intersections',
  'roundabouts',
  'sidewalks',
  'parkings',
  'driveways',
  'pedestrianPaths',
  'buildings',
  'trees',
  'props',
  'guardrails',
  'gasPumps',
  'vehicles',
  'pedestrians',
  'birds',
  'animals',
  'puddles',
  'litter',
  'groundItems',
  'skidMarks',
  'stains',
  'particles',
  'railwayTracks',
  'railwayPlatforms',
  'rollingStock',
  'railwaySignals',
  'trainSchedules',
  'spawnPoints',
  'minimapMarkers',
  'shopCatalogPresets',
]);

function pickDefined(obj, keys) {
  const out = {};
  for (const k of keys) {
    if (Object.prototype.hasOwnProperty.call(obj, k)) {
      out[k] = obj[k];
    }
  }
  return out;
}

const extra = {};
for (const key of Object.keys(src)) {
  if (!KNOWN_TOP_KEYS.has(key)) {
    extra[key] = src[key];
  }
}

const interiors = {};
const buildingsWithoutInteriors = (Array.isArray(src.buildings) ? src.buildings : []).map((b) => {
  if (b && Object.prototype.hasOwnProperty.call(b, 'interiors')) {
    interiors[b.id] = b.interiors;
    const copy = { ...b };
    delete copy.interiors;
    return copy;
  }
  return b;
});

const partsData = {
  roads: pickDefined(src, [
    'roads',
    'intersections',
    'roundabouts',
    'sidewalks',
    'parkings',
    'driveways',
    'pedestrianPaths',
  ]),
  buildings: {
    buildings: buildingsWithoutInteriors,
  },
  interiors: {
    interiors,
  },
  trees: pickDefined(src, ['trees']),
  props: pickDefined(src, ['props', 'guardrails', 'gasPumps']),
  vehicles: pickDefined(src, ['vehicles']),
  actors: pickDefined(src, ['pedestrians', 'birds', 'animals']),
  environment: pickDefined(src, [
    'puddles',
    'litter',
    'groundItems',
    'skidMarks',
    'stains',
    'particles',
  ]),
  railway: pickDefined(src, [
    'railwayTracks',
    'railwayPlatforms',
    'rollingStock',
    'railwaySignals',
    'trainSchedules',
  ]),
  spawns: pickDefined(src, ['spawnPoints', 'minimapMarkers']),
  shops: pickDefined(src, ['shopCatalogPresets']),
};

const stats = {
  roads: Array.isArray(src.roads) ? src.roads.length : 0,
  buildings: Array.isArray(src.buildings) ? src.buildings.length : 0,
  trees: Array.isArray(src.trees) ? src.trees.length : 0,
  spawnPoints: Array.isArray(src.spawnPoints) ? src.spawnPoints.length : 0,
  railwayTracks: Array.isArray(src.railwayTracks) ? src.railwayTracks.length : 0,
};

const manifest = {
  formatVersion: 2,
  id: mapId,
  name: mapId === 'flatbody' ? 'Flatbody' : mapId,
  nameRu: mapId === 'flatbody' ? 'Flatbody — Степной край' : mapId,
  description:
    mapId === 'flatbody'
      ? 'Основной игровой мир 52×30 км: мегаполис, промзона, северная тайга, деревня Полыновка, скоростная трасса М-12, горный серпантин и железная дорога.'
      : 'Игровая карта в модульном формате.',
  defaultSpawnId:
    Array.isArray(src.spawnPoints) && src.spawnPoints.some((s) => s.id === 'central_park')
      ? 'central_park'
      : src.spawnPoints?.[0]?.id || 'central_park',
  width: src.width,
  height: src.height,
  weather: src.weather,
  thumb: 'm1',
  stats,
  files: PART_FILES,
  ...(Object.keys(extra).length > 0 ? { extra } : {}),
};

fs.mkdirSync(outDir, { recursive: true });

fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
for (const [partKey, fileName] of Object.entries(PART_FILES)) {
  const filePath = path.join(outDir, fileName);
  fs.writeFileSync(filePath, JSON.stringify(partsData[partKey]), 'utf8');
  const kb = Math.round(fs.statSync(filePath).size / 1024);
  console.log(`  Wrote ${mapId}/${fileName} (${kb} KB)`);
}

// Update or create public/map/maps.json
const catalogPath = path.join(outRoot, 'maps.json');
let catalog = { maps: [] };
if (fs.existsSync(catalogPath)) {
  try {
    const parsedCat = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
    if (parsedCat && Array.isArray(parsedCat.maps)) {
      catalog = parsedCat;
    }
  } catch {}
}

const catalogEntry = {
  id: manifest.id,
  name: manifest.name,
  nameRu: manifest.nameRu,
  description: manifest.description,
  manifest: `${mapId}/manifest.json`,
  width: manifest.width,
  height: manifest.height,
  defaultSpawnId: manifest.defaultSpawnId,
  thumb: manifest.thumb,
  stats: manifest.stats,
};

const existingIdx = catalog.maps.findIndex((m) => m.id === mapId);
if (existingIdx >= 0) {
  catalog.maps[existingIdx] = catalogEntry;
} else {
  catalog.maps.push(catalogEntry);
}

fs.writeFileSync(catalogPath, JSON.stringify(catalog, null, 2) + '\n', 'utf8');
console.log(`  Updated public/map/maps.json (${catalog.maps.length} map(s))`);

// --- Lossless Round-Trip Verification ---
console.log('[convert_map] Verifying 100% lossless round-trip...');
const readManifest = JSON.parse(fs.readFileSync(path.join(outDir, 'manifest.json'), 'utf8'));
const readParts = {};
for (const [partKey, fileName] of Object.entries(readManifest.files)) {
  readParts[partKey] = JSON.parse(fs.readFileSync(path.join(outDir, fileName), 'utf8'));
}

const rebuilt = {};
if (Object.prototype.hasOwnProperty.call(readManifest, 'width')) rebuilt.width = readManifest.width;
if (Object.prototype.hasOwnProperty.call(readManifest, 'height')) rebuilt.height = readManifest.height;
if (Object.prototype.hasOwnProperty.call(readManifest, 'weather')) rebuilt.weather = readManifest.weather;

for (const [partKey, partObj] of Object.entries(readParts)) {
  if (partKey === 'interiors' || partKey === 'buildings') continue;
  Object.assign(rebuilt, partObj);
}

const interiorsMap = readParts.interiors?.interiors || {};
rebuilt.buildings = (readParts.buildings?.buildings || []).map((b) => {
  if (b && Object.prototype.hasOwnProperty.call(interiorsMap, b.id)) {
    return { ...b, interiors: interiorsMap[b.id] };
  }
  return b;
});

if (readManifest.extra && typeof readManifest.extra === 'object') {
  Object.assign(rebuilt, readManifest.extra);
}

assert.deepStrictEqual(rebuilt, src);
console.log('[convert_map] SUCCESS: Reassembled map is 100% identical to original map.json (0 data loss)!');
