/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type {
  Animal,
  Bird,
  BladeClearedSwath,
  BulletImpactMark,
  Camera,
  CarType,
  DeformVertex,
  DetachedVehiclePart,
  EquippedClothing,
  FluidStain,
  FootprintMark,
  FrontAttachmentId,
  GameCalendarState,
  GameMode,
  HeadlightMode,
  InventoryItem,
  LitterItem,
  Particle,
  Pedestrian,
  Player,
  Puddle,
  RearAttachmentId,
  RollingStockCar,
  RoofLightbarId,
  ScratchMark,
  Season,
  SkidMark,
  TowingRope,
  VehicleDamage,
  VehicleLiveryId,
  WeatherType,
  WorldWind,
} from './types';
import type { RemotePlayerState, SpeechBubble } from './onlineSystem';
import type { OsmMapConfig } from './osmMapGenerator';
import type { PostFxWaterWake } from './riverSystem';

export type ReplayCameraMode =
  | 'game'
  | 'follow_player'
  | 'chase_car'
  | 'cinematic_orbit'
  | 'tripod_track'
  | 'free';

export interface ReplayCameraSettings {
  mode: ReplayCameraMode;
  freeX: number;
  freeY: number;
  freeZoom: number;
  freeAngle: number;
  zoomOverride: number; // multiplier around base camera zoom (0.35 .. 2.5)
  orbitSpeed: number; // rad/s for cinematic_orbit
  orbitRadius: number; // world px offset behind/around subject
  tripodX: number;
  tripodY: number;
  rotateWithCar: boolean;
}

export interface ReplayCameraMark {
  id: string;
  timeSec: number;
  label: string;
  settings: ReplayCameraSettings;
}

export interface ReplayRenderConfig {
  targetFps: 24 | 30 | 60;
  renderPaceFps: 3 | 5 | 10 | 0; // 0 = max speed
  width: number;
  height: number;
  startSec: number;
  endSec: number;
  quality: 'ultra';
}

export interface ReplayMetadata {
  id: string;
  title: string;
  createdAt: number;
  durationSec: number;
  frameCount: number;
  sampleFps: number;
  mapId: string;
  mapName: string;
  gameMode: GameMode;
  osmConfig?: OsmMapConfig | null;
  vehicleLabel?: string;
  thumbnailDataUrl?: string;
  baseClockMs: number;
  sizeBytesEstimate?: number;
}

export interface ReplayPlayerSnapshot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  speed: number;
  isInVehicle: boolean;
  currentVehicleId: string | null;
  vehicleId?: string | null;
  craneOperatorActive?: boolean;
  walkCycle: number;
  skinColor: string;
  shirtColor: string;
  pantsColor: string;
  hairColor: string;
  isInsideBuilding?: boolean;
  insideBuildingId?: string | null;
  currentFloor?: number;
  isInsideApartment?: boolean;
  insideApartmentId?: string | null;
  insideEntranceNumber?: number | null;
  insideCarId?: string | null;
  carLocalX?: number;
  carLocalY?: number;
  insideBusId?: string | null;
  busLocalX?: number;
  busLocalY?: number;
  sittingState?: Player['sittingState'];
  isFlying?: boolean;
  isDashing?: boolean;
  z?: number;
  vz?: number;
  isJumping?: boolean;
  landingImpact?: number;
  aimAngle?: number;
  flashlightOn?: boolean;
  phoneFlashlightOn?: boolean;
  actionAnim?: Player['actionAnim'];
  isSwimming?: boolean;
  isWading?: boolean;
  waterDepth?: number;
  swimStrokePhase?: number;
  equippedClothing: EquippedClothing;
  name?: string;
  heldItemId?: string | null;
  leftHandItem?: InventoryItem | null;
  rightHandItem?: InventoryItem | null;
  activeHand?: 'left' | 'right';
}

export interface ReplayVehicleDamageSnapshot {
  frontCrumple: number;
  rearCrumple: number;
  leftDent: number;
  rightDent: number;
  frontLeftDent: number;
  frontRightDent: number;
  rearLeftDent: number;
  rearRightDent: number;
  windshieldCracked: boolean;
  rearGlassCracked: boolean;
  hoodBuckled: boolean;
  leftHeadlightBroken: boolean;
  rightHeadlightBroken: boolean;
  leftTaillightBroken: boolean;
  rightTaillightBroken: boolean;
  engineSmoking?: boolean;
  underHoodSmolder?: boolean;
  underHoodSteam?: VehicleDamage['underHoodSteam'];
  underHoodSmoke?: VehicleDamage['underHoodSmoke'];
  engineFire?: boolean;
  fuelTankFire?: boolean;
  cabinFire?: boolean;
  fireOrigin?: VehicleDamage['fireOrigin'];
  fireProgress?: number;
  fireIntensity?: number;
  isFullyBurnt?: boolean;
  frameBentAngle?: number;
  hoodRaisedAmount?: number;
  bumperSagLeft?: number;
  bumperSagRight?: number;
  hoodDetached?: boolean;
  frontBumperDetached?: boolean;
  rearBumperDetached?: boolean;
  leftDoorDetached?: boolean;
  rightDoorDetached?: boolean;
  doorRLDetached?: boolean;
  doorRRDetached?: boolean;
  fenderFLDetached?: boolean;
  fenderFRDetached?: boolean;
  trunkDetached?: boolean;
  doorFLAjar?: number | boolean;
  doorFRAjar?: number | boolean;
  doorRLAjar?: number | boolean;
  doorRRAjar?: number | boolean;
  scratches: ScratchMark[];
  deformedVertices?: DeformVertex[];
  nodePositions?: Array<{ x: number; y: number }>;
}

export interface ReplayVehicleSnapshot {
  id: string;
  type: CarType;
  nameRu?: string;
  licensePlate?: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  steerAngle: number;
  speed: number;
  angularVelocity: number;
  isDrifting: boolean;
  driftFactor: number;
  width: number;
  length: number;
  wheelBase: number;
  frameId?: string;
  bodyId?: string;
  roofLightbarId?: RoofLightbarId;
  liveryId?: VehicleLiveryId;
  frontAttachmentId?: FrontAttachmentId;
  rearAttachmentId?: RearAttachmentId;
  color: string;
  roofColor: string;
  dumpColor?: string;
  headlightsOn: boolean;
  headlightMode: HeadlightMode;
  highBeamFlash?: boolean;
  positionLightsOn?: boolean;
  frontFogLightsOn?: boolean;
  rearFogLightsOn?: boolean;
  roadTrainLightsOn?: boolean;
  brakeLightsOn: boolean;
  isBrakeLocked?: boolean;
  isReversing?: boolean;
  turnSignal: 'none' | 'left' | 'right' | 'hazard';
  turnSignalTimer: number;
  sirenOn?: boolean;
  sirenPhase?: number;
  lightbarActive?: boolean;
  rpm?: number;
  engineRunning?: boolean;
  isPlayerControlled?: boolean;
  windowOpen?: boolean;
  hoodOpen?: boolean;
  trunkOpen?: boolean;
  cabTilted?: boolean;
  trailerId?: string | null;
  towingId?: string | null;
  dumpAngle?: number;
  craneAngle?: number;
  craneBoomExtension?: number;
  craneHookX?: number;
  craneHookY?: number;
  bladeHeight?: number;
  bladeAngle?: number;
  brushActive?: boolean;
  brushSpinPhase?: number;
  wheelSpinPhase?: number;
  doorStates?: Record<string, number>;
  damage: ReplayVehicleDamageSnapshot;
}

export interface ReplayIntersectionSignalSnapshot {
  id: string;
  phaseIndex: number;
  phaseTimer: number;
  stopLightStates: Array<'green' | 'green_flashing' | 'yellow' | 'red' | 'red_yellow' | 'off'>;
}

export interface ReplayFrame {
  t: number; // elapsed seconds from recording start
  timeHour: number;
  weather: WeatherType;
  previousWeather?: WeatherType;
  weatherTransition: number;
  season?: Season;
  outsideTemp?: number;
  humidity?: number;
  calendar?: GameCalendarState;
  wind?: WorldWind;
  surfaceWetness?: number;
  soilMoisture?: number;
  snowCover?: number;
  roadSnowCover?: number;
  slushLevel?: number;
  roadIceLevel?: number;
  iceFreezeProgress?: number;
  lightningFlashTimer?: number;
  lightningStrike?: {
    startX: number;
    startY: number;
    endX: number;
    endY: number;
    seed: number;
    intensity: number;
  } | null;

  camera: Pick<Camera, 'x' | 'y' | 'angle' | 'zoom' | 'shakeTimer' | 'shakeIntensity'>;
  player: ReplayPlayerSnapshot;
  vehicles: ReplayVehicleSnapshot[];
  pedestrians: Pedestrian[];
  birds: Bird[];
  animals: Animal[];
  particles: Particle[];
  rollingStock: RollingStockCar[];
  towingRopes: TowingRope[];
  detachedParts: DetachedVehiclePart[];
  intersectionSignals: ReplayIntersectionSignalSnapshot[];
  remotePlayers?: RemotePlayerState[];
  speechBubbles?: Array<[string, SpeechBubble]>;
  wakes?: PostFxWaterWake[];

  // Initial snapshot or full periodic sync of persistent decals/world puddles
  puddles?: Puddle[];
  litter?: LitterItem[];

  // Delta-appended decals since previous frame
  skidMarksAdded?: SkidMark[];
  stainsAdded?: FluidStain[];
  footprintsAdded?: FootprintMark[];
  bulletImpactsAdded?: BulletImpactMark[];
  bladeSwathsAdded?: BladeClearedSwath[];
}

export interface ReplayRecording {
  meta: ReplayMetadata;
  frames: ReplayFrame[];
}
