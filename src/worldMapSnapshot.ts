/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type {
  Building,
  GameMode,
  GameWorld,
  GasPumpDispenser,
  GroundItem,
  GuardrailSegment,
  Intersection,
  MapLabel,
  MapPolygonArea,
  MapShopCatalogEntry,
  MapSpawnPoint,
  MinimapMarker,
  ParkingArea,
  PedestrianPath,
  PowerLine,
  RailwayPlatform,
  RailwaySignal,
  RailwayTrackSegment,
  RoadSegment,
  RollingStockCar,
  Roundabout,
  SidewalkBlock,
  StaticDriveway,
  StreetProp,
  TrainSchedule,
  Tree,
  Vehicle,
  WaterPipeline,
  WeatherType,
} from './types';
import type { MapFeatures } from './mapFeatures';

export const HOST_STREAMED_MAP_ID = '__host_streamed__';
export const WORLD_MAP_GZIP_CHUNK_CHARS = 60_000;
export const WORLD_MAP_RAW_CHUNK_CHARS = 45_000;

export interface WorldMapSnapshot {
  version: 1;
  features?: MapFeatures;
  width: number;
  height: number;
  roads: RoadSegment[];
  intersections: Intersection[];
  roundabouts?: Roundabout[];
  sidewalks?: SidewalkBlock[];
  buildings: Building[];
  parkings: ParkingArea[];
  driveways?: StaticDriveway[];
  trees: Tree[];
  props: StreetProp[];
  pedestrianPaths: PedestrianPath[];
  mapAreas?: MapPolygonArea[];
  powerLines?: PowerLine[];
  waterPipelines?: WaterPipeline[];
  guardrails?: GuardrailSegment[];
  gasPumps?: GasPumpDispenser[];
  railwayTracks?: RailwayTrackSegment[];
  railwayPlatforms?: RailwayPlatform[];
  railwaySignals?: RailwaySignal[];
  trainSchedules?: TrainSchedule[];
  rollingStock?: RollingStockCar[];
  minimapMarkers?: MinimapMarker[];
  mapLabels?: MapLabel[];
  spawnPoints?: MapSpawnPoint[];
  shopCatalogPresets?: Record<string, MapShopCatalogEntry[]>;
  groundItems?: GroundItem[];
  vehicles: Vehicle[];
  weather?: WeatherType;
  timeHour?: number;
  gameMode?: GameMode;
}

function stripRuntimeRoadFields(road: RoadSegment): RoadSegment {
  const { _minX, _maxX, _minY, _maxY, ...clean } = road as RoadSegment & {
    _minX?: number;
    _maxX?: number;
    _minY?: number;
    _maxY?: number;
  };
  return clean as RoadSegment;
}

function stripStaticVehicleForSnapshot(v: Vehicle): Vehicle {
  let cleanDamage = v.damage;
  if (cleanDamage && typeof cleanDamage === 'object') {
    const { nodeBeam: _nb, ...restDamage } = cleanDamage as unknown as Record<string, unknown>;
    cleanDamage = restDamage as unknown as Vehicle['damage'];
  }
  return {
    ...v,
    isPlayerControlled: false,
    damage: cleanDamage,
  };
}

/**
 * Extracts a self-contained static layout + initial static vehicles snapshot of the host's active world
 * so joining clients construct the exact same world without knowing mapId or OSM source config.
 */
export function extractWorldMapSnapshot(world: GameWorld): WorldMapSnapshot {
  const staticVehicles: Vehicle[] = [];
  const vehicles = Array.isArray(world.vehicles) ? world.vehicles : [];
  for (let i = 0; i < vehicles.length; i++) {
    const v = vehicles[i];
    if (!v || v.isPlayerControlled || (v as any).isRemoteControlled || (v as any).isSyncedTraffic) {
      continue;
    }
    const isStaticWorldVehicle =
      Boolean(v.isParked) ||
      Boolean(v.isDerelict) ||
      Boolean(v.isTrailer) ||
      Boolean(v.keyId) ||
      Boolean((v as any).playerOwned) ||
      v.ownerId === 'player' ||
      v.id === 'evac_ambulance_special';
    if (!isStaticWorldVehicle) continue;
    staticVehicles.push(stripStaticVehicleForSnapshot(v));
  }

  return {
    version: 1,
    features: world.features ? { ...world.features, bounds: { ...world.features.bounds } } : undefined,
    width: typeof world.width === 'number' && Number.isFinite(world.width) ? world.width : 8000,
    height: typeof world.height === 'number' && Number.isFinite(world.height) ? world.height : 8000,
    roads: Array.isArray(world.roads) ? world.roads.map(stripRuntimeRoadFields) : [],
    intersections: Array.isArray(world.intersections) ? world.intersections : [],
    roundabouts: Array.isArray(world.roundabouts) ? world.roundabouts : [],
    sidewalks: Array.isArray(world.sidewalks) ? world.sidewalks : [],
    buildings: Array.isArray(world.buildings) ? world.buildings : [],
    parkings: Array.isArray(world.parkings) ? world.parkings : [],
    driveways: Array.isArray(world.driveways) ? world.driveways : [],
    trees: Array.isArray(world.trees) ? world.trees : [],
    props: Array.isArray(world.props) ? world.props : [],
    pedestrianPaths: Array.isArray(world.pedestrianPaths) ? world.pedestrianPaths : [],
    mapAreas: Array.isArray(world.mapAreas) ? world.mapAreas : [],
    mapLabels: Array.isArray(world.mapLabels) ? world.mapLabels : [],
    powerLines: Array.isArray(world.powerLines) ? world.powerLines : [],
    waterPipelines: Array.isArray(world.waterPipelines) ? world.waterPipelines : [],
    guardrails: Array.isArray(world.guardrails) ? world.guardrails : [],
    gasPumps: Array.isArray(world.gasPumps) ? world.gasPumps : [],
    railwayTracks: Array.isArray(world.railwayTracks) ? world.railwayTracks : [],
    railwayPlatforms: Array.isArray(world.railwayPlatforms) ? world.railwayPlatforms : [],
    railwaySignals: Array.isArray(world.railwaySignals) ? world.railwaySignals : [],
    trainSchedules: Array.isArray(world.trainSchedules) ? world.trainSchedules : [],
    rollingStock: Array.isArray(world.rollingStock) ? world.rollingStock : [],
    minimapMarkers: Array.isArray(world.minimapMarkers) ? world.minimapMarkers : [],
    spawnPoints: Array.isArray(world.spawnPoints) ? world.spawnPoints : [],
    shopCatalogPresets: world.shopCatalogPresets,
    groundItems: Array.isArray(world.groundItems) ? world.groundItems : [],
    vehicles: staticVehicles,
    weather: world.weather,
    timeHour: world.timeHour,
    gameMode: world.gameMode,
  };
}
