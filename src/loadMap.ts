/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { GameWorld } from './types';
import { CAR_CONFIGS, ensureVehicleDamage, ensureVehicleEngineState } from './vehicleHelpers';
import { resolveVehicleTruckFrameAndBody } from './truckChassisVariants';
import { ensureWorldGasStation } from './gasStationSystem';
import { ensureWorldGuardrails } from './guardrails';
import { createRealEstateAgencyLayout } from './buildingInteriors';
import { initializeCityApartmentsFromWorld } from './propertySystem';
import { setWorldRoadsForElevation, setWorldHeightfield } from './terrainElevation';
import { setUniformGround } from './biomeSystem';
import { setWorldWaterAreas } from './osmWater';
import { resolveMapFeatures } from './mapFeatures';
import { generateOsmWorld, getCachedOsmWorldTemplate, getPendingOsmConfig } from './osmMapGenerator';

export interface LoadedMapResult {
  world: GameWorld;
  source: 'file' | 'custom_storage';
  fileName: string;
}

const LEGACY_TRUCK_SAVE_MIGRATION: Record<string, { type: 'truck_flatbed' | 'truck_zil_dump' | 'truck_water' | 'truck_semi'; frameId: string; bodyId: string }> = {
  truck_covered: { type: 'truck_flatbed', frameId: 'frm_gaz53_std_3700', bodyId: 'body_covered_slate' },
  truck_dump: { type: 'truck_semi', frameId: 'frm_kamaz_5511_dump', bodyId: 'body_dump_kamaz_5511' },
  truck_box: { type: 'truck_semi', frameId: 'frm_kamaz_5320_std', bodyId: 'body_box_insulated' },
  truck_tanker: { type: 'truck_water', frameId: 'frm_zil4331_std_3800', bodyId: 'body_tanker_fuel' },
  cement_mixer: { type: 'truck_semi', frameId: 'frm_kamaz_5511_dump', bodyId: 'body_cement_mixer' },
  garbage_truck: { type: 'truck_semi', frameId: 'frm_kamaz_5320_std', bodyId: 'body_garbage_compactor' },
  truck_tow: { type: 'truck_water', frameId: 'frm_zil4331_std_3800', bodyId: 'body_tow_platform' },
  truck_armored: { type: 'truck_water', frameId: 'frm_zil4331_std_3800', bodyId: 'body_armored_vault' },
  fire_engine: { type: 'truck_zil_dump', frameId: 'frm_zil130_std_3800', bodyId: 'body_fire_pumper' },
  fire_ladder: { type: 'truck_semi', frameId: 'frm_kamaz_53212_long', bodyId: 'body_fire_ladder' },
  fire_rescue: { type: 'truck_water', frameId: 'frm_zil4331_std_3800', bodyId: 'body_fire_rescue' },
};

const REMOVED_VEHICLE_TYPES = new Set<string>([
  'taxi',
  'police',
  'ambulance',
  'ambulance_van',
  'ambulance_suv',
]);

export function sanitizeWorldVehicles(world: GameWorld): GameWorld {
  if (world && Array.isArray(world.vehicles)) {
    world.vehicles = world.vehicles.filter(veh => !REMOVED_VEHICLE_TYPES.has(String((veh as any).type)));
    world.vehicles.forEach(veh => {
      const migrated = LEGACY_TRUCK_SAVE_MIGRATION[String((veh as any).type)];
      if (migrated) {
        veh.type = migrated.type;
        if (!veh.frameId) veh.frameId = migrated.frameId;
        if (!veh.bodyId) veh.bodyId = migrated.bodyId;
        if (migrated.bodyId.startsWith('body_fire_')) {
          veh.color = '#dc2626';
          veh.roofColor = '#dc2626';
          if (!veh.roofLightbarId || veh.roofLightbarId === 'none') {
            veh.roofLightbarId = 'dps_blue_red';
          }
        }
      }
      if (typeof veh.bodyId === 'string' && veh.bodyId.startsWith('body_gazelle_med_')) {
        veh.bodyId = 'body_none';
      }
      if ((veh as any).type === 'bus_articulated' || !CAR_CONFIGS[veh.type]) {
        veh.type = 'bus';
      }
      const cfg = CAR_CONFIGS[veh.type] || CAR_CONFIGS.sedan;
      const resolvedTruck = resolveVehicleTruckFrameAndBody(veh);
      veh.length = resolvedTruck ? resolvedTruck.frame.lengthPx : cfg.length;
      veh.width = cfg.width;
      veh.mass = resolvedTruck ? resolvedTruck.frame.massKg + resolvedTruck.body.massKg : cfg.mass;
      veh.wheelBase = resolvedTruck ? resolvedTruck.frame.wheelBasePx : cfg.wheelBase;
      if (resolvedTruck && resolvedTruck.body.id === 'body_fifth_wheel') {
        veh.hitchOffset = resolvedTruck.frame.fifthWheelOffsetPx;
      }
      if ((cfg as any).couplerOffset !== undefined) {
        veh.couplerOffset = (cfg as any).couplerOffset;
      }
      if ((cfg as any).drawbarLength !== undefined) {
        veh.drawbarLength = (cfg as any).drawbarLength;
      }
      veh.damage = ensureVehicleDamage(veh);
      veh.engineState = ensureVehicleEngineState(veh);

      // Modern/expensive cars have rearview camera by default
      if (['sports', 'sedan_luxury', 'suv_luxury', 'supercar', 'coupe_gt', 'wagon_modern', 'wagon_allroad'].includes(veh.type)) {
        veh.hasRearviewCamera = true;
      }

      // Guarantee non-NaN numeric fields
      veh.steerAngle = typeof veh.steerAngle === 'number' && Number.isFinite(veh.steerAngle) ? veh.steerAngle : 0;
      veh.angle = typeof veh.angle === 'number' && Number.isFinite(veh.angle) ? veh.angle : 0;
      veh.speed = typeof veh.speed === 'number' && Number.isFinite(veh.speed) ? veh.speed : 0;
      veh.vx = typeof veh.vx === 'number' && Number.isFinite(veh.vx) ? veh.vx : 0;
      veh.vy = typeof veh.vy === 'number' && Number.isFinite(veh.vy) ? veh.vy : 0;
      veh.x = typeof veh.x === 'number' && Number.isFinite(veh.x) ? veh.x : 0;
      veh.y = typeof veh.y === 'number' && Number.isFinite(veh.y) ? veh.y : 0;
    });

    // Cap vehicles to at most 30 vehicles max across the city for optimal mobile performance
    if (world.vehicles.length > 30) {
      const isSpecial = (v: any) => 
        v.id.includes('starter') || 
        v.id.includes('showcase') || 
        v.id.includes('gsk_') || 
        v.isPlayerControlled || 
        v.id.includes('mup_') || 
        v.type.startsWith('tractor_') || 
        v.type.startsWith('trailer_') || 
        v.type.startsWith('truck_') ||
        Boolean(v.insertedKeyType) ||
        Boolean(v.insertedKeyId) ||
        Boolean(v.keyId) ||
        v.ownerId === 'player';

      const specialVehicles = world.vehicles.filter(isSpecial);
      const ordinaryVehicles = world.vehicles.filter(v => !isSpecial(v));
      const remainingSlots = Math.max(0, 30 - specialVehicles.length);
      world.vehicles = [...specialVehicles, ...ordinaryVehicles.slice(0, remainingSlots)];
    }
  }
  return world;
}

/**
 * Renderer and physics treat a straight road marked horizontal/vertical as an axis-aligned strip
 * running from (x1,y1) towards a larger x (or y). Editor-drawn roads break both assumptions:
 * a tilted road must go through the polyline path, a reversed one needs its ends swapped.
 */
function normalizeStraightRoadGeometry(road: any): void {
  if (road.isRoundabout) return;
  const dx = road.x2 - road.x1;
  const dy = road.y2 - road.y1;
  const horizontal = road.direction === 'horizontal';
  const vertical = road.direction === 'vertical';

  if ((horizontal && Math.abs(dy) <= 10) || (vertical && Math.abs(dx) <= 10)) {
    if ((horizontal && dx < 0) || (vertical && dy < 0)) {
      [road.x1, road.x2] = [road.x2, road.x1];
      [road.y1, road.y2] = [road.y2, road.y1];
    }
    return;
  }

  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / 80));
  road.curvePoints = Array.from({ length: steps + 1 }, (_, i) => ({
    x: road.x1 + (dx * i) / steps,
    y: road.y1 + (dy * i) / steps,
  }));
  road.direction = 'curved';
}

export function normalizeWorld(parsed: any): GameWorld {
  let pedestrians = Array.isArray(parsed.pedestrians) ? parsed.pedestrians : [];
  pedestrians = pedestrians.filter((p: any) => p && typeof p.x === 'number' && p.x > 0 && typeof p.y === 'number' && p.y > 0);
  
  // Cap pedestrians at 20 max to improve performance, but shuffle them first so they 
  // aren't clustered in the same location (since map.json often saves them in sequential order)
  if (pedestrians.length > 20) {
    pedestrians = [...pedestrians].sort(() => Math.random() - 0.5).slice(0, 20);
  }

  const rawRoads = Array.isArray(parsed.roads) ? parsed.roads : [];
  const normalizedRoads = rawRoads.map((road: any) => {
    if (road.curvePoints && Array.isArray(road.curvePoints) && road.curvePoints.length > 0) {
      const firstPt = road.curvePoints[0];
      const lastPt = road.curvePoints[road.curvePoints.length - 1];
      if (road.x1 === undefined) road.x1 = firstPt.x;
      if (road.y1 === undefined) road.y1 = firstPt.y;
      if (road.x2 === undefined) road.x2 = lastPt.x;
      if (road.y2 === undefined) road.y2 = lastPt.y;
      if (!road.direction) road.direction = 'curved';
      if (road.lanes === undefined) road.lanes = 1;
      if (road.isDirt === undefined) road.isDirt = false;
      if (road.isGravel === undefined) road.isGravel = false;

      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let i = 0; i < road.curvePoints.length; i++) {
        const pt = road.curvePoints[i];
        if (pt.x < minX) minX = pt.x;
        if (pt.x > maxX) maxX = pt.x;
        if (pt.y < minY) minY = pt.y;
        if (pt.y > maxY) maxY = pt.y;
      }
      road._minX = minX;
      road._maxX = maxX;
      road._minY = minY;
      road._maxY = maxY;
    } else {
      if (road.x1 !== undefined && road.x2 !== undefined && road.y1 !== undefined && road.y2 !== undefined) {
        if (!road.direction) {
          if (Math.abs(road.y2 - road.y1) < 10) road.direction = 'horizontal';
          else if (Math.abs(road.x2 - road.x1) < 10) road.direction = 'vertical';
          else road.direction = 'diagonal';
        }
        normalizeStraightRoadGeometry(road);
        road._minX = Math.min(road.x1, road.x2);
        road._maxX = Math.max(road.x1, road.x2);
        road._minY = Math.min(road.y1, road.y2);
        road._maxY = Math.max(road.y1, road.y2);
      }
    }
    return road;
  });

  const world: GameWorld = {
    features: resolveMapFeatures(parsed.id, parsed.features, DEFAULT_MAP_ID),
    width: typeof parsed.width === 'number' ? parsed.width : 8000,
    height: typeof parsed.height === 'number' ? parsed.height : 8000,
    roads: normalizedRoads,
    intersections: Array.isArray(parsed.intersections) ? parsed.intersections : [],
    roundabouts: Array.isArray(parsed.roundabouts) ? parsed.roundabouts : [],
    sidewalks: Array.isArray(parsed.sidewalks) ? parsed.sidewalks : [],
    buildings: Array.isArray(parsed.buildings) ? parsed.buildings : [],
    parkings: Array.isArray(parsed.parkings) ? parsed.parkings : [],
    driveways: Array.isArray(parsed.driveways) ? parsed.driveways : [],
    trees: Array.isArray(parsed.trees) ? parsed.trees : [],
    props: Array.isArray(parsed.props) ? parsed.props : [],
    mapAreas: Array.isArray(parsed.mapAreas) ? parsed.mapAreas : [],
    mapLabels: Array.isArray(parsed.mapLabels) ? parsed.mapLabels : [],
    heightfield: parsed.heightfield && Array.isArray(parsed.heightfield.data) ? parsed.heightfield : undefined,
    powerLines: Array.isArray(parsed.powerLines) ? parsed.powerLines : [],
    waterPipelines: Array.isArray(parsed.waterPipelines) ? parsed.waterPipelines : [],
    vehicles: Array.isArray(parsed.vehicles) ? parsed.vehicles : [],
    pedestrians: pedestrians,
    birds: Array.isArray(parsed.birds) ? parsed.birds : [],
    animals: Array.isArray(parsed.animals) ? parsed.animals : [],
    puddles: Array.isArray(parsed.puddles) ? parsed.puddles : [],
    litter: Array.isArray(parsed.litter) ? parsed.litter : [],
    skidMarks: Array.isArray(parsed.skidMarks) ? parsed.skidMarks : [],
    footprints: Array.isArray(parsed.footprints) ? parsed.footprints : [],
    stains: Array.isArray(parsed.stains) ? parsed.stains : [],
    particles: Array.isArray(parsed.particles) ? parsed.particles : [],
    weather: parsed.weather || 'clear',
    pedestrianPaths: Array.isArray(parsed.pedestrianPaths) ? parsed.pedestrianPaths : [],
    guardrails: Array.isArray(parsed.guardrails) ? parsed.guardrails : [],
    gasPumps: Array.isArray(parsed.gasPumps) ? parsed.gasPumps : [],
    groundItems: Array.isArray(parsed.groundItems) ? parsed.groundItems : [],
    railwayTracks: Array.isArray(parsed.railwayTracks) ? parsed.railwayTracks : [],
    railwayPlatforms: Array.isArray(parsed.railwayPlatforms) ? parsed.railwayPlatforms : [],
    rollingStock: Array.isArray(parsed.rollingStock) ? parsed.rollingStock : [],
    railwaySignals: Array.isArray(parsed.railwaySignals) ? parsed.railwaySignals : [],
    trainSchedules: Array.isArray(parsed.trainSchedules) ? parsed.trainSchedules : [],
    minimapMarkers: Array.isArray(parsed.minimapMarkers) ? parsed.minimapMarkers : [],
    spawnPoints: Array.isArray(parsed.spawnPoints) ? parsed.spawnPoints : [],
    shopCatalogPresets:
      parsed.shopCatalogPresets && typeof parsed.shopCatalogPresets === 'object'
        ? parsed.shopCatalogPresets
        : undefined,
  };

  // Flatbody's hardcoded gas station, agency, trailers and M-12 barriers belong to Flatbody only: generated (OSM)
  // worlds have neutral features and must not get them dropped at fixed coordinates in the middle of a real city.
  if ((!parsed.id || parsed.id === DEFAULT_MAP_ID) && world.features?.flatbodyStatics !== false) {
    ensureWorldGasStation(world);
    ensureRealEstateAgencyBuilding(world);
    ensureTrailers(world);
    ensureWorldGuardrails(world);
  }
  initializeCityApartmentsFromWorld(world);
  setWorldRoadsForElevation(world.roads);
  setWorldWaterAreas(world.mapAreas);
  setWorldHeightfield(world.heightfield);
  setUniformGround(world.features!.biomes === 'uniform');
  return world;
}

export function ensureRealEstateAgencyBuilding(world: GameWorld): void {
  if (!world.buildings) world.buildings = [];

  let bld = world.buildings.find(b => b.id === 'bld_real_estate_agency_main' || b.type === 'real_estate_agency');
  const agencyX = 4920;
  const agencyY = 4440;
  const agencyW = 220;
  const agencyH = 140;

  if (!bld) {
    bld = {
      id: 'bld_real_estate_agency_main',
      nameRu: 'Агентство Недвижимости «ГлавНедвижимость» (Росреестр & Недвижимость)',
      type: 'real_estate_agency',
      x: agencyX,
      y: agencyY,
      width: agencyW,
      height: agencyH,
      floorsCount: 3,
      color: '#0f172a',
      roofColor: '#1e293b',
      accentColor: '#eab308',
      entrances: [
        { side: 'south', offsetRatio: 0.5, number: 1, hasCanopyLight: true }
      ],
      roofDetails: [
        { type: 'ac', rx: 0.2, ry: 0.3, rw: 20, rh: 15 },
        { type: 'antenna', rx: 0.8, ry: 0.2, rw: 10, rh: 10 }
      ],
      windows: [],
      interiors: {
        0: createRealEstateAgencyLayout()
      }
    };
    world.buildings.push(bld);
  } else {
    bld.type = 'real_estate_agency';
    bld.nameRu = 'Агентство Недвижимости «ГлавНедвижимость» (Росреестр & Недвижимость)';
    bld.floorsCount = 3;
    bld.x = agencyX;
    bld.y = agencyY;
    bld.width = agencyW;
    bld.height = agencyH;
    bld.color = '#0f172a';
    bld.roofColor = '#1e293b';
    bld.accentColor = '#eab308';
    bld.entrances = [
      { side: 'south', offsetRatio: 0.5, number: 1, hasCanopyLight: true }
    ];
    if (!bld.interiors || !bld.interiors[0]) {
      bld.interiors = {
        0: createRealEstateAgencyLayout()
      };
    }
  }
}

export function ensureTrailers(world: GameWorld): void {
  if (!world.vehicles) world.vehicles = [];

  let spawnX = 5960;
  let spawnY = 1020;
  const tractor = world.vehicles.find(v => v.type.startsWith('tractor_'));
  if (tractor) {
    spawnX = tractor.x;
    spawnY = tractor.y;
  } else if ((world as any).gasStation) {
    spawnX = (world as any).gasStation.x + 130;
    spawnY = (world as any).gasStation.y + 85;
  }

  const hasBarrel = world.vehicles.some(v => v.type === 'trailer_barrel');
  if (!hasBarrel) {
    const barrelTrailer: any = {
      id: `mup_trailer_barrel_${Date.now()}`,
      type: 'trailer_barrel',
      x: spawnX + 180,
      y: spawnY,
      angle: 0,
      speed: 0,
      vx: 0,
      vy: 0,
      steerAngle: 0,
      length: 34,
      width: 19,
      mass: 1200,
      wheelBase: 16,
      color: '#0284c7',
      isParked: true,
      isTrailer: true,
      couplerOffset: 23,
      damage: ensureVehicleDamage({ type: 'trailer_barrel' } as any)
    };
    world.vehicles.push(barrelTrailer);
  }

  const hasVacuum = world.vehicles.some(v => v.type === 'trailer_vacuum');
  if (!hasVacuum) {
    const vacuumTrailer: any = {
      id: `mup_trailer_vacuum_${Date.now()}`,
      type: 'trailer_vacuum',
      x: spawnX + 180,
      y: spawnY - 80,
      angle: 0,
      speed: 0,
      vx: 0,
      vy: 0,
      steerAngle: 0,
      length: 40,
      width: 20,
      mass: 1400,
      wheelBase: 18,
      color: '#2563eb', // Rich industrial blue
      isParked: true,
      isTrailer: true,
      couplerOffset: 30,
      damage: ensureVehicleDamage({ type: 'trailer_vacuum' } as any)
    };
    world.vehicles.push(vacuumTrailer);
  }

  const hasFlatbed = world.vehicles.some(v => v.type === 'trailer_flatbed_2axle');
  if (!hasFlatbed) {
    const flatbedTrailer: any = {
      id: `mup_trailer_flatbed_${Date.now()}`,
      type: 'trailer_flatbed_2axle',
      x: spawnX + 110,
      y: spawnY + 80,
      angle: 0,
      speed: 0,
      vx: 0,
      vy: 0,
      steerAngle: 0,
      trailerDollyAngle: 0,
      length: 52,
      width: 22,
      mass: 1800,
      wheelBase: 28,
      color: '#3e5443',
      isParked: true,
      isTrailer: true,
      couplerOffset: 28,
      drawbarLength: 16,
      trailerType: 'turntable_dolly_2axle',
      damage: ensureVehicleDamage({ type: 'trailer_flatbed_2axle' } as any)
    };
    world.vehicles.push(flatbedTrailer);
  } else {
    // Update existing flatbed trailer instances to the calibrated proportions and weathered patina color
    world.vehicles.forEach(v => {
      if (v.type === 'trailer_flatbed_2axle') {
        v.length = 52;
        v.width = 22;
        v.wheelBase = 28;
        v.drawbarLength = 16;
        v.couplerOffset = 28;
        v.mass = 1800;
        if (!v.color || v.color === '#15803d') {
          v.color = '#3e5443';
        }
      }
    });
  }
}

export const DEFAULT_MAP_ID = 'flatbody';
export const OSM_MAP_ID = 'osm_experimental';

export interface MapCatalogEntry {
  id: string;
  name: string;
  nameRu: string;
  description: string;
  manifest: string;
  width: number;
  height: number;
  defaultSpawnId?: string;
  thumb?: string;
  stats?: {
    roads?: number;
    buildings?: number;
    trees?: number;
    spawnPoints?: number;
    railwayTracks?: number;
  };
}

export interface MapManifest extends MapCatalogEntry {
  formatVersion: number;
  weather?: string;
  files: Record<string, string>;
  extra?: Record<string, any>;
}

export const BUILTIN_MAPS_FALLBACK: MapCatalogEntry[] = [
  {
    id: DEFAULT_MAP_ID,
    name: 'Flatbody',
    nameRu: 'Flatbody — Степной край',
    description:
      'Основной игровой мир 52×30 км: мегаполис, промзона, северная тайга, деревня Полыновка, скоростная трасса М-12, горный серпантин и железная дорога.',
    manifest: `${DEFAULT_MAP_ID}/manifest.json`,
    width: 52000,
    height: 30000,
    defaultSpawnId: 'central_park',
    thumb: 'm1',
    stats: {
      roads: 211,
      buildings: 433,
      trees: 38914,
      spawnPoints: 26,
      railwayTracks: 16,
    },
  },
  {
    id: 'crash_test_grid',
    name: 'Crash Test Grid',
    nameRu: 'Полигон краш-тестов',
    description:
      'Компактный испытательный полигон в стиле Gridmap: скоростные заезды, фронтальные и смещённые удары, слалом, площадка управляемости и грунтовый сектор.',
    manifest: 'crash_test_grid/manifest.json',
    width: 4800,
    height: 3900,
    defaultSpawnId: 'crash_paddock',
    thumb: 'm7',
    stats: {
      roads: 12,
      buildings: 0,
      trees: 0,
      spawnPoints: 6,
      railwayTracks: 0,
    },
  },
  {
    id: OSM_MAP_ID,
    name: 'OSM + Overture (Beta)',
    nameRu: 'Открытые карты (Эксперимент)',
    description:
      'Экспериментальная карта по данным OpenStreetMap и Overture Maps: выберите любую точку на Земле, и игра создаст дороги, дома, высоты, тротуары, ж/д и трафик ИИ.',
    manifest: `${OSM_MAP_ID}/manifest.json`,
    width: 16000,
    height: 16000,
    thumb: 'm8',
    stats: {
      roads: 0,
      buildings: 0,
      trees: 0,
      spawnPoints: 0,
      railwayTracks: 0,
    },
  },
];

const MAP_DB_NAME = 'FlatbodyDB';
const MAP_DB_VERSION = 2;
const MAP_CACHE_PREFIX = 'cached_map_folder_v1_';

interface CachedMapEntry {
  signature: string;
  url: string;
  mapId: string;
  data: any;
  savedAt: number;
}

// In-memory raw map templates keyed by mapId so New Game / Load Save clones instantly without re-fetching
const inMemoryMapTemplates = new Map<string, any>();
let inMemoryMapCatalog: MapCatalogEntry[] | null = null;
const inMemoryMapSpawns = new Map<string, any[]>();

/** Map files supplied by mods, keyed "<mapId>/<file>.json", plus catalog entries for their maps. */
export interface MapOverlay {
  files: Map<string, unknown>;
  catalog: MapCatalogEntry[];
}

// Used by the menu only (map list and spawn points). A world is built from mods only when loadMap gets an overlay.
let modMaps: MapOverlay = { files: new Map(), catalog: [] };

export function setModMaps(overlay: MapOverlay): void {
  modMaps = overlay;
}

const overlayTouches = (overlay: MapOverlay, mapId: string) =>
  [...overlay.files.keys()].some(k => k.startsWith(mapId + '/'));

/** Builds a map from mod files, taking everything the mods do not replace from the game itself. Never cached. */
async function loadOverlayMap(mapId: string, overlay: MapOverlay): Promise<GameWorld> {
  const mapDirUrl = `${getCleanBaseUrl()}map/${encodeURIComponent(mapId)}`;
  const part = async (file: string): Promise<any> => {
    const own = overlay.files.get(`${mapId}/${file}`);
    if (own !== undefined) return cloneRawMapData(own);
    const res = await fetch(`${mapDirUrl}/${file}`, { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`Карта "${mapId}": нет файла ${file}`);
    return res.json();
  };
  const manifest: MapManifest = await part('manifest.json');
  if (!manifest?.files || typeof manifest.files !== 'object') throw new Error(`Карта "${mapId}": повреждён manifest.json`);
  const entries = await Promise.all(Object.entries(manifest.files).map(async ([key, file]) => {
    if (!/^[\w-]+(\.[\w-]+)*\.json$/.test(String(file))) throw new Error(`Карта "${mapId}": недопустимое имя файла ${file}`);
    return [key, await part(String(file))] as const;
  }));
  const assembled = assembleMapFromParts({ ...manifest, id: mapId }, Object.fromEntries(entries));
  if (!Array.isArray(assembled.roads) || assembled.roads.length === 0) throw new Error(`Карта "${mapId}" не содержит дорог (roads)`);
  return sanitizeWorldVehicles(normalizeWorld(assembled));
}

function getCleanBaseUrl(): string {
  const baseUrl = (import.meta as any).env?.BASE_URL || '/';
  return baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
}

/**
 * Reassembles a complete raw world object from a folder-format manifest.json and loaded part JSONs.
 * Shared by client map loader, map editor, and dedicated server.
 */
export function assembleMapFromParts(manifest: any, parts: Record<string, any>): any {
  const rebuilt: any = {};
  if (manifest && Object.prototype.hasOwnProperty.call(manifest, 'id')) rebuilt.id = manifest.id;
  if (manifest && Object.prototype.hasOwnProperty.call(manifest, 'width')) rebuilt.width = manifest.width;
  if (manifest && Object.prototype.hasOwnProperty.call(manifest, 'height')) rebuilt.height = manifest.height;
  if (manifest && Object.prototype.hasOwnProperty.call(manifest, 'weather')) rebuilt.weather = manifest.weather;
  if (manifest && manifest.features && typeof manifest.features === 'object') rebuilt.features = manifest.features;

  for (const [partKey, partObj] of Object.entries(parts || {})) {
    if (partKey === 'interiors' || partKey === 'buildings' || !partObj || typeof partObj !== 'object') continue;
    Object.assign(rebuilt, partObj);
  }

  const interiorsMap = parts?.interiors?.interiors || {};
  const rawBuildings = Array.isArray(parts?.buildings?.buildings) ? parts.buildings.buildings : [];
  rebuilt.buildings = rawBuildings.map((b: any) => {
    if (b && Object.prototype.hasOwnProperty.call(interiorsMap, b.id)) {
      return { ...b, interiors: interiorsMap[b.id] };
    }
    return b;
  });

  if (manifest?.extra && typeof manifest.extra === 'object') {
    Object.assign(rebuilt, manifest.extra);
  }

  return rebuilt;
}

function openMapDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(MAP_DB_NAME, MAP_DB_VERSION);
      req.onupgradeneeded = (e: any) => {
        const db: IDBDatabase = e.target.result;
        if (!db.objectStoreNames.contains('maps')) {
          db.createObjectStore('maps');
        }
        if (!db.objectStoreNames.contains('saves')) {
          db.createObjectStore('saves');
        }
      };
      req.onsuccess = (e: any) => resolve(e.target.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function cloneRawMapData(raw: any): any {
  if (typeof structuredClone === 'function') {
    return structuredClone(raw);
  }
  return JSON.parse(JSON.stringify(raw));
}

export function invalidateMapCache(mapId?: string): void {
  if (mapId) {
    inMemoryMapTemplates.delete(mapId);
    inMemoryMapSpawns.delete(mapId);
  } else {
    inMemoryMapTemplates.clear();
    inMemoryMapSpawns.clear();
    inMemoryMapCatalog = null;
  }
}

export function clearCustomMapStorage(): void {
  inMemoryMapTemplates.clear();
  localStorage.removeItem('flatbody_custom_map');
  localStorage.removeItem('flatbody_custom_map_indexeddb');
  openMapDB().then((db) => {
    if (!db || !db.objectStoreNames.contains('maps')) return;
    try {
      const tx = db.transaction('maps', 'readwrite');
      tx.objectStore('maps').delete('custom_map');
    } catch {}
  });
}

export function hasCustomSavedMap(): boolean {
  return !!localStorage.getItem('flatbody_custom_map') || !!localStorage.getItem('flatbody_custom_map_indexeddb');
}

async function getMapRecordFromIndexedDB<T = any>(key: string): Promise<T | null> {
  const db = await openMapDB();
  if (!db || !db.objectStoreNames.contains('maps')) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('maps', 'readonly');
      const getReq = tx.objectStore('maps').get(key);
      getReq.onsuccess = () => resolve((getReq.result as T) || null);
      getReq.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function putMapRecordToIndexedDB(key: string, value: any): Promise<void> {
  const db = await openMapDB();
  if (!db || !db.objectStoreNames.contains('maps')) return;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction('maps', 'readwrite');
      tx.objectStore('maps').put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
}

function getHeaderSignature(headers: Headers): string {
  const etag = headers.get('etag') || '';
  const lastMod = headers.get('last-modified') || '';
  const len = headers.get('content-length') || '';
  return `${etag}|${lastMod}|${len}`;
}

/**
 * Loads the list of available maps from public/map/maps.json.
 */
export async function loadMapCatalog(): Promise<MapCatalogEntry[]> {
  const base = await loadBaseMapCatalog();
  const added = new Map(modMaps.catalog.map(m => [m.id, m]));
  return [...base.map(m => { const own = added.get(m.id); added.delete(m.id); return own ?? m; }), ...added.values()];
}

async function loadBaseMapCatalog(): Promise<MapCatalogEntry[]> {
  if (inMemoryMapCatalog && inMemoryMapCatalog.length > 0) {
    return inMemoryMapCatalog;
  }
  const cleanBase = getCleanBaseUrl();
  const catalogUrl = `${cleanBase}map/maps.json`;
  try {
    const res = await fetch(catalogUrl, { cache: 'default', headers: { Accept: 'application/json' } });
    if (res.ok) {
      const parsed = await res.json();
      if (parsed && Array.isArray(parsed.maps) && parsed.maps.length > 0) {
        inMemoryMapCatalog = parsed.maps;
        return parsed.maps;
      }
    }
  } catch (err) {
    console.warn('[MapLoader] Не удалось загрузить каталог карт map/maps.json, использован встроенный список:', err);
  }
  return BUILTIN_MAPS_FALLBACK;
}

/**
 * Loads only spawnPoints for a specific map (lightweight ~50 KB fetch for New Game UI).
 */
export async function loadMapSpawns(mapId: string = DEFAULT_MAP_ID): Promise<any[]> {
  const cleanId = mapId || DEFAULT_MAP_ID;
  if (cleanId === OSM_MAP_ID) {
    const cached = getCachedOsmWorldTemplate();
    return Array.isArray(cached?.spawnPoints) ? cached.spawnPoints : [];
  }
  if (overlayTouches(modMaps, cleanId)) {
    try {
      return (await loadOverlayMap(cleanId, modMaps)).spawnPoints || [];
    } catch (err) {
      console.warn(`[MapLoader] Точки спавна карты из мода "${cleanId}" не загружены:`, err);
    }
  }
  const cachedSpawns = inMemoryMapSpawns.get(cleanId);
  if (cachedSpawns) return cachedSpawns;

  const template = inMemoryMapTemplates.get(cleanId);
  if (template && Array.isArray(template.spawnPoints)) {
    inMemoryMapSpawns.set(cleanId, template.spawnPoints);
    return template.spawnPoints;
  }

  const cleanBase = getCleanBaseUrl();
  const spawnsUrl = `${cleanBase}map/${encodeURIComponent(cleanId)}/spawns.json`;
  try {
    const res = await fetch(spawnsUrl, { cache: 'default', headers: { Accept: 'application/json' } });
    if (res.ok) {
      const parsed = await res.json();
      if (parsed && Array.isArray(parsed.spawnPoints)) {
        inMemoryMapSpawns.set(cleanId, parsed.spawnPoints);
        return parsed.spawnPoints;
      }
    }
  } catch (err) {
    console.warn(`[MapLoader] Не удалось загрузить точки спавна для карты "${cleanId}":`, err);
  }
  return [];
}

/**
 * Loads the game world from public/map/<mapId>/ (manifest.json + modular data files),
 * or custom map saved from the editor in localStorage/IndexedDB.
 */
export async function loadMap(mapId: string = DEFAULT_MAP_ID, overlay?: MapOverlay): Promise<GameWorld> {
  const targetMapId = mapId || DEFAULT_MAP_ID;
  if (targetMapId === OSM_MAP_ID) {
    let template = getCachedOsmWorldTemplate();
    if (!template) {
      const pending = getPendingOsmConfig();
      if (!pending) {
        throw new Error('Точка на открытой карте не выбрана. Выберите локацию в меню создания игры.');
      }
      const generated = await generateOsmWorld(pending);
      template = generated.world;
    }
    const world = normalizeWorld(cloneRawMapData(template));
    world.aiTrafficEnabled = template.aiTrafficEnabled;
    world.aiPedestriansEnabled = template.aiPedestriansEnabled;
    return sanitizeWorldVehicles(world);
  }
  if (overlay && overlayTouches(overlay, targetMapId)) return loadOverlayMap(targetMapId, overlay);

  // Check IndexedDB first if custom editor map is flagged (default map)
  if (targetMapId === DEFAULT_MAP_ID && localStorage.getItem('flatbody_custom_map_indexeddb') === 'true') {
    try {
      const idbMap = await getMapRecordFromIndexedDB<any>('custom_map');
      if (idbMap && Array.isArray(idbMap.roads) && idbMap.roads.length > 0) {
        console.log('[MapLoader] Загружена пользовательская карта из Редактора (IndexedDB)');
        const world = normalizeWorld(cloneRawMapData(idbMap));
        return sanitizeWorldVehicles(world);
      }
    } catch (e) {
      console.warn('[MapLoader] Ошибка загрузки из IndexedDB:', e);
    }
  }

  if (targetMapId === DEFAULT_MAP_ID) {
    const customMapRaw = localStorage.getItem('flatbody_custom_map');
    if (customMapRaw) {
      try {
        const parsed = JSON.parse(customMapRaw);
        if (parsed && Array.isArray(parsed.roads) && parsed.roads.length > 0) {
          console.log('[MapLoader] Загружена пользовательская карта из Редактора (localStorage)');
          const world = normalizeWorld(parsed);
          return sanitizeWorldVehicles(world);
        } else {
          localStorage.removeItem('flatbody_custom_map');
        }
      } catch (e) {
        console.warn('[MapLoader] Ошибка парсинга карты из localStorage, загрузка из папки карты', e);
        localStorage.removeItem('flatbody_custom_map');
      }
    }
  }

  // Tier 1: Instant in-memory template clone
  const memTemplate = inMemoryMapTemplates.get(targetMapId);
  if (memTemplate) {
    const world = normalizeWorld(cloneRawMapData(memTemplate));
    return sanitizeWorldVehicles(world);
  }

  const cleanBase = getCleanBaseUrl();
  const mapDirUrl = `${cleanBase}map/${encodeURIComponent(targetMapId)}`;
  const manifestUrl = `${mapDirUrl}/manifest.json`;
  const cacheKey = `${MAP_CACHE_PREFIX}${targetMapId}`;

  // Tier 2: Check IndexedDB persistent cache and validate via lightweight HEAD on manifest.json
  const cachedEntry = await getMapRecordFromIndexedDB<CachedMapEntry>(cacheKey);
  if (cachedEntry?.data && cachedEntry.url === manifestUrl && Array.isArray(cachedEntry.data.roads) && cachedEntry.data.roads.length > 0) {
    let isFresh = false;
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      isFresh = true;
    } else {
      try {
        const headRes = await fetch(manifestUrl, { method: 'HEAD', cache: 'no-cache' });
        if (headRes.ok) {
          const remoteSig = getHeaderSignature(headRes.headers);
          if (remoteSig !== '||' && remoteSig === cachedEntry.signature) {
            isFresh = true;
          } else if (remoteSig === '||' && Date.now() - cachedEntry.savedAt < 10 * 60 * 1000) {
            isFresh = true;
          }
        }
      } catch {
        isFresh = true;
      }
    }

    if (isFresh) {
      inMemoryMapTemplates.set(targetMapId, cachedEntry.data);
      if (Array.isArray(cachedEntry.data.spawnPoints)) {
        inMemoryMapSpawns.set(targetMapId, cachedEntry.data.spawnPoints);
      }
      console.log(`[MapLoader] Карта "${targetMapId}" загружена из кэша IndexedDB (Дорог: ${cachedEntry.data.roads.length}, Зданий: ${cachedEntry.data.buildings?.length || 0})`);
      const world = normalizeWorld(cloneRawMapData(cachedEntry.data));
      return sanitizeWorldVehicles(world);
    }
  }

  try {
    const manifestRes = await fetch(manifestUrl, {
      cache: 'default',
      headers: { Accept: 'application/json' },
    });

    if (!manifestRes.ok) {
      throw new Error(`Манифест карты "${manifestUrl}" не найден (HTTP ${manifestRes.status})`);
    }

    const manifest: MapManifest = await manifestRes.json();
    if (!manifest || !manifest.files || typeof manifest.files !== 'object') {
      throw new Error(`Манифест "${manifestUrl}" повреждён или не содержит список файлов.`);
    }

    const partEntries = Object.entries(manifest.files);
    const loadedParts = await Promise.all(
      partEntries.map(async ([partKey, relFile]) => {
        const partUrl = `${mapDirUrl}/${relFile}`;
        const res = await fetch(partUrl, {
          cache: 'default',
          headers: { Accept: 'application/json' },
        });
        if (!res.ok) {
          throw new Error(`Не удалось загрузить файл карты "${partUrl}" (HTTP ${res.status})`);
        }
        const json = await res.json();
        return [partKey, json] as const;
      })
    );

    const partsObj: Record<string, any> = {};
    for (const [partKey, json] of loadedParts) {
      partsObj[partKey] = json;
    }

    const assembled = assembleMapFromParts(manifest, partsObj);
    if (!assembled || !Array.isArray(assembled.roads) || assembled.roads.length === 0) {
      throw new Error(`Карта "${targetMapId}" повреждена или не содержит дорог (roads).`);
    }

    inMemoryMapTemplates.set(targetMapId, assembled);
    if (Array.isArray(assembled.spawnPoints)) {
      inMemoryMapSpawns.set(targetMapId, assembled.spawnPoints);
    }

    const signature = getHeaderSignature(manifestRes.headers);
    void putMapRecordToIndexedDB(cacheKey, {
      signature,
      url: manifestUrl,
      mapId: targetMapId,
      data: assembled,
      savedAt: Date.now(),
    } as CachedMapEntry);

    console.log(`[MapLoader] Карта "${targetMapId}" загружена из папки "${mapDirUrl}" (${partEntries.length} файлов, Дорог: ${assembled.roads.length}, Зданий: ${assembled.buildings?.length || 0})`);
    const world = normalizeWorld(cloneRawMapData(assembled));
    return sanitizeWorldVehicles(world);
  } catch (err: any) {
    if (cachedEntry?.data && Array.isArray(cachedEntry.data.roads) && cachedEntry.data.roads.length > 0) {
      console.warn(`[MapLoader] Сетевая загрузка не удалась, использован кэш IndexedDB для "${targetMapId}".`);
      inMemoryMapTemplates.set(targetMapId, cachedEntry.data);
      const world = normalizeWorld(cloneRawMapData(cachedEntry.data));
      return sanitizeWorldVehicles(world);
    }

    if (targetMapId === DEFAULT_MAP_ID) {
      console.warn(`[MapLoader] Загрузка папки "${mapDirUrl}" не удалась (${err.message || err}). Пробуем резервный map.json...`);
      try {
        const fallbackRes = await fetch(`${cleanBase}map.json`);
        if (fallbackRes.ok) {
          const parsed = await fallbackRes.json();
          if (parsed && Array.isArray(parsed.roads) && parsed.roads.length > 0) {
            inMemoryMapTemplates.set(targetMapId, parsed);
            const world = normalizeWorld(cloneRawMapData(parsed));
            return sanitizeWorldVehicles(world);
          }
        }
      } catch {}
    }

    throw new Error(`Ошибка загрузки карты "${targetMapId}": ${err.message || err}`);
  }
}



