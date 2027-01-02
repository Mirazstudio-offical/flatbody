/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { isRestingDebris } from './crashDebris';
import { 
  ActivePlacement,
  Bird,
  Building, 
  Camera, 
  GameWorld, 
  GroundItem,
  MapLabel,
  MapPolygonArea,
  Pedestrian, 
  Player, 
  Puddle,
  SidewalkBlock,
  StreetProp, 
  TimeOfDay, 
  Tree,
  Vehicle,
  VehicleDamage,
  ParkingSpot,
  Particle,
  Season,
  RoadSegment,
  WaterPipeline
} from './types';

import {
  renderVolumetricWheelTracks,
  renderGroundFootprints,
} from './groundTracks';

type Road = RoadSegment;
import { hasFlatbodyStatics } from './worldBounds';
import { getVehicleSupplyVoltage, updateAuxLamp, isAuxLampLit, isDrlLit, isDaytimeRunningLightOn, getDriverNightThreshold, isVehicleLampLit, updateVehicleLamps, isVehicleReverseGearActive, 
  CAR_CONFIGS, 
  canVehicleHaveHitch, 
  PX_S_TO_SPEED_KMH, 
  hasRoadTrainLights, 
  isRoadMachinery,
  getVehicleTurnSignalDynamicState,
  getVehicleTurnSignalConfig,
  ensureVehicleDamage,
  getVehicleOpticsMounts,
  getVehicleHeadlightConfig
} from './vehicleHelpers';
import { isBulbOut, isEffectiveHighBeam, isFuseBlown, isHeadlampSideOut, isMainHeadlightRequested } from './vehicleLighting';
import {
  drawOpticalBeamCutout,
  drawOpticalBeamColor,
  OpticalBeamProfile
} from './opticalBeamTextures';
import { trafficDiagnostics } from './aiTraffic';
import { ForestSystem } from './forestSystem';
import { BirdSystem } from './birdSystem';
import { AnimalRenderer } from './animalRenderer';
import { LitterSystem } from './litterSystem';
import { drawHeldWeaponTopDown, renderWeaponWorldEffects } from './graphics/weaponGraphics';
import { isWeaponItemId } from './weaponData';
import {
  renderSpecializedVehicleAttachments,
  getVehicleBasePolygon,
  getVehicleCabinDimensions,
  renderVehicleGreenhouseAndBodyPanels,
  renderVehicleNativeHoodLayer,
  getTruckFrameAxlePositions,
  renderConfigurableTruckWheels,
  renderTruckBareFrame,
  renderTruckFifthWheelCoupling,
  renderTruckBodyCutawayFloorLayer
} from './vehicleVisuals';
import { getRoadTrainLightAnchors } from './vehicleArchetypes';
import { resolveVehicleTruckFrameAndBody, isVehicleCraneTruck, getVehicleCraneGeometry } from './truckChassisVariants';
import { isExcavatorVehicle, getExcavatorGeometry, getExcavatorLightAnchors } from './excavatorSystem';
import { traceExcavatorOccluderMask } from './excavatorVisuals';
import {
  renderUnderHoodEngineBay,
  shouldRenderUnderHoodEngine,
  isVehicleHoodVisualOpenOrBuckled
} from './engineBayVisuals';
import {
  isRedrawnPassengerCar,
  renderPassengerCarChassisLayer,
  renderPassengerCarUpperLayer,
  renderPassengerCarWheel
} from './passengerCarModels';
import {
  isRedrawnVanBus,
  renderVanBusWheels,
  renderVanBusChassisLayer,
  renderVanBusUpperLayer
} from './vanBusModels';
import {
  isRedrawnMotorcycle,
  renderMotorcycleChassisLayer,
  renderMotorcycleUpperLayer
} from './motorcycleModels';
import {
  isRedrawnHeavyEquipment,
  getTractorLightAnchors,
  renderHeavyEquipmentWheels,
  renderHeavyEquipmentChassisLayer,
  renderHeavyEquipmentUpperLayer
} from './heavyEquipmentModels';
import {
  isRedrawnGazelle,
  renderGazelleWheels,
  renderGazelleChassisLayer,
  renderGazelleUpperLayer
} from './gazelleModels';
import {
  isNewFictionalVehicle,
  hasNewVehicleEngineBay,
  renderNewVehicleWheels,
  renderNewVehicleChassis,
  renderNewVehicleUpper,
} from './newVehicles';
import {
  isBespokeModel,
  renderBespokeModelWheels,
} from './bespokeModels';
import {
  renderVehicleLiveryOverlay,
  renderVehicleRoofLightbar,
  getRoofLightbarGlowProfile
} from './vehicleAppearanceModifiers';
import {
  traceSoftbodyPath,
  renderSoftbodyStressLines,
  renderSaggingBumpers,
  renderTornBodyLining
} from './softbodyVisuals';
import { performanceConfig, isMobileOrLowEndDevice } from './performanceConfig';
import { getBuildingLayout, renderBuildingInterior } from './buildingInteriors';
import { drawItemModel2D } from './itemGraphic';
import { screenEffectsSystem } from './screenEffects';
import { renderPropHeightGate, renderStreetProp, renderStreetPropFoundation, renderTallStreetProp } from './propRenderer';
import {
  getCameraMountLocalOffset,
  getStreetLampEmissionInfo,
  hasPoleCamera,
  isStreetLampProp,
  isTallLampOrCameraProp,
  getPropEffectiveAngle
} from './cameraPoleSystem';
import { GasStationRenderer } from './gasStationRenderer';
import { GAS_STATION_CONFIG } from './gasStationSystem';
import { GarageCooperativeRenderer } from './garageCooperativeRenderer';
import { NewYearSystem } from './newYearSystem';
import { RailwayRenderer } from './railwayRenderer';
import { RollingStockRenderer } from './rollingStockRenderer';
import { RailwaySignalingSystem } from './railwaySignalingSystem';
import { WaterHoseRenderer } from './waterHoseRenderer';
import { TowRopeRenderer } from './towRopeRenderer';
import { GuardrailRenderer } from './guardrailRenderer';
import { getRailRuns, railOverlapsRect } from './guardrailGeometry';
import { TerrainRenderer } from './terrainRenderer';
import { RoofRenderer } from './roofRenderer';
import { crosswalkFrame, getJunctionShapes, type JunctionShape } from './junctionGeometry';
import { getRoundaboutMouthGeometry, getRimArcsOutsideMouths } from './roundaboutGeometry';
import {
  buildMarkingCutouts,
  drawBusStopMarkings,
  drawCisArrow118,
  drawCisMergeArrow119,
  drawCrosswalkZebra,
  drawCurvedRoadMarkings,
  drawIntersectionStopAndArrowMarkings,
  drawRoundaboutEntryMarkings,
  drawStraightRoadMarkings,
  getMarkingPalette
} from './roadMarkings';
import {
  computeBuilding3DProjection,
  type Building3DProjection,
  fillBuilding3DHull,
  sortBuildingsBackToFront,
  renderBuilding3DWalls,
  renderPolygonBuildingRoof,
  renderBuilding3DBalconies,
  renderBuilding3DFireEscapes,
  renderBuilding3DEntranceCanopies,
  renderPolygonBuildingEntrances,
  renderBuildingNightWindowGlow,
  computeBuilding3DHull,
  isPointInBuilding3DHull,
  isPointInBuildingFootprint,
  STREET_LAMP_HEIGHT_PX,
  type Building3DHull
} from './building3d';
import { buildStreetSigns, type StreetSign } from './streetSigns';
import { renderRiverSystem, renderWaterSurfaceOpticsAndWakes, renderRiverMaterialMask } from './riverSystem';
import { isWorldFreezing } from './calendarSystem';
import { GpuFireRenderer, FireEmitter, FireEmitterKind } from './gpu/fireShader';
import { GpuParticleShaderRenderer, ParticleCollider } from './gpu/smokeParticleShader';
import type { PostFxFireSource } from './gpu/postFx';
import { RemotePlayerState, SpeechBubble } from './onlineSystem';
import { InteractionTarget } from './interactionSystem';
import { getCityApartments } from './propertySystem';
import { getEffectiveWeatherWeights } from './weatherTransition';
import { densifyBasePolyForSoftbody, mapPolyToDeformVerts } from './softbodyPolyMap';
import { renderSoftbodyMeshOverlay } from './softbodyOverlay';
import { getDisplaySettings } from './displaySettings';
import { isUrbanRoad } from './roadShoulders';
import {
  classifyTreeSpecies,
  computeSunShadowState,
  getCurrentSunShadowState,
  getLocalShadowOffset,
  renderUnifiedWorldShadows
} from './shadowSystem';
import { computeHumanPose } from './humanAnimationSystem';
import {
  renderDetailedPedestrians,
  renderDetailedPlayerStandingBody,
  renderDetailedPlayerHead,
} from './humanRenderer';
import { getOutsideTemperature, getSurfaceTypeAt } from './physics';
import { visualDateNow, visualPerfNow } from './replayClock';

interface CloudShadowLobe {
  relX: number;
  relY: number;
  radius: number;
  opacityMultiplier: number;
}

interface CloudShadowCluster {
  baseX: number;
  baseY: number;
  speedMult: number;
  baseScale: number;
  lobes: CloudShadowLobe[];
}

export interface AstronomicalAtmosphere {
  nightAlpha: number;          // 0.0 (day) to 0.82 (pitch night)
  goldenHourWeight: number;    // 0.0 to 1.0 (warm golden/amber daylight)
  sunsetWeight: number;        // 0.0 to 1.0 (deep crimson/terracotta/violet dusk)
  dawnWeight: number;          // 0.0 to 1.0 (soft peach/lavender morning)
  baseColorR: number;          // Red component of darkness veil
  baseColorG: number;          // Green component of darkness veil
  baseColorB: number;          // Blue component of darkness veil
  ambientColorStyle: string;   // 'rgba(R, G, B, '
}

export function calculateAstronomicalAtmosphere(
  timeHour: number,
  calendar?: { sunriseHour?: number; sunsetHour?: number; season?: string }
): AstronomicalAtmosphere {
  const season = calendar?.season;
  const fallbackSunrise =
    season === 'winter' ? 8.8 : season === 'summer' ? 3.9 : season === 'autumn' ? 6.8 : 6.0;
  const fallbackSunset =
    season === 'winter' ? 16.2 : season === 'summer' ? 21.1 : season === 'autumn' ? 18.2 : 19.0;
  const sunrise = calendar?.sunriseHour ?? fallbackSunrise;
  const sunset = calendar?.sunsetHour ?? fallbackSunset;
  const dayLen = Math.max(4.0, Math.min(20.0, sunset - sunrise));

  // Latitude 55 deg N seasonal solar depression & twilight geometry:
  // - In summer (dayLen ~ 17.2h, solar declination +23.4 deg), midnight solar altitude is only -11.6 deg
  //   (nautical twilight / northern white nights: longer twilight ~2.25h, softer midnight navy darkness ~0.875).
  // - In autumn/spring (dayLen ~ 9-13h, dark wet/dry ground without snow cover) and winter (dayLen ~ 7.1h,
  //   midnight solar altitude -58.4 deg), deep astronomical night sets in with pitch-dark midnight ~0.935-0.955.
  const summerness = Math.max(0, Math.min(1, (dayLen - 12.2) / 5.0));
  const winterness = Math.max(0, Math.min(1, (11.5 - dayLen) / 4.4));
  const isAutumnDark = season === 'autumn' || (!season && dayLen >= 9.0 && dayLen <= 12.2);

  // Peak midnight darkness (at solar midnight ~00:30) and end-of-dusk darkness:
  const maxNightAlpha = isAutumnDark
    ? 0.952 - summerness * 0.075
    : 0.942 - summerness * 0.067 - winterness * 0.008;
  const duskEdgeAlpha = maxNightAlpha - 0.028;

  // Seasonal twilight durations (sun crosses horizon at a shallow angle in summer, steeper near equinox/winter)
  const dawnPreHours = 1.55 + summerness * 0.75;
  const dawnPostHours = 0.85 + summerness * 0.30 + winterness * 0.15;
  const duskPreHours = 1.25 + summerness * 0.35 + winterness * 0.15;
  const duskPostHours = 1.45 + summerness * 0.80;

  const dawnStart = Math.max(0, sunrise - dawnPreHours);
  const dawnEnd = sunrise + dawnPostHours;
  const duskStart = sunset - duskPreHours;
  const duskEnd = Math.min(24, sunset + duskPostHours);

  let nightAlpha = 0;
  let goldenHourWeight = 0;
  let sunsetWeight = 0;
  let dawnWeight = 0;

  if (timeHour >= dawnEnd && timeHour < duskStart) {
    // Pure Daytime
    nightAlpha = 0;
  } else if (timeHour >= duskStart && timeHour < duskEnd) {
    // Sunset / Dusk progression with smooth Hermite/cosine ease:
    const t = (timeHour - duskStart) / Math.max(0.1, duskEnd - duskStart);
    const smoothT = 0.5 - 0.5 * Math.cos(Math.PI * t);
    nightAlpha = Math.pow(smoothT, 0.92) * duskEdgeAlpha;

    // Golden hour peaks around sunset start (t ~ 0.15 - 0.55)
    if (t < 0.60) {
      goldenHourWeight = Math.sin((t / 0.60) * Math.PI);
    }
    // Deep crimson/violet twilight peaks in mid-dusk (t ~ 0.20 - 0.85)
    if (t > 0.20) {
      sunsetWeight = Math.sin(((t - 0.20) / 0.80) * Math.PI);
    }
  } else if (timeHour >= duskEnd || timeHour < dawnStart) {
    // Astronomical Night (Starlight / Midnight nadir curve):
    // Deepens smoothly from duskEnd toward solar midnight (~00:30) and eases toward dawnStart
    const nightSpan = Math.max(0.5, (24.0 - duskEnd) + dawnStart);
    const nightElapsed = timeHour >= duskEnd ? (timeHour - duskEnd) : (24.0 - duskEnd + timeHour);
    const nightFrac = Math.max(0, Math.min(1, nightElapsed / nightSpan));
    const nadirArch = Math.sin(Math.PI * nightFrac);
    nightAlpha = duskEdgeAlpha + (maxNightAlpha - duskEdgeAlpha) * nadirArch;
  } else {
    // Dawn progression with smooth cosine ease:
    const t = (timeHour - dawnStart) / Math.max(0.1, dawnEnd - dawnStart);
    const smoothT = 0.5 - 0.5 * Math.cos(Math.PI * t);
    nightAlpha = Math.pow(1.0 - smoothT, 0.92) * duskEdgeAlpha;

    // Soft peach/lavender morning glow
    dawnWeight = Math.sin(t * Math.PI);
    if (t > 0.60) {
      goldenHourWeight = Math.sin(((t - 0.60) / 0.40) * Math.PI * 0.5);
    }
  }

  // Chromatic Atmospheric Scattering by Season:
  // - Summer northern nautical twilight: deep twilight navy [4, 8, 22]
  // - Autumn / Spring dark sky: pitch midnight [2, 4, 11]
  // - Winter cold night sky: crisp frost-navy [3, 6, 15]
  const nightR = Math.round(2 + summerness * 2 + winterness * 1);
  const nightG = Math.round(4 + summerness * 4 + winterness * 2);
  const nightB = Math.round(11 + summerness * 11 + winterness * 4);

  let r = nightR;
  let g = nightG;
  let b = nightB;

  if (sunsetWeight > 0.05) {
    r = Math.round(nightR + sunsetWeight * 26);
    g = Math.round(nightG + sunsetWeight * 5);
    b = Math.round(nightB + sunsetWeight * 16);
  } else if (dawnWeight > 0.05) {
    r = Math.round(nightR + dawnWeight * 16);
    g = Math.round(nightG + dawnWeight * 8);
    b = Math.round(nightB + dawnWeight * 14);
  }

  return {
    nightAlpha,
    goldenHourWeight,
    sunsetWeight,
    dawnWeight,
    baseColorR: r,
    baseColorG: g,
    baseColorB: b,
    ambientColorStyle: `rgba(${r}, ${g}, ${b}, `
  };
}

const darkenColorCache = new Map<string, string>();

export function darkenHexColor(hex: string, factor: number): string {
  if (!hex || typeof hex !== 'string' || !hex.startsWith('#')) return hex;
  const quantFactor = Math.max(0, Math.min(200, Math.round(factor * 100)));
  const key = hex + '_' + quantFactor;
  const cached = darkenColorCache.get(key);
  if (cached !== undefined) return cached;

  let clean = hex.slice(1);
  if (clean.length === 3) {
    clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
  }
  if (clean.length !== 6) return hex;
  const num = parseInt(clean, 16);
  if (isNaN(num)) return hex;
  const f = quantFactor * 0.01;
  const r = Math.max(0, Math.min(255, Math.round(((num >> 16) & 0xff) * f)));
  const g = Math.max(0, Math.min(255, Math.round(((num >> 8) & 0xff) * f)));
  const b = Math.max(0, Math.min(255, Math.round((num & 0xff) * f)));
  const result = `rgb(${r}, ${g}, ${b})`;

  if (darkenColorCache.size < 4096) {
    darkenColorCache.set(key, result);
  }
  return result;
}

let scratchCurveLeftX = new Float64Array(512);
let scratchCurveLeftY = new Float64Array(512);
let scratchCurveRightX = new Float64Array(512);
let scratchCurveRightY = new Float64Array(512);

function ensureCurveScratchCapacity(n: number) {
  if (scratchCurveLeftX.length < n) {
    const sz = Math.max(n * 2, 512);
    scratchCurveLeftX = new Float64Array(sz);
    scratchCurveLeftY = new Float64Array(sz);
    scratchCurveRightX = new Float64Array(sz);
    scratchCurveRightY = new Float64Array(sz);
  }
}

const hashStringCache = new Map<string, number>();
const hashString = (str: string): number => {
  const cached = hashStringCache.get(str);
  if (cached !== undefined) return cached;
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  const res = (Math.abs(hash) % 1000) / 1000;
  if (hashStringCache.size < 8192) {
    hashStringCache.set(str, res);
  }
  return res;
};

// --- SAFE CANVAS PRIMITIVES TO PREVENT IndexSizeError DOMExceptions ---
function safeRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number = 0
) {
  if (!isFinite(x) || !isFinite(y) || !isFinite(w) || !isFinite(h) || w <= 0 || h <= 0) return;
  const r = Math.min(Math.max(0, isFinite(radius) ? radius : 0), w / 2, h / 2);
  if (typeof ctx.roundRect === 'function') {
    try {
      ctx.roundRect(x, y, w, h, r);
      return;
    } catch {
      // Fall through to path fallback if roundRect throws IndexSizeError
    }
  }
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.arcTo(x + w, y, x + w, y + r, r);
  ctx.lineTo(x + w, y + h - r);
  ctx.arcTo(x + w, y + h, x + w - r, y + h, r);
  ctx.lineTo(x + r, y + h);
  ctx.arcTo(x, y + h, x, y + h - r, r);
  ctx.lineTo(x, y + r);
  ctx.arcTo(x, y, x + r, y, r);
}

function safeEllipse(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radiusX: number,
  radiusY: number,
  rotation: number,
  startAngle: number,
  endAngle: number,
  counterclockwise?: boolean
) {
  if (!isFinite(x) || !isFinite(y)) return;
  const rx = Math.max(0.001, isFinite(radiusX) ? Math.abs(radiusX) : 0.001);
  const ry = Math.max(0.001, isFinite(radiusY) ? Math.abs(radiusY) : 0.001);
  const rot = isFinite(rotation) ? rotation : 0;
  try {
    ctx.ellipse(x, y, rx, ry, rot, startAngle, endAngle, counterclockwise);
  } catch {
    // Ignore invalid parameters safely
  }
}

function safeArc(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  radius: number,
  startAngle: number,
  endAngle: number,
  counterclockwise?: boolean
) {
  if (!isFinite(x) || !isFinite(y)) return;
  const r = Math.max(0, isFinite(radius) ? radius : 0);
  try {
    ctx.arc(x, y, r, startAngle, endAngle, counterclockwise);
  } catch {
    // Ignore invalid parameters safely
  }
}

function safeRadialGradient(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  r0: number,
  x1: number,
  y1: number,
  r1: number
): CanvasGradient {
  const safeX0 = isFinite(x0) ? x0 : 0;
  const safeY0 = isFinite(y0) ? y0 : 0;
  const safeX1 = isFinite(x1) ? x1 : 0;
  const safeY1 = isFinite(y1) ? y1 : 0;
  const safeR0 = Math.max(0, isFinite(r0) ? r0 : 0);
  const safeR1 = Math.max(0, isFinite(r1) ? r1 : 0);
  try {
    return ctx.createRadialGradient(safeX0, safeY0, safeR0, safeX1, safeY1, safeR1);
  } catch {
    // Return dummy transparent gradient on failure
    const dummy = ctx.createLinearGradient(0, 0, 1, 1);
    dummy.addColorStop(0, 'rgba(0,0,0,0)');
    return dummy;
  }
}

const WORLD_AREA_STYLES: Record<MapPolygonArea['kind'], { fill: string; stroke?: string; lineWidth?: number }> = {
  water: { fill: '#1f4e70' },
  forest: { fill: 'rgba(34, 62, 30, 0.55)' },
  park: { fill: 'rgba(54, 92, 42, 0.48)' },
  grass: { fill: 'rgba(66, 102, 48, 0.34)' },
  sand: { fill: 'rgba(194, 172, 122, 0.72)', stroke: 'rgba(161, 138, 92, 0.45)', lineWidth: 1.5 },
  plaza: { fill: '#78716c', stroke: '#a8a29e', lineWidth: 2 },
  industrial: { fill: 'rgba(84, 80, 74, 0.34)' },
  retail: { fill: 'rgba(96, 86, 82, 0.26)' },
  residential: { fill: 'rgba(72, 78, 66, 0.16)' },
  construction: { fill: 'rgba(128, 102, 72, 0.44)', stroke: 'rgba(217, 119, 6, 0.45)', lineWidth: 1.5 },
  pitch: { fill: '#2f6f3e', stroke: 'rgba(241, 245, 249, 0.55)', lineWidth: 1.8 },
  cemetery: { fill: 'rgba(56, 76, 52, 0.46)' },
  substation: { fill: 'rgba(71, 85, 105, 0.72)', stroke: 'rgba(234, 179, 8, 0.55)', lineWidth: 1.8 },
  solar_farm: { fill: 'rgba(42, 48, 56, 0.76)', stroke: 'rgba(59, 130, 246, 0.4)', lineWidth: 1.5 },
  water_works: { fill: 'rgba(56, 84, 96, 0.70)', stroke: 'rgba(14, 165, 233, 0.55)', lineWidth: 1.8 },
  swimming_pool: { fill: '#2b7fa4', stroke: 'rgba(125, 211, 252, 0.62)', lineWidth: 1.6 },
  garden: { fill: 'rgba(48, 98, 46, 0.48)' },
  playground: { fill: 'rgba(154, 116, 62, 0.5)', stroke: 'rgba(206, 164, 96, 0.4)', lineWidth: 1.2 },
  meadow: { fill: 'rgba(94, 124, 58, 0.32)' },
  farmland: { fill: 'rgba(126, 114, 70, 0.32)' },
  orchard: { fill: 'rgba(62, 100, 50, 0.42)' },
  allotment: { fill: 'rgba(86, 112, 58, 0.38)' },
  scrub: { fill: 'rgba(82, 108, 60, 0.36)' },
  heath: { fill: 'rgba(122, 106, 68, 0.32)' },
  wetland: { fill: 'rgba(48, 88, 82, 0.42)' },
  beach: { fill: 'rgba(206, 184, 128, 0.68)' },
  dune: { fill: 'rgba(194, 170, 118, 0.6)' },
  rock: { fill: 'rgba(126, 124, 118, 0.46)' },
  quarry: { fill: 'rgba(136, 122, 106, 0.5)' },
  landfill: { fill: 'rgba(102, 98, 88, 0.48)' },
  railway: { fill: 'rgba(76, 74, 70, 0.44)' },
  military: { fill: 'rgba(114, 78, 78, 0.38)', stroke: 'rgba(160, 110, 110, 0.3)', lineWidth: 1.4 },
  religious: { fill: 'rgba(116, 100, 68, 0.32)' },
  education: { fill: 'rgba(118, 104, 68, 0.3)' },
  hospital_grounds: { fill: 'rgba(116, 82, 82, 0.28)' },
  sports: { fill: 'rgba(48, 104, 86, 0.48)' },
  commercial: { fill: 'rgba(100, 90, 94, 0.32)' },
  farmyard: { fill: 'rgba(118, 102, 74, 0.4)' },
  brownfield: { fill: 'rgba(120, 100, 80, 0.4)' },
  greenfield: { fill: 'rgba(86, 118, 68, 0.28)' },
  village_green: { fill: 'rgba(64, 112, 56, 0.42)' },
  recreation: { fill: 'rgba(62, 108, 56, 0.4)' },
  dog_park: { fill: 'rgba(112, 124, 68, 0.44)' },
  nature_reserve: { fill: 'rgba(42, 90, 58, 0.44)' },
  aerodrome: { fill: 'rgba(92, 94, 102, 0.46)', stroke: 'rgba(180, 184, 196, 0.28)', lineWidth: 1.4 },
  marina: { fill: 'rgba(38, 82, 98, 0.54)', stroke: 'rgba(96, 176, 204, 0.4)', lineWidth: 1.4 },
};

export class GameRenderer {
  private ctx: CanvasRenderingContext2D;
  private width: number = window.innerWidth;
  private height: number = window.innerHeight;
  private cloudShadows: CloudShadowCluster[] = [];

  // Offscreen buffers for the Lightmap & Colored Illumination (prevents punching holes without color)
  private lightmapCanvas: HTMLCanvasElement;
  private lightEnvCanvas: HTMLCanvasElement;
  private lightEnvBlurCanvas: HTMLCanvasElement;
  private lightColorCanvas: HTMLCanvasElement;
  private lightTintCanvas: HTMLCanvasElement;
  private shadowCanvas: HTMLCanvasElement;
  private materialCanvas: HTMLCanvasElement;
  private lightmapUsedThisFrame = false;
  private lightColorUsedThisFrame = false;
  private materialUsedThisFrame = false;
  private backingScale: number = 1;
  private lastShakeX: number = 0;
  private lastShakeY: number = 0;
  private lastTreeWindNowSec: number = 0;
  private fireRenderer: GpuFireRenderer = new GpuFireRenderer();
  private fireEmittersScratch: FireEmitter[] = [];
  private activePostFxFires: PostFxFireSource[] = [];
  private particleShaderRenderer: GpuParticleShaderRenderer = new GpuParticleShaderRenderer();
  private activeParticleColliders: ParticleCollider[] = [];
  private particleShaderScratch: Particle[] = [];
  private currentParticleCamera: { x: number; y: number; zoom: number; angle: number } = { x: 0, y: 0, zoom: 1, angle: 0 };
  private renderCameraX: number = 0;
  /** Tall lamps / CCTV masts hidden behind a taller extruded building this frame (drawn before the buildings). */
  private readonly lampsUnderBuildings = new Set<StreetProp>();
  /** Buildings whose leaning wall/roof currently covers the player or their vehicle: fade to see-through. */
  private readonly buildingsToReveal = new Set<string>();
  private readonly buildingFadeAlpha = new Map<string, number>();
  private buildingFadeLayer: HTMLCanvasElement | null = null;
  private lastDrivenVehicleId: string | null = null;
  private renderCameraY: number = 0;
  private renderCameraAngle: number = -Math.PI / 2;
  private currentWorldWind: { vx: number; vy: number } = { vx: 14, vy: 4 };
  private currentNightAlpha: number = 0;

  private cappedParticlesScratch: Particle[] = [];
  private brokenPropsScratch: StreetProp[] = [];
  private intactPropsScratch: StreetProp[] = [];
  private groundBirdsScratch: Bird[] = [];
  private flyingBirdsScratch: Bird[] = [];
  private intersectionSignCache = new WeakMap<object, { hName: string; vName: string }>();
  private streetSignCache = new WeakMap<object, StreetSign[]>();
  private treeCanvasPool: HTMLCanvasElement[] = [];
  private matPuddleGrad: CanvasGradient | null = null;
  private matStainGradCache = new Map<string, CanvasGradient>();
  private radialCutoutSprites = new Map<string, HTMLCanvasElement>();
  private radialColorSprites = new Map<string, HTMLCanvasElement>();
  private chunksRebuiltThisFrame: number = 0;
  private chunkSeasonKeys = new Map<string, string>();
  private chunkScales = new Map<string, number>();
  private chunkPixelCount: number = 0;
  private currentEffectiveZoom: number = 1;
  private treeSpritesUpgradedThisFrame: number = 0;

  private getLightmapScale(): number {
    return Math.max(0.5, Math.min(1.0, performanceConfig.shadowResolutionScale ?? 0.75));
  }

  private getMaterialBufferScale(): number {
    return this.backingScale > 0 ? this.backingScale : 1;
  }

  private getTargetSpriteScale(effectiveZoom: number): number {
    if (performanceConfig.lowQualityRendering) return 1;
    const z = Math.max(0.5, effectiveZoom);
    if (isMobileOrLowEndDevice()) {
      if (z <= 1.1) return 1;
      if (z <= 1.6) return 1.5;
      return 2;
    }
    if (z <= 1.1) return 1;
    if (z <= 1.6) return 1.5;
    if (z <= 2.25) return 2;
    return 3;
  }

  /** Pre-baked 64x64 black-alpha radial sprite for zero-allocation lightmap darkness cutouts. */
  private getRadialCutoutSprite(profile: 'std' | 'lamp' | 'fire' | 'soft' | 'tight'): HTMLCanvasElement {
    let spr = this.radialCutoutSprites.get(profile);
    if (!spr) {
      spr = document.createElement('canvas');
      spr.width = 64;
      spr.height = 64;
      const sctx = spr.getContext('2d')!;
      const g = sctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      if (profile === 'lamp') {
        g.addColorStop(0.00, 'rgba(0,0,0,1)');
        g.addColorStop(0.24, 'rgba(0,0,0,0.74)');
        g.addColorStop(0.52, 'rgba(0,0,0,0.40)');
        g.addColorStop(0.80, 'rgba(0,0,0,0.12)');
        g.addColorStop(1.00, 'rgba(0,0,0,0)');
      } else if (profile === 'fire') {
        g.addColorStop(0.00, 'rgba(0,0,0,1)');
        g.addColorStop(0.34, 'rgba(0,0,0,0.82)');
        g.addColorStop(0.70, 'rgba(0,0,0,0.34)');
        g.addColorStop(1.00, 'rgba(0,0,0,0)');
      } else if (profile === 'tight') {
        g.addColorStop(0.00, 'rgba(0,0,0,1)');
        g.addColorStop(1.00, 'rgba(0,0,0,0)');
      } else if (profile === 'soft') {
        g.addColorStop(0.00, 'rgba(0,0,0,1)');
        g.addColorStop(0.50, 'rgba(0,0,0,0.42)');
        g.addColorStop(1.00, 'rgba(0,0,0,0)');
      } else {
        g.addColorStop(0.00, 'rgba(0,0,0,1)');
        g.addColorStop(0.40, 'rgba(0,0,0,0.50)');
        g.addColorStop(0.80, 'rgba(0,0,0,0.12)');
        g.addColorStop(1.00, 'rgba(0,0,0,0)');
      }
      sctx.fillStyle = g;
      sctx.fillRect(0, 0, 64, 64);
      this.radialCutoutSprites.set(profile, spr);
    }
    return spr;
  }

  /** Pre-baked 64x64 colored radial sprite for colored lightmap accumulation & Pass 2 additive glows. */
  private getRadialColorSprite(
    profile: 'std' | 'lamp' | 'fire' | 'soft' | 'tight',
    rgb: readonly [number, number, number],
    outerRgb?: readonly [number, number, number]
  ): HTMLCanvasElement {
    const r0 = rgb[0] | 0, g0 = rgb[1] | 0, b0 = rgb[2] | 0;
    const or = outerRgb ? (outerRgb[0] | 0) : r0;
    const og = outerRgb ? (outerRgb[1] | 0) : g0;
    const ob = outerRgb ? (outerRgb[2] | 0) : b0;
    const key = `${profile}_${r0}_${g0}_${b0}_${or}_${og}_${ob}`;
    let spr = this.radialColorSprites.get(key);
    if (!spr) {
      if (this.radialColorSprites.size > 160) this.radialColorSprites.clear();
      spr = document.createElement('canvas');
      spr.width = 64;
      spr.height = 64;
      const sctx = spr.getContext('2d')!;
      const g = sctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      if (profile === 'lamp') {
        g.addColorStop(0.00, `rgba(${r0},${g0},${b0},1)`);
        g.addColorStop(0.28, `rgba(${r0},${g0},${b0},0.66)`);
        g.addColorStop(0.58, `rgba(${or},${og},${ob},0.28)`);
        g.addColorStop(0.85, `rgba(${or},${og},${ob},0.07)`);
        g.addColorStop(1.00, `rgba(${or},${og},${ob},0)`);
      } else if (profile === 'fire') {
        g.addColorStop(0.00, 'rgba(255,212,112,1)');
        g.addColorStop(0.32, 'rgba(255,134,34,0.66)');
        g.addColorStop(0.70, 'rgba(220,58,12,0.24)');
        g.addColorStop(1.00, 'rgba(180,32,6,0)');
      } else if (profile === 'tight') {
        g.addColorStop(0.00, `rgba(${r0},${g0},${b0},1)`);
        g.addColorStop(1.00, `rgba(${or},${og},${ob},0)`);
      } else if (profile === 'soft') {
        g.addColorStop(0.00, `rgba(${r0},${g0},${b0},1)`);
        g.addColorStop(0.50, `rgba(${or},${og},${ob},0.36)`);
        g.addColorStop(1.00, `rgba(${or},${og},${ob},0)`);
      } else {
        g.addColorStop(0.00, `rgba(${r0},${g0},${b0},1)`);
        g.addColorStop(0.40, `rgba(${or},${og},${ob},0.50)`);
        g.addColorStop(0.80, `rgba(${or},${og},${ob},0.14)`);
        g.addColorStop(1.00, `rgba(${or},${og},${ob},0)`);
      }
      sctx.fillStyle = g;
      sctx.fillRect(0, 0, 64, 64);
      this.radialColorSprites.set(key, spr);
    }
    return spr;
  }

  private drawRadialCutout(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    alpha: number,
    profile: 'std' | 'lamp' | 'fire' | 'soft' | 'tight' = 'std'
  ) {
    if (radius <= 0.1 || alpha <= 0.004) return;
    const prevA = ctx.globalAlpha;
    ctx.globalAlpha = prevA * Math.min(1, alpha);
    ctx.drawImage(this.getRadialCutoutSprite(profile), x - radius, y - radius, radius * 2, radius * 2);
    ctx.globalAlpha = prevA;
  }

  private drawRadialColorGlow(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    radius: number,
    rgb: readonly [number, number, number],
    alpha: number,
    profile: 'std' | 'lamp' | 'fire' | 'soft' | 'tight' = 'std',
    outerRgb?: readonly [number, number, number]
  ) {
    if (radius <= 0.1 || alpha <= 0.004) return;
    const prevA = ctx.globalAlpha;
    ctx.globalAlpha = prevA * Math.min(1, alpha);
    ctx.drawImage(this.getRadialColorSprite(profile, rgb, outerRgb), x - radius, y - radius, radius * 2, radius * 2);
    ctx.globalAlpha = prevA;
  }

  /**
   * Draws an oriented elliptical radial gradient whose alpha reaches exact 0.0 at the unit-circle rim,
   * eliminating the hard capsule boundary caused by clipping a circular gradient inside ctx.ellipse.
   */
  /** Runs lamp drawing dimmed to the current optical output of its circuit. */
  private withLampLevel(level: number, contexts: CanvasRenderingContext2D[], draw: () => void): void {
    if (level <= 0.01) return;
    const previous = contexts.map(c => c.globalAlpha);
    contexts.forEach(c => { c.globalAlpha *= level; });
    draw();
    contexts.forEach((c, i) => { c.globalAlpha = previous[i]; });
  }

  private drawEllipticalRadialGlow(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    angle: number,
    rx: number,
    ry: number,
    coreRgb: readonly [number, number, number],
    outerRgb: readonly [number, number, number],
    peakAlpha: number,
    midAlpha: number = peakAlpha * 0.34,
    midStop: number = 0.40
  ) {
    if (rx <= 0.5 || ry <= 0.5 || peakAlpha <= 0.002) return;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.scale(rx, ry);
    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    grad.addColorStop(0.0, `rgba(${coreRgb[0]}, ${coreRgb[1]}, ${coreRgb[2]}, ${peakAlpha.toFixed(3)})`);
    grad.addColorStop(midStop, `rgba(${outerRgb[0]}, ${outerRgb[1]}, ${outerRgb[2]}, ${midAlpha.toFixed(3)})`);
    grad.addColorStop(0.78, `rgba(${outerRgb[0]}, ${outerRgb[1]}, ${outerRgb[2]}, ${(peakAlpha * 0.06).toFixed(3)})`);
    grad.addColorStop(1.0, `rgba(${outerRgb[0]}, ${outerRgb[1]}, ${outerRgb[2]}, 0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, 1, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private traceVehicleMaterialHull(ctx: CanvasRenderingContext2D, car: Vehicle): void {
    const halfL = car.length / 2;
    const halfW = car.width / 2;
    const dmg = car.damage;
    const hasSoftbody = !!(dmg?.deformedVertices && dmg.deformedVertices.length >= 16);
    const fc = hasSoftbody ? 0 : Math.min(halfL * 0.68, dmg?.frontCrumple || 0);
    const rc = hasSoftbody ? 0 : Math.min(halfL * 0.55, dmg?.rearCrumple || 0);
    const ld = hasSoftbody ? 0 : Math.min(halfW * 0.65, dmg?.leftDent || 0);
    const rd = hasSoftbody ? 0 : Math.min(halfW * 0.65, dmg?.rightDent || 0);
    const fld = hasSoftbody ? 0 : Math.min(halfL * 0.50, dmg?.frontLeftDent || 0);
    const frd = hasSoftbody ? 0 : Math.min(halfL * 0.50, dmg?.frontRightDent || 0);
    const rld = hasSoftbody ? 0 : Math.min(halfL * 0.45, dmg?.rearLeftDent || 0);
    const rrd = hasSoftbody ? 0 : Math.min(halfL * 0.45, dmg?.rearRightDent || 0);

    const rawBasePoly = getVehicleBasePolygon(car, halfL, halfW, fc, rc, ld, rd, fld, frd, rld, rrd);
    const perimCount = dmg?.nodeBeam?.perimeterCount ?? 0;
    const basePoly = hasSoftbody
      ? densifyBasePolyForSoftbody(rawBasePoly, dmg!.deformedVertices!, perimCount)
      : rawBasePoly;
    const polyDvs = hasSoftbody
      ? mapPolyToDeformVerts(basePoly, dmg!.deformedVertices!, perimCount)
      : undefined;

    ctx.beginPath();
    for (let i = 0; i < basePoly.length; i++) {
      const bv = basePoly[i];
      let px = bv.x;
      let py = bv.y;
      const dv = polyDvs?.[i];
      if (dv) {
        if (Number.isFinite(dv.offsetX)) px += dv.offsetX;
        if (Number.isFinite(dv.offsetY)) py += dv.offsetY;
        if (Number.isFinite(dv.elasticX)) px += Math.max(-10, Math.min(10, dv.elasticX));
        if (Number.isFinite(dv.elasticY)) py += Math.max(-10, Math.min(10, dv.elasticY));
      }
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  /** Canvas particles to draw this frame: keeps only the newest `renderParticleLimit` with zero heap allocation. */
  private capParticles(particles: GameWorld['particles']): GameWorld['particles'] {
    const lim = performanceConfig.renderParticleLimit;
    const density = getDisplaySettings().smokeDensity / 100;
    if (particles.length <= lim && density >= 1) {
      return particles;
    }
    const out = this.cappedParticlesScratch;
    out.length = 0;
    const startIdx = particles.length > lim ? particles.length - lim : 0;
    // Лежащие осколки дёшевы и должны оставаться на асфальте, даже когда кадр забит дымом
    for (let i = 0; i < startIdx; i++) {
      if (isRestingDebris(particles[i])) out.push(particles[i]);
    }
    for (let i = startIdx; i < particles.length; i++) {
      const p = particles[i];
      if (density < 1 && (p.type === 'engine_smoke' || p.type === 'tire_smoke')) {
        const anyP = p as any;
        if (anyP._smokeSeed === undefined) anyP._smokeSeed = Math.random();
        if (anyP._smokeSeed >= density) continue;
      }
      out.push(p);
    }
    return out;
  }
  private lightmapCtx: CanvasRenderingContext2D;
  private lightEnvCtx: CanvasRenderingContext2D;
  private lightEnvBlurCtx: CanvasRenderingContext2D;
  private lightColorCtx: CanvasRenderingContext2D;
  private lightTintCtx: CanvasRenderingContext2D;
  private shadowCtx: CanvasRenderingContext2D;
  private materialCtx: CanvasRenderingContext2D;

  // Offscreen Chunk Cache for static world geometry (Ground, Sidewalks, Roads, Parkings)
  private chunkCache = new Map<string, HTMLCanvasElement>();
  private materialChunkCache = new Map<string, HTMLCanvasElement>();
  private lastChunkSeasonKey: string = '';
  private lastChunkWorldRef: GameWorld | null = null;
  private lastMaterialWorldRef: GameWorld | null = null;
  private chunkSize: number = 1000;

  // Cached High-Fidelity Procedural Surface Patterns for Roads & Shoulders
  private static asphaltPattern: CanvasPattern | null = null;
  private static countryAsphaltPattern: CanvasPattern | null = null;
  private static asphaltMacroPattern: CanvasPattern | null = null;
  private static gravelPattern: CanvasPattern | null = null;
  private static dirtPattern: CanvasPattern | null = null;
  private static wetDirtPattern: CanvasPattern | null = null;
  private static shoulderPattern: CanvasPattern | null = null;

  private static roadNoisePRNG(x: number, y: number, seed: number = 0): number {
    let h = (Math.imul(x ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(y ^ 0xc2b2ae35, 0x165667b1) ^ seed) | 0;
    h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
    h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }

  private static periodicValueNoise(x: number, y: number, size: number, period: number, seed: number): number {
    const fx = (x / size) * period;
    const fy = (y / size) * period;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const ix0 = ((x0 % period) + period) % period;
    const iy0 = ((y0 % period) + period) % period;
    const ix1 = (ix0 + 1) % period;
    const iy1 = (iy0 + 1) % period;
    const n00 = GameRenderer.roadNoisePRNG(ix0, iy0, seed);
    const n10 = GameRenderer.roadNoisePRNG(ix1, iy0, seed);
    const n01 = GameRenderer.roadNoisePRNG(ix0, iy1, seed);
    const n11 = GameRenderer.roadNoisePRNG(ix1, iy1, seed);
    const nx0 = n00 + (n10 - n00) * sx;
    const nx1 = n01 + (n11 - n01) * sx;
    return nx0 + (nx1 - nx0) * sy;
  }

  private static buildAsphaltTile(
    size: number,
    baseR: number,
    baseG: number,
    baseB: number,
    seedBase: number,
    roughness: number,
    dustBias: number
  ): HTMLCanvasElement | null {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const pctx = c.getContext('2d');
    if (!pctx) return null;

    const imgData = pctx.createImageData(size, size);
    const d = imgData.data;

    // Heightfield buffer for gentle NW directional micro-lighting (no harsh pixel-step bevels)
    const hBuf = new Float32Array(size * size);
    for (let y = 0; y < size; y++) {
      const row = y * size;
      for (let x = 0; x < size; x++) {
        // Multi-octave tileable fBM: broad oxidation clouds -> compaction waves -> fine aggregate
        const oMacro = GameRenderer.periodicValueNoise(x, y, size, 4, seedBase + 11);
        const oMed1 = GameRenderer.periodicValueNoise(x, y, size, 10, seedBase + 29);
        const oMed2 = GameRenderer.periodicValueNoise(x, y, size, 24, seedBase + 47);
        const oFine = GameRenderer.periodicValueNoise(x, y, size, 64, seedBase + 71);
        const oMicro = GameRenderer.periodicValueNoise(x, y, size, 128, seedBase + 97);
        const grit = GameRenderer.roadNoisePRNG(x, y, seedBase + 131);
        hBuf[row + x] =
          oMacro * 0.24 +
          oMed1 * 0.20 +
          oMed2 * 0.16 +
          oFine * 0.16 +
          oMicro * 0.12 +
          grit * 0.12;
      }
    }

    const mask = size - 1;
    const contrast = 24 * roughness;
    for (let y = 0; y < size; y++) {
      const row = y * size;
      const yPrev = ((y - 1) & mask) * size;
      const yNext = ((y + 1) & mask) * size;
      for (let x = 0; x < size; x++) {
        const xPrev = (x - 1) & mask;
        const xNext = (x + 1) & mask;
        const h = hBuf[row + x];
        // Subtle mineral tint variation so asphalt is not a uniform monochromatic grey
        const warmNoise = GameRenderer.periodicValueNoise(x, y, size, 6, seedBase + 211) - 0.5;
        const fineGrit = GameRenderer.roadNoisePRNG(x, y, seedBase + 257) - 0.5;
        // Gentle NW sun micro-slope shading
        const slope = (hBuf[yPrev + xPrev] - hBuf[yNext + xNext]) * (7.5 * roughness);
        const tone = (h - 0.5) * contrast + slope + fineGrit * (5.5 * roughness);
        const dust = Math.max(0, warmNoise + dustBias) * 7.5;

        const idx = (row + x) * 4;
        d[idx] = Math.max(0, Math.min(255, Math.round(baseR + tone + dust * 1.1)));
        d[idx + 1] = Math.max(0, Math.min(255, Math.round(baseG + tone + dust * 0.9)));
        d[idx + 2] = Math.max(0, Math.min(255, Math.round(baseB + tone + dust * 0.45)));
        d[idx + 3] = 255;
      }
    }
    pctx.putImageData(imgData, 0, 0);

    // Fine angular crushed mineral chips (basalt, granite, faint quartz & warm grit) — NO circles, NO baked cracks
    const chipCount = Math.round(2400 * roughness);
    for (let i = 0; i < chipCount; i++) {
      const px = GameRenderer.roadNoisePRNG(i, 11, seedBase + 307) * size;
      const py = GameRenderer.roadNoisePRNG(i, 22, seedBase + 409) * size;
      const prand = GameRenderer.roadNoisePRNG(i, 33, seedBase + 521);
      const cw = 0.75 + GameRenderer.roadNoisePRNG(i, 44, seedBase + 613) * (1.25 * roughness);
      const ch = 0.65 + GameRenderer.roadNoisePRNG(i, 55, seedBase + 727) * (1.05 * roughness);
      const rot = GameRenderer.roadNoisePRNG(i, 66, seedBase + 839) * Math.PI;

      if (prand < 0.14) {
        pctx.fillStyle = 'rgba(196, 194, 188, 0.12)'; // Matte quartz/feldspar fleck
      } else if (prand < 0.34) {
        pctx.fillStyle = 'rgba(130, 126, 120, 0.18)'; // Warm dusty granite chip
      } else if (prand < 0.66) {
        pctx.fillStyle = 'rgba(26, 27, 30, 0.24)'; // Dark bitumen pocket
      } else {
        pctx.fillStyle = 'rgba(84, 86, 90, 0.20)'; // Mid-grey basalt aggregate
      }

      pctx.save();
      pctx.translate(px, py);
      pctx.rotate(rot);
      pctx.fillRect(-cw * 0.5, -ch * 0.5, cw, ch);
      pctx.restore();
    }

    return c;
  }

  public static getAsphaltPattern(ctx: CanvasRenderingContext2D): CanvasPattern | string {
    if (this.asphaltPattern) return this.asphaltPattern;
    if (typeof document === 'undefined') return '#36373a';
    const c = GameRenderer.buildAsphaltTile(512, 54, 55, 57, 1000, 1.0, 0.04);
    if (!c) return '#36373a';
    this.asphaltPattern = ctx.createPattern(c, 'repeat') || null;
    return this.asphaltPattern || '#36373a';
  }

  public static getCountryAsphaltPattern(ctx: CanvasRenderingContext2D): CanvasPattern | string {
    if (this.countryAsphaltPattern) return this.countryAsphaltPattern;
    if (typeof document === 'undefined') return '#424140';
    const c = GameRenderer.buildAsphaltTile(512, 66, 65, 64, 2400, 1.18, 0.22);
    if (!c) return '#424140';
    this.countryAsphaltPattern = ctx.createPattern(c, 'repeat') || null;
    return this.countryAsphaltPattern || '#424140';
  }

  /**
   * Non-harmonic 389x389 seamless macro weathering overlay (sun bleaching, faint oil clouds & road dust).
   * Combined with the 512x512 base pattern, lcm(512, 389) ~= 199k px removes visible tiling.
   */
  public static getAsphaltMacroPattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
    if (this.asphaltMacroPattern) return this.asphaltMacroPattern;
    if (typeof document === 'undefined') return null;
    const size = 389;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const pctx = c.getContext('2d');
    if (!pctx) return null;

    const imgData = pctx.createImageData(size, size);
    const d = imgData.data;
    for (let y = 0; y < size; y++) {
      const row = y * size;
      for (let x = 0; x < size; x++) {
        const nA = GameRenderer.periodicValueNoise(x, y, size, 3, 5101);
        const nB = GameRenderer.periodicValueNoise(x, y, size, 7, 5209);
        const nC = GameRenderer.periodicValueNoise(x, y, size, 13, 5303);
        const v = nA * 0.52 + nB * 0.31 + nC * 0.17;
        const dev = v - 0.5;
        const idx = (row + x) * 4;
        if (dev >= 0) {
          // Faint sun-bleached warm dusty patch
          d[idx] = 152;
          d[idx + 1] = 148;
          d[idx + 2] = 140;
          d[idx + 3] = Math.round(Math.min(40, dev * 76));
        } else {
          // Faint aged bitumen / rubber-oil darkened cloud
          d[idx] = 18;
          d[idx + 1] = 19;
          d[idx + 2] = 22;
          d[idx + 3] = Math.round(Math.min(46, -dev * 88));
        }
      }
    }
    pctx.putImageData(imgData, 0, 0);

    this.asphaltMacroPattern = ctx.createPattern(c, 'repeat') || null;
    return this.asphaltMacroPattern;
  }

  public static getGravelPattern(ctx: CanvasRenderingContext2D): CanvasPattern | string {
    if (this.gravelPattern) return this.gravelPattern;
    if (typeof document === 'undefined') return '#5d5e62';
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const pctx = c.getContext('2d');
    if (!pctx) return '#5d5e62';

    const imgData = pctx.createImageData(size, size);
    const d = imgData.data;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const n1 = GameRenderer.roadNoisePRNG(x, y, 1101);
        const n2 = GameRenderer.roadNoisePRNG(x >> 1, y >> 1, 1202);
        const nNext = GameRenderer.roadNoisePRNG((x + 1) & 255, (y + 1) & 255, 1101);
        const bevel = (n1 - nNext) * 18;
        const delta = Math.round(((n1 * 0.65 + n2 * 0.35) - 0.5) * 26 + bevel);

        const idx = (y * size + x) * 4;
        d[idx] = Math.max(0, Math.min(255, 91 + delta));
        d[idx + 1] = Math.max(0, Math.min(255, 93 + delta));
        d[idx + 2] = Math.max(0, Math.min(255, 97 + delta));
        d[idx + 3] = 255;
      }
    }
    pctx.putImageData(imgData, 0, 0);

    // Scattered natural 3D gravel stones with SE crevice shadow & NW sunlit facet
    for (let i = 0; i < 280; i++) {
      const px = GameRenderer.roadNoisePRNG(i, 77, 1303) * (size - 6) + 3;
      const py = GameRenderer.roadNoisePRNG(i, 88, 1404) * (size - 6) + 3;
      const prand = GameRenderer.roadNoisePRNG(i, 99, 1505);
      const pradius = 1.1 + prand * 1.9;

      pctx.fillStyle = 'rgba(22, 24, 28, 0.52)';
      pctx.beginPath();
      safeArc(pctx, px + 0.6, py + 0.6, pradius, 0, Math.PI * 2);
      pctx.fill();

      if (prand < 0.45) {
        pctx.fillStyle = '#7e8188'; // Light limestone
      } else if (prand < 0.8) {
        pctx.fillStyle = '#484a4f'; // Dark granite
      } else {
        pctx.fillStyle = '#adb0b8'; // White quartz pebble
      }
      pctx.beginPath();
      safeArc(pctx, px, py, pradius, 0, Math.PI * 2);
      pctx.fill();
    }

    this.gravelPattern = ctx.createPattern(c, 'repeat') || null;
    return this.gravelPattern || '#5d5e62';
  }

  public static getDirtPattern(ctx: CanvasRenderingContext2D): CanvasPattern | string {
    if (this.dirtPattern) return this.dirtPattern;
    if (typeof document === 'undefined') return '#4b3626';
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const pctx = c.getContext('2d');
    if (!pctx) return '#4b3626';

    const imgData = pctx.createImageData(size, size);
    const d = imgData.data;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const n1 = GameRenderer.roadNoisePRNG(x, y, 1601);
        const n2 = GameRenderer.roadNoisePRNG(x >> 1, y >> 1, 1702);
        const n3 = GameRenderer.roadNoisePRNG(x >> 2, y >> 2, 1777);
        const n4 = GameRenderer.roadNoisePRNG((x + 1) >> 1, (y + 1) >> 1, 1702);
        // Micro-relief normal slope (NW light source)
        const bevel = (n2 - n4) * 18;
        const delta = Math.round(((n1 * 0.40 + n2 * 0.35 + n3 * 0.25) - 0.5) * 26 + bevel);

        const idx = (y * size + x) * 4;
        d[idx] = Math.max(0, Math.min(255, 76 + delta));
        d[idx + 1] = Math.max(0, Math.min(255, 54 + Math.round(delta * 0.78)));
        d[idx + 2] = Math.max(0, Math.min(255, 38 + Math.round(delta * 0.58)));
        d[idx + 3] = 255;
      }
    }
    pctx.putImageData(imgData, 0, 0);

    // 3D Soil Clods & Embedded Stones (with SE shadow and NW sunlit crown)
    for (let i = 0; i < 210; i++) {
      const px = GameRenderer.roadNoisePRNG(i, 111, 1801) * (size - 8) + 4;
      const py = GameRenderer.roadNoisePRNG(i, 122, 1902) * (size - 8) + 4;
      const prand = GameRenderer.roadNoisePRNG(i, 133, 2003);
      const pradius = 0.9 + prand * 1.9;
      const rot = GameRenderer.roadNoisePRNG(i, 144, 2104) * Math.PI;

      // SE crevice shadow
      pctx.fillStyle = 'rgba(18, 10, 5, 0.52)';
      pctx.beginPath();
      pctx.ellipse(px + 0.65, py + 0.65, pradius * 1.1, pradius * 0.75, rot, 0, Math.PI * 2);
      pctx.fill();

      // Main clod or mineral stone body
      if (prand < 0.45) {
        pctx.fillStyle = '#382518'; // Damp compressed loam clod
      } else if (prand < 0.82) {
        pctx.fillStyle = '#634632'; // Dry clay crumb
      } else {
        pctx.fillStyle = '#736b60'; // Embedded limestone/flint pebble
      }
      pctx.beginPath();
      pctx.ellipse(px, py, pradius, pradius * 0.72, rot, 0, Math.PI * 2);
      pctx.fill();

      // NW sunlit top bevel highlight
      pctx.fillStyle = prand >= 0.82 ? 'rgba(215, 208, 195, 0.45)' : 'rgba(138, 104, 78, 0.42)';
      pctx.beginPath();
      pctx.ellipse(px - 0.35, py - 0.35, pradius * 0.55, pradius * 0.38, rot, 0, Math.PI * 2);
      pctx.fill();
    }

    this.dirtPattern = ctx.createPattern(c, 'repeat') || null;
    return this.dirtPattern || '#4b3626';
  }

  public static getWetDirtPattern(ctx: CanvasRenderingContext2D): CanvasPattern | string {
    if (this.wetDirtPattern) return this.wetDirtPattern;
    if (typeof document === 'undefined') return '#24170e';
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const pctx = c.getContext('2d');
    if (!pctx) return '#24170e';

    const imgData = pctx.createImageData(size, size);
    const d = imgData.data;

    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const n1 = GameRenderer.roadNoisePRNG(x, y, 2601);
        const n2 = GameRenderer.roadNoisePRNG(x >> 1, y >> 1, 2702);
        const n3 = GameRenderer.roadNoisePRNG(x >> 2, y >> 2, 2777);
        const n4 = GameRenderer.roadNoisePRNG((x + 1) >> 1, (y + 1) >> 1, 2702);
        const bevel = (n2 - n4) * 16;
        const delta = Math.round(((n1 * 0.35 + n2 * 0.40 + n3 * 0.25) - 0.5) * 22 + bevel);

        const idx = (y * size + x) * 4;
        // Saturated wet mud is much darker due to internal pore water refraction
        d[idx] = Math.max(0, Math.min(255, 38 + delta));
        d[idx + 1] = Math.max(0, Math.min(255, 25 + Math.round(delta * 0.72)));
        d[idx + 2] = Math.max(0, Math.min(255, 16 + Math.round(delta * 0.58)));
        d[idx + 3] = 255;
      }
    }
    pctx.putImageData(imgData, 0, 0);

    // 1. Shallow rainwater-filled mud pockets (микро-лужицы в рытвинах грязи)
    for (let i = 0; i < 65; i++) {
      const px = GameRenderer.roadNoisePRNG(i, 311, 2801) * (size - 16) + 8;
      const py = GameRenderer.roadNoisePRNG(i, 322, 2902) * (size - 16) + 8;
      const rx = 2.5 + GameRenderer.roadNoisePRNG(i, 333, 3003) * 5.5;
      const ry = 1.6 + GameRenderer.roadNoisePRNG(i, 344, 3104) * 3.2;
      const rot = GameRenderer.roadNoisePRNG(i, 355, 3205) * Math.PI;

      // Dark soaked mud basin
      pctx.fillStyle = 'rgba(12, 7, 4, 0.55)';
      pctx.beginPath();
      pctx.ellipse(px, py, rx * 1.15, ry * 1.15, rot, 0, Math.PI * 2);
      pctx.fill();

      // Turbid water-film sky reflection
      pctx.fillStyle = 'rgba(148, 178, 204, 0.22)';
      pctx.beginPath();
      pctx.ellipse(px, py, rx * 0.82, ry * 0.78, rot, 0, Math.PI * 2);
      pctx.fill();

      // Crisp specular highlight on wet mud rim
      pctx.fillStyle = 'rgba(218, 236, 252, 0.34)';
      pctx.beginPath();
      pctx.ellipse(px - rx * 0.28, py - ry * 0.28, rx * 0.38, ry * 0.24, rot, 0, Math.PI * 2);
      pctx.fill();
    }

    // 2. Glossy 3D wet mud clods with specular water-film sheen
    for (let i = 0; i < 190; i++) {
      const px = GameRenderer.roadNoisePRNG(i, 411, 3301) * (size - 8) + 4;
      const py = GameRenderer.roadNoisePRNG(i, 422, 3402) * (size - 8) + 4;
      const prand = GameRenderer.roadNoisePRNG(i, 433, 3503);
      const pradius = 0.9 + prand * 1.9;
      const rot = GameRenderer.roadNoisePRNG(i, 444, 3604) * Math.PI;

      // Deep SE shadow in mud
      pctx.fillStyle = 'rgba(6, 3, 1, 0.68)';
      pctx.beginPath();
      pctx.ellipse(px + 0.7, py + 0.7, pradius * 1.15, pradius * 0.8, rot, 0, Math.PI * 2);
      pctx.fill();

      // Wet mud lump body
      pctx.fillStyle = prand < 0.55 ? '#1c110a' : '#2d1c11';
      pctx.beginPath();
      pctx.ellipse(px, py, pradius, pradius * 0.74, rot, 0, Math.PI * 2);
      pctx.fill();

      // Wet specular highlight on NW crown of mud lump
      pctx.fillStyle = 'rgba(195, 220, 242, 0.32)';
      pctx.beginPath();
      pctx.ellipse(px - 0.35, py - 0.35, Math.max(0.45, pradius * 0.42), Math.max(0.35, pradius * 0.26), rot, 0, Math.PI * 2);
      pctx.fill();
    }

    this.wetDirtPattern = ctx.createPattern(c, 'repeat') || null;
    return this.wetDirtPattern || '#24170e';
  }

  public static getShoulderPattern(ctx: CanvasRenderingContext2D): CanvasPattern | string {
    if (this.shoulderPattern) return this.shoulderPattern;
    if (typeof document === 'undefined') return '#4a4338';
    const size = 256;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const pctx = c.getContext('2d');
    if (!pctx) return '#4a4338';

    const imgData = pctx.createImageData(size, size);
    const d = imgData.data;

    // Unpaved roadside sandy gravel / crushed stone berm
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const n1 = GameRenderer.roadNoisePRNG(x, y, 2101);
        const n2 = GameRenderer.roadNoisePRNG(x >> 1, y >> 1, 2202);
        const delta = Math.round(((n1 * 0.65 + n2 * 0.35) - 0.5) * 18);

        const idx = (y * size + x) * 4;
        d[idx] = Math.max(0, Math.min(255, 74 + delta));
        d[idx + 1] = Math.max(0, Math.min(255, 66 + delta));
        d[idx + 2] = Math.max(0, Math.min(255, 54 + delta));
        d[idx + 3] = 255;
      }
    }
    pctx.putImageData(imgData, 0, 0);

    // Dense coarse crushed gravel & dusty sand
    for (let i = 0; i < 240; i++) {
      const px = GameRenderer.roadNoisePRNG(i, 144, 2301) * (size - 6);
      const py = GameRenderer.roadNoisePRNG(i, 155, 2402) * (size - 6);
      const prand = GameRenderer.roadNoisePRNG(i, 166, 2503);
      const pradius = 1.1 + prand * 1.8;

      if (prand < 0.4) {
        pctx.fillStyle = 'rgba(195, 185, 165, 0.45)'; // Dusty crushed pebble
      } else if (prand < 0.75) {
        pctx.fillStyle = 'rgba(40, 35, 28, 0.6)'; // Dark earth speck
      } else {
        pctx.fillStyle = 'rgba(125, 115, 95, 0.4)'; // Sandy loam grain
      }
      pctx.beginPath();
      safeArc(pctx, px, py, pradius, 0, Math.PI * 2);
      pctx.fill();
    }

    this.shoulderPattern = ctx.createPattern(c, 'repeat') || null;
    return this.shoulderPattern || '#4a4338';
  }

  constructor(ctx: CanvasRenderingContext2D) {
    this.ctx = ctx;
    this.lightmapCanvas = document.createElement('canvas');
    this.lightmapCtx = this.lightmapCanvas.getContext('2d')!;
    this.lightEnvCanvas = document.createElement('canvas');
    this.lightEnvCtx = this.lightEnvCanvas.getContext('2d')!;
    this.lightEnvBlurCanvas = document.createElement('canvas');
    this.lightEnvBlurCtx = this.lightEnvBlurCanvas.getContext('2d')!;
    this.lightColorCanvas = document.createElement('canvas');
    this.lightColorCtx = this.lightColorCanvas.getContext('2d')!;
    this.lightTintCanvas = document.createElement('canvas');
    this.lightTintCtx = this.lightTintCanvas.getContext('2d')!;
    this.shadowCanvas = document.createElement('canvas');
    this.shadowCtx = this.shadowCanvas.getContext('2d')!;
    this.materialCanvas = document.createElement('canvas');
    this.materialCtx = this.materialCanvas.getContext('2d')!;
    this.resize(this.width, this.height);
    
    this.cloudShadows = [];
    const MAP_W = 54000;
    const MAP_H = 32000;
    for (let i = 0; i < 38; i++) {
      const baseX = Math.random() * MAP_W;
      const baseY = Math.random() * MAP_H;
      const baseScale = 280 + Math.random() * 260;
      const speedMult = 0.85 + Math.random() * 0.30;

      // 5 to 8 organically distributed overlapping lobes forming a billowy cloud silhouette
      const lobeCount = 5 + Math.floor(Math.random() * 4);
      const lobes: CloudShadowLobe[] = [];

      // Central core
      lobes.push({
        relX: 0,
        relY: 0,
        radius: baseScale * (0.55 + Math.random() * 0.20),
        opacityMultiplier: 1.0
      });

      for (let j = 0; j < lobeCount; j++) {
        const angle = (j / lobeCount) * Math.PI * 2 + (Math.random() * 0.5 - 0.25);
        const dist = (0.22 + Math.random() * 0.44) * baseScale;
        lobes.push({
          relX: Math.cos(angle) * dist,
          relY: Math.sin(angle) * dist * 0.72,
          radius: baseScale * (0.35 + Math.random() * 0.32),
          opacityMultiplier: 0.60 + Math.random() * 0.40
        });
      }

      this.cloudShadows.push({
        baseX,
        baseY,
        speedMult,
        baseScale,
        lobes
      });
    }
  }

  private renderChunkStatic(
    chunkCtx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    world: GameWorld,
    scale: number = 1
  ) {
    const chunkX = cx * this.chunkSize;
    const chunkY = cy * this.chunkSize;
    const minX = chunkX;
    const minY = chunkY;
    const maxX = chunkX + this.chunkSize;
    const maxY = chunkY + this.chunkSize;

    chunkCtx.save();
    chunkCtx.setTransform(scale, 0, 0, scale, 0, 0);
    chunkCtx.imageSmoothingEnabled = performanceConfig.imageSmoothing;
    if ('imageSmoothingQuality' in chunkCtx) {
      chunkCtx.imageSmoothingQuality = 'high';
    }
    // Clear chunk canvas for reuse
    chunkCtx.clearRect(0, 0, this.chunkSize, this.chunkSize);
    // Translate standard world coordinates so standard draw functions draw directly into chunk canvas
    chunkCtx.translate(-chunkX, -chunkY);

    // 1. Terrain Base
    this.renderGround(chunkCtx, world, minX, minY, maxX, maxY);

    // 1b. Real-world polygon layers (landuse zones, parks, forests, sand, pitches, plazas, water)
    this.renderMapAreas(chunkCtx, world, minX, minY, maxX, maxY);

    // 2. Sidewalks intersecting this chunk
    const chunkSidewalks = world.sidewalks.filter(sw => 
      sw.x + sw.width >= minX && sw.x <= maxX && sw.y + sw.height >= minY && sw.y <= maxY
    );
    if (chunkSidewalks.length > 0) {
      this.renderSidewalks(chunkCtx, chunkSidewalks, minX, minY, maxX, maxY, world);
    }

    // 2b. Visual pedestrian paths / sidewalks (drawn under driveways so road junctions stay flush)
    this.renderOsmPedestrianPaths(chunkCtx, world, minX, minY, maxX, maxY);

    // 2c. Static Driveways from map.json
    this.renderStaticDriveways(chunkCtx, world, minX, minY, maxX, maxY);

    // 2d. Polygon parking surfaces (OSM/Overture) drawn under roads/aisles so street lanes remain cleanly above
    this.renderPolygonParkingSurfaces(chunkCtx, world, minX, minY, maxX, maxY);

    // 3. Roads & Markings (Pre-cull to only roads in this chunk's envelope)
    const chunkRoads = (world.roads || []).filter(road => {
      const margin = (road.width || 60) / 2 + 55;
      const rMinX = (road._minX ?? Math.min(road.x1, road.x2)) - margin;
      const rMaxX = (road._maxX ?? Math.max(road.x1, road.x2)) + margin;
      const rMinY = (road._minY ?? Math.min(road.y1, road.y2)) - margin;
      const rMaxY = (road._maxY ?? Math.max(road.y1, road.y2)) + margin;
      return rMaxX >= minX && rMinX <= maxX && rMaxY >= minY && rMinY <= maxY;
    });

    const hasIntersections = world.intersections && world.intersections.some(
      i => i.x + i.width / 2 >= minX && i.x - i.width / 2 <= maxX && i.y + i.height / 2 >= minY && i.y - i.height / 2 <= maxY
    );

    const groundRoads: Road[] = [];
    const bridgeRoads: Road[] = [];
    for (let i = 0; i < chunkRoads.length; i++) {
      const r = chunkRoads[i];
      if ((r.layer ?? (r.isBridge ? 1 : 0)) > 0) bridgeRoads.push(r);
      else groundRoads.push(r);
    }

    if (groundRoads.length > 0 || hasIntersections) {
      this.renderRoadsAndMarkings(chunkCtx, world, minX, minY, maxX, maxY, groundRoads, false);
      this.renderRoadSurfaceTextureAndDefects(chunkCtx, world, minX, minY, maxX, maxY, groundRoads);
    }

    // 3a. Standalone crosswalk zebras (drawn above ground asphalt so footway crossings are always visible)
    this.renderOsmCrosswalks(chunkCtx, world, minX, minY, maxX, maxY);

    // 3b. Railway Superstructure (Ballast, sleepers, steel rails, switches, buffer stops)
    RailwayRenderer.renderTrackSuperstructure(chunkCtx, world, minX, minY, maxX, maxY, GameRenderer.getCountryAsphaltPattern(chunkCtx));

    // 3c. Railway Platforms (paving, tactile yellow strips, canopies & station signs)
    RailwayRenderer.renderPlatforms(chunkCtx, world, minX, minY, maxX, maxY);

    // 4. Parking lots
    this.renderParkings(chunkCtx, world, minX, minY, maxX, maxY);

    // 4b. Elevated bridges / overpasses drawn cleanly above lower roads, rails, crosswalks & parkings
    if (bridgeRoads.length > 0) {
      bridgeRoads.sort((a, b) => (a.layer ?? 1) - (b.layer ?? 1));
      let bs = 0;
      while (bs < bridgeRoads.length) {
        const bLayer = bridgeRoads[bs].layer ?? 1;
        let be = bs + 1;
        while (be < bridgeRoads.length && (bridgeRoads[be].layer ?? 1) === bLayer) be++;
        const layerSlice = bridgeRoads.slice(bs, be);
        this.renderBridgeShadows(chunkCtx, layerSlice, minX, minY, maxX, maxY);
        this.renderRoadsAndMarkings(chunkCtx, world, minX, minY, maxX, maxY, layerSlice, true);
        this.renderRoadSurfaceTextureAndDefects(chunkCtx, world, minX, minY, maxX, maxY, layerSlice);
        this.renderBridgeParapets(chunkCtx, layerSlice, minX, minY, maxX, maxY);
        bs = be;
      }
    }

    chunkCtx.restore();
  }

  private static getMaxChunks(): number {
    return isMobileOrLowEndDevice() ? 28 : 64;
  }
  private static getMaxChunkPixels(): number {
    return isMobileOrLowEndDevice() ? 36_000_000 : 96_000_000;
  }
  private static readonly MAX_MATERIAL_CHUNKS = 24;
  private resizeChunkCanvas(canvas: HTMLCanvasElement, targetPx: number): number {
    const oldPx = canvas.width * canvas.height;
    if (canvas.width !== targetPx || canvas.height !== targetPx) {
      canvas.width = targetPx;
      canvas.height = targetPx;
    }
    return targetPx * targetPx - oldPx;
  }
  private evictExcessChunks(reservePx: number = 0) {
    const maxChunks = GameRenderer.getMaxChunks();
    const maxPixels = GameRenderer.getMaxChunkPixels();
    while (
      this.chunkCache.size > 0 &&
      (this.chunkCache.size > maxChunks || this.chunkPixelCount + reservePx > maxPixels)
    ) {
      const oldestKey = this.chunkCache.keys().next().value;
      if (oldestKey === undefined) break;
      const oldCanvas = this.chunkCache.get(oldestKey);
      this.chunkCache.delete(oldestKey);
      this.chunkSeasonKeys.delete(oldestKey);
      this.chunkScales.delete(oldestKey);
      if (oldCanvas) {
        this.chunkPixelCount = Math.max(0, this.chunkPixelCount - oldCanvas.width * oldCanvas.height);
        oldCanvas.width = 0;
        oldCanvas.height = 0;
      }
    }
  }
  private getChunkCanvas(cx: number, cy: number, world: GameWorld, targetScale: number = 1): HTMLCanvasElement {
    const ww = getEffectiveWeatherWeights(world);
    const snowTier = Math.round(Math.max(0, Math.min(1, ww.snowCover)) * 5);
    const roadSnowTier = Math.round(Math.max(0, Math.min(1, ww.roadSnowCover)) * 4);
    const soilWetTier = Math.round(Math.max(0, Math.min(1, ww.soilMoisture)) * 3);
    const surfWetTier = Math.round(Math.max(0, Math.min(1, ww.surfaceWetness)) * 3);
    const freezeTier = Math.round(Math.max(0, Math.min(1, ww.iceFreezeProgress)) * 2);
    const seasonKey = world.calendar
      ? `${world.calendar.season}_${world.calendar.month}_sn${snowTier}_rs${roadSnowTier}_sw${soilWetTier}_rw${surfWetTier}_fr${freezeTier}`
      : `default_sn${snowTier}_sw${soilWetTier}_rw${surfWetTier}`;
    if (this.lastChunkWorldRef !== world) {
      for (const oldCanvas of this.chunkCache.values()) {
        oldCanvas.width = 0;
        oldCanvas.height = 0;
      }
      this.chunkCache.clear();
      this.chunkSeasonKeys.clear();
      this.chunkScales.clear();
      this.chunkPixelCount = 0;
      this.lastChunkSeasonKey = seasonKey;
      this.lastChunkWorldRef = world;
    } else if (this.lastChunkSeasonKey !== seasonKey) {
      // Progressive weather/snow transition: keep existing chunk canvases and lazily refresh at most 1 stale chunk per frame
      this.lastChunkSeasonKey = seasonKey;
    }
    const targetPx = Math.max(64, Math.round(this.chunkSize * targetScale));
    const actualScale = targetPx / this.chunkSize;
    const key = `${cx},${cy}`;
    let canvas = this.chunkCache.get(key);
    if (!canvas) {
      const neededPx = targetPx * targetPx;
      if (this.chunkCache.size >= GameRenderer.getMaxChunks() || this.chunkPixelCount + neededPx > GameRenderer.getMaxChunkPixels()) {
        const firstKey = this.chunkCache.keys().next().value;
        if (firstKey !== undefined) {
          const recycledCanvas = this.chunkCache.get(firstKey);
          this.chunkCache.delete(firstKey);
          this.chunkSeasonKeys.delete(firstKey);
          this.chunkScales.delete(firstKey);
          if (recycledCanvas) {
            this.chunkPixelCount = Math.max(0, this.chunkPixelCount - recycledCanvas.width * recycledCanvas.height);
            canvas = recycledCanvas;
          }
        }
      }
      this.evictExcessChunks(neededPx);
      if (!canvas) {
        canvas = document.createElement('canvas');
      }
      this.chunkPixelCount += this.resizeChunkCanvas(canvas, targetPx);
      const chunkCtx = canvas.getContext('2d', { alpha: false })!;
      this.renderChunkStatic(chunkCtx, cx, cy, world, actualScale);
      this.chunkCache.set(key, canvas);
      this.chunkSeasonKeys.set(key, seasonKey);
      this.chunkScales.set(key, targetScale);
      this.chunksRebuiltThisFrame++;
    } else {
      const staleSeason = this.chunkSeasonKeys.get(key) !== seasonKey;
      const staleScale = (this.chunkScales.get(key) ?? 1) !== targetScale;
      // Refresh stale weather/snow or zoom-resolution chunks progressively (max 1 per frame) to eliminate stutter spikes
      if ((staleSeason || staleScale) && this.chunksRebuiltThisFrame < 1) {
        const deltaPx = targetPx * targetPx - canvas.width * canvas.height;
        if (deltaPx > 0) this.evictExcessChunks(deltaPx);
        this.chunkPixelCount = Math.max(0, this.chunkPixelCount + this.resizeChunkCanvas(canvas, targetPx));
        const chunkCtx = canvas.getContext('2d', { alpha: false })!;
        this.renderChunkStatic(chunkCtx, cx, cy, world, actualScale);
        this.chunkSeasonKeys.set(key, seasonKey);
        this.chunkScales.set(key, targetScale);
        this.chunksRebuiltThisFrame++;
      }
      // Move to back for LRU
      this.chunkCache.delete(key);
      this.chunkCache.set(key, canvas);
    }
    return canvas;
  }

  private getMaterialChunkCanvas(cx: number, cy: number, world: GameWorld): HTMLCanvasElement {
    if (this.lastMaterialWorldRef !== world) {
      for (const oldCanvas of this.materialChunkCache.values()) {
        oldCanvas.width = 0;
        oldCanvas.height = 0;
      }
      this.materialChunkCache.clear();
      this.lastMaterialWorldRef = world;
    }
    const key = `${cx},${cy}`;
    let canvas = this.materialChunkCache.get(key);
    const matChunkPx = this.chunkSize;
    if (!canvas) {
      if (this.materialChunkCache.size >= GameRenderer.MAX_MATERIAL_CHUNKS) {
        const firstKey = this.materialChunkCache.keys().next().value;
        if (firstKey !== undefined) {
          const recycledCanvas = this.materialChunkCache.get(firstKey);
          this.materialChunkCache.delete(firstKey);
          if (recycledCanvas) {
            canvas = recycledCanvas;
          }
        }
      }
      if (!canvas) {
        canvas = document.createElement('canvas');
        canvas.width = matChunkPx;
        canvas.height = matChunkPx;
      } else if (canvas.width !== matChunkPx || canvas.height !== matChunkPx) {
        canvas.width = matChunkPx;
        canvas.height = matChunkPx;
      }
      const chunkCtx = canvas.getContext('2d', { alpha: false })!;
      const chunkX = cx * this.chunkSize;
      const chunkY = cy * this.chunkSize;
      const minX = chunkX;
      const minY = chunkY;
      const maxX = chunkX + this.chunkSize;
      const maxY = chunkY + this.chunkSize;
      chunkCtx.save();
      chunkCtx.setTransform(1, 0, 0, 1, 0, 0);
      chunkCtx.imageSmoothingEnabled = false;
      chunkCtx.fillStyle = 'rgb(32, 128, 128)';
      chunkCtx.fillRect(0, 0, matChunkPx, matChunkPx);
      chunkCtx.translate(-chunkX, -chunkY);
      this.renderMaterialStaticRegion(chunkCtx, world, world.sidewalks || [], minX, minY, maxX, maxY);
      chunkCtx.restore();
      this.materialChunkCache.set(key, canvas);
    } else {
      this.materialChunkCache.delete(key);
      this.materialChunkCache.set(key, canvas);
    }
    return canvas;
  }

  /**
   * width/height are CSS-pixel sizes of the viewport (the game's logical space).
   * backingScale is canvas-pixels per CSS-pixel (renderScale * devicePixelRatio), applied as a base transform in render().
   */
  /**
   * The darkness layer of this frame (alpha = how dark, so lit areas are transparent), or null when the frame
   * had none. Read by the GPU shader layer for light-aware effects; do not draw into it.
   */
  public getFxLightmap(): HTMLCanvasElement | null {
    return this.lightmapUsedThisFrame ? this.lightmapCanvas : null;
  }

  public getFxLightColorMap(): HTMLCanvasElement | null {
    return this.lightColorUsedThisFrame ? this.lightColorCanvas : null;
  }

  public getFxMaterialMap(): HTMLCanvasElement | null {
    return this.materialUsedThisFrame ? this.materialCanvas : null;
  }

  public getActivePostFxFires(): PostFxFireSource[] {
    return this.activePostFxFires;
  }

  public getActiveCameraShake(): { x: number; y: number } {
    return { x: this.lastShakeX, y: this.lastShakeY };
  }

  public resize(width: number, height: number, backingScale: number = 1) {
    this.width = width;
    this.height = height;
    this.backingScale = backingScale > 0 ? backingScale : 1;
    const lmScale = this.getLightmapScale();
    const lmW = Math.max(1, Math.ceil(width * lmScale));
    const lmH = Math.max(1, Math.ceil(height * lmScale));
    this.lightmapCanvas.width = lmW;
    this.lightmapCanvas.height = lmH;
    this.lightEnvCanvas.width = lmW;
    this.lightEnvCanvas.height = lmH;
    this.lightColorCanvas.width = lmW;
    this.lightColorCanvas.height = lmH;
    this.lightTintCanvas.width = lmW;
    this.lightTintCanvas.height = lmH;
    const matScale = this.getMaterialBufferScale();
    this.materialCanvas.width = Math.max(1, Math.round(width * matScale));
    this.materialCanvas.height = Math.max(1, Math.round(height * matScale));
    const shadowScale = Math.max(0.5, Math.min(1.0, performanceConfig.shadowResolutionScale ?? 0.75));
    this.shadowCanvas.width = Math.max(1, Math.ceil(width * shadowScale));
    this.shadowCanvas.height = Math.max(1, Math.ceil(height * shadowScale));
  }

  public render(
    world: GameWorld,
    player: Player,
    camera: Camera,
    timeHour: number,
    weatherTransition: number,
    visibleBuildings: Building[],
    visibleVehicles: Vehicle[],
    visiblePedestrians: Pedestrian[],
    visibleTrees?: Tree[],
    visibleProps?: StreetProp[],
    visibleSidewalks?: SidewalkBlock[],
    activePlacement?: ActivePlacement | null,
    mouseWorldPos?: { x: number; y: number } | null,
    remotePlayers: RemotePlayerState[] = [],
    speechBubbles?: Map<string, SpeechBubble>,
    activeInteraction?: InteractionTarget | null
  ) {
    const ctx = this.ctx;
    this.activePostFxFires.length = 0;
    this.chunksRebuiltThisFrame = 0;
    this.treeSpritesUpgradedThisFrame = 0;

    // Base transform: map logical CSS-pixel space onto the (possibly scaled) backing store
    const k = this.backingScale;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.imageSmoothingEnabled = performanceConfig.imageSmoothing;
    if ('imageSmoothingQuality' in ctx) {
      ctx.imageSmoothingQuality = 'high';
    }
    this.currentEffectiveZoom = Math.max(0.5, camera.zoom * k);

    // Apply pre-render physiological camera micro-jitter (cold shivering, shock tremors)
    if (performanceConfig.enableCameraJitter) {
      screenEffectsSystem.applyPreRenderCameraModifiers(camera, player, 0.016);
    }

    // Viewport bounds in world coords (using diagonal distance to cover full screen when rotated)
    const viewDiag = ((Math.hypot(this.width, this.height) / (2 * camera.zoom)) + 150) * performanceConfig.drawDistance;
    const minX = camera.x - viewDiag;
    const maxX = camera.x + viewDiag;
    const minY = camera.y - viewDiag;
    const maxY = camera.y + viewDiag;

    // Calculate continuous astronomical lighting, solar shadow vector & chromatic sky atmosphere
    const atmo = calculateAstronomicalAtmosphere(timeHour, world.calendar);
    const nightAlpha = atmo.nightAlpha;
    computeSunShadowState(world, timeHour);
    this.updateLiquidFx(timeHour, nightAlpha, visibleVehicles, world.calendar);

    const vpProps = visibleProps || world.props.filter(p => p.x >= minX - 120 && p.x <= maxX + 120 && p.y >= minY - 120 && p.y <= maxY + 120);
    const vpTrees = visibleTrees || world.trees.filter(t => t.x >= minX - 120 && t.x <= maxX + 120 && t.y >= minY - 120 && t.y <= maxY + 120);
    const vpSidewalks = visibleSidewalks || world.sidewalks || [];

    // Early-out if inside a building (make the surrounding world pitch black except for window sight cones)
    const insideBld = (player && player.isInsideBuilding && player.insideBuildingId) 
      ? world.buildings.find(b => b.id === player.insideBuildingId) 
      : null;

    if (insideBld && player) {
      this.materialUsedThisFrame = false;
      this.lastShakeX = 0;
      this.lastShakeY = 0;
      // 1. Clear Screen to Pitch Black
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, this.width, this.height);

      ctx.save();

      // 2. Camera Transformations
      ctx.translate(this.width / 2, this.height / 2);
      ctx.scale(camera.zoom, camera.zoom);
      ctx.rotate(-camera.angle - Math.PI / 2);
      ctx.translate(-camera.x, -camera.y);

      // Apply Camera Shake if any
      if (camera.shakeTimer > 0 && performanceConfig.enableScreenShake) {
        let shakeX = (Math.random() * 2 - 1) * camera.shakeIntensity;
        let shakeY = (Math.random() * 2 - 1) * camera.shakeIntensity;
        if (camera.shakeVx) shakeX += camera.shakeVx;
        if (camera.shakeVy) shakeY += camera.shakeVy;
        ctx.translate(shakeX, shakeY);
      }

      // Find the specific building and render its interior + outside world through windows
      const bld = insideBld;
      if (bld) {
        const layout = getBuildingLayout(bld, player.currentFloor || 0, player.insideApartmentId);
        const windows: { x: number; y: number; side: 'top' | 'bottom' | 'left' | 'right' }[] = [];
        for (let x = 30; x < layout.width - 30; x += 40) {
          windows.push({ x, y: 0, side: 'top' });
          windows.push({ x, y: layout.height, side: 'bottom' });
        }
        for (let y = 30; y < layout.height - 30; y += 40) {
          windows.push({ x: 0, y, side: 'left' });
          windows.push({ x: layout.width, y, side: 'right' });
        }

        // Filter windows: only show outside view when player is right next to an outer window and looking out
        const activeWindows = windows.filter(win => {
          const wx = bld.x + win.x;
          const wy = bld.y + win.y;
          const dist = Math.hypot(player.x - wx, player.y - wy);
          if (dist > 75) return false;

          // Check if player is facing towards the window
          const dirX = wx - player.x;
          const dirY = wy - player.y;
          const len = Math.hypot(dirX, dirY) || 1;
          const ndx = dirX / len;
          const ndy = dirY / len;

          const playerDirX = Math.cos(player.angle);
          const playerDirY = Math.sin(player.angle);
          const dot = playerDirX * ndx + playerDirY * ndy;
          // dot > 0.15 means player is looking towards the window
          return dot > 0.15;
        });

        ctx.save();
        if (activeWindows.length > 0) {
          ctx.beginPath();
          const viewDist = 280;
          for (const win of activeWindows) {
            const wx = bld.x + win.x;
            const wy = bld.y + win.y;
            let w1x = wx, w1y = wy, w2x = wx, w2y = wy;
            if (win.side === 'top' || win.side === 'bottom') {
              w1x = wx - 7;
              w2x = wx + 7;
            } else {
              w1y = wy - 7;
              w2y = wy + 7;
            }

            // Directional vectors from player's eyes to window outer corners
            const dx1 = w1x - player.x;
            const dy1 = w1y - player.y;
            const dx2 = w2x - player.x;
            const dy2 = w2y - player.y;

            const len1 = Math.hypot(dx1, dy1) || 1;
            const len2 = Math.hypot(dx2, dy2) || 1;

            // Extend rays out into the world to construct the visibility cone
            const o1x = w1x + (dx1 / len1) * viewDist;
            const o1y = w1y + (dy1 / len1) * viewDist;
            const o2x = w2x + (dx2 / len2) * viewDist;
            const o2y = w2y + (dy2 / len2) * viewDist;

            ctx.moveTo(w1x, w1y);
            ctx.lineTo(o1x, o1y);
            ctx.lineTo(o2x, o2y);
            ctx.lineTo(w2x, w2y);
            ctx.closePath();
          }

          ctx.clip();

          // Apply floor elevation height perspective
          const floor = player.currentFloor ?? 0;
          ctx.save();
          const heightScale = Math.max(0.45, 1.0 - floor * 0.05);
          const invScale = 1 / heightScale;
          const sMinX = camera.x - (camera.x - minX) * invScale;
          const sMaxX = camera.x + (maxX - camera.x) * invScale;
          const sMinY = camera.y - (camera.y - minY) * invScale;
          const sMaxY = camera.y + (maxY - camera.y) * invScale;

          ctx.translate(camera.x, camera.y);
          ctx.scale(heightScale, heightScale);
          ctx.translate(-camera.x, -camera.y);

          // Fast cached chunks for outdoor window view
          const sStartChunkX = Math.floor(sMinX / this.chunkSize);
          const sEndChunkX = Math.floor(sMaxX / this.chunkSize);
          const sStartChunkY = Math.floor(sMinY / this.chunkSize);
          const sEndChunkY = Math.floor(sMaxY / this.chunkSize);
          const winEffectiveZoom = Math.max(0.5, camera.zoom * heightScale * k);
          const winChunkScale = this.getTargetSpriteScale(winEffectiveZoom);
          this.currentEffectiveZoom = winEffectiveZoom;

          for (let cx = sStartChunkX; cx <= sEndChunkX; cx++) {
            for (let cy = sStartChunkY; cy <= sEndChunkY; cy++) {
              const chunkCanvas = this.getChunkCanvas(cx, cy, world, winChunkScale);
              ctx.drawImage(chunkCanvas, cx * this.chunkSize, cy * this.chunkSize, this.chunkSize, this.chunkSize);
            }
          }

          const mirrorFreezeProg = world.iceFreezeProgress ?? (isWorldFreezing(world, timeHour) ? 1 : 0);
          this.renderPuddles(world.puddles, sMinX, sMinY, sMaxX, sMaxY, mirrorFreezeProg);
          TerrainRenderer.renderDynamicFieldGrass(
            ctx,
            world,
            player,
            visibleVehicles,
            visiblePedestrians,
            visibleBuildings,
            sMinX,
            sMinY,
            sMaxX,
            sMaxY,
            camera.zoom * heightScale
          );
          GuardrailRenderer.renderGuardrails(ctx, world, sMinX, sMinY, sMaxX, sMaxY, nightAlpha);
          this.renderPedestrians(visiblePedestrians, world, camera.zoom * heightScale);
          this.updateParticleShaderFrameContext(
            world,
            player,
            visibleVehicles,
            visiblePedestrians,
            { x: camera.x, y: camera.y, zoom: camera.zoom * heightScale, angle: camera.angle },
            nightAlpha
          );
          this.renderUnderVehicleParticles(this.capParticles(world.particles), world.cleanMode);
          this.renderVehicles(visibleVehicles, nightAlpha, camera.gridMode, player);
          // Second vehicle pass (cabins, hoods, dump/cargo bodies, roof attachments). Without it the
          // window view shows trucks as a bare chassis frame while the street view shows them whole.
          this.renderVehicleCabins(visibleVehicles, nightAlpha, camera.gridMode, player);
          this.renderTreesAndTallProps(vpTrees, vpProps, sMinX, sMinY, sMaxX, sMaxY, nightAlpha, world.calendar?.season, world);
          this.renderActiveWorldFires(
            world,
            visibleVehicles,
            { x: camera.x, y: camera.y, zoom: camera.zoom * heightScale, angle: camera.angle },
            sMinX, sMinY, sMaxX, sMaxY
          );
          this.renderOverheadParticles(this.capParticles(world.particles), world.cleanMode);

          if (nightAlpha > 0) {
            ctx.fillStyle = `rgba(15, 23, 42, ${nightAlpha})`;
            ctx.fillRect(sMinX, sMinY, sMaxX - sMinX, sMaxY - sMinY);
          }
          ctx.restore();
        }
        ctx.restore();

        // 2. Render building interior itself on top
        const floor = player.currentFloor ?? 0;
        const floorLayout = getBuildingLayout(bld, floor, player.insideApartmentId || undefined);
        renderBuildingInterior(ctx, bld, floorLayout, player, timeHour);

        // 3. Render ground items on the interior floor
        if (world.groundItems && world.groundItems.length > 0) {
          this.renderGroundItems(world.groundItems, player, minX, minY, maxX, maxY);
        }
      }

      // Render player pedestrian inside
      if (!player.isInVehicle) {
        this.renderPlayerPedestrian(player, false, 20);
      }

      if (activeInteraction) {
        this.renderInteractionOutline(activeInteraction, camera, world);
      }

      ctx.restore();

      // Render full physiological screen effects pass (Pain vignette, Shock desaturation, Frost cyan, Amber wave)
      if (performanceConfig.enableScreenEffects) screenEffectsSystem.render(ctx, this.width, this.height, player, world);
      return;
    }

    // 1. Clear Screen
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.save();

    // 2. Camera Transformations (Center on camera target with smooth zoom & heading rotation)
    ctx.translate(this.width / 2, this.height / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.rotate(-camera.angle - Math.PI / 2);
    ctx.translate(-camera.x, -camera.y);

    // Apply Camera Shake if any
    let shakeX = 0;
    let shakeY = 0;
    if (camera.shakeTimer > 0 && performanceConfig.enableScreenShake) {
      shakeX = (Math.random() * 2 - 1) * camera.shakeIntensity;
      shakeY = (Math.random() * 2 - 1) * camera.shakeIntensity;
      if (camera.shakeVx) shakeX += camera.shakeVx;
      if (camera.shakeVy) shakeY += camera.shakeVy;
      ctx.translate(shakeX, shakeY);
    }
    this.lastShakeX = shakeX;
    this.lastShakeY = shakeY;
    this.renderCameraX = camera.x;
    this.renderCameraY = camera.y;
    this.renderCameraAngle = camera.angle;

    this.updateParticleShaderFrameContext(
      world,
      player,
      visibleVehicles,
      visiblePedestrians,
      { x: camera.x - shakeX, y: camera.y - shakeY, zoom: camera.zoom, angle: camera.angle },
      nightAlpha
    );

    // 3. Render Ground, Sidewalks, Roads, and Parkings via cached chunks
    const startChunkX = Math.floor(minX / this.chunkSize);
    const endChunkX = Math.floor(maxX / this.chunkSize);
    const startChunkY = Math.floor(minY / this.chunkSize);
    const endChunkY = Math.floor(maxY / this.chunkSize);
    const targetChunkScale = this.getTargetSpriteScale(this.currentEffectiveZoom);

    for (let cx = startChunkX; cx <= endChunkX; cx++) {
      for (let cy = startChunkY; cy <= endChunkY; cy++) {
        const chunkCanvas = this.getChunkCanvas(cx, cy, world, targetChunkScale);
        ctx.drawImage(chunkCanvas, cx * this.chunkSize, cy * this.chunkSize, this.chunkSize, this.chunkSize);
      }
    }

    // 3. Gas Station Full Heavy-Duty Asphalt Apron & Paved Driveways
    if (hasFlatbodyStatics(world)) GasStationRenderer.renderGroundApron(this.ctx, world, minX, minY, maxX, maxY, nightAlpha);

    // 3b. Garage Cooperative Ground Apron (Concrete slabs, gravel verges, weeds & oil stains)
    if (hasFlatbodyStatics(world)) GarageCooperativeRenderer.renderGroundApron(this.ctx, world, minX, minY, maxX, maxY, nightAlpha);

    // 4b. Post-Soviet Atmosphere & Cyrillic Signage
    this.renderPostSovietAtmosphereAndSignage(world, minX, minY, maxX, maxY);

    const isFreezing = isWorldFreezing(world, timeHour);
    const freezeProg = world.iceFreezeProgress ?? (isFreezing ? 1 : 0);

    // 4c. River "Быстрица" (Flowing water, animated currents, riverbanks, ford, obstacles & logging bridge)
    renderRiverSystem(this.ctx, minX, minY, maxX, maxY, timeHour, nightAlpha, world.weather, visibleVehicles, isFreezing);

    // 5. Puddles (Road wet spots with continuous freeze/thaw crust)
    this.renderPuddles(world.puddles, minX, minY, maxX, maxY, freezeProg);

    // 5b. Tractor Dozer Blade Cleared Swaths (clean cleared asphalt/gravel/dirt, stripped turf, outer windrow)
    this.renderTractorBladeSwaths(world, minX, minY, maxX, maxY);

    // 6. Volumetric Tire Tracks, Offroad Ruts & Snow Tracks
    this.renderSkidMarks(world.skidMarks, minX, minY, maxX, maxY);

    // 6a. Anatomical Footprints (Player, NPCs, Wildlife)
    renderGroundFootprints(this.ctx, world.footprints, minX, minY, maxX, maxY);

    // 6b. Fluid Stains (Oil, Coolant, Fuel on road surface - Layer 0)
    this.renderStains(world.stains, minX, minY, maxX, maxY, isFreezing, world);

    // 6c. Continuous Wind-Reactive & Physically Trampled Field Grass, Meadow & Crops
    TerrainRenderer.renderDynamicFieldGrass(
      this.ctx,
      world,
      player,
      visibleVehicles,
      visiblePedestrians,
      visibleBuildings,
      minX,
      minY,
      maxX,
      maxY,
      camera.zoom
    );

    // 7c-forest. Under-Canopy Forest Atmosphere & Woodland Fauna (Dappled sunbeams, mist, squirrels, hares, roe deer, butterflies)
    ForestSystem.renderUnderCanopyAtmosphereAndFauna(
      this.ctx,
      world,
      player,
      visibleVehicles,
      vpTrees,
      minX,
      minY,
      maxX,
      maxY,
      timeHour,
      nightAlpha,
      camera.zoom
    );
    ForestSystem.updateForestAudioForPlayer(world, player, vpTrees, camera.x, camera.y, timeHour, 0.016);

    // Pre-partition props, birds & capped particles once per frame (zero per-frame .filter() allocations)
    const frameParticles = this.capParticles(world.particles);
    const brokenProps = this.brokenPropsScratch;
    const intactProps = this.intactPropsScratch;
    brokenProps.length = 0;
    intactProps.length = 0;
    for (let i = 0; i < vpProps.length; i++) {
      const p = vpProps[i];
      if (p.isBroken) brokenProps.push(p);
      else intactProps.push(p);
    }
    const groundBirds = this.groundBirdsScratch;
    const flyingBirds = this.flyingBirdsScratch;
    BirdSystem.partitionBirdsForRender(world, groundBirds, flyingBirds);
    const { groundLitter, canopyLitter } = LitterSystem.partitionForRender(world, minX, minY, maxX, maxY);

    // 8. Buildings Base Structure & Entrances (viewport-culled against minX..maxY)
    this.renderBuildingBases(visibleBuildings, nightAlpha, player, timeHour, minX, minY, maxX, maxY, world);

    // 8b. Street Litter, Fallen Leaves & Ground/Low-Fluttering Debris
    this.renderLitter(groundLitter, minX, minY, maxX, maxY, nightAlpha);

    // 8c. Dropped / Collectible Ground Items
    this.renderGroundItems(world.groundItems, player, minX, minY, maxX, maxY);

    // 8d. Surface Water & Heat Supply Pipelines (underneath road vehicles & overhead spans)
    this.renderWaterPipelines(world, minX, minY, maxX, maxY, nightAlpha, 'ground');

    // 9. Ground-level Props (Benches, Hydrants, Kiosks, Cones, Trash Cans, Mailboxes, and BROKEN lampposts!)
    this.renderGroundProps(vpProps, minX, minY, maxX, maxY);
    NewYearSystem.renderGroundPropsDecor(this.ctx, vpProps, minX, minY, maxX, maxY, world.calendar, nightAlpha);

    // 9-guardrails. Real Soft Guardrails & Terminal Impact Attenuators (Металлические отбойники с ударогасителями)
    GuardrailRenderer.renderGuardrails(this.ctx, world, minX, minY, maxX, maxY, nightAlpha);

    // 9a. Gas Station Pump Islands & Dispensers
    GasStationRenderer.renderGroundPumpsAndIslands(this.ctx, world, player, nightAlpha);

    // 9b. Broken Traffic Lights (lying flat on the ground!)
    if (brokenProps.length > 0) {
      this.renderTrafficLights(world.intersections, brokenProps, minX, minY, maxX, maxY);
    }

    // 10. Birds on the ground
    if (groundBirds.length > 0) {
      this.renderBirds(groundBirds, world, minX, minY, maxX, maxY, nightAlpha);
    }

    // 11. Living Wildlife, Pasture Livestock & Urban Animals (Forest, Fields, City)
    if (world.animals && world.animals.length > 0) {
      AnimalRenderer.renderAnimals(this.ctx, world, minX, minY, maxX, maxY, nightAlpha, camera.zoom);
    }

    // 12. Pedestrians (Detailed realistic textures, weather-adaptive wardrobe & umbrellas)
    this.renderPedestrians(visiblePedestrians, world, camera.zoom);

    const ambientTempC = getOutsideTemperature(world, timeHour);

    // 2.5D occlusion: leaning walls/roofs of tall buildings must never swallow the player or their own vehicle,
    // and must hide lamps that are physically lower than the building.
    const occlusionHulls = this.collectBuildingOcclusionHulls(visibleBuildings, player);
    this.collectBuildingsToReveal(visibleVehicles, player, occlusionHulls);
    this.collectLampsUnderBuildings(vpProps, occlusionHulls);

    // 13. Player on Foot (if not inside vehicle and not inside train carriage or bus saloon)
    if (!player.isInVehicle && !player.insideCarId && !player.insideBusId) {
      this.renderPlayerPedestrian(player, false, ambientTempC);
    }

    // 13b. Remote Players on Foot (passengers inside a bus saloon are drawn later, on top of the bus)
    if (remotePlayers && remotePlayers.length > 0) {
      for (const rp of remotePlayers) {
        if (!rp.isInVehicle && !rp.insideBusId && !(rp as any).insideCarId) {
          this.renderPlayerPedestrian(rp as unknown as Player, true, ambientTempC);
        }
      }
    }

    // 13c. Under-Vehicle Ground Exhaust Smoke (rendered UNDER car chassis on asphalt)
    this.renderUnderVehicleParticles(frameParticles, world.cleanMode);

    // 14. Vehicles (Cars with dynamic wheels, lights & wipers)
    RailwayRenderer.renderCrossingDevices(this.ctx, world, minX, minY, maxX, maxY);
    this.renderVehicles(visibleVehicles, nightAlpha, camera.gridMode, player);

    // 14a-water. Surface Water Optics, Dispersive Wakes, Kelvin V-Wakes & Contour-Clipped Hull Submersion
    renderWaterSurfaceOpticsAndWakes(
      this.ctx,
      world,
      minX,
      minY,
      maxX,
      maxY,
      timeHour,
      nightAlpha,
      visibleVehicles,
      player,
      remotePlayers,
      visiblePedestrians,
      isFreezing
    );

    // 14-bus-player. Render Player inside bus saloon on top of bus interior floor & seats
    if (player.insideBusId) {
      this.renderPlayerPedestrian(player);
    }

    // 14-bus-remote. Other players riding inside a bus saloon, anchored to the local copy of that bus
    if (remotePlayers && remotePlayers.length > 0) {
      for (const rp of remotePlayers) {
        const anchored = this.resolveRemoteBusPassenger(rp, world);
        if (anchored) this.renderPlayerPedestrian(anchored as unknown as Player, true, ambientTempC);
      }
    }

    // 14-rail. Railway Rolling Stock (Locomotives, passenger coaches, freight cars)
    RailwayRenderer.renderRollingStock(this.ctx, world, minX, minY, maxX, maxY, nightAlpha, player);

    // 14-rail-player. Render Player inside train carriage on top of carriage interior floor
    if (player.insideCarId) {
      this.renderPlayerPedestrian(player);
    }

    // 14b. Gas Station Fuel Hoses (connected to hands or vehicle filler caps)
    GasStationRenderer.renderFuelHoses(this.ctx, world, player);

    // 14c. Physical Water Hose (connected to water truck / barrel trailer)
    WaterHoseRenderer.render(this.ctx, world, player);

    // 14d. Physical Towing Rope (connected between vehicles or held by player)
    TowRopeRenderer.render(this.ctx, world, player);

    // 14e. Mid-Layer Wheel Ground Particles (flying mud clods, dust clouds, tire smoke & spray)
    // Rendered AFTER vehicle chassis, but BEFORE vehicle cabins, building roofs, and trees!
    this.renderWheelGroundParticles(frameParticles, world.cleanMode);

    // 14f. Ballistic projectiles, tracers, ejected shell casings, impact marks & physiological aiming reticle
    renderWeaponWorldEffects(this.ctx, world, player, camera.zoom, visualPerfNow() * 0.001);

    const isRaining = world.weather === 'rain' || world.weather === 'storm';
    const isFog = world.weather === 'fog';
    const effectiveAlpha = Math.max(nightAlpha, isRaining ? 0.35 * weatherTransition : 0, isFog ? 0.45 * weatherTransition : 0);

    // 15. Render Vehicle Cabins, Roofs, and Roof attachments
    this.renderVehicleCabins(visibleVehicles, effectiveAlpha, camera.gridMode, player);

    // 15b. Street lamps / CCTV masts that stand behind a taller building's leaning wall (drawn UNDER the building)
    this.renderTallLampProps(vpProps, minX, minY, maxX, maxY, nightAlpha, world.calendar?.season, world, 'under');

    // 16. Building Roofs, Canopies, Balconies & Fire Escapes (viewport-culled against minX..maxY)
    this.renderBuildingRoofsAndCanopies(visibleBuildings, nightAlpha, player, world, minX, minY, maxX, maxY);

    // 16b. Tall Intact Props (Intact trees, and intact lampposts!)
    this.renderTreesAndTallProps(vpTrees, vpProps, minX, minY, maxX, maxY, nightAlpha, world.calendar?.season, world);

    // 16b2. Overhead Sagging Electrical Wires (СИП between poles and garage roofs), High-Voltage Power Lines (ЛЭП) & Overhead Water/Heat Pipe Bridges
    GarageCooperativeRenderer.renderOverheadWires(this.ctx, world, minX, minY, maxX, maxY);
    this.renderOverheadPowerLines(world, minX, minY, maxX, maxY, nightAlpha);
    this.renderWaterPipelines(world, minX, minY, maxX, maxY, nightAlpha, 'overhead');
    NewYearSystem.renderCityTreeLights(this.ctx, world, minX, minY, maxX, maxY, nightAlpha);
    NewYearSystem.renderOverheadFestoons(this.ctx, world, minX, minY, maxX, maxY, nightAlpha);

    // 16b3. Overhead Railway Electrification Catenary & Cantilevers
    RailwayRenderer.renderOverheadCatenary(this.ctx, world, minX, minY, maxX, maxY, nightAlpha);

    // 16b4. Authentic Railway Signals according to ISI (Инструкция по сигнализации)
    RailwaySignalingSystem.renderAllSignals(this.ctx, world, minX, minY, maxX, maxY, nightAlpha, player.x, player.y);

    // 16b5. Height gate beams hang above vehicles
    for (const prop of vpProps) {
      if (prop.type !== 'height_gate' || !prop.gateSpan || prop.isBroken) continue;
      this.ctx.save();
      this.ctx.translate(prop.x, prop.y);
      this.ctx.rotate(prop.angle);
      renderPropHeightGate(this.ctx, prop);
      this.ctx.restore();
    }

    // 16c. Intact Traffic Light Posts
    this.renderTrafficLights(world.intersections, intactProps, minX, minY, maxX, maxY, nightAlpha);

    // 16d. Canopy-Perched & Flying Birds
    if (flyingBirds.length > 0) {
      this.renderBirds(flyingBirds, world, minX, minY, maxX, maxY, nightAlpha);
    }

    // 16e. Unified Night Shroud, Extruded 3D World Shadows & Physical Lighting (Покров ночи, тени и чистый свет)
    this.renderLightmap(
      world,
      timeHour, 
      weatherTransition,
      visibleVehicles, 
      vpProps, 
      minX, minY, maxX, maxY,
      player,
      visibleBuildings,
      visiblePedestrians,
      vpTrees,
      remotePlayers
    );

    // 16e-labels. Static OSM/Overture place, street and district names (upright, readable above the map layers)
    this.renderWorldMapLabels(world, minX, minY, maxX, maxY, camera);

    // 16e-forest. Over-Canopy Forest Effects (High-altitude falling leaves, pine needles, birch catkins, snow rime, and night fireflies)
    if (canopyLitter.length > 0) {
      LitterSystem.renderLitterBatch(this.ctx, canopyLitter, nightAlpha);
    }
    ForestSystem.renderOverCanopyEffects(
      this.ctx,
      world,
      vpTrees,
      minX,
      minY,
      maxX,
      maxY,
      timeHour,
      nightAlpha
    );

    // 16e-mat. GPU Material G-Buffer Pass (Stamps exact material IDs & occluders so blue cars/roofs are NEVER treated as water)
    if (performanceConfig.enableGpuPostFx) {
      this.renderMaterialBuffer(
        world,
        player,
        camera,
        shakeX,
        shakeY,
        visibleBuildings,
        visibleVehicles,
        visiblePedestrians,
        vpTrees,
        vpProps,
        vpSidewalks,
        remotePlayers,
        minX,
        minY,
        maxX,
        maxY
      );
      this.materialUsedThisFrame = true;
    } else {
      this.materialUsedThisFrame = false;
    }

    // 16f. Procedural WebGL2 Volumetric Blackbody Fires (Ground fuel/oil pools, Engine Bay, Cabin, Fuel Tank & Flash lobes)
    this.renderActiveWorldFires(
      world,
      visibleVehicles,
      camera,
      minX, minY, maxX, maxY
    );

    // 17. Overhead Particles (Tractor Stack Exhaust, Engine Bay Steam/Smoke, Sparks, Debris)
    this.renderOverheadParticles(frameParticles, world.cleanMode);

    // 18. Optional AI Telemetry & Debug Visualizer
    if (trafficDiagnostics.debugOverlayEnabled) {
      this.renderAIDebugOverlay(world, visibleVehicles);
    }

    // 19. Creative Mode Active Placement Preview
    if (activePlacement && mouseWorldPos) {
      this.renderPlacementPreview(activePlacement, mouseWorldPos);
    }

    // 20. Multiplayer Overhead Nametags & Speech Bubbles (drawn above roofs/trees in world space)
    this.renderMultiplayerOverhead(player, remotePlayers, speechBubbles, world, camera);

    // 21. Softbody mesh overlay (G key or the «Игра» setting): drawn last, above every world layer
    if (camera.gridMode || getDisplaySettings().showSoftbodyMesh) {
      renderSoftbodyMeshOverlay(ctx, visibleVehicles, camera.zoom);
    }

    if (activeInteraction) {
      this.renderInteractionOutline(activeInteraction, camera, world);
    }

    ctx.restore();

    // Call dynamic weather overlay (Rain drops, ground ripples, volumetric fog, lightning bolts)
    this.renderWeatherOverlay(world, minX, minY, maxX, maxY, camera, timeHour, nightAlpha, visibleVehicles, isFreezing);

    // Render full physiological screen effects pass (Pain vignette, Shock desaturation, Frost cyan, Amber wave)
    if (performanceConfig.enableScreenEffects) screenEffectsSystem.render(ctx, this.width, this.height, player, world);
  }

  // --- GROUND & BASE TERRAIN ---
  private renderGround(ctx: CanvasRenderingContext2D, world: GameWorld, minX: number, minY: number, maxX: number, maxY: number) {
    TerrainRenderer.renderGround(ctx, world, minX, minY, maxX, maxY);
  }

  // --- ROADS, MARKINGS & CROSSWALKS ---
  private renderRoadsAndMarkings(
    ctx: CanvasRenderingContext2D,
    world: GameWorld,
    minX: number, minY: number, maxX: number, maxY: number,
    candidateRoads?: Road[],
    skipIntersections = false
  ) {
    const roads = candidateRoads || world.roads;
    const intersections = skipIntersections ? [] : world.intersections;
    const ww = getEffectiveWeatherWeights(world);
    const isAutumn = world.calendar?.season === 'autumn';
    const isSpring = world.calendar?.season === 'spring';
    const snowCover = ww.snowCover;
    const roadSnow = ww.roadSnowCover;
    const slush = ww.slushLevel;
    const surfWet = ww.surfaceWetness;
    const soilWet = ww.soilMoisture;
    const isFrozenGround = ww.iceFreezeProgress >= 0.55;
    const isSnowy = snowCover > 0.28;
    const isWet = surfWet > 0.14 && !isFrozenGround;
    const isMuddyDirt = (soilWet > 0.24 || isSpring) && !isFrozenGround && snowCover < 0.45;
    const wetDarkAlpha = Math.min(0.34, surfWet * 0.34);

    const junctionShapes = getJunctionShapes(world);
    const visibleJunctions: JunctionShape[] = [];
    if (!skipIntersections) {
      for (const shape of junctionShapes.values()) {
        if (shape.maxX + 40 >= minX && shape.minX - 40 <= maxX && shape.maxY + 40 >= minY && shape.minY - 40 <= maxY) visibleJunctions.push(shape);
      }
    }
    const tracePolyline = (p: number[]): void => {
      ctx.moveTo(p[0], p[1]);
      for (let i = 2; i < p.length; i += 2) ctx.lineTo(p[i], p[i + 1]);
    };
    const clipOut = (p: number[]): void => {
      ctx.beginPath();
      ctx.rect(minX - 1000, minY - 1000, maxX - minX + 2000, maxY - minY + 2000);
      tracePolyline(p);
      ctx.closePath();
      ctx.clip('evenodd');
    };
    const isCountryRoadSegment = (road: Road): boolean => hasFlatbodyStatics(world) && (road.y1 > 3500 || road.y2 > 3500 || road.x1 > 5400 || road.x2 > 5400 || road.x1 < 1200 || road.x2 < 1200 || (road.curvePoints !== undefined && road.curvePoints.some(p => p.y > 3500 || p.x > 5400 || p.x < 1200)));

    // 1. First Pass: Country Road Shoulders (Широкие многослойные обочины загородных дорог и трасс)
    const shoulderPattern = GameRenderer.getShoulderPattern(ctx);

    for (const road of roads) {
      if (road.isRoundabout || road.isBridge || (road.layer ?? 0) > 0) continue;
      const isCountry = hasFlatbodyStatics(world) && (road.y1 > 3500 || road.y2 > 3500 || road.x1 > 5400 || road.x2 > 5400 || road.x1 < 1200 || road.x2 < 1200 || (road.curvePoints && road.curvePoints.some(p => p.y > 3500 || p.x > 5400 || p.x < 1200)));
      if (!isCountry || isUrbanRoad(road, world.sidewalks)) continue;

      const isHighway = road.width >= 120;
      const shoulderW = isHighway ? 38 : 28; // Realistic wide shoulder ~2.5 - 3.5m in scale

      ctx.fillStyle = shoulderPattern;

      if (road.direction === 'horizontal') {
        const top = road.y1 - road.width / 2;
        if (road.x2 < minX || road.x1 > maxX || top + road.width + shoulderW < minY || top - shoulderW > maxY) continue;
        
        // 1a. Main wide crushed stone shoulder
        ctx.fillRect(road.x1, top - shoulderW, road.x2 - road.x1, road.width + shoulderW * 2);
        if (wetDarkAlpha > 0.03 && !isFrozenGround) {
          ctx.fillStyle = `rgba(14, 12, 9, ${wetDarkAlpha.toFixed(3)})`;
          ctx.fillRect(road.x1, top - shoulderW, road.x2 - road.x1, road.width + shoulderW * 2);
        }
        if (snowCover > 0.08) {
          const sAlpha = Math.min(0.88, Math.pow(Math.min(1, (snowCover - 0.06) / 0.8), 0.9) * 0.88);
          ctx.fillStyle = `rgba(232, 238, 245, ${sAlpha.toFixed(3)})`;
          ctx.fillRect(road.x1, top - shoulderW, road.x2 - road.x1, road.width + shoulderW * 2);
        }

        // 1b. Inner compacted dark edge strip adjacent to asphalt (прикромочная полоса 6px)
        ctx.fillStyle = isSnowy ? 'rgba(80, 90, 105, 0.40)' : (isWet ? 'rgba(22, 16, 10, 0.62)' : 'rgba(42, 36, 26, 0.45)');
        ctx.fillRect(road.x1, top - 6, road.x2 - road.x1, 6);
        ctx.fillRect(road.x1, top + road.width, road.x2 - road.x1, 6);

        // 1c. Outer verge transition to terrain grass (откос бровки кювета 8px)
        ctx.fillStyle = isSnowy
          ? `rgba(241, 245, 249, ${Math.min(0.82, snowCover * 0.9).toFixed(3)})`
          : (isAutumn ? 'rgba(85, 75, 45, 0.45)' : 'rgba(55, 68, 36, 0.35)');
        ctx.fillRect(road.x1, top - shoulderW, road.x2 - road.x1, 8);
        ctx.fillRect(road.x1, top + road.width + shoulderW - 8, road.x2 - road.x1, 8);

        ctx.fillStyle = shoulderPattern;
      } else if (road.direction === 'vertical') {
        const left = road.x1 - road.width / 2;
        if (left + road.width + shoulderW < minX || left - shoulderW > maxX || road.y2 < minY || road.y1 > maxY) continue;
        
        // 1a. Main wide shoulder
        ctx.fillRect(left - shoulderW, road.y1, road.width + shoulderW * 2, road.y2 - road.y1);
        if (wetDarkAlpha > 0.03 && !isFrozenGround) {
          ctx.fillStyle = `rgba(14, 12, 9, ${wetDarkAlpha.toFixed(3)})`;
          ctx.fillRect(left - shoulderW, road.y1, road.width + shoulderW * 2, road.y2 - road.y1);
        }
        if (snowCover > 0.08) {
          const sAlpha = Math.min(0.88, Math.pow(Math.min(1, (snowCover - 0.06) / 0.8), 0.9) * 0.88);
          ctx.fillStyle = `rgba(232, 238, 245, ${sAlpha.toFixed(3)})`;
          ctx.fillRect(left - shoulderW, road.y1, road.width + shoulderW * 2, road.y2 - road.y1);
        }

        // 1b. Inner compacted edge strip (6px)
        ctx.fillStyle = isSnowy ? 'rgba(80, 90, 105, 0.40)' : (isWet ? 'rgba(22, 16, 10, 0.62)' : 'rgba(42, 36, 26, 0.45)');
        ctx.fillRect(left - 6, road.y1, 6, road.y2 - road.y1);
        ctx.fillRect(left + road.width, road.y1, 6, road.y2 - road.y1);

        // 1c. Outer verge transition (8px)
        ctx.fillStyle = isSnowy
          ? `rgba(241, 245, 249, ${Math.min(0.82, snowCover * 0.9).toFixed(3)})`
          : (isAutumn ? 'rgba(85, 75, 45, 0.45)' : 'rgba(55, 68, 36, 0.35)');
        ctx.fillRect(left - shoulderW, road.y1, 8, road.y2 - road.y1);
        ctx.fillRect(left + road.width + shoulderW - 8, road.y1, 8, road.y2 - road.y1);

        ctx.fillStyle = shoulderPattern;
      } else if (road.curvePoints && road.curvePoints.length > 1) {
        const pts = road.curvePoints;
        const n = pts.length;
        const totalHalfW = road.width / 2 + shoulderW;
        ensureCurveScratchCapacity(n);
        const lx = scratchCurveLeftX;
        const ly = scratchCurveLeftY;
        const rx = scratchCurveRightX;
        const ry = scratchCurveRightY;

        for (let i = 0; i < n; i++) {
          let dx = 0, dy = 0;
          if (i === 0) { dx = pts[1].x - pts[0].x; dy = pts[1].y - pts[0].y; }
          else if (i === n - 1) { dx = pts[n - 1].x - pts[n - 2].x; dy = pts[n - 1].y - pts[n - 2].y; }
          else { dx = pts[i + 1].x - pts[i - 1].x; dy = pts[i + 1].y - pts[i - 1].y; }
          const len = Math.hypot(dx, dy) || 1;
          const nx = -dy / len;
          const ny = dx / len;
          lx[i] = pts[i].x - nx * totalHalfW;
          ly[i] = pts[i].y - ny * totalHalfW;
          rx[i] = pts[i].x + nx * totalHalfW;
          ry[i] = pts[i].y + ny * totalHalfW;
        }

        ctx.beginPath();
        ctx.moveTo(lx[0], ly[0]);
        for (let i = 1; i < n; i++) ctx.lineTo(lx[i], ly[i]);
        for (let i = n - 1; i >= 0; i--) ctx.lineTo(rx[i], ry[i]);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        safeArc(ctx, pts[0].x, pts[0].y, totalHalfW, 0, Math.PI * 2);
        safeArc(ctx, pts[n - 1].x, pts[n - 1].y, totalHalfW, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const dx = road.x2 - road.x1;
        const dy = road.y2 - road.y1;
        const len = Math.hypot(dx, dy);
        if (len >= 0.5) {
          const angle = Math.atan2(dy, dx);
          ctx.save();
          ctx.translate(road.x1, road.y1);
          ctx.rotate(angle);
          ctx.fillRect(0, -(road.width / 2 + shoulderW), len, road.width + shoulderW * 2);
          ctx.beginPath();
          safeArc(ctx, 0, 0, road.width / 2 + shoulderW, 0, Math.PI * 2);
          safeArc(ctx, len, 0, road.width / 2 + shoulderW, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }

    // 1c. The same shoulder along the curb returns of angled junctions
    for (const shape of visibleJunctions) {
      for (const curb of shape.curbs) {
        if (!curb.roads.every((r) => isCountryRoadSegment(r) && !isUrbanRoad(r, world.sidewalks))) continue;
        ctx.strokeStyle = shoulderPattern;
        ctx.lineWidth = 56;
        ctx.lineJoin = 'round';
        ctx.beginPath();
        tracePolyline(curb.line);
        ctx.stroke();
      }
    }

    // 1d. Gravel edge of country highways. Drawn before any asphalt, so a crossing
    // road covers it instead of being cut across at the junction.
    for (const road of roads) {
      if (road.isRoundabout) continue;

      if (!road.isDirt && !road.isGravel) {
        const isCountryRoad = hasFlatbodyStatics(world) && (road.y1 > 3500 || road.y2 > 3500 || road.x1 > 5500 || road.x2 > 5500 || road.x1 < 2000);
        if (isCountryRoad && !isUrbanRoad(road, world.sidewalks)) {
          const isHoriz = road.direction === 'horizontal';
          const halfW = road.width / 2;
          const shoulderW = 10;

          ctx.fillStyle = '#4a443a'; // Natural dusty gravel/crushed stone shoulder
          if (isHoriz) {
            const top = road.y1 - halfW;
            const bottom = road.y1 + halfW;
            if (!(road.x2 < minX || road.x1 > maxX || bottom + shoulderW < minY || top - shoulderW > maxY)) {
              // Top shoulder strip
              ctx.fillRect(road.x1, top - shoulderW, road.x2 - road.x1, shoulderW);
              // Bottom shoulder strip
              ctx.fillRect(road.x1, bottom, road.x2 - road.x1, shoulderW);

              // Coarse gravel stones along shoulder
              ctx.fillStyle = 'rgba(165, 155, 140, 0.45)';
              for (let sx = road.x1 + 12; sx < road.x2; sx += 48) {
                const seed = ((Math.floor(sx * 98765) ^ Math.floor(top * 54321)) >>> 0) % 5;
                if (seed < 3) {
                  ctx.fillRect(sx, top - shoulderW + 2, 4, 3);
                  ctx.fillRect(sx + 20, bottom + shoulderW - 5, 5, 3);
                }
              }
            }
          } else if (road.direction === 'vertical') {
            const left = road.x1 - halfW;
            const right = road.x1 + halfW;
            if (!(right + shoulderW < minX || left - shoulderW > maxX || road.y2 < minY || road.y1 > maxY)) {
              // Left shoulder strip
              ctx.fillRect(left - shoulderW, road.y1, shoulderW, road.y2 - road.y1);
              // Right shoulder strip
              ctx.fillRect(right, road.y1, shoulderW, road.y2 - road.y1);

              // Coarse gravel stones
              ctx.fillStyle = 'rgba(165, 155, 140, 0.45)';
              for (let sy = road.y1 + 12; sy < road.y2; sy += 48) {
                const seed = ((Math.floor(sy * 98765) ^ Math.floor(left * 54321)) >>> 0) % 5;
                if (seed < 3) {
                  ctx.fillRect(left - shoulderW + 2, sy, 3, 4);
                  ctx.fillRect(right + shoulderW - 5, sy + 20, 3, 5);
                }
              }
            }
          }
        }
      }
    }

    // 2. Second Pass: Main Road Surfaces with Rich Procedural Grain & Texture
    // Road ends inside an angled junction are left out: the outline drawn below replaces them.
    const macroAsphalt = GameRenderer.getAsphaltMacroPattern(ctx);
    const drawAsphaltWearBand = (
      x0: number,
      y0: number,
      w: number,
      h: number,
      lanes: number,
      isHorizDir: boolean,
      isCountrySeg: boolean
    ) => {
      if (macroAsphalt) {
        ctx.fillStyle = macroAsphalt;
        ctx.fillRect(x0, y0, w, h);
      }
      if (surfWet > 0.10 && !isFrozenGround) {
        ctx.fillStyle = `rgba(10, 12, 16, ${(Math.min(0.28, surfWet * 0.28)).toFixed(3)})`;
        ctx.fillRect(x0, y0, w, h);
      }

      const span = isHorizDir ? h : w;
      const laneSize = span / Math.max(1, lanes);
      const trackDark = roadSnow > 0.15 ? 0.28 : (surfWet > 0.14 && !isFrozenGround ? 0.24 : 0.17);
      const grad = isHorizDir
        ? ctx.createLinearGradient(x0, y0, x0, y0 + h)
        : ctx.createLinearGradient(x0, y0, x0 + w, y0);
      const centerSnowMix = Math.max(roadSnow, slush * 0.75);
      const sheenAlpha = surfWet > 0.14 && !isFrozenGround ? Math.min(0.14, (surfWet - 0.10) * 0.16) : 0;

      for (let l = 0; l < lanes; l++) {
        const lStart = (l * laneSize) / span;
        const lW = laneSize / span;
        const p = (t: number) => Math.max(0, Math.min(1, lStart + t * lW));

        // Left tire track (soft Gaussian-like darkening from rubber polish)
        grad.addColorStop(p(0.08), 'rgba(14, 15, 18, 0.00)');
        grad.addColorStop(p(0.24), `rgba(14, 15, 18, ${trackDark.toFixed(3)})`);
        grad.addColorStop(p(0.36), 'rgba(14, 15, 18, 0.02)');

        // Center between tires: faint dusty mineral strip or snow/slush ridge
        if (centerSnowMix > 0.08) {
          const sCol = slush > roadSnow * 0.8
            ? `rgba(176, 184, 194, ${(Math.min(0.30, centerSnowMix * 0.32)).toFixed(3)})`
            : `rgba(228, 234, 240, ${(Math.min(0.34, centerSnowMix * 0.36)).toFixed(3)})`;
          grad.addColorStop(p(0.50), sCol);
        } else {
          grad.addColorStop(p(0.47), 'rgba(128, 124, 118, 0.07)');
          grad.addColorStop(p(0.50), 'rgba(20, 20, 22, 0.06)'); // faint engine oil centerline
          grad.addColorStop(p(0.53), 'rgba(128, 124, 118, 0.07)');
        }

        // Right tire track
        grad.addColorStop(p(0.64), 'rgba(14, 15, 18, 0.02)');
        grad.addColorStop(p(0.76), `rgba(14, 15, 18, ${trackDark.toFixed(3)})`);
        grad.addColorStop(p(0.92), 'rgba(14, 15, 18, 0.00)');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(x0, y0, w, h);

      // Wet differential specular sheen along polished wheel tracks
      if (sheenAlpha > 0.01) {
        const sGrad = isHorizDir
          ? ctx.createLinearGradient(x0, y0, x0, y0 + h)
          : ctx.createLinearGradient(x0, y0, x0 + w, y0);
        for (let l = 0; l < lanes; l++) {
          const lStart = (l * laneSize) / span;
          const lW = laneSize / span;
          const p = (t: number) => Math.max(0, Math.min(1, lStart + t * lW));
          sGrad.addColorStop(p(0.14), 'rgba(175, 196, 218, 0)');
          sGrad.addColorStop(p(0.24), `rgba(175, 196, 218, ${sheenAlpha.toFixed(3)})`);
          sGrad.addColorStop(p(0.34), 'rgba(175, 196, 218, 0)');
          sGrad.addColorStop(p(0.66), 'rgba(175, 196, 218, 0)');
          sGrad.addColorStop(p(0.76), `rgba(175, 196, 218, ${sheenAlpha.toFixed(3)})`);
          sGrad.addColorStop(p(0.86), 'rgba(175, 196, 218, 0)');
        }
        ctx.fillStyle = sGrad;
        ctx.fillRect(x0, y0, w, h);
      }

      // Soft dusty grime / grit fade along road margins (replaces razor-sharp edge line)
      const edgePx = Math.min(span * 0.22, isCountrySeg ? 12 : 9);
      if (snowCover > 0.12 || roadSnow > 0.06) {
        const bermAlpha = Math.min(0.60, Math.max(snowCover * 0.52, roadSnow * 0.68));
        const eGrad = isHorizDir
          ? ctx.createLinearGradient(x0, y0, x0, y0 + h)
          : ctx.createLinearGradient(x0, y0, x0 + w, y0);
        const f = Math.min(0.25, (edgePx * 0.85) / span);
        eGrad.addColorStop(0, `rgba(232, 238, 244, ${bermAlpha.toFixed(3)})`);
        eGrad.addColorStop(f, 'rgba(232, 238, 244, 0)');
        eGrad.addColorStop(1 - f, 'rgba(232, 238, 244, 0)');
        eGrad.addColorStop(1, `rgba(232, 238, 244, ${bermAlpha.toFixed(3)})`);
        ctx.fillStyle = eGrad;
        ctx.fillRect(x0, y0, w, h);
      } else {
        const eGrad = isHorizDir
          ? ctx.createLinearGradient(x0, y0, x0, y0 + h)
          : ctx.createLinearGradient(x0, y0, x0 + w, y0);
        const f = Math.min(0.25, edgePx / span);
        const edgeCol = isCountrySeg ? 'rgba(92, 82, 66, 0.28)' : 'rgba(28, 29, 32, 0.28)';
        const edgeClear = isCountrySeg ? 'rgba(92, 82, 66, 0)' : 'rgba(28, 29, 32, 0)';
        eGrad.addColorStop(0, edgeCol);
        eGrad.addColorStop(f, edgeClear);
        eGrad.addColorStop(1 - f, edgeClear);
        eGrad.addColorStop(1, edgeCol);
        ctx.fillStyle = eGrad;
        ctx.fillRect(x0, y0, w, h);
      }
    };

    ctx.save();
    for (const shape of visibleJunctions) shape.surfaceStrips.forEach(clipOut);
    for (const road of roads) {
      if (road.isRoundabout) continue; // Roundabouts rendered with dedicated circular geometry
      const isHoriz = road.direction === 'horizontal';
      const isCountry = hasFlatbodyStatics(world) && (road.y1 > 3500 || road.y2 > 3500 || road.x1 > 5400 || road.x2 > 5400 || road.x1 < 1200 || road.x2 < 1200 || (road.curvePoints && road.curvePoints.some(p => p.y > 3500 || p.x > 5400 || p.x < 1200)));
      
      if (road.isDirt) {
        ctx.fillStyle = isMuddyDirt
          ? GameRenderer.getWetDirtPattern(ctx)
          : GameRenderer.getDirtPattern(ctx);
      } else if (road.isGravel) {
        ctx.fillStyle = GameRenderer.getGravelPattern(ctx);
      } else if (road.surface === 'concrete_plates') {
        ctx.fillStyle = '#6b7280';
      } else if (isCountry) {
        ctx.fillStyle = GameRenderer.getCountryAsphaltPattern(ctx);
      } else {
        ctx.fillStyle = GameRenderer.getAsphaltPattern(ctx);
      }

      if (isHoriz) {
        const top = road.y1 - road.width / 2;
        if (road.x2 < minX || road.x1 > maxX || top + road.width < minY || top > maxY) continue;
        ctx.fillRect(road.x1, top, road.x2 - road.x1, road.width);

        // Detailed realistic 3D dirt road texturing (extruded soil berms, sunken wheel ruts, water puddles, and organic crown)
        if (road.isDirt) {
          const rutY1 = road.y1 - road.width * 0.26;
          const rutY2 = road.y1 + road.width * 0.16;
          const rLen = road.x2 - road.x1;

          // 1. Raised outer soil berms squeezed beside each wheel rut
          ctx.fillStyle = isSnowy ? '#64748b' : (isMuddyDirt ? '#322013' : '#5e432f');
          ctx.fillRect(road.x1, rutY1 - 2.2, rLen, 2.2);
          ctx.fillRect(road.x1, rutY1 + 7.0, rLen, 2.4);
          ctx.fillRect(road.x1, rutY2 - 2.2, rLen, 2.2);
          ctx.fillRect(road.x1, rutY2 + 7.0, rLen, 2.4);

          // 2. Sunken compacted wheel rut floor
          ctx.fillStyle = isSnowy ? '#334155' : (isMuddyDirt ? '#150c06' : '#312116');
          ctx.fillRect(road.x1, rutY1, rLen, 7);
          ctx.fillRect(road.x1, rutY2, rLen, 7);

          // 3. Directional 3D north-wall inner trench shadow (NW sun casts shadow onto top inner wall of rut)
          ctx.fillStyle = 'rgba(6, 3, 1, 0.55)';
          ctx.fillRect(road.x1, rutY1, rLen, 2.2);
          ctx.fillRect(road.x1, rutY2, rLen, 2.2);

          // 4. Sunlit south-wall rim of the rut
          ctx.fillStyle = isMuddyDirt ? 'rgba(186, 218, 244, 0.22)' : 'rgba(128, 94, 68, 0.32)';
          ctx.fillRect(road.x1, rutY1 + 5.6, rLen, 1.4);
          ctx.fillRect(road.x1, rutY2 + 5.6, rLen, 1.4);

          // 5. Standing turbid rainwater ribbons & glossy specular reflections inside ruts when wet
          if (isMuddyDirt) {
            for (let rx = road.x1 + 14; rx < road.x2 - 24; rx += 52) {
              const pSeed = GameRenderer.roadNoisePRNG(Math.floor(rx), Math.floor(road.y1), 4101);
              if (pSeed > 0.25) {
                const pw = 16 + pSeed * 22;
                const py = (pSeed > 0.62 ? rutY1 : rutY2) + 3.5;
                // Turbid water body in rut
                ctx.fillStyle = 'rgba(58, 74, 88, 0.52)';
                ctx.beginPath();
                ctx.ellipse(rx + pw * 0.5, py, pw * 0.5, 2.4, 0, 0, Math.PI * 2);
                ctx.fill();
                // Crisp sky reflection ribbon
                ctx.fillStyle = 'rgba(186, 224, 250, 0.36)';
                ctx.beginPath();
                ctx.ellipse(rx + pw * 0.45, py - 0.5, pw * 0.34, 1.1, 0, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }

          // 6. Organic broken center grass/soil crown between ruts (no longer a solid plastic rectangle)
          const crownShadow = isSnowy ? 'rgba(148, 163, 184, 0.5)' : 'rgba(20, 14, 8, 0.42)';
          const crownBase = isSnowy ? '#cbd5e1' : (isAutumn ? '#6e4e1c' : (isMuddyDirt ? '#2f3f1b' : '#465929'));
          const crownTop = isSnowy ? '#f1f5f9' : (isAutumn ? '#876226' : (isMuddyDirt ? '#3c5023' : '#556c33'));
          for (let rx = road.x1 + 6; rx < road.x2 - 8; rx += 14) {
            const cRand = GameRenderer.roadNoisePRNG(Math.floor(rx), Math.floor(road.y1), 4202);
            if (cRand < 0.14) continue; // Natural bare-earth gaps where tires crossed the crown
            const cw = 6 + cRand * 6;
            const cy = road.y1 - 1 + (cRand - 0.5) * 2.2;
            ctx.fillStyle = crownShadow;
            ctx.beginPath();
            ctx.ellipse(rx + 0.8, cy + 1.0, cw * 0.65, 3.4, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = crownBase;
            ctx.beginPath();
            ctx.ellipse(rx, cy, cw * 0.6, 3.0, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = crownTop;
            ctx.beginPath();
            ctx.ellipse(rx - 0.5, cy - 0.5, cw * 0.35, 1.6, 0, 0, Math.PI * 2);
            ctx.fill();
          }

          // 7. Ragged 3D edge soil & grass tufts along road margins
          for (let rx = road.x1 + 10; rx < road.x2; rx += 28) {
            const eRand = GameRenderer.roadNoisePRNG(Math.floor(rx), Math.floor(top), 4303);
            const r1 = 2.8 + eRand * 2.6;
            ctx.fillStyle = 'rgba(15, 10, 5, 0.45)';
            ctx.beginPath();
            ctx.arc(rx + 0.8, top + 1.2, r1, 0, Math.PI * 2);
            ctx.arc(rx + 14.8, top + road.width - 0.4, r1, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = isSnowy ? '#e2e8f0' : (isAutumn ? '#78521a' : (isMuddyDirt ? '#33441e' : '#4a5e2c'));
            ctx.beginPath();
            ctx.arc(rx, top + 0.5, r1, 0, Math.PI * 2);
            ctx.arc(rx + 14, top + road.width - 1, r1, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (!road.isGravel && road.surface !== 'concrete_plates') {
          drawAsphaltWearBand(road.x1, top, road.x2 - road.x1, road.width, road.lanes || 2, true, isCountry);
        } else if (!road.isGravel && surfWet > 0.10 && !isFrozenGround) {
          ctx.fillStyle = `rgba(10, 14, 20, ${(Math.min(0.26, surfWet * 0.26)).toFixed(3)})`;
          ctx.fillRect(road.x1, top, road.x2 - road.x1, road.width);
        }
      } else if (road.direction === 'vertical') {
        const left = road.x1 - road.width / 2;
        if (left + road.width < minX || left > maxX || road.y2 < minY || road.y1 > maxY) continue;
        ctx.fillRect(left, road.y1, road.width, road.y2 - road.y1);

        // Detailed realistic 3D dirt road texturing (vertical)
        if (road.isDirt) {
          const rutX1 = road.x1 - road.width * 0.26;
          const rutX2 = road.x1 + road.width * 0.16;
          const rLen = road.y2 - road.y1;

          // 1. Raised outer soil berms squeezed beside each wheel rut
          ctx.fillStyle = isSnowy ? '#64748b' : (isMuddyDirt ? '#322013' : '#5e432f');
          ctx.fillRect(rutX1 - 2.2, road.y1, 2.2, rLen);
          ctx.fillRect(rutX1 + 7.0, road.y1, 2.4, rLen);
          ctx.fillRect(rutX2 - 2.2, road.y1, 2.2, rLen);
          ctx.fillRect(rutX2 + 7.0, road.y1, 2.4, rLen);

          // 2. Sunken compacted wheel rut floor
          ctx.fillStyle = isSnowy ? '#334155' : (isMuddyDirt ? '#150c06' : '#312116');
          ctx.fillRect(rutX1, road.y1, 7, rLen);
          ctx.fillRect(rutX2, road.y1, 7, rLen);

          // 3. Directional 3D west-wall inner trench shadow (NW sun casts shadow onto left inner wall of rut)
          ctx.fillStyle = 'rgba(6, 3, 1, 0.55)';
          ctx.fillRect(rutX1, road.y1, 2.2, rLen);
          ctx.fillRect(rutX2, road.y1, 2.2, rLen);

          // 4. Sunlit east-wall rim of the rut
          ctx.fillStyle = isMuddyDirt ? 'rgba(186, 218, 244, 0.22)' : 'rgba(128, 94, 68, 0.32)';
          ctx.fillRect(rutX1 + 5.6, road.y1, 1.4, rLen);
          ctx.fillRect(rutX2 + 5.6, road.y1, 1.4, rLen);

          // 5. Standing turbid rainwater ribbons & glossy specular reflections inside ruts when wet
          if (isMuddyDirt) {
            for (let ry = road.y1 + 14; ry < road.y2 - 24; ry += 52) {
              const pSeed = GameRenderer.roadNoisePRNG(Math.floor(road.x1), Math.floor(ry), 4401);
              if (pSeed > 0.25) {
                const ph = 16 + pSeed * 22;
                const px = (pSeed > 0.62 ? rutX1 : rutX2) + 3.5;
                ctx.fillStyle = 'rgba(58, 74, 88, 0.52)';
                ctx.beginPath();
                ctx.ellipse(px, ry + ph * 0.5, 2.4, ph * 0.5, 0, 0, Math.PI * 2);
                ctx.fill();
                ctx.fillStyle = 'rgba(186, 224, 250, 0.36)';
                ctx.beginPath();
                ctx.ellipse(px - 0.5, ry + ph * 0.45, 1.1, ph * 0.34, 0, 0, Math.PI * 2);
                ctx.fill();
              }
            }
          }

          // 6. Organic broken center grass/soil crown between ruts
          const crownShadow = isSnowy ? 'rgba(148, 163, 184, 0.5)' : 'rgba(20, 14, 8, 0.42)';
          const crownBase = isSnowy ? '#cbd5e1' : (isAutumn ? '#6e4e1c' : (isMuddyDirt ? '#2f3f1b' : '#465929'));
          const crownTop = isSnowy ? '#f1f5f9' : (isAutumn ? '#876226' : (isMuddyDirt ? '#3c5023' : '#556c33'));
          for (let ry = road.y1 + 6; ry < road.y2 - 8; ry += 14) {
            const cRand = GameRenderer.roadNoisePRNG(Math.floor(road.x1), Math.floor(ry), 4502);
            if (cRand < 0.14) continue;
            const ch = 6 + cRand * 6;
            const cx = road.x1 - 1 + (cRand - 0.5) * 2.2;
            ctx.fillStyle = crownShadow;
            ctx.beginPath();
            ctx.ellipse(cx + 1.0, ry + 0.8, 3.4, ch * 0.65, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = crownBase;
            ctx.beginPath();
            ctx.ellipse(cx, ry, 3.0, ch * 0.6, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = crownTop;
            ctx.beginPath();
            ctx.ellipse(cx - 0.5, ry - 0.5, 1.6, ch * 0.35, 0, 0, Math.PI * 2);
            ctx.fill();
          }

          // 7. Ragged 3D edge soil & grass tufts along road margins
          for (let ry = road.y1 + 10; ry < road.y2; ry += 28) {
            const eRand = GameRenderer.roadNoisePRNG(Math.floor(left), Math.floor(ry), 4603);
            const r1 = 2.8 + eRand * 2.6;
            ctx.fillStyle = 'rgba(15, 10, 5, 0.45)';
            ctx.beginPath();
            ctx.arc(left + 1.2, ry + 0.8, r1, 0, Math.PI * 2);
            ctx.arc(left + road.width - 0.4, ry + 14.8, r1, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = isSnowy ? '#e2e8f0' : (isAutumn ? '#78521a' : (isMuddyDirt ? '#33441e' : '#4a5e2c'));
            ctx.beginPath();
            ctx.arc(left + 0.5, ry, r1, 0, Math.PI * 2);
            ctx.arc(left + road.width - 1, ry + 14, r1, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (!road.isGravel && road.surface !== 'concrete_plates') {
          drawAsphaltWearBand(left, road.y1, road.width, road.y2 - road.y1, road.lanes || 2, false, isCountry);
        } else if (!road.isGravel && surfWet > 0.10 && !isFrozenGround) {
          ctx.fillStyle = `rgba(10, 14, 20, ${(Math.min(0.26, surfWet * 0.26)).toFixed(3)})`;
          ctx.fillRect(left, road.y1, road.width, road.y2 - road.y1);
        }
      } else if (road.curvePoints && road.curvePoints.length > 1) {
        // True Bezier Curved Road Segment (Ribbon mesh with smooth normals)
        const pts = road.curvePoints;
        const n = pts.length;
        const halfW = road.width / 2;

        let minPX = Infinity, maxPX = -Infinity, minPY = Infinity, maxPY = -Infinity;
        for (let i = 0; i < n; i++) {
          if (pts[i].x < minPX) minPX = pts[i].x;
          if (pts[i].x > maxPX) maxPX = pts[i].x;
          if (pts[i].y < minPY) minPY = pts[i].y;
          if (pts[i].y > maxPY) maxPY = pts[i].y;
        }
        if (maxPX + halfW >= minX && minPX - halfW <= maxX && maxPY + halfW >= minY && minPY - halfW <= maxY) {
          ensureCurveScratchCapacity(n);
          const lx = scratchCurveLeftX;
          const ly = scratchCurveLeftY;
          const rx = scratchCurveRightX;
          const ry = scratchCurveRightY;

          for (let i = 0; i < n; i++) {
            let dx = 0, dy = 0;
            if (i === 0) {
              dx = pts[1].x - pts[0].x;
              dy = pts[1].y - pts[0].y;
            } else if (i === n - 1) {
              dx = pts[n - 1].x - pts[n - 2].x;
              dy = pts[n - 1].y - pts[n - 2].y;
            } else {
              dx = pts[i + 1].x - pts[i - 1].x;
              dy = pts[i + 1].y - pts[i - 1].y;
            }
            const len = Math.hypot(dx, dy) || 1;
            const nx = -dy / len;
            const ny = dx / len;

            lx[i] = pts[i].x - nx * halfW;
            ly[i] = pts[i].y - ny * halfW;
            rx[i] = pts[i].x + nx * halfW;
            ry[i] = pts[i].y + ny * halfW;
          }

          ctx.beginPath();
          ctx.moveTo(lx[0], ly[0]);
          for (let i = 1; i < n; i++) {
            ctx.lineTo(lx[i], ly[i]);
          }
          for (let i = n - 1; i >= 0; i--) {
            ctx.lineTo(rx[i], ry[i]);
          }
          ctx.closePath();
          ctx.fill();

          // Rounded endcaps
          ctx.beginPath();
          safeArc(ctx, pts[0].x, pts[0].y, halfW, 0, Math.PI * 2);
          safeArc(ctx, pts[n - 1].x, pts[n - 1].y, halfW, 0, Math.PI * 2);
          ctx.fill();

          if (road.isDirt) {
            // 1. Extruded outer soil berms along curved wheel ruts
            ctx.strokeStyle = isSnowy ? '#64748b' : (isMuddyDirt ? '#322013' : '#5e432f');
            ctx.lineWidth = 10.5;
            ctx.beginPath();
            for (let i = 0; i < n; i++) {
              const p = pts[i];
              const rxPos = p.x + (lx[i] - p.x) * 0.54;
              const ryPos = p.y + (ly[i] - p.y) * 0.54;
              if (i === 0) ctx.moveTo(rxPos, ryPos);
              else ctx.lineTo(rxPos, ryPos);
            }
            ctx.stroke();

            ctx.beginPath();
            for (let i = 0; i < n; i++) {
              const p = pts[i];
              const rxPos = p.x + (rx[i] - p.x) * 0.54;
              const ryPos = p.y + (ry[i] - p.y) * 0.54;
              if (i === 0) ctx.moveTo(rxPos, ryPos);
              else ctx.lineTo(rxPos, ryPos);
            }
            ctx.stroke();

            // 2. Sunken dark mud/soil wheel ruts
            ctx.strokeStyle = isSnowy ? '#334155' : (isMuddyDirt ? '#150c06' : '#312116');
            ctx.lineWidth = 6.5;
            ctx.beginPath();
            for (let i = 0; i < n; i++) {
              const p = pts[i];
              const rxPos = p.x + (lx[i] - p.x) * 0.54;
              const ryPos = p.y + (ly[i] - p.y) * 0.54;
              if (i === 0) ctx.moveTo(rxPos, ryPos);
              else ctx.lineTo(rxPos, ryPos);
            }
            ctx.stroke();

            ctx.beginPath();
            for (let i = 0; i < n; i++) {
              const p = pts[i];
              const rxPos = p.x + (rx[i] - p.x) * 0.54;
              const ryPos = p.y + (ry[i] - p.y) * 0.54;
              if (i === 0) ctx.moveTo(rxPos, ryPos);
              else ctx.lineTo(rxPos, ryPos);
            }
            ctx.stroke();

            // 3. Wet water sheen inside curved ruts
            if (isMuddyDirt) {
              ctx.strokeStyle = 'rgba(180, 218, 246, 0.28)';
              ctx.lineWidth = 2.0;
              ctx.setLineDash([14, 18]);
              ctx.beginPath();
              for (let i = 0; i < n; i++) {
                const p = pts[i];
                const rxPos = p.x + (lx[i] - p.x) * 0.54;
                const ryPos = p.y + (ly[i] - p.y) * 0.54;
                if (i === 0) ctx.moveTo(rxPos, ryPos);
                else ctx.lineTo(rxPos, ryPos);
              }
              ctx.stroke();
              ctx.beginPath();
              for (let i = 0; i < n; i++) {
                const p = pts[i];
                const rxPos = p.x + (rx[i] - p.x) * 0.54;
                const ryPos = p.y + (ry[i] - p.y) * 0.54;
                if (i === 0) ctx.moveTo(rxPos, ryPos);
                else ctx.lineTo(rxPos, ryPos);
              }
              ctx.stroke();
              ctx.setLineDash([]);
            }

            // 4. Organic broken center grass ridge
            ctx.strokeStyle = isSnowy ? '#cbd5e1' : (isAutumn ? '#6e4e1c' : (isMuddyDirt ? '#2f3f1b' : '#465929'));
            ctx.lineWidth = 6.5;
            ctx.setLineDash([12, 5]);
            ctx.beginPath();
            ctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < n; i++) ctx.lineTo(pts[i].x, pts[i].y);
            ctx.stroke();
            ctx.setLineDash([]);
          } else if (!road.isGravel) {
            // Anti-tiling macro weathering & wetness over curved road ribbon
            if (road.surface !== 'concrete_plates' && macroAsphalt) {
              ctx.fillStyle = macroAsphalt;
              ctx.beginPath();
              ctx.moveTo(lx[0], ly[0]);
              for (let i = 1; i < n; i++) ctx.lineTo(lx[i], ly[i]);
              for (let i = n - 1; i >= 0; i--) ctx.lineTo(rx[i], ry[i]);
              ctx.closePath();
              ctx.fill();
            }
            if (surfWet > 0.10 && !isFrozenGround && road.surface !== 'concrete_plates') {
              ctx.fillStyle = `rgba(10, 12, 16, ${(Math.min(0.28, surfWet * 0.28)).toFixed(3)})`;
              ctx.beginPath();
              ctx.moveTo(lx[0], ly[0]);
              for (let i = 1; i < n; i++) ctx.lineTo(lx[i], ly[i]);
              for (let i = n - 1; i >= 0; i--) ctx.lineTo(rx[i], ry[i]);
              ctx.closePath();
              ctx.fill();
            }

            // Soft feathered tire wear curves along bends (outer halo + inner track + optional wet sheen)
            const traceSideCurve = (arrX: Float64Array, arrY: Float64Array, frac: number) => {
              ctx.beginPath();
              for (let i = 0; i < n; i++) {
                const p = pts[i];
                const px = p.x + (arrX[i] - p.x) * frac;
                const py = p.y + (arrY[i] - p.y) * frac;
                if (i === 0) ctx.moveTo(px, py);
                else ctx.lineTo(px, py);
              }
              ctx.stroke();
            };
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            const cTrackAlpha = roadSnow > 0.15 ? 0.22 : (surfWet > 0.14 && !isFrozenGround ? 0.20 : 0.14);
            ctx.strokeStyle = `rgba(14, 15, 18, ${(cTrackAlpha * 0.45).toFixed(3)})`;
            ctx.lineWidth = Math.max(8, road.width * 0.18);
            traceSideCurve(lx, ly, 0.46);
            traceSideCurve(rx, ry, 0.46);
            ctx.strokeStyle = `rgba(14, 15, 18, ${cTrackAlpha.toFixed(3)})`;
            ctx.lineWidth = Math.max(4, road.width * 0.09);
            traceSideCurve(lx, ly, 0.46);
            traceSideCurve(rx, ry, 0.46);

            if (surfWet > 0.14 && !isFrozenGround && road.surface !== 'concrete_plates') {
              ctx.strokeStyle = `rgba(175, 196, 218, ${(Math.min(0.12, (surfWet - 0.10) * 0.14)).toFixed(3)})`;
              ctx.lineWidth = Math.max(3, road.width * 0.06);
              traceSideCurve(lx, ly, 0.46);
              traceSideCurve(rx, ry, 0.46);
            }

            // Soft dusty grime along curved edges
            if (road.surface !== 'concrete_plates') {
              ctx.strokeStyle = isCountry ? 'rgba(92, 82, 66, 0.18)' : 'rgba(24, 25, 28, 0.20)';
              ctx.lineWidth = 7;
              traceSideCurve(lx, ly, 0.94);
              traceSideCurve(rx, ry, 0.94);
            }

            if (road.surface === 'concrete_plates') {
              // Transverse concrete slab joints & subtle center expansion seam
              if (surfWet > 0.10 && !isFrozenGround) {
                ctx.fillStyle = `rgba(15, 23, 32, ${(Math.min(0.24, surfWet * 0.24)).toFixed(3)})`;
                ctx.beginPath();
                ctx.moveTo(lx[0], ly[0]);
                for (let i = 1; i < n; i++) ctx.lineTo(lx[i], ly[i]);
                for (let i = n - 1; i >= 0; i--) ctx.lineTo(rx[i], ry[i]);
                ctx.closePath();
                ctx.fill();
              }
              ctx.strokeStyle = 'rgba(30, 35, 42, 0.55)';
              ctx.lineWidth = 1.6;
              ctx.beginPath();
              for (let i = 1; i < n - 1; i++) {
                const p = pts[i];
                if (p.x < minX - halfW || p.x > maxX + halfW || p.y < minY - halfW || p.y > maxY + halfW) continue;
                ctx.moveTo(lx[i], ly[i]);
                ctx.lineTo(rx[i], ry[i]);
              }
              ctx.stroke();
              // Longitudinal center slab seam
              ctx.strokeStyle = 'rgba(24, 28, 34, 0.42)';
              ctx.lineWidth = 1.4;
              ctx.beginPath();
              ctx.moveTo(pts[0].x, pts[0].y);
              for (let i = 1; i < n; i++) ctx.lineTo(pts[i].x, pts[i].y);
              ctx.stroke();
            } else if (road.surface === 'patched_asphalt' || road.surface === 'rough_asphalt') {
              const isRough = road.surface === 'rough_asphalt';
              if (isRough) {
                // Slightly deeper worn wheel ruts on rough rural asphalt
                ctx.strokeStyle = 'rgba(12, 13, 16, 0.22)';
                ctx.lineWidth = Math.max(7, road.width * 0.14);
                traceSideCurve(lx, ly, 0.46);
                traceSideCurve(rx, ry, 0.46);
              }
              // Deterministic viewport-culled milled patches and branched bitumen cracks
              for (let i = 1; i < n - 1; i++) {
                const p = pts[i];
                if (p.x < minX - halfW || p.x > maxX + halfW || p.y < minY - halfW || p.y > maxY + halfW) continue;
                const seed = ((Math.floor(p.x * 73856093) ^ Math.floor(p.y * 19349663) ^ (i * 83492791)) >>> 0);
                if (!isRough && (seed % 3 === 0)) continue;
                const dx = pts[i + 1].x - pts[i - 1].x;
                const dy = pts[i + 1].y - pts[i - 1].y;
                const ang = Math.atan2(dy, dx);
                const lat = (((seed >> 4) % 100) / 100 - 0.5) * (road.width * 0.58);
                const px = p.x - Math.sin(ang) * lat;
                const py = p.y + Math.cos(ang) * lat;
                const kind = seed % (isRough ? 3 : 2);
                if (kind === 0) {
                  // Slightly irregular road-aligned milled repair patch with dark tarred seam
                  const pw = 18 + (seed % 28);
                  const ph = 10 + ((seed >> 3) % 15);
                  const jitter = (idx: number) => (GameRenderer.roadNoisePRNG(seed, idx, 6101) - 0.5) * 3.2;
                  const toneVar = (seed >> 7) % 3;
                  const patchFill = toneVar === 0
                    ? 'rgba(38, 39, 43, 0.52)'
                    : (toneVar === 1 ? 'rgba(66, 65, 62, 0.38)' : 'rgba(48, 49, 52, 0.42)');
                  ctx.save();
                  ctx.translate(px, py);
                  ctx.rotate(ang);
                  ctx.beginPath();
                  ctx.moveTo(-pw / 2 + jitter(1), -ph / 2 + jitter(2));
                  ctx.lineTo(jitter(3), -ph / 2 + jitter(4));
                  ctx.lineTo(pw / 2 + jitter(5), -ph / 2 + jitter(6));
                  ctx.lineTo(pw / 2 + jitter(7), jitter(8));
                  ctx.lineTo(pw / 2 + jitter(9), ph / 2 + jitter(10));
                  ctx.lineTo(jitter(11), ph / 2 + jitter(12));
                  ctx.lineTo(-pw / 2 + jitter(13), ph / 2 + jitter(14));
                  ctx.lineTo(-pw / 2 + jitter(15), jitter(16));
                  ctx.closePath();
                  ctx.fillStyle = patchFill;
                  ctx.fill();
                  ctx.strokeStyle = 'rgba(22, 23, 26, 0.36)';
                  ctx.lineWidth = 1.2;
                  ctx.stroke();
                  ctx.restore();
                } else {
                  // Organic multi-segment bitumen crack with subtle recessed lip
                  let cx = px - Math.cos(ang) * 8;
                  let cy = py - Math.sin(ang) * 8;
                  const steps = isRough ? 6 : 4;
                  const ptsCrack: Array<[number, number]> = [[cx, cy]];
                  let heading = ang + (GameRenderer.roadNoisePRNG(seed, 21, 6201) - 0.5) * 2.4;
                  for (let s = 0; s < steps; s++) {
                    heading += (GameRenderer.roadNoisePRNG(seed, 30 + s, 6202) - 0.5) * 1.1;
                    const stepLen = 3.5 + GameRenderer.roadNoisePRNG(seed, 40 + s, 6203) * 4.5;
                    cx += Math.cos(heading) * stepLen;
                    cy += Math.sin(heading) * stepLen;
                    ptsCrack.push([cx, cy]);
                  }
                  ctx.beginPath();
                  ctx.moveTo(ptsCrack[0][0] + 0.5, ptsCrack[0][1] + 0.5);
                  for (let s = 1; s < ptsCrack.length; s++) ctx.lineTo(ptsCrack[s][0] + 0.5, ptsCrack[s][1] + 0.5);
                  ctx.strokeStyle = 'rgba(130, 130, 128, 0.14)';
                  ctx.lineWidth = isRough ? 2.1 : 1.6;
                  ctx.stroke();
                  ctx.beginPath();
                  ctx.moveTo(ptsCrack[0][0], ptsCrack[0][1]);
                  for (let s = 1; s < ptsCrack.length; s++) ctx.lineTo(ptsCrack[s][0], ptsCrack[s][1]);
                  ctx.strokeStyle = isRough ? 'rgba(20, 21, 24, 0.62)' : 'rgba(24, 25, 28, 0.46)';
                  ctx.lineWidth = isRough ? 1.4 : 1.05;
                  ctx.stroke();
                }
              }
            }
          }
        }
      } else {
        // Diagonal / Angled Road Segment (Curved and winding country roads)
        const dx = road.x2 - road.x1;
        const dy = road.y2 - road.y1;
        const len = Math.hypot(dx, dy);
        if (len < 0.5) continue;

        const minRX = Math.min(road.x1, road.x2) - road.width;
        const maxRX = Math.max(road.x1, road.x2) + road.width;
        const minRY = Math.min(road.y1, road.y2) - road.width;
        const maxRY = Math.max(road.y1, road.y2) + road.width;
        if (maxRX < minX || minRX > maxX || maxRY < minY || minRY > maxY) continue;

        const angle = Math.atan2(dy, dx);
        ctx.save();
        ctx.translate(road.x1, road.y1);
        ctx.rotate(angle);
        ctx.fillRect(0, -road.width / 2, len, road.width);

        // Seamless rounded joints at road segment vertices
        ctx.beginPath();
        safeArc(ctx, 0, 0, road.width / 2, 0, Math.PI * 2);
        safeArc(ctx, len, 0, road.width / 2, 0, Math.PI * 2);
        ctx.fill();

        if (road.isDirt) {
          const rutY1 = -road.width * 0.26;
          const rutY2 = road.width * 0.16;
          ctx.fillStyle = isSnowy ? '#64748b' : (isMuddyDirt ? '#322013' : '#5e432f');
          ctx.fillRect(0, rutY1 - 2.2, len, 11.4);
          ctx.fillRect(0, rutY2 - 2.2, len, 11.4);
          ctx.fillStyle = isSnowy ? '#334155' : (isMuddyDirt ? '#150c06' : '#312116');
          ctx.fillRect(0, rutY1, len, 7);
          ctx.fillRect(0, rutY2, len, 7);
          ctx.fillStyle = 'rgba(6, 3, 1, 0.55)';
          ctx.fillRect(0, rutY1, len, 2.2);
          ctx.fillRect(0, rutY2, len, 2.2);
          if (isMuddyDirt) {
            ctx.fillStyle = 'rgba(180, 218, 246, 0.28)';
            ctx.fillRect(0, rutY1 + 2.5, len, 1.5);
            ctx.fillRect(0, rutY2 + 2.5, len, 1.5);
          }
          ctx.fillStyle = isSnowy ? '#cbd5e1' : (isAutumn ? '#6e4e1c' : (isMuddyDirt ? '#2f3f1b' : '#465929'));
          ctx.fillRect(0, -3.5, len, 7);
          ctx.fillStyle = isSnowy ? '#f1f5f9' : (isAutumn ? '#876226' : (isMuddyDirt ? '#3c5023' : '#556c33'));
          ctx.fillRect(0, -1.8, len, 3.6);
        } else if (!road.isGravel && road.surface !== 'concrete_plates') {
          drawAsphaltWearBand(0, -road.width / 2, len, road.width, road.lanes || 2, true, isCountry);
        } else if (!road.isGravel && surfWet > 0.10 && !isFrozenGround) {
          ctx.fillStyle = `rgba(10, 12, 16, ${(Math.min(0.26, surfWet * 0.26)).toFixed(3)})`;
          ctx.fillRect(0, -road.width / 2, len, road.width);
        }
        ctx.restore();
      }
    }

    ctx.restore();

    // City Exit 4-lane -> 2-lane M-12 Asphalt Taper (x = 8000..8240, y = 4000)
    if (maxX >= 7995 && minX <= 8245 && maxY >= 3900 && minY <= 4100) {
      ctx.save();
      ctx.fillStyle = GameRenderer.getCountryAsphaltPattern(ctx);
      ctx.beginPath();
      ctx.moveTo(8000, 3904);
      ctx.lineTo(8240, 3952);
      ctx.lineTo(8240, 4048);
      ctx.lineTo(8000, 4096);
      ctx.closePath();
      ctx.fill();
      if (macroAsphalt) {
        ctx.fillStyle = macroAsphalt;
        ctx.fill();
      }
      if (surfWet > 0.10 && !isFrozenGround) {
        ctx.fillStyle = `rgba(10, 12, 16, ${(Math.min(0.28, surfWet * 0.28)).toFixed(3)})`;
        ctx.fill();
      }
      ctx.restore();
    }

    // Intersections Surfaces (Colored matching connecting roads or default asphalt with rounded corner fillets)
    for (const inter of intersections) {
      if (junctionShapes.has(inter.id)) continue; // angled junctions are drawn from their real outline below
      if (inter.x + inter.width / 2 < minX || inter.x - inter.width / 2 > maxX ||
          inter.y + inter.height / 2 < minY || inter.y - inter.height / 2 > maxY) continue;
      
      // Smart dynamic surface style detection
      let isDirt = inter.isDirt;
      let isGravel = inter.isGravel;

      let isCountryInter = hasFlatbodyStatics(world) && (inter.y > 3500 || inter.x > 5400 || inter.x < 1200);
      if (isDirt === undefined && isGravel === undefined) {
        // Proximity check: see if any touching road is asphalt, dirt, or gravel
        const halfW = inter.width / 2;
        const halfH = inter.height / 2;
        const interLeft = inter.x - halfW;
        const interRight = inter.x + halfW;
        const interTop = inter.y - halfH;
        const interBottom = inter.y + halfH;

        const touchingRoads = roads.filter(r => {
          if (r.direction === 'horizontal') {
            const rTop = r.y1 - r.width / 2;
            const rBottom = r.y1 + r.width / 2;
            return !(r.x2 < interLeft - 10 || r.x1 > interRight + 10 || rBottom < interTop - 10 || rTop > interBottom + 10);
          } else {
            const rLeft = r.x1 - r.width / 2;
            const rRight = r.x1 + r.width / 2;
            return !(rRight < interLeft - 10 || rLeft > interRight + 10 || r.y2 < interTop - 10 || r.y1 > interBottom + 10);
          }
        });

        if (touchingRoads.length > 0) {
          const hasAsphalt = touchingRoads.some(r => !r.isDirt && !r.isGravel);
          const hasGravel = touchingRoads.some(r => r.isGravel);
          const hasDirt = touchingRoads.some(r => r.isDirt);
          isCountryInter = touchingRoads.some(isCountryRoadSegment);

          if (hasAsphalt) {
            isDirt = false;
            isGravel = false;
          } else if (hasGravel) {
            isGravel = true;
          } else if (hasDirt) {
            isDirt = true;
          }
        }

        // Fallback to zone coordinates if no roads are detected
        if (isDirt === undefined && isGravel === undefined) {
          if (inter.x < 3800 && inter.y < 3800) {
            isDirt = true;
          } else if (inter.x > 3800 && inter.y > 3800) {
            isGravel = true;
          }
        }
      }

      if (isDirt) {
        ctx.fillStyle = isMuddyDirt
          ? GameRenderer.getWetDirtPattern(ctx)
          : GameRenderer.getDirtPattern(ctx);
      } else if (isGravel) {
        ctx.fillStyle = GameRenderer.getGravelPattern(ctx);
      } else {
        ctx.fillStyle = isCountryInter
          ? GameRenderer.getCountryAsphaltPattern(ctx)
          : GameRenderer.getAsphaltPattern(ctx);
      }
      const isAsphaltInter = !isDirt && !isGravel;

      // 1. Dedicated Turnaround (Cul-de-sac loop) rendering
      if (inter.type === 'turnaround' || inter.id.includes('terminal') || inter.id.includes('summit')) {
        const radius = Math.max(inter.width, inter.height) / 2;
        ctx.beginPath();
        safeArc(ctx, inter.x, inter.y, radius, 0, Math.PI * 2);
        ctx.fill();

        // Subtle outer curb border
        ctx.strokeStyle = isDirt ? '#3d2b1f' : (isGravel ? '#47484b' : '#222327');
        ctx.lineWidth = 4;
        ctx.beginPath();
        safeArc(ctx, inter.x, inter.y, radius - 2, 0, Math.PI * 2);
        ctx.stroke();

        // Center turnaround guide circle (for paved turnarounds)
        if (!isDirt && !isGravel) {
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
          ctx.lineWidth = 2;
          ctx.setLineDash([8, 8]);
          ctx.beginPath();
          safeArc(ctx, inter.x, inter.y, radius * 0.55, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        continue;
      }

      // 1b. Circular hub intersection (exact seamless junction for angled/OSM road networks)
      if (inter.shape === 'circle') {
        const radius = Math.max(inter.width, inter.height) * 0.5;
        ctx.beginPath();
        safeArc(ctx, inter.x, inter.y, radius, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      // 2. Main intersection box
      const halfW = inter.width / 2;
      const halfH = inter.height / 2;
      ctx.fillRect(inter.x - halfW, inter.y - halfH, inter.width, inter.height);
      if (isAsphaltInter) {
        if (macroAsphalt) {
          ctx.fillStyle = macroAsphalt;
          ctx.fillRect(inter.x - halfW, inter.y - halfH, inter.width, inter.height);
        }
        if (surfWet > 0.10 && !isFrozenGround) {
          ctx.fillStyle = `rgba(10, 12, 16, ${(Math.min(0.28, surfWet * 0.28)).toFixed(3)})`;
          ctx.fillRect(inter.x - halfW, inter.y - halfH, inter.width, inter.height);
        }
        ctx.fillStyle = isCountryInter
          ? GameRenderer.getCountryAsphaltPattern(ctx)
          : GameRenderer.getAsphaltPattern(ctx);
      }

      // Check which arms have connecting roads to only draw fillets between real adjacent arms
      let hasNorth = false;
      let hasSouth = false;
      let hasWest = false;
      let hasEast = false;

      for (const road of roads) {
        if (road.direction === 'horizontal') {
          if (Math.abs(road.y1 - inter.y) <= halfH + 15) {
            if (road.x1 <= inter.x - halfW + 15 && road.x2 >= inter.x - halfW - 25) hasWest = true;
            if (road.x2 >= inter.x + halfW - 15 && road.x1 <= inter.x + halfW + 25) hasEast = true;
          }
        } else if (road.direction === 'vertical') {
          if (Math.abs(road.x1 - inter.x) <= halfW + 15) {
            if (road.y1 <= inter.y - halfH + 15 && road.y2 >= inter.y - halfH - 25) hasNorth = true;
            if (road.y2 >= inter.y + halfH - 15 && road.y1 <= inter.y + halfH + 25) hasSouth = true;
          }
        } else if (road.curvePoints && road.curvePoints.length > 0) {
          // Curved road touching intersection boundary
          const firstPt = road.curvePoints[0];
          const lastPt = road.curvePoints[road.curvePoints.length - 1];
          const checkPt = (pt: { x: number; y: number }) => {
            if (Math.hypot(pt.x - inter.x, pt.y - inter.y) < Math.max(halfW, halfH) + 60) {
              if (pt.y < inter.y - 15) hasNorth = true;
              if (pt.y > inter.y + 15) hasSouth = true;
              if (pt.x < inter.x - 15) hasWest = true;
              if (pt.x > inter.x + 15) hasEast = true;
            }
          };
          checkPt(firstPt);
          checkPt(lastPt);
        }
      }

      // Default to 4way in city grid if undetermined
      if (!hasNorth && !hasSouth && !hasWest && !hasEast && inter.type === '4way') {
        hasNorth = true; hasSouth = true; hasWest = true; hasEast = true;
      }

      // Explicit 3-way type flags
      if (inter.type === '3way_T_south') { hasEast = true; hasWest = true; hasSouth = true; hasNorth = false; }
      if (inter.type === '3way_T_north') { hasEast = true; hasWest = true; hasNorth = true; hasSouth = false; }
      if (inter.type === '3way_T_east') { hasNorth = true; hasSouth = true; hasEast = true; hasWest = false; }
      if (inter.type === '3way_T_west') { hasNorth = true; hasSouth = true; hasWest = true; hasEast = false; }

      // Realistic rounded intersection corner fillets (curb returns) - only between adjacent connected arms!
      const R = 20;
      const xTL = inter.x - halfW;
      const yTL = inter.y - halfH;
      const xTR = inter.x + halfW;
      const yTR = inter.y - halfH;
      const xBL = inter.x - halfW;
      const yBL = inter.y + halfH;
      const xBR = inter.x + halfW;
      const yBR = inter.y + halfH;

      // Top-Left corner fillet (requires North + West)
      if (hasNorth && hasWest) {
        ctx.beginPath();
        ctx.moveTo(xTL, yTL);
        ctx.lineTo(xTL - R, yTL);
        ctx.arc(xTL - R, yTL - R, R, Math.PI / 2, 0, true);
        ctx.lineTo(xTL, yTL);
        ctx.closePath();
        ctx.fill();
      }

      // Top-Right corner fillet (requires North + East)
      if (hasNorth && hasEast) {
        ctx.beginPath();
        ctx.moveTo(xTR, yTR);
        ctx.lineTo(xTR, yTR - R);
        ctx.arc(xTR + R, yTR - R, R, Math.PI, Math.PI / 2, true);
        ctx.lineTo(xTR, yTR);
        ctx.closePath();
        ctx.fill();
      }

      // Bottom-Left corner fillet (requires South + West)
      if (hasSouth && hasWest) {
        ctx.beginPath();
        ctx.moveTo(xBL, yBL);
        ctx.lineTo(xBL, yBL + R);
        ctx.arc(xBL - R, yBL + R, R, 0, -Math.PI / 2, true);
        ctx.lineTo(xBL, yBL);
        ctx.closePath();
        ctx.fill();
      }

      // Bottom-Right corner fillet (requires South + East)
      if (hasSouth && hasEast) {
        ctx.beginPath();
        ctx.moveTo(xBR, yBR);
        ctx.lineTo(xBR + R, yBR);
        ctx.arc(xBR + R, yBR + R, R, -Math.PI / 2, -Math.PI, true);
        ctx.lineTo(xBR, yBR);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Angled and curved junctions: one surface that follows the edges of the arms
    for (const shape of visibleJunctions) {
      if (shape.surface === 'dirt') {
        ctx.fillStyle = isMuddyDirt ? GameRenderer.getWetDirtPattern(ctx) : GameRenderer.getDirtPattern(ctx);
      } else if (shape.surface === 'gravel') {
        ctx.fillStyle = GameRenderer.getGravelPattern(ctx);
      } else {
        ctx.fillStyle = shape.roads.some(isCountryRoadSegment)
          ? GameRenderer.getCountryAsphaltPattern(ctx)
          : GameRenderer.getAsphaltPattern(ctx);
      }
      ctx.beginPath();
      tracePolyline(shape.outline);
      ctx.closePath();
      ctx.fill();
      if (shape.surface === 'asphalt') {
        if (macroAsphalt) {
          ctx.fillStyle = macroAsphalt;
          ctx.fill();
        }
        if (surfWet > 0.10 && !isFrozenGround) {
          ctx.fillStyle = `rgba(10, 12, 16, ${(Math.min(0.28, surfWet * 0.28)).toFixed(3)})`;
          ctx.fill();
        }
      }
    }

    // Dedicated Circular Roundabouts (Кольцевые развязки)
    if (world.roundabouts && world.roundabouts.length > 0) {
      for (const rb of world.roundabouts) {
        const pad = rb.radius + 20;
        if (rb.x + pad < minX || rb.x - pad > maxX || rb.y + pad < minY || rb.y - pad > maxY) continue;

        const isCountryRb = hasFlatbodyStatics(world) && (rb.y > 3500 || rb.x > 5400 || rb.x < 1200);
        const rbAsphalt = isCountryRb
          ? GameRenderer.getCountryAsphaltPattern(ctx)
          : GameRenderer.getAsphaltPattern(ctx);

        ctx.save();
        // 1. Outer paved asphalt disc
        ctx.fillStyle = rbAsphalt;
        ctx.beginPath();
        safeArc(ctx, rb.x, rb.y, rb.radius, 0, Math.PI * 2);
        ctx.fill();
        if (macroAsphalt) {
          ctx.fillStyle = macroAsphalt;
          ctx.fill();
        }
        if (surfWet > 0.10 && !isFrozenGround) {
          ctx.fillStyle = `rgba(10, 12, 16, ${(Math.min(0.28, surfWet * 0.28)).toFixed(3)})`;
          ctx.fill();
        }

        // 1b. Asphalt that joins each straight road arm to the round disc (no grass wedges or seam at the mouth)
        const mouths = getRoundaboutMouthGeometry(rb, world.roads);
        if (mouths.fills.length > 0) {
          const mouthPaint = (): void => {
            for (const poly of mouths.fills) {
              ctx.beginPath();
              ctx.moveTo(poly[0], poly[1]);
              for (let pi = 2; pi < poly.length; pi += 2) ctx.lineTo(poly[pi], poly[pi + 1]);
              ctx.closePath();
              ctx.fill();
            }
          };
          ctx.fillStyle = rbAsphalt;
          mouthPaint();
          if (macroAsphalt) {
            ctx.fillStyle = macroAsphalt;
            mouthPaint();
          }
          if (surfWet > 0.10 && !isFrozenGround) {
            ctx.fillStyle = `rgba(10, 12, 16, ${(Math.min(0.28, surfWet * 0.28)).toFixed(3)})`;
            mouthPaint();
          }
        }

        // 2. Subtle dark curb lip, only between the arm mouths (it used to cut across every road entrance)
        ctx.strokeStyle = 'rgba(20, 22, 26, 0.45)';
        ctx.lineWidth = 3;
        for (const [arcFrom, arcTo] of getRimArcsOutsideMouths(mouths.mouthRanges)) {
          ctx.beginPath();
          safeArc(ctx, rb.x, rb.y, rb.radius - 1, arcFrom, arcTo);
          ctx.stroke();
        }

        // 3. Circulating tire wear & dashed white lane divider (for 2-lane roundabouts)
        const ringWidth = rb.radius - rb.innerRadius;
        const midR = (rb.radius + rb.innerRadius) / 2;
        if (ringWidth >= 68) {
          ctx.strokeStyle = roadSnow > 0.15 ? 'rgba(20, 24, 32, 0.24)' : 'rgba(14, 16, 20, 0.16)';
          ctx.lineWidth = 8;
          ctx.beginPath();
          safeArc(ctx, rb.x, rb.y, rb.innerRadius + ringWidth * 0.26, 0, Math.PI * 2);
          ctx.stroke();
          ctx.beginPath();
          safeArc(ctx, rb.x, rb.y, rb.innerRadius + ringWidth * 0.74, 0, Math.PI * 2);
          ctx.stroke();

          const rbSnowFade = Math.max(0.36, 1 - roadSnow * 0.55);
          ctx.strokeStyle = `rgba(248, 250, 252, ${(0.92 * rbSnowFade).toFixed(3)})`;
          ctx.lineWidth = 1.6;
          ctx.setLineDash([10, 14]);
          ctx.beginPath();
          safeArc(ctx, rb.x, rb.y, midR, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }

        // Inner asphalt edge line around island (CIS 1.2 white)
        const rbEdgeAlpha = (0.88 * Math.max(0.36, 1 - roadSnow * 0.55)).toFixed(3);
        ctx.strokeStyle = `rgba(241, 245, 249, ${rbEdgeAlpha})`;
        ctx.lineWidth = 1.65;
        ctx.beginPath();
        safeArc(ctx, rb.x, rb.y, rb.innerRadius + 3, 0, Math.PI * 2);
        ctx.stroke();

        // 4. Raised central landscaped island
        // Drop shadow from NW sun
        ctx.fillStyle = 'rgba(8, 10, 14, 0.35)';
        ctx.beginPath();
        safeArc(ctx, rb.x + 3, rb.y + 3, rb.innerRadius, 0, Math.PI * 2);
        ctx.fill();

        // Granite curb ring
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        safeArc(ctx, rb.x, rb.y, rb.innerRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        safeArc(ctx, rb.x, rb.y, rb.innerRadius - 1, 0, Math.PI * 2);
        ctx.stroke();

        // Seasonal inner turf
        const islandTurfR = Math.max(8, rb.innerRadius - 6);
        ctx.fillStyle = isSnowy ? '#e2e8f0' : (isAutumn ? '#6e4e1c' : '#3a5425');
        ctx.beginPath();
        safeArc(ctx, rb.x, rb.y, islandTurfR, 0, Math.PI * 2);
        ctx.fill();

        // Decorative inner gravel / stone plaza ring & centerpiece
        if (islandTurfR >= 24) {
          ctx.strokeStyle = isSnowy ? 'rgba(148, 163, 184, 0.6)' : 'rgba(255, 255, 255, 0.14)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          safeArc(ctx, rb.x, rb.y, islandTurfR * 0.65, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = isSnowy ? '#cbd5e1' : '#64748b';
          ctx.beginPath();
          safeArc(ctx, rb.x, rb.y, Math.max(7, islandTurfR * 0.24), 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = isSnowy ? '#f8fafc' : '#94a3b8';
          ctx.beginPath();
          safeArc(ctx, rb.x - 1, rb.y - 1, Math.max(4, islandTurfR * 0.14), 0, Math.PI * 2);
          ctx.fill();
        }

        // Road edge lines continue along the curb returns into the ring (CIS 1.2 white)
        if (mouths.edgeLines.length > 0) {
          ctx.strokeStyle = `rgba(241, 245, 249, ${rbEdgeAlpha})`;
          ctx.lineWidth = 1.6;
          ctx.lineJoin = 'round';
          for (const line of mouths.edgeLines) {
            ctx.beginPath();
            ctx.moveTo(line[0], line[1]);
            for (let li = 2; li < line.length; li += 2) ctx.lineTo(line[li], line[li + 1]);
            ctx.stroke();
          }
        }

        // CIS 1.13 yield lines & 1.20 warning triangles on roundabout approaches
        drawRoundaboutEntryMarkings(ctx, rb, mouths.armMouths, roadSnow);
        ctx.restore();
      }
    }

    // Road paint stops at the outline of angled junctions; they carry their own markings (drawn below).
    ctx.save();
    for (const shape of visibleJunctions) shape.paintStrips.forEach(clipOut);

    const cutouts = buildMarkingCutouts(world, minX, minY, maxX, maxY);

    // CIS (ГОСТ) Road Markings: 1.1 / 1.2 / 1.3 / 1.5 / 1.6 white lines, solid before crossings/intersections/bends
    for (const road of roads) {
      if (road.isRoundabout) continue;
      const palette = getMarkingPalette(road, roadSnow);
      if (!palette) continue;
      const isCountry = isCountryRoadSegment(road) || ((road.speedLimit ?? 0) >= 80 && !isUrbanRoad(road, world.sidewalks));

      ctx.save();
      if (road.curvePoints && road.curvePoints.length > 1) {
        for (const inter of intersections) {
          if (junctionShapes.has(inter.id) || inter.shape === 'circle' || inter.type === 'turnaround') continue;
          const ends = [road.curvePoints[0], road.curvePoints[road.curvePoints.length - 1]];
          if (!ends.some((e) => Math.abs(e.x - inter.x) <= inter.width / 2 && Math.abs(e.y - inter.y) <= inter.height / 2)) continue;
          ctx.beginPath();
          ctx.rect(minX - 100, minY - 100, maxX - minX + 200, maxY - minY + 200);
          ctx.rect(inter.x - inter.width / 2, inter.y - inter.height / 2, inter.width, inter.height);
          ctx.clip('evenodd');
        }
        drawCurvedRoadMarkings(ctx, road, world, isCountry, palette, cutouts, minX, minY, maxX, maxY);
      } else {
        drawStraightRoadMarkings(ctx, road, world, isCountry, palette, junctionShapes, cutouts);
      }
      ctx.restore();
    }
    ctx.restore();

    // CIS 1.17 yellow zig-zag markings along bus stop pockets
    if (!skipIntersections) {
      drawBusStopMarkings(ctx, world.props, world.roads, minX, minY, maxX, maxY, roadSnow);
    }

    // Markings of angled junctions (CIS white 1.1 / 1.2 / 1.3 / 1.5 / 1.7)
    const jSnowFade = Math.max(0.36, 1 - roadSnow * 0.55);
    const jWhite = `rgba(248, 250, 252, ${(0.92 * jSnowFade).toFixed(3)})`;
    const jEdgeWhite = `rgba(241, 245, 249, ${(0.86 * jSnowFade).toFixed(3)})`;
    const jGuideWhite = `rgba(248, 250, 252, ${(0.82 * jSnowFade).toFixed(3)})`;

    ctx.save();
    ctx.lineJoin = 'round';
    for (const shape of visibleJunctions) {
      if (shape.surface !== 'asphalt') continue;

      ctx.strokeStyle = jEdgeWhite;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (const line of shape.edgeLines) tracePolyline(line);
      ctx.stroke();

      if (shape.centerLines.length > 0) {
        ctx.strokeStyle = jWhite;
        ctx.lineWidth = 1.75;
        ctx.beginPath();
        for (const line of shape.centerLines) tracePolyline(line);
        ctx.stroke();
      }

      if (shape.doubleCenterLines.length > 0) {
        ctx.strokeStyle = jWhite;
        ctx.lineWidth = 1.65;
        ctx.beginPath();
        for (const line of shape.doubleCenterLines) {
          for (const side of [-2.2, 2.2]) {
            const last = line.length - 2;
            for (let i = 0; i <= last; i += 2) {
              const a = Math.max(0, i - 2);
              const b = Math.min(last, i + 2);
              const dx = line[b] - line[a];
              const dy = line[b + 1] - line[a + 1];
              const len = Math.hypot(dx, dy) || 1;
              const x = line[i] - (dy / len) * side;
              const y = line[i + 1] + (dx / len) * side;
              if (i === 0) ctx.moveTo(x, y);
              else ctx.lineTo(x, y);
            }
          }
        }
        ctx.stroke();
      }

      if (shape.guideLines.length > 0) {
        ctx.strokeStyle = jGuideWhite;
        ctx.lineWidth = 1.45;
        ctx.setLineDash([7, 9]);
        ctx.beginPath();
        for (const line of shape.guideLines) tracePolyline(line);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      if (shape.laneDividers.length > 0) {
        ctx.strokeStyle = jWhite;
        ctx.lineWidth = 1.55;
        ctx.setLineDash([10, 22]);
        ctx.beginPath();
        for (const line of shape.laneDividers) tracePolyline(line);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
    ctx.restore();

    // City Exit 4-lane -> 2-lane M-12 Markings (x = 8000..8240, y = 4000)
    if (maxX >= 7995 && minX <= 8245 && maxY >= 3900 && minY <= 4100) {
      const exitFade = Math.max(0.36, 1 - roadSnow * 0.55);
      const exitWhite = `rgba(248, 250, 252, ${(0.92 * exitFade).toFixed(3)})`;
      const exitEdge = `rgba(241, 245, 249, ${(0.88 * exitFade).toFixed(3)})`;
      ctx.save();

      // Double white 1.3 transitioning into single solid white 1.1 on 2-lane highway
      ctx.strokeStyle = exitWhite;
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      ctx.moveTo(8000, 3997.8);
      ctx.lineTo(8140, 3997.8);
      ctx.moveTo(8000, 4002.2);
      ctx.lineTo(8140, 4002.2);
      ctx.stroke();

      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(8140, 4000);
      ctx.lineTo(8240, 4000);
      ctx.stroke();

      // Tapered outer 1.2 white edge lines
      ctx.strokeStyle = exitEdge;
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(8000, 3905);
      ctx.lineTo(8240, 3953);
      ctx.moveTo(8000, 4095);
      ctx.lineTo(8240, 4047);
      ctx.stroke();

      // Eastbound outer lane merge 1.5 dashed guide
      ctx.strokeStyle = exitWhite;
      ctx.lineWidth = 1.55;
      ctx.setLineDash([10, 22]);
      ctx.beginPath();
      ctx.moveTo(8000, 4048);
      ctx.lineTo(8135, 4048);
      ctx.stroke();
      ctx.setLineDash([]);

      // CIS 1.16.2 hatched taper island along closing right lane
      ctx.strokeStyle = `rgba(248, 250, 252, ${(0.62 * exitFade).toFixed(3)})`;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      for (let hx = 8138; hx <= 8222; hx += 12) {
        const edgeY = 4095 - ((hx - 8000) / 240) * 48;
        ctx.moveTo(hx, Math.min(edgeY - 3, 4048));
        ctx.lineTo(hx + 8, edgeY - 3);
      }
      ctx.stroke();

      // CIS 1.19 curved lane-merge warning arrows
      drawCisMergeArrow119(ctx, 8050, 4072, 0, 'left', exitWhite);
      drawCisMergeArrow119(ctx, 8102, 4070, 0, 'left', exitWhite);
      ctx.restore();
    }

    // Stop Lines (1.12), Yield Lines & Triangles (1.13 / 1.20), Lane Arrows (1.18) & Zebra Crosswalks (1.14.1)
    for (const inter of intersections) {
      // Zebras of angled roads lie outside the junction box
      const reach = junctionShapes.has(inter.id) ? 320 : 40;
      if (inter.x + inter.width / 2 + reach < minX || inter.x - inter.width / 2 - reach > maxX ||
          inter.y + inter.height / 2 + reach < minY || inter.y - inter.height / 2 - reach > maxY) continue;

      if (!inter.isDirt && !inter.isGravel) {
        const hasTrafficLights = Boolean(inter.hasLights);
        for (const cw of inter.crosswalks || []) {
          const f = crosswalkFrame(cw);
          drawCrosswalkZebra(ctx, f.x, f.y, f.angle, f.length, f.depth, hasTrafficLights, roadSnow);
        }

        drawIntersectionStopAndArrowMarkings(ctx, inter, roadSnow);
      }
    }

    // Steppe Highway Roadside Detailing & Signage (x in 8000..48000, y = 4000, 2-lane width 96: y = 3952..4048)
    if (maxX >= 8000 && minX <= 48100 && maxY >= 3850 && minY <= 4150) {
      ctx.save();

      // Steppe Highway Road Signs (Top-down visible road signage)
      // Sign 1: Rural highway speed limit 90 at x = 8400
      if (minX <= 8500 && maxX >= 8350) {
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(8400, 4062, 18, 14);
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 1.6;
        ctx.strokeRect(8400, 4062, 18, 14);
        ctx.fillStyle = '#0f172a';
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('90', 8409, 4072);
      }

      // Sign 2: Wild animals warning at x = 10000
      if (minX <= 10100 && maxX >= 9950) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(10000, 4062);
        ctx.lineTo(10014, 4080);
        ctx.lineTo(9986, 4080);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = '#dc2626';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      // Sign 3: Turnoff to Village Polynovka at x = 11340
      if (minX <= 11450 && maxX >= 11300) {
        ctx.fillStyle = '#15803d';
        ctx.fillRect(11310, 3918, 66, 18);
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(11310, 3918, 66, 18);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 7.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('ПОЛЫНОВКА 1.2 ↑', 11343, 3930);
      }

      // Sign 4: East Border Post Ahead at x = 47750
      if (minX <= 47900 && maxX >= 47650) {
        ctx.fillStyle = '#1e3a8a';
        ctx.fillRect(47710, 4062, 92, 18);
        ctx.strokeStyle = '#f8fafc';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(47710, 4062, 92, 18);
        ctx.fillStyle = '#f8fafc';
        ctx.font = 'bold 7px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('ПЕРЕЕЗД 6 КМ', 47756, 4074);
      }

      ctx.restore();
    }
  }

  // --- HIGHWAY SURFACE TEXTURES, ASPHALT PATCHES, BITUMEN CRACKS & MUD DRIFTS ---
  private renderRoadSurfaceTextureAndDefects(
    ctx: CanvasRenderingContext2D,
    world: GameWorld,
    minX: number, minY: number, maxX: number, maxY: number,
    candidateRoads?: Road[]
  ) {
    const roads = candidateRoads || world.roads;
    const ww = getEffectiveWeatherWeights(world);
    const surfWet = ww.surfaceWetness;
    const isFrozen = ww.iceFreezeProgress >= 0.55;

    for (const road of roads) {
      if (road.isRoundabout) continue;

      // 2. Asphalt Repair Patches (Заплатки ямочного ремонта), Branched Tar Cracks & Jagged Potholes
      if (!road.isDirt && !road.isGravel && road.surface !== 'concrete_plates' && !(road.curvePoints && road.curvePoints.length > 1)) {
        const isHoriz = road.direction === 'horizontal';
        const isVert = road.direction === 'vertical';
        const dx = isHoriz ? (road.x2 - road.x1) : (isVert ? 0 : (road.x2 - road.x1));
        const dy = isHoriz ? 0 : (isVert ? (road.y2 - road.y1) : (road.y2 - road.y1));
        const length = Math.hypot(dx, dy);

        if (length > 100) {
          const ux = dx / length;
          const uy = dy / length;
          const nx = -uy;
          const ny = ux;
          const ang = Math.atan2(uy, ux);
          const isCountry = road.y1 > 3200 || road.x1 > 5400 || road.y2 > 3200 || road.x2 > 5400;
          const numPatches = Math.floor(length / (isCountry ? 250 : 460));

          for (let p = 0; p < numPatches; p++) {
            const patchSeed = ((Math.floor((road.x1 + p * 137) * 73856093) ^ Math.floor((road.y1 + p * 193) * 19349663) ^ (p * 2654435761)) >>> 0);
            if (patchSeed % 3 === 0) continue;

            const offsetDist = 45 + (patchSeed % Math.max(1, Math.floor(length - 90)));
            const laneOffset = (((patchSeed >> 5) % 100) / 100 - 0.5) * (road.width * 0.58);

            const px = road.x1 + ux * offsetDist + nx * laneOffset;
            const py = road.y1 + uy * offsetDist + ny * laneOffset;

            if (px < minX - 48 || px > maxX + 48 || py < minY - 48 || py > maxY + 48) continue;

            const patchType = patchSeed % 5;
            if (patchType === 0 || patchType === 1) {
              // Road-aligned milled repair patch with irregular hand-cut edges & tarred perimeter seam
              const pw = 20 + (patchSeed % 30);
              const ph = 11 + ((patchSeed >> 3) % 17);
              const j = (idx: number) => (GameRenderer.roadNoisePRNG(patchSeed, idx, 7101) - 0.5) * 3.4;
              const toneVar = (patchSeed >> 9) % 3;
              const fillCol = toneVar === 0
                ? 'rgba(38, 39, 43, 0.50)'
                : (toneVar === 1 ? 'rgba(66, 65, 62, 0.36)' : 'rgba(48, 49, 53, 0.40)');

              ctx.save();
              ctx.translate(px, py);
              ctx.rotate(ang);
              ctx.beginPath();
              ctx.moveTo(-pw / 2 + j(1), -ph / 2 + j(2));
              ctx.lineTo(-pw * 0.12 + j(3), -ph / 2 + j(4));
              ctx.lineTo(pw / 2 + j(5), -ph / 2 + j(6));
              ctx.lineTo(pw / 2 + j(7), j(8));
              ctx.lineTo(pw / 2 + j(9), ph / 2 + j(10));
              ctx.lineTo(pw * 0.1 + j(11), ph / 2 + j(12));
              ctx.lineTo(-pw / 2 + j(13), ph / 2 + j(14));
              ctx.lineTo(-pw / 2 + j(15), j(16));
              ctx.closePath();
              ctx.fillStyle = fillCol;
              ctx.fill();
              if (surfWet > 0.14 && !isFrozen) {
                ctx.fillStyle = `rgba(12, 15, 20, ${(Math.min(0.18, surfWet * 0.18)).toFixed(3)})`;
                ctx.fill();
              }
              ctx.strokeStyle = 'rgba(20, 21, 24, 0.40)';
              ctx.lineWidth = 1.25;
              ctx.stroke();
              ctx.restore();
            } else if (patchType === 2 || patchType === 3) {
              // Procedural branched bitumen crack seal (random walk + subtle recessed lip, never a fixed zigzag)
              const baseAngle = (patchSeed & 1) === 0
                ? ang + Math.PI * 0.5 + (GameRenderer.roadNoisePRNG(patchSeed, 2, 7201) - 0.5) * 0.7
                : ang + (GameRenderer.roadNoisePRNG(patchSeed, 3, 7202) - 0.5) * 0.6;
              const segs = 5 + (patchSeed % 5);
              let cx = px - Math.cos(baseAngle) * segs * 2.2;
              let cy = py - Math.sin(baseAngle) * segs * 2.2;
              let heading = baseAngle;
              const spine: Array<[number, number]> = [[cx, cy]];
              for (let s = 0; s < segs; s++) {
                heading += (GameRenderer.roadNoisePRNG(patchSeed, 10 + s, 7203) - 0.5) * 1.15;
                const step = 3.8 + GameRenderer.roadNoisePRNG(patchSeed, 20 + s, 7204) * 5.2;
                cx += Math.cos(heading) * step;
                cy += Math.sin(heading) * step;
                spine.push([cx, cy]);
              }

              // Faint light weathered edge highlight so crack sits inside asphalt
              ctx.lineCap = 'round';
              ctx.lineJoin = 'round';
              ctx.strokeStyle = 'rgba(130, 128, 124, 0.15)';
              ctx.lineWidth = isCountry ? 2.1 : 1.7;
              ctx.beginPath();
              ctx.moveTo(spine[0][0] + 0.55, spine[0][1] + 0.55);
              for (let s = 1; s < spine.length; s++) ctx.lineTo(spine[s][0] + 0.55, spine[s][1] + 0.55);
              ctx.stroke();

              // Dark tar crack seal
              ctx.strokeStyle = isCountry ? 'rgba(20, 21, 24, 0.62)' : 'rgba(24, 25, 28, 0.46)';
              ctx.lineWidth = isCountry ? 1.35 : 1.05;
              ctx.beginPath();
              ctx.moveTo(spine[0][0], spine[0][1]);
              for (let s = 1; s < spine.length; s++) ctx.lineTo(spine[s][0], spine[s][1]);
              ctx.stroke();

              // Occasional Y-branch crack
              if (spine.length >= 4 && ((patchSeed >> 11) % 2 === 0)) {
                const bIdx = 1 + ((patchSeed >> 12) % (spine.length - 2));
                let bx = spine[bIdx][0];
                let by = spine[bIdx][1];
                let bHead = baseAngle + (((patchSeed >> 13) & 1) ? 0.9 : -0.9);
                ctx.lineWidth = isCountry ? 0.95 : 0.78;
                ctx.strokeStyle = 'rgba(22, 23, 26, 0.40)';
                ctx.beginPath();
                ctx.moveTo(bx, by);
                for (let bs = 0; bs < 3; bs++) {
                  bHead += (GameRenderer.roadNoisePRNG(patchSeed, 50 + bs, 7205) - 0.5) * 0.9;
                  bx += Math.cos(bHead) * (3 + bs * 1.4);
                  by += Math.sin(bHead) * (3 + bs * 1.4);
                  ctx.lineTo(bx, by);
                }
                ctx.stroke();
              }
            } else {
              // Irregular jagged 3D pothole with crumbled rim, NW inner shadow, gravel subbase & wet glint
              const baseR = 4.2 + (patchSeed % 5) * 1.1;
              const verts = 9 + (patchSeed % 4);
              const pts: Array<[number, number]> = [];
              const outerPts: Array<[number, number]> = [];
              for (let vi = 0; vi < verts; vi++) {
                const a = (vi / verts) * Math.PI * 2 + (GameRenderer.roadNoisePRNG(patchSeed, vi, 7301) - 0.5) * 0.28;
                const rad = baseR * (0.68 + GameRenderer.roadNoisePRNG(patchSeed, vi + 20, 7302) * 0.52);
                const ex = Math.cos(a) * rad * 1.18;
                const ey = Math.sin(a) * rad * 0.86;
                pts.push([ex, ey]);
                outerPts.push([ex * 1.24, ey * 1.24]);
              }

              ctx.save();
              ctx.translate(px, py);
              ctx.rotate(ang);

              // Faint crumbled lighter-grey asphalt lip around hole
              ctx.beginPath();
              ctx.moveTo(outerPts[0][0], outerPts[0][1]);
              for (let vi = 1; vi < verts; vi++) ctx.lineTo(outerPts[vi][0], outerPts[vi][1]);
              ctx.closePath();
              ctx.fillStyle = 'rgba(116, 114, 110, 0.26)';
              ctx.fill();

              // Main cavity filled with muted exposed crushed stone / subbase
              ctx.beginPath();
              ctx.moveTo(pts[0][0], pts[0][1]);
              for (let vi = 1; vi < verts; vi++) ctx.lineTo(pts[vi][0], pts[vi][1]);
              ctx.closePath();
              const pitGrad = ctx.createRadialGradient(-baseR * 0.25, -baseR * 0.25, baseR * 0.1, 0, 0, baseR * 1.2);
              if (surfWet > 0.20 && !isFrozen) {
                pitGrad.addColorStop(0, 'rgba(18, 22, 28, 0.90)');
                pitGrad.addColorStop(0.65, 'rgba(42, 42, 40, 0.82)');
                pitGrad.addColorStop(1, 'rgba(66, 62, 56, 0.72)');
              } else {
                pitGrad.addColorStop(0, 'rgba(26, 25, 24, 0.88)');
                pitGrad.addColorStop(0.6, 'rgba(66, 62, 56, 0.78)');
                pitGrad.addColorStop(1, 'rgba(92, 86, 78, 0.70)');
              }
              ctx.fillStyle = pitGrad;
              ctx.fill();

              // Crisp dark shadow lip on NW edge (sunlit asphalt drops into hole)
              ctx.strokeStyle = 'rgba(14, 14, 16, 0.72)';
              ctx.lineWidth = 1.1;
              ctx.stroke();

              // Exposed gravel crumbs inside the pit
              for (let g = 0; g < 6; g++) {
                const ga = GameRenderer.roadNoisePRNG(patchSeed, 60 + g, 7303) * Math.PI * 2;
                const gd = GameRenderer.roadNoisePRNG(patchSeed, 70 + g, 7304) * baseR * 0.55;
                ctx.fillStyle = g % 2 === 0 ? 'rgba(138, 132, 122, 0.45)' : 'rgba(38, 36, 34, 0.55)';
                ctx.fillRect(Math.cos(ga) * gd - 0.8, Math.sin(ga) * gd - 0.8, 1.5, 1.3);
              }

              // Wet sky reflection glint inside wet pothole
              if (surfWet > 0.20 && !isFrozen) {
                ctx.fillStyle = `rgba(176, 200, 224, ${(Math.min(0.28, surfWet * 0.28)).toFixed(3)})`;
                ctx.beginPath();
                ctx.ellipse(baseR * 0.14, baseR * 0.08, baseR * 0.34, baseR * 0.18, 0, 0, Math.PI * 2);
                ctx.fill();
              }

              ctx.restore();
            }
          }
        }
      }

      // 3. Mud/Dust Drifts & Tire Tracks at Dirt-to-Asphalt Junctions
      if (road.isDirt) {
        const isHoriz = road.direction === 'horizontal';
        const startX = road.x1;
        const startY = road.y1;
        const endX = isHoriz ? road.x2 : road.x1;
        const endY = isHoriz ? road.y1 : road.y2;

        const checkJunction = (jx: number, jy: number, dirSign: number) => {
          if (jx < minX - 100 || jx > maxX + 100 || jy < minY - 100 || jy > maxY + 100) return;

          const nearAsphalt = roads.some(r => !r.isDirt && !r.isGravel && (
            (r.direction === 'horizontal' && Math.abs(r.y1 - jy) < 40 && jx >= r.x1 - 30 && jx <= r.x2 + 30) ||
            (r.direction === 'vertical' && Math.abs(r.x1 - jx) < 40 && jy >= r.y1 - 30 && jy <= r.y2 + 30)
          ));

          if (nearAsphalt) {
            ctx.save();
            const isWetJunc = getEffectiveWeatherWeights(world).isWetSurface && !isWorldFreezing(world);
            // Organic multi-lobe tracked mud apron instead of a flat geometric circle
            for (let lobe = 0; lobe < 5; lobe++) {
              const lSeed = GameRenderer.roadNoisePRNG(Math.floor(jx) + lobe * 17, Math.floor(jy) + lobe * 31, 5101);
              const lx = jx + (lSeed - 0.5) * 22 + (isHoriz ? dirSign * lobe * 5 : 0);
              const ly = jy + (GameRenderer.roadNoisePRNG(lobe, Math.floor(jx), 5102) - 0.5) * 22 + (!isHoriz ? dirSign * lobe * 5 : 0);
              const rx = 18 - lobe * 2.2 + lSeed * 6;
              const ry = 13 - lobe * 1.6 + lSeed * 4;
              const rot = lSeed * Math.PI;
              ctx.fillStyle = isWetJunc ? 'rgba(28, 18, 10, 0.46)' : 'rgba(74, 52, 36, 0.34)';
              ctx.beginPath();
              ctx.ellipse(lx, ly, Math.max(4, rx), Math.max(3, ry), rot, 0, Math.PI * 2);
              ctx.fill();
            }

            // Tapering dual wheel mud tracks dragged onto the asphalt
            ctx.lineCap = 'butt';
            for (const wheelOff of [-9, 9]) {
              const wx = isHoriz ? jx : jx + wheelOff;
              const wy = isHoriz ? jy + wheelOff : jy;
              const tx = isHoriz ? wx + dirSign * 38 : wx + wheelOff * 0.35;
              const ty = isHoriz ? wy + wheelOff * 0.35 : wy + dirSign * 38;
              ctx.strokeStyle = isWetJunc ? 'rgba(20, 12, 6, 0.62)' : 'rgba(48, 32, 20, 0.48)';
              ctx.lineWidth = 4.2;
              ctx.beginPath();
              ctx.moveTo(wx, wy);
              ctx.lineTo(tx, ty);
              ctx.stroke();
            }

            // 3D scattered mud clods dropped near the junction edge
            for (let c = 0; c < 9; c++) {
              const cRand = GameRenderer.roadNoisePRNG(Math.floor(jx) + c, Math.floor(jy) - c, 5203);
              const ang = cRand * Math.PI * 2;
              const dist = 6 + GameRenderer.roadNoisePRNG(c, Math.floor(jy), 5204) * 26;
              const cx = jx + Math.cos(ang) * dist;
              const cy = jy + Math.sin(ang) * dist;
              const cr = 1.1 + (cRand * 1.6);
              ctx.fillStyle = 'rgba(10, 5, 2, 0.55)';
              ctx.beginPath();
              ctx.arc(cx + 0.6, cy + 0.6, cr, 0, Math.PI * 2);
              ctx.fill();
              ctx.fillStyle = isWetJunc ? '#1f130b' : '#4a3322';
              ctx.beginPath();
              ctx.arc(cx, cy, cr, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.restore();
          }
        };

        checkJunction(startX, startY, -1);
        checkJunction(endX, endY, 1);
      }
    }
  }

  private drawStreetSign(signX: number, signY: number, first: string, second: string) {
    const ctx = this.ctx;
    ctx.font = 'bold 9px sans-serif';
    const boardW = Math.max(64, Math.ceil(ctx.measureText(first).width) + 8, Math.ceil(ctx.measureText(second).width) + 8);

    // Vertical metal pole (3D upright pillar; 3D shadow rendered via Unified Shadow System)
    ctx.fillStyle = '#334155';
    ctx.fillRect(signX - 2, signY - 24, 4, 30);
    ctx.fillStyle = '#64748b';
    ctx.fillRect(signX - 1, signY - 24, 2, 30);

    // Blue enamel sign board box (Elevated 3D sign)
    ctx.fillStyle = '#1d4ed8'; // Post-Soviet blue enamel
    ctx.fillRect(signX - boardW / 2, signY - 38, boardW, 20);
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(signX - boardW / 2, signY - 38, boardW, 20);

    // Inner white text line 1 (Horizontal street)
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 9px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(first, signX, signY - 31);

    // Inner light blue text line 2 (Vertical street)
    ctx.fillStyle = '#bfdbfe';
    ctx.font = '8px sans-serif';
    ctx.fillText(second, signX, signY - 21);
  }

  // --- POST-SOVIET ATMOSPHERE & CYRILLIC SIGNAGE ---
  private renderPostSovietAtmosphereAndSignage(world: GameWorld, minX: number, minY: number, maxX: number, maxY: number) {
    const ctx = this.ctx;
    ctx.save();

    // Сгенерированные карты (OSM): только настоящие названия, по одной табличке на пересечение улиц
    if (world.features && !world.features.flatbodyStatics) {
      let signs = this.streetSignCache.get(world.intersections);
      if (!signs) {
        signs = buildStreetSigns(world);
        this.streetSignCache.set(world.intersections, signs);
      }
      for (const s of signs) {
        if (s.x < minX - 80 || s.x > maxX + 80 || s.y < minY - 80 || s.y > maxY + 80) continue;
        this.drawStreetSign(s.x, s.y, s.first, s.second);
      }
      ctx.restore();
      return;
    }

    // 1. Upright 3D Standing Street Signposts at Intersections (Only in City Bounds)
    for (const inter of world.intersections) {
      // Strictly skip country highways, mountain passes, canyons, turnarounds, or out-of-city junctions
      if (inter.x > 8000 || inter.y > 8000 || inter.type === 'turnaround' || inter.id.startsWith('inter_highway_') || inter.id.startsWith('inter_deadend_')) continue;
      if (inter.x < minX - 250 || inter.x > maxX + 250 || inter.y < minY - 250 || inter.y > maxY + 250) continue;

      let signNames = this.intersectionSignCache.get(inter);
      if (!signNames) {
        let hName = 'ул. Тенистая';
        let vName = 'ул. Садовая';
        for (let ri = 0; ri < world.roads.length; ri++) {
          const road = world.roads[ri];
          if (road.direction === 'horizontal' && Math.abs(inter.y - road.y1) < 100) {
            hName = road.name === 'Grand Boulevard' ? 'ул. Садовая' : (road.name === 'Central Avenue' ? 'ул. Космическая' : road.name);
          }
          if (road.direction === 'vertical' && Math.abs(inter.x - road.x1) < 100) {
            vName = road.name === 'Silicon Highway' ? 'шоссе Нова' : (road.name === 'Metro Avenue' ? 'ул. Строителей' : road.name);
          }
        }
        signNames = { hName, vName };
        this.intersectionSignCache.set(inter, signNames);
      }
      const { hName, vName } = signNames;

      const signX = inter.x + inter.width / 2 + 16;
      const signY = inter.y - inter.height / 2 - 16;

      this.drawStreetSign(signX, signY, hName, vName);
    }

    // 2. Highly Distinctive Shop Storefronts & Banners (Removed per user request)
    // No banners or text labels on building facades.

    ctx.restore();
  }

  // --- TRACTOR DOZER BLADE & ROTARY BRUSH CLEARED SWATHS, STRIPPED TURF & DISCHARGE WINDROWS ---
  private renderTractorBladeSwaths(
    world: GameWorld,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ) {
    const swaths = world.bladeSwaths;
    if (!swaths || swaths.length === 0) return;

    const ctx = this.ctx;
    const dirtPat = GameRenderer.getDirtPattern(ctx);
    const wetDirtPat = GameRenderer.getWetDirtPattern(ctx);
    const gravelPat = GameRenderer.getGravelPattern(ctx);
    const asphaltPat = GameRenderer.getAsphaltPattern(ctx);

    const swathHash = (ix: number, iy: number, seed: number): number => {
      let h = (Math.imul(ix | 0, 374761393) + Math.imul(iy | 0, 668265263) + Math.imul(seed | 0, 1442695041)) | 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177);
      h = h ^ (h >>> 16);
      return (h >>> 0) / 4294967295;
    };

    // World-coordinate-keyed vertex jitter ensures consecutive segments stitch seamlessly with zero gaps
    const traceJaggedRibbon = (
      x1: number,
      y1: number,
      x2: number,
      y2: number,
      nx: number,
      ny: number,
      halfW: number,
      rough: number,
      seedBase: number
    ) => {
      const mx = (x1 + x2) * 0.5;
      const my = (y1 + y2) * 0.5;
      const q1x = Math.round(x1 * 1.5);
      const q1y = Math.round(y1 * 1.5);
      const qmx = Math.round(mx * 1.5);
      const qmy = Math.round(my * 1.5);
      const q2x = Math.round(x2 * 1.5);
      const q2y = Math.round(y2 * 1.5);

      const amp = Math.max(0.6, halfW * (0.14 + rough * 0.22));
      const l1 = halfW + (swathHash(q1x, q1y, seedBase + 11) - 0.5) * amp;
      const lm = halfW + (swathHash(qmx, qmy, seedBase + 11) - 0.5) * amp;
      const l2 = halfW + (swathHash(q2x, q2y, seedBase + 11) - 0.5) * amp;
      const r1 = halfW + (swathHash(q1x, q1y, seedBase + 37) - 0.5) * amp;
      const rm = halfW + (swathHash(qmx, qmy, seedBase + 37) - 0.5) * amp;
      const r2 = halfW + (swathHash(q2x, q2y, seedBase + 37) - 0.5) * amp;

      ctx.beginPath();
      ctx.moveTo(x1 - nx * l1, y1 - ny * l1);
      ctx.lineTo(mx - nx * lm, my - ny * lm);
      ctx.lineTo(x2 - nx * l2, y2 - ny * l2);
      ctx.lineTo(x2 + nx * r2, y2 + ny * r2);
      ctx.lineTo(mx + nx * rm, my + ny * rm);
      ctx.lineTo(x1 + nx * r1, y1 + ny * r1);
      ctx.closePath();
    };

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const visible: NonNullable<GameWorld['bladeSwaths']> = [];
    for (let i = 0; i < swaths.length; i++) {
      const sw = swaths[i];
      if (
        Math.max(sw.x1, sw.x2) < minX - 52 ||
        Math.min(sw.x1, sw.x2) > maxX + 52 ||
        Math.max(sw.y1, sw.y2) < minY - 52 ||
        Math.min(sw.y1, sw.y2) > maxY + 52
      ) {
        continue;
      }
      if (Math.hypot(sw.x2 - sw.x1, sw.y2 - sw.y1) < 0.15) continue;
      visible.push(sw);
    }
    if (visible.length === 0) {
      ctx.restore();
      return;
    }

    // Pass 1: Non-uniform jagged lanes, residual compacted frost ("накат"), brush comb marks & torn turf fringes
    for (let i = 0; i < visible.length; i++) {
      const sw = visible[i];
      const dx = sw.x2 - sw.x1;
      const dy = sw.y2 - sw.y1;
      const len = Math.hypot(dx, dy);
      if (len < 0.15) continue;
      const tx = dx / len;
      const ty = dy / len;
      const nx = -ty;
      const ny = tx;
      const halfW = sw.width * 0.5;
      const seed = sw.seed ?? ((Math.floor(sw.x1 * 7) ^ Math.floor(sw.y1 * 13)) & 4095);
      const rough = sw.roughness ?? 0.25;
      const residual = sw.residual ?? 0.22;
      const chatter = sw.chatter ?? 0.10;
      const isHardRoad = sw.surfaceType === 'asphalt' || sw.surfaceType === 'concrete';

      if (sw.kind === 'pavement_scrape') {
        const edgeOff = sw.width * 0.44;
        ctx.globalAlpha = Math.min(0.35, sw.alpha);
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(sw.x1 - nx * edgeOff, sw.y1 - ny * edgeOff);
        ctx.lineTo(sw.x2 - nx * edgeOff, sw.y2 - ny * edgeOff);
        ctx.moveTo(sw.x1 + nx * edgeOff, sw.y1 + ny * edgeOff);
        ctx.lineTo(sw.x2 + nx * edgeOff, sw.y2 + ny * edgeOff);
        ctx.stroke();
        continue;
      }

      if (sw.kind === 'brush_dry_sweep') {
        traceJaggedRibbon(sw.x1, sw.y1, sw.x2, sw.y2, nx, ny, halfW, rough, 701);
        ctx.globalAlpha = Math.min(0.26, sw.alpha * 0.72);
        ctx.fillStyle = isHardRoad ? (sw.surfaceType === 'concrete' ? '#4b5563' : asphaltPat) : gravelPat;
        ctx.fill();

        // Diagonal polypropylene bristle comb marks
        const combAng = sw.toolAngle ?? (Math.atan2(dy, dx) + 0.48);
        const cx = Math.cos(combAng);
        const cy = Math.sin(combAng);
        ctx.globalAlpha = 0.16;
        ctx.strokeStyle = isHardRoad ? '#9ca3af' : '#d6d3d1';
        ctx.lineWidth = 0.75;
        ctx.beginPath();
        const marks = Math.max(2, Math.floor(len / 2.2));
        for (let m = 0; m < marks; m++) {
          const t = (m + 0.5) / marks;
          const bx = sw.x1 + dx * t;
          const by = sw.y1 + dy * t;
          const span = halfW * (0.72 + swathHash(m, seed, 91) * 0.22);
          ctx.moveTo(bx - cx * span, by - cy * span);
          ctx.lineTo(bx + cx * span, by + cy * span);
        }
        ctx.stroke();
        continue;
      }

      if (sw.kind === 'snow_clear' || sw.kind === 'brush_snow_sweep' || sw.kind === 'brush_slush_smear') {
        const isBrush = sw.kind !== 'snow_clear' || sw.tool === 'brush';
        const isSlush = sw.kind === 'brush_slush_smear' || (sw.isWet && sw.residual !== undefined && sw.residual < 0.25);
        const revealStrength = Math.max(0.28, 1.0 - residual * 0.72);

        traceJaggedRibbon(sw.x1, sw.y1, sw.x2, sw.y2, nx, ny, halfW, rough, 211);
        if (isHardRoad) {
          ctx.globalAlpha = (sw.isWet ? 0.52 : 0.42) * revealStrength;
          ctx.fillStyle = sw.surfaceType === 'concrete' ? '#525760' : asphaltPat;
          ctx.fill();
          if (sw.isWet || sw.kind === 'brush_slush_smear') {
            ctx.globalAlpha = sw.kind === 'brush_slush_smear' ? 0.30 : 0.20;
            ctx.fillStyle = sw.kind === 'brush_slush_smear' ? '#1e293b' : '#0f172a';
            ctx.fill();
          }
        } else if (sw.surfaceType === 'gravel_road') {
          ctx.globalAlpha = 0.88 * revealStrength;
          ctx.fillStyle = gravelPat;
          ctx.fill();
        } else if (sw.surfaceType === 'sand') {
          ctx.globalAlpha = 0.86 * revealStrength;
          ctx.fillStyle = sw.isWet ? '#9a7744' : '#c29b61';
          ctx.fill();
        } else {
          ctx.globalAlpha = 0.84 * revealStrength;
          ctx.fillStyle = sw.isWet ? wetDirtPat : dirtPat;
          ctx.fill();
        }

        // Residual compacted snow ("накат") longitudinal frost streaks & speed-chatter skips (especially for front blade)
        if (!isBrush && (residual > 0.14 || chatter > 0.12)) {
          ctx.strokeStyle = sw.isWet ? 'rgba(148, 163, 184, 0.36)' : 'rgba(235, 244, 255, 0.42)';
          ctx.lineWidth = 1.35 + residual * 1.6;
          ctx.globalAlpha = Math.min(0.55, 0.18 + residual * 0.65);
          ctx.beginPath();
          for (let s = 0; s < 3; s++) {
            const h = swathHash(seed + s * 17, Math.floor(sw.x1), 503);
            if (h < 0.26) continue;
            const latOff = (h - 0.5) * sw.width * 0.72;
            const u0 = swathHash(seed, s * 29, 509) * 0.35;
            const u1 = Math.min(1.0, u0 + 0.45 + swathHash(seed + 7, s, 521) * 0.45);
            ctx.moveTo(sw.x1 + dx * u0 + nx * latOff, sw.y1 + dy * u0 + ny * latOff);
            ctx.lineTo(sw.x1 + dx * u1 + nx * latOff, sw.y1 + dy * u1 + ny * latOff);
          }
          ctx.stroke();

          if (chatter > 0.22 && swathHash(seed, 9, 541) < chatter * 0.85) {
            // Transverse washboard chatter frost rib skipped by bouncing cutting knife
            const u = 0.25 + swathHash(seed, 13, 547) * 0.5;
            const cx = sw.x1 + dx * u;
            const cy = sw.y1 + dy * u;
            ctx.globalAlpha = Math.min(0.45, chatter * 0.55);
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(cx - nx * halfW * 0.78, cy - ny * halfW * 0.78);
            ctx.lineTo(cx + nx * halfW * 0.78, cy + ny * halfW * 0.78);
            ctx.stroke();
          }
        }

        // Brush comb striations ("эффект расчески") across swept snow or wet slurry
        if (isBrush) {
          const combAng = sw.toolAngle ?? (Math.atan2(dy, dx) + 0.49);
          const cx = Math.cos(combAng);
          const cy = Math.sin(combAng);
          ctx.strokeStyle = isSlush ? 'rgba(203, 213, 225, 0.24)' : 'rgba(241, 245, 249, 0.28)';
          ctx.lineWidth = 0.85;
          ctx.globalAlpha = isSlush ? 0.48 : 0.40;
          ctx.beginPath();
          const marks = Math.max(2, Math.floor(len / 2.1));
          for (let m = 0; m < marks; m++) {
            const t = (m + 0.5) / marks;
            const bx = sw.x1 + dx * t;
            const by = sw.y1 + dy * t;
            const span = halfW * (0.76 + swathHash(m, seed, 601) * 0.18);
            ctx.moveTo(bx - cx * span, by - cy * span);
            ctx.lineTo(bx + cx * span, by + cy * span);
          }
          ctx.stroke();
        }
        continue;
      }

      if (sw.kind === 'turf_strip' || sw.kind === 'grade_earth') {
        if (sw.kind === 'turf_strip') {
          // Jagged torn-sod & overturned grass root border outside soil cut
          traceJaggedRibbon(sw.x1, sw.y1, sw.x2, sw.y2, nx, ny, halfW + 1.8, 0.65, 809);
          ctx.globalAlpha = 0.46;
          ctx.fillStyle = '#263515';
          ctx.fill();

          traceJaggedRibbon(sw.x1, sw.y1, sw.x2, sw.y2, nx, ny, halfW + 0.8, 0.55, 823);
          ctx.globalAlpha = 0.52;
          ctx.fillStyle = '#29180c';
          ctx.fill();
        }
        traceJaggedRibbon(sw.x1, sw.y1, sw.x2, sw.y2, nx, ny, halfW, rough, 839);
        ctx.globalAlpha = sw.kind === 'turf_strip' ? 0.92 : 0.84;
        ctx.fillStyle = sw.isWet ? wetDirtPat : dirtPat;
        ctx.fill();

        // Longitudinal moldboard gouge grooves & leftover dirt clod streaks
        ctx.strokeStyle = sw.isWet ? 'rgba(24, 14, 7, 0.45)' : 'rgba(42, 26, 14, 0.36)';
        ctx.lineWidth = 1.1;
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        for (let g = 0; g < 2; g++) {
          const lat = (swathHash(seed + g * 11, 3, 853) - 0.5) * sw.width * 0.68;
          ctx.moveTo(sw.x1 + nx * lat, sw.y1 + ny * lat);
          ctx.lineTo(sw.x2 + nx * lat, sw.y2 + ny * lat);
        }
        ctx.stroke();
        continue;
      }

      if (sw.kind === 'grade_gravel') {
        traceJaggedRibbon(sw.x1, sw.y1, sw.x2, sw.y2, nx, ny, halfW, rough, 907);
        ctx.globalAlpha = 0.86;
        ctx.fillStyle = gravelPat;
        ctx.fill();
        continue;
      }

      if (sw.kind === 'grade_sand') {
        traceJaggedRibbon(sw.x1, sw.y1, sw.x2, sw.y2, nx, ny, halfW, rough, 941);
        ctx.globalAlpha = 0.86;
        ctx.fillStyle = sw.isWet ? '#9a7744' : '#c29b61';
        ctx.fill();
      }
    }

    // Pass 2: Lumpy uneven outer windrow banks (trailing edge OR dual-wing spillover when pushing straight)
    const drawWindrowEdge = (
      sw: NonNullable<GameWorld['bladeSwaths']>[number],
      sideSign: number,
      bankScale: number,
      nx: number,
      ny: number,
      len: number
    ) => {
      const off = sideSign * sw.dischargeOffset;
      const bx1 = sw.x1 + nx * off;
      const by1 = sw.y1 + ny * off;
      const bx2 = sw.x2 + nx * off;
      const by2 = sw.y2 + ny * off;
      const effBank = sw.bankAmount * bankScale;
      const ridgeW = (1.8 + effBank * 2.5) * (0.85 + swathHash(Math.round(bx1), Math.round(by1), 977) * 0.35);

      ctx.globalAlpha = Math.min(0.24, 0.08 + effBank * 0.14);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = ridgeW + 1.8;
      ctx.beginPath();
      ctx.moveTo(bx1 + 0.8, by1 + 0.9);
      ctx.lineTo(bx2 + 0.8, by2 + 0.9);
      ctx.stroke();

      ctx.globalAlpha = Math.min(0.86, 0.36 + effBank * 0.46);
      ctx.strokeStyle = sw.bermColor || (sw.kind.includes('snow') ? '#e2e8f0' : '#573b22');
      ctx.lineWidth = ridgeW;
      ctx.beginPath();
      ctx.moveTo(bx1, by1);
      ctx.lineTo(bx2, by2);
      ctx.stroke();

      // Scattered spilled clumps along outer shoulder
      if (len > 1.0 && effBank > 0.14) {
        const j = (swathHash(Math.round(bx2), Math.round(by2), 991) - 0.5) * 3.0;
        const clR = 0.85 + effBank * 1.1;
        ctx.globalAlpha = Math.min(0.75, 0.28 + effBank * 0.42);
        ctx.fillStyle = sw.bermColor || '#e2e8f0';
        ctx.beginPath();
        ctx.ellipse((bx1 + bx2) * 0.5 + nx * (sideSign * (1.2 + Math.abs(j))), (by1 + by2) * 0.5 + ny * (sideSign * (1.2 + Math.abs(j))), clR * 1.3, clR * 0.85, Math.atan2(ny, nx), 0, Math.PI * 2);
        ctx.fill();
      }
    };

    for (let i = 0; i < visible.length; i++) {
      const sw = visible[i];
      if (sw.bankAmount <= 0.02 || sw.dischargeOffset <= 0) continue;
      if (!sw.dualWing && sw.dischargeSide === 0) continue;

      const dx = sw.x2 - sw.x1;
      const dy = sw.y2 - sw.y1;
      const len = Math.hypot(dx, dy);
      if (len < 0.15) continue;
      const nx = -dy / len;
      const ny = dx / len;

      if (sw.dualWing) {
        drawWindrowEdge(sw, -1, 0.65, nx, ny, len);
        drawWindrowEdge(sw, 1, 0.65, nx, ny, len);
      } else {
        drawWindrowEdge(sw, sw.dischargeSide, 1.0, nx, ny, len);
      }
    }

    ctx.restore();
  }

  // --- VOLUMETRIC SKID MARKS, CARRIED SUBSTANCE TRACKS & OFFROAD / SNOW RUTS ---
  private renderSkidMarks(skidMarks: GameWorld['skidMarks'], minX: number, minY: number, maxX: number, maxY: number) {
    renderVolumetricWheelTracks(this.ctx, skidMarks, minX, minY, maxX, maxY);
  }

  // --- ORGANIC BLOB PATH HELPER ---
  /** Per-frame state for liquid surface effects. Refreshed once per render() from time of day and visible vehicles. */
  private liquidFx: {
    sunElev: number;          // 0..1 sun height (0 at night)
    shadowDirX: number;       // unit world direction shadows fall toward
    shadowDirY: number;
    sky: { r: number; g: number; b: number };
    vehicles: Vehicle[];
    reflectBudget: number;    // liquid surfaces left to receive reflections this frame
    shadowBudget: number;     // liquid surfaces left to receive shadows this frame
  } = { sunElev: 0, shadowDirX: 0, shadowDirY: 1, sky: { r: 186, g: 230, b: 253 }, vehicles: [], reflectBudget: 0, shadowBudget: 0 };

  private updateLiquidFx(timeHour: number, nightAlpha: number, vehicles: Vehicle[], calendar?: { sunriseHour?: number; sunsetHour?: number }) {
    const sunState = getCurrentSunShadowState();
    const day = 1 - Math.min(1, nightAlpha * 1.25);
    const fx = this.liquidFx;
    fx.sunElev = sunState.sunElevation * day;
    fx.shadowDirX = sunState.shadowDirX;
    fx.shadowDirY = sunState.shadowDirY;
    fx.sky = {
      r: Math.round(186 + (30 - 186) * nightAlpha),
      g: Math.round(230 + (41 - 230) * nightAlpha),
      b: Math.round(253 + (59 - 253) * nightAlpha),
    };
    fx.vehicles = vehicles;
    fx.reflectBudget = performanceConfig.liquidReflectionLimit;
    fx.shadowBudget = performanceConfig.liquidReflectionLimit;
  }

  /**
   * Draws reflections and dynamic shadows on one liquid surface. Call in local coordinates right after the
   * liquid body is filled. origin/angle describe where the liquid sits and how it is rotated in world space.
   */
  private drawLiquidSurfaceFx(
    ctx: CanvasRenderingContext2D,
    rx: number,
    ry: number,
    seed: number,
    alpha: number,
    origin: { x: number; y: number; angle: number },
    roughness: number = 0
  ) {
    const fx = this.liquidFx;
    const reflect = performanceConfig.enableLiquidReflections && fx.reflectBudget > 0 && performanceConfig.liquidReflectionStrength > 0;
    const shadow = performanceConfig.enableLiquidShadows && fx.sunElev > 0.05 && fx.shadowBudget > 0
      && fx.vehicles.length > 0 && performanceConfig.liquidShadowStrength > 0;
    if (!reflect && !shadow) return;

    const a = Math.cos(-origin.angle);
    const b = Math.sin(-origin.angle);
    // World vector -> local liquid space
    const toLocal = (wx: number, wy: number) => ({ x: wx * a - wy * b, y: wx * b + wy * a });

    ctx.save();
    this.drawOrganicBlob(ctx, rx, ry, seed, roughness);
    ctx.clip();

    if (reflect) {
      fx.reflectBudget--;
      const strength = performanceConfig.liquidReflectionStrength / 100;
      const { r, g, b: skyB } = fx.sky;
      const useGpu = performanceConfig.enableGpuPostFx;
      // Fresnel-style rim (restrained when WebGL2 GPU Fresnel shader handles real sky reflections)
      const rim = safeRadialGradient(ctx, 0, 0, rx * 0.3, 0, 0, Math.max(rx, ry) * 1.05);
      rim.addColorStop(0, `rgba(${r}, ${g}, ${skyB}, 0)`);
      rim.addColorStop(0.7, `rgba(${r}, ${g}, ${skyB}, ${((useGpu ? 0.03 : 0.08) * strength * alpha).toFixed(3)})`);
      rim.addColorStop(1, `rgba(${r}, ${g}, ${skyB}, ${((useGpu ? 0.14 : 0.36) * strength * alpha).toFixed(3)})`);
      ctx.fillStyle = rim;
      ctx.fillRect(-rx * 1.2, -ry * 1.2, rx * 2.4, ry * 2.4);

      // 2D fallback sun-glint oval only when GPU PostFX shader is turned off
      if (!useGpu && fx.sunElev > 0.05) {
        const sun = toLocal(-fx.shadowDirX, -fx.shadowDirY);
        const shimmer = 0.85 + 0.15 * Math.sin(visualPerfNow() * 0.002 + seed);
        ctx.fillStyle = `rgba(255, 255, 255, ${(0.45 * fx.sunElev * strength * alpha * shimmer).toFixed(3)})`;
        ctx.beginPath();
        safeEllipse(ctx, sun.x * rx * 0.35, sun.y * ry * 0.35, rx * 0.22, ry * 0.1, Math.atan2(sun.y, sun.x), 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (shadow) {
      fx.shadowBudget--;
      const strength = performanceConfig.liquidShadowStrength / 100;
      // Shadows lengthen as the sun gets lower
      const castLen = 14 / Math.max(0.25, fx.sunElev);
      const reach = Math.max(rx, ry) + 40;
      ctx.fillStyle = `rgba(2, 6, 23, ${(0.30 * fx.sunElev * strength * alpha).toFixed(3)})`;
      for (const v of fx.vehicles) {
        // Shadow centre in world space, then rejected early if it cannot touch this liquid
        const scx = v.x + fx.shadowDirX * castLen;
        const scy = v.y + fx.shadowDirY * castLen;
        const ox = scx - origin.x;
        const oy = scy - origin.y;
        const maxReach = reach + v.length;
        if (ox * ox + oy * oy > maxReach * maxReach) continue;
        const local = toLocal(ox, oy);
        const halfL = v.length / 2;
        const halfW = (v.width || 16) / 2;
        const vw = v.width || 16;
        ctx.save();
        ctx.translate(local.x, local.y);
        ctx.rotate(v.angle - origin.angle);
        if (ctx.roundRect) {
          ctx.beginPath();
          ctx.roundRect(-halfL, -halfW, v.length, vw, Math.min(4, vw * 0.25));
          ctx.fill();
        } else {
          ctx.fillRect(-halfL, -halfW, v.length, vw);
        }
        ctx.restore();
      }
    }

    ctx.restore();
  }

  private parseHexRgb(hex: string | undefined, fallback: [number, number, number]): [number, number, number] {
    if (!hex) return fallback;
    const h = hex.trim();
    if (h.startsWith('#')) {
      const raw = h.slice(1);
      if (raw.length === 3) {
        const r = parseInt(raw[0] + raw[0], 16);
        const g = parseInt(raw[1] + raw[1], 16);
        const b = parseInt(raw[2] + raw[2], 16);
        if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) return [r, g, b];
      } else if (raw.length >= 6) {
        const r = parseInt(raw.slice(0, 2), 16);
        const g = parseInt(raw.slice(2, 4), 16);
        const b = parseInt(raw.slice(4, 6), 16);
        if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) return [r, g, b];
      }
    }
    const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i.exec(h);
    if (m) {
      return [
        Math.max(0, Math.min(255, Math.round(Number(m[1])))),
        Math.max(0, Math.min(255, Math.round(Number(m[2])))),
        Math.max(0, Math.min(255, Math.round(Number(m[3])))),
      ];
    }
    return fallback;
  }

  private getStainShapeParams(
    stain: GameWorld['stains'][number],
    effSurface: string
  ): { rx: number; ry: number; rough: number; filmAngle: number; grow: number } {
    const grow = stain.filmCap ? Math.min(1, stain.radius / stain.filmCap) : 0;
    let viscRoughScale = 0.55;
    let viscElongCap = 0.8;
    let baseAspect = 0.88;
    switch (stain.type) {
      case 'juice_sauce':
      case 'blood':
        viscRoughScale = 0.14; viscElongCap = 0.22; baseAspect = 0.94; break;
      case 'oil':
      case 'culinary_oil':
        viscRoughScale = 0.18; viscElongCap = 0.30; baseAspect = 0.92; break;
      case 'brake_fluid':
      case 'milk':
      case 'detergent':
        viscRoughScale = 0.30; viscElongCap = 0.45; baseAspect = 0.90; break;
      case 'coolant':
      case 'diesel':
      case 'sewage':
        viscRoughScale = 0.36; viscElongCap = 0.55; baseAspect = 0.89; break;
      case 'wine':
      case 'beer':
      case 'coffee_tea':
        viscRoughScale = 0.48; viscElongCap = 0.65; baseAspect = 0.87; break;
      case 'water':
      case 'washer_fluid':
        viscRoughScale = 0.58; viscElongCap = 0.78; baseAspect = 0.86; break;
      case 'fuel':
      case 'alcohol':
        viscRoughScale = 0.78; viscElongCap = 0.95; baseAspect = 0.84; break;
    }
    if (effSurface === 'ice') {
      viscRoughScale *= 0.45;
      viscElongCap *= 0.65;
    } else if (effSurface === 'gravel_road') {
      viscRoughScale = Math.min(1.0, viscRoughScale * 1.35 + 0.18);
    } else if (effSurface === 'snow') {
      viscRoughScale *= 0.65;
    } else if (effSurface === 'concrete') {
      viscElongCap = Math.min(1.15, viscElongCap * 1.15);
    }
    const rawElong = Math.min(viscElongCap, stain.spreadElong ?? 0.45);
    const stretch = 1 + rawElong * 0.65 * Math.max(0.25, grow);
    const rOut = Math.max(0.1, stain.radius);
    const rx = rOut * Math.sqrt(stretch);
    const ry = rOut * baseAspect / Math.sqrt(stretch);
    const rough = Math.max(0.05, viscRoughScale * (0.35 + 0.65 * grow));
    const filmAngle = (grow > 0.02 || rawElong > 0.2) ? (stain.spreadAngle ?? 0) : 0;
    return { rx, ry, rough, filmAngle, grow };
  }

  private drawOrganicBlob(ctx: CanvasRenderingContext2D, rx: number, ry: number, seed: number, roughness: number = 0) {
    ctx.beginPath();
    // Smooth natural puddle lobes; roughness > 0 adds gentle organic edge irregularity without spiky star petals
    const numPoints = roughness > 0.25 ? 28 : 20;
    for (let i = 0; i <= numPoints; i++) {
      const angle = (i / numPoints) * Math.PI * 2;
      const wave1 = Math.sin(angle * 2 + seed * 10) * 0.08;
      const wave2 = Math.cos(angle * 3 + seed * 17) * 0.06;
      const wave3 = roughness > 0 ? Math.sin(angle * 5 + seed * 23) * 0.075 * roughness : 0;
      const wave4 = roughness > 0 ? Math.cos(angle * 8 + seed * 29) * 0.045 * roughness : 0;
      const rScale = 1 + wave1 + wave2 + wave3 + wave4;
      const x = Math.cos(angle) * rx * rScale;
      const y = Math.sin(angle) * ry * rScale;
      if (i === 0) {
        ctx.moveTo(x, y);
      } else {
        ctx.lineTo(x, y);
      }
    }
    ctx.closePath();
  }

  // --- FLUID STAINS (OIL, COOLANT, FUEL ON ROAD SURFACE) ---
  private renderStains(
    stains: GameWorld['stains'],
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    isFreezing: boolean = false,
    world?: GameWorld
  ) {
    if (!stains || stains.length === 0) return;
    const ctx = this.ctx;
    const ww = world ? getEffectiveWeatherWeights(world) : null;
    const snowCover = ww ? ww.snowCover : (world?.snowCover ?? 0);
    const surfWet = ww ? ww.surfaceWetness : (world?.surfaceWetness ?? 0);
    const useGpu = performanceConfig.enableGpuPostFx;
    const sunState = getCurrentSunShadowState();
    const dayVis = Math.max(0.26, 1 - (sunState.isNight ? 0.85 : 0) * 0.72);

    // Newest stains are appended last; keep only the newest `stainsLimit`
    const stainStart = Math.max(0, stains.length - performanceConfig.stainsLimit);
    for (let si = stainStart; si < stains.length; si++) {
      const stain = stains[si];
      const pad = 34 + stain.radius * 1.1;
      if (stain.x < minX - pad || stain.x > maxX + pad || stain.y < minY - pad || stain.y > maxY + pad) continue;

      const isLiquid = stain.type !== 'sand' && stain.type !== 'soil' && stain.type !== 'snow_footprint';
      if (isLiquid && !stain.surfaceType && world) {
        stain.surfaceType = getSurfaceTypeAt(world, stain.x, stain.y).type;
      }
      const baseSurface = stain.surfaceType || 'asphalt';
      const isOnIce = baseSurface === 'ice' || (isFreezing && stain.type === 'water');
      const isOnSnow = isLiquid && !isOnIce && baseSurface !== 'water' && snowCover > 0.35;
      const effSurface = isOnSnow ? 'snow' : baseSurface;
      const isWetPavement = surfWet > 0.20 && (baseSurface === 'asphalt' || baseSurface === 'concrete') && !isOnSnow;

      // Check overlapping water puddle/stain (used to gate gasoline/diesel iridescence)
      let onWaterPool = false;
      if (isLiquid && (stain.type === 'fuel' || stain.type === 'diesel') && world) {
        if (world.puddles && world.puddles.length > 0) {
          for (let pi = 0; pi < world.puddles.length; pi++) {
            const p = world.puddles[pi];
            const reach = Math.max(p.radiusX, p.radiusY) + stain.radius;
            const dx = stain.x - p.x;
            const dy = stain.y - p.y;
            if (dx * dx + dy * dy < reach * reach) { onWaterPool = true; break; }
          }
        }
        if (!onWaterPool) {
          for (let wi = stainStart; wi < stains.length; wi++) {
            const other = stains[wi];
            if (other.type !== 'water') continue;
            const dx = stain.x - other.x;
            const dy = stain.y - other.y;
            const reach = stain.radius + other.radius;
            if (dx * dx + dy * dy < reach * reach) { onWaterPool = true; break; }
          }
        }
      }
      const showFuelRainbow = isWetPavement || onWaterPool;

      const { rx, ry, rough, filmAngle } = this.getStainShapeParams(stain, effSurface);
      const isOilyOrThick = stain.type === 'oil' || stain.type === 'diesel' || stain.type === 'culinary_oil' || stain.type === 'blood' || stain.type === 'juice_sauce';

      // Surface-dependent opacity / absorption
      let surfAlphaMult = 1.0;
      if (isLiquid) {
        if (effSurface === 'grass') surfAlphaMult = isOilyOrThick ? 0.62 : 0.44;
        else if (effSurface === 'gravel_road') surfAlphaMult = isOilyOrThick ? 0.68 : 0.52;
        else if (effSurface === 'dirt_road') surfAlphaMult = isOilyOrThick ? 0.72 : 0.54;
        else if (effSurface === 'sand') surfAlphaMult = isOilyOrThick ? 0.66 : 0.46;
        else if (effSurface === 'mud') surfAlphaMult = isOilyOrThick ? 0.80 : 0.45;
        else if (effSurface === 'snow') surfAlphaMult = 0.88;
        else if (effSurface === 'concrete') surfAlphaMult = 0.94;
      }

      const thin = stain.radius > 3 ? Math.max(0.55, Math.sqrt(3.2 / stain.radius)) : 1;
      const baseAlpha = typeof stain.alpha === 'number' && isFinite(stain.alpha) ? Math.max(0, Math.min(1, stain.alpha)) : 0.85;
      const stainAlpha = Math.min(0.95, baseAlpha * thin * surfAlphaMult);
      if (stainAlpha <= 0.01) continue;

      const age01 = Math.max(0, Math.min(1, stain.life / Math.max(1, stain.maxLife)));
      const seed = (stain as any)._matSeed ?? ((stain as any)._matSeed = hashString(stain.id));

      ctx.save();
      ctx.translate(stain.x, stain.y);
      if (filmAngle !== 0) ctx.rotate(filmAngle);

      // Surface base preparation: soak halo on porous soil/sand/concrete, melt crater (проталина) on snow
      if (isLiquid) {
        if (effSurface === 'snow') {
          // Recessed wet slush melt halo around spilled liquid on snow so bright/pale liquids never vanish
          const meltR = rx * 1.18;
          const meltGrad = safeRadialGradient(ctx, 0, 0, rx * 0.25, 0, 0, meltR);
          meltGrad.addColorStop(0, `rgba(92, 114, 138, ${Math.min(0.62, baseAlpha * 0.54)})`);
          meltGrad.addColorStop(0.68, `rgba(128, 152, 178, ${Math.min(0.42, baseAlpha * 0.34)})`);
          meltGrad.addColorStop(1, `rgba(176, 198, 220, 0)`);
          ctx.fillStyle = meltGrad;
          this.drawOrganicBlob(ctx, meltR, ry * 1.18, seed, rough * 0.7);
          ctx.fill();
        } else if (effSurface === 'sand' || effSurface === 'dirt_road') {
          // Wide damp darkened capillary absorption zone in porous soil/sand
          const soakRx = rx * 1.24;
          const soakRy = ry * 1.24;
          const soakGrad = safeRadialGradient(ctx, 0, 0, rx * 0.15, 0, 0, soakRx);
          soakGrad.addColorStop(0, `rgba(28, 18, 10, ${Math.min(0.55, baseAlpha * 0.48)})`);
          soakGrad.addColorStop(0.70, `rgba(38, 24, 12, ${Math.min(0.36, baseAlpha * 0.30)})`);
          soakGrad.addColorStop(1, `rgba(38, 24, 12, 0)`);
          ctx.fillStyle = soakGrad;
          this.drawOrganicBlob(ctx, soakRx, soakRy, seed, rough * 0.9);
          ctx.fill();
        } else if (effSurface === 'concrete') {
          // Subtle pale-dark pore halo on concrete slabs
          const haloGrad = safeRadialGradient(ctx, 0, 0, rx * 0.55, 0, 0, rx * 1.14);
          haloGrad.addColorStop(0, `rgba(24, 30, 38, ${baseAlpha * 0.18})`);
          haloGrad.addColorStop(1, `rgba(24, 30, 38, 0)`);
          ctx.fillStyle = haloGrad;
          this.drawOrganicBlob(ctx, rx * 1.14, ry * 1.14, seed, rough);
          ctx.fill();
        } else if (isWetPavement) {
          // Soft wet diffusion edge when spilling onto already wet asphalt/concrete
          const featherGrad = safeRadialGradient(ctx, 0, 0, rx * 0.5, 0, 0, rx * 1.16);
          featherGrad.addColorStop(0, `rgba(14, 20, 28, ${baseAlpha * 0.16})`);
          featherGrad.addColorStop(1, `rgba(14, 20, 28, 0)`);
          ctx.fillStyle = featherGrad;
          this.drawOrganicBlob(ctx, rx * 1.16, ry * 1.16, seed, rough);
          ctx.fill();
        }
      }

      if (stain.type === 'oil') {
        // Viscous dark petroleum hydrocarbon pool with warm bronze-amber outer meniscus rim
        const grad = safeRadialGradient(ctx, -rx * 0.10, -ry * 0.10, 0, 0, 0, rx);
        grad.addColorStop(0, `rgba(8, 10, 14, ${Math.min(0.95, stainAlpha * 0.92)})`);
        grad.addColorStop(0.60, `rgba(16, 18, 22, ${stainAlpha * 0.84})`);
        grad.addColorStop(0.84, `rgba(54, 38, 18, ${stainAlpha * 0.58})`);
        grad.addColorStop(0.95, `rgba(86, 62, 30, ${stainAlpha * 0.26})`);
        grad.addColorStop(1, `rgba(86, 62, 30, 0)`);

        ctx.fillStyle = grad;
        this.drawOrganicBlob(ctx, rx, ry, seed, rough);
        ctx.fill();

      } else if (stain.type === 'coolant') {
        // Use the liquid's real color (G12+ defaults to magenta-pink '#ec4899', matching the canister)
        const [cr, cg, cb] = this.parseHexRgb(stain.color, [236, 72, 153]);
        const dr = Math.round(cr * 0.52);
        const dg = Math.round(cg * 0.42);
        const db = Math.round(cb * 0.50);
        const lr = Math.min(255, Math.round(cr * 1.08));
        const lg = Math.min(255, Math.round(cg * 1.05));
        const lb = Math.min(255, Math.round(cb * 1.06));
        const grad = safeRadialGradient(ctx, -rx * 0.08, -ry * 0.08, 0, 0, 0, rx);
        grad.addColorStop(0, `rgba(${dr}, ${dg}, ${db}, ${Math.min(0.86, stainAlpha * 0.80)})`);
        grad.addColorStop(0.55, `rgba(${cr}, ${cg}, ${cb}, ${stainAlpha * 0.68})`);
        grad.addColorStop(0.86, `rgba(${lr}, ${lg}, ${lb}, ${stainAlpha * 0.42})`);
        grad.addColorStop(1, `rgba(${dr}, ${dg}, ${db}, 0)`);

        ctx.fillStyle = grad;
        this.drawOrganicBlob(ctx, rx, ry, seed, rough);
        ctx.fill();

      } else if (stain.type === 'fuel') {
        // Almost colorless volatile hydrocarbon film; rainbow iridescence ONLY on wet asphalt or water
        const grad = safeRadialGradient(ctx, -rx * 0.10, -ry * 0.10, 0, 0, 0, rx);
        if (isOnSnow) {
          grad.addColorStop(0, `rgba(92, 106, 122, ${stainAlpha * 0.50})`);
          grad.addColorStop(0.65, `rgba(118, 134, 152, ${stainAlpha * 0.34})`);
          grad.addColorStop(1, `rgba(118, 134, 152, 0)`);
        } else {
          grad.addColorStop(0, `rgba(16, 22, 30, ${stainAlpha * 0.54})`);
          grad.addColorStop(0.62, `rgba(26, 34, 44, ${stainAlpha * 0.40})`);
          grad.addColorStop(0.88, `rgba(42, 50, 58, ${stainAlpha * 0.24})`);
          grad.addColorStop(1, `rgba(42, 50, 58, 0)`);
        }
        ctx.fillStyle = grad;
        this.drawOrganicBlob(ctx, rx, ry, seed, rough);
        ctx.fill();

        if (showFuelRainbow && !useGpu) {
          const irid = safeRadialGradient(ctx, rx * 0.16, -ry * 0.12, rx * 0.08, 0, 0, rx * 0.94);
          irid.addColorStop(0, `rgba(56, 189, 248, ${stainAlpha * 0.22})`);
          irid.addColorStop(0.45, `rgba(168, 85, 247, ${stainAlpha * 0.20})`);
          irid.addColorStop(0.75, `rgba(52, 211, 153, ${stainAlpha * 0.16})`);
          irid.addColorStop(1, `rgba(52, 211, 153, 0)`);
          ctx.fillStyle = irid;
          this.drawOrganicBlob(ctx, rx * 0.92, ry * 0.92, seed, rough);
          ctx.fill();
        }

      } else if (stain.type === 'sand') {
        // --- Volumetric sand cone slope gradient oriented toward current sun direction ---
        const peakX = sunState.sunDirX * rx * 0.18;
        const peakY = sunState.sunDirY * ry * 0.18;
        const mainGrad = safeRadialGradient(ctx, peakX, peakY, 2, peakX, peakY, rx * 1.1);
        
        mainGrad.addColorStop(0, `rgba(254, 240, 138, ${stainAlpha * 1.0})`);
        mainGrad.addColorStop(0.15, `rgba(234, 179, 8, ${stainAlpha * 0.95})`);
        mainGrad.addColorStop(0.4, `rgba(217, 119, 6, ${stainAlpha * 0.92})`);
        mainGrad.addColorStop(0.7, `rgba(146, 64, 14, ${stainAlpha * 0.88})`);
        mainGrad.addColorStop(0.9, `rgba(120, 53, 4, ${stainAlpha * 0.55})`);
        mainGrad.addColorStop(1, `rgba(120, 53, 4, 0)`);

        ctx.fillStyle = mainGrad;
        this.drawOrganicBlob(ctx, rx, ry, seed, rough);
        ctx.fill();

        ctx.strokeStyle = `rgba(146, 64, 14, ${stainAlpha * 0.35})`;
        ctx.lineWidth = 1.5;
        for (const rFactor of [0.35, 0.65]) {
          ctx.beginPath();
          safeEllipse(ctx, peakX * (1 - rFactor), peakY * (1 - rFactor), rx * rFactor, ry * rFactor, 0, 0, Math.PI * 2);
          ctx.stroke();
        }

        const peakGrad = safeRadialGradient(ctx, peakX, peakY, 0, peakX, peakY, rx * 0.4);
        peakGrad.addColorStop(0, `rgba(255, 255, 255, ${stainAlpha * 0.6})`);
        peakGrad.addColorStop(0.5, `rgba(254, 240, 138, ${stainAlpha * 0.3})`);
        peakGrad.addColorStop(1, `rgba(254, 240, 138, 0)`);
        ctx.fillStyle = peakGrad;
        ctx.beginPath();
        safeEllipse(ctx, peakX, peakY, rx * 0.35, ry * 0.35, 0, 0, Math.PI * 2);
        ctx.fill();

        for (let s = 0; s < 45; s++) {
          const randAngle = (s * 2.39996) + seed;
          const progress = Math.pow(Math.sin(s * 7.9 + seed) * 0.5 + 0.5, 1.5);
          const rDist = progress * rx * 0.9;
          const gx = Math.cos(randAngle) * rDist + (peakX * (1 - progress));
          const gy = Math.sin(randAngle) * rDist + (peakY * (1 - progress));
          const leftTopBias = gx < 0 && gy < 0;
          const color = leftTopBias
            ? (s % 2 === 0 ? `rgba(255, 255, 255, ${stainAlpha * 0.9})` : `rgba(254, 243, 199, ${stainAlpha * 0.9})`)
            : (s % 2 === 0 ? `rgba(180, 83, 9, ${stainAlpha * 0.75})` : `rgba(120, 53, 4, ${stainAlpha * 0.8})`);
          const grainSize = s % 3 === 0 ? 1.5 : 1.0;
          ctx.fillStyle = color;
          ctx.fillRect(gx - grainSize / 2, gy - grainSize / 2, grainSize, grainSize);
        }

      } else if (stain.type === 'soil') {
        const peakX = -rx * 0.25;
        const peakY = -ry * 0.25;
        const soilGrad = safeRadialGradient(ctx, peakX, peakY, rx * 0.05, 0, 0, rx);
        soilGrad.addColorStop(0, `rgba(120, 84, 52, ${Math.min(1, stainAlpha * 1.05)})`);
        soilGrad.addColorStop(0.45, `rgba(92, 62, 36, ${Math.min(1, stainAlpha * 0.96)})`);
        soilGrad.addColorStop(0.82, `rgba(62, 41, 23, ${stainAlpha * 0.85})`);
        soilGrad.addColorStop(1, `rgba(38, 25, 14, 0)`);

        ctx.save();
        ctx.translate(rx * 0.14, ry * 0.16);
        ctx.fillStyle = `rgba(12, 8, 4, ${stainAlpha * 0.45})`;
        this.drawOrganicBlob(ctx, rx * 0.96, ry * 0.96, seed, rough);
        ctx.fill();
        ctx.restore();

        ctx.fillStyle = soilGrad;
        this.drawOrganicBlob(ctx, rx, ry, seed, rough);
        ctx.fill();

        const clodCount = Math.min(48, Math.max(8, Math.floor(rx * 1.8)));
        for (let s = 0; s < clodCount; s++) {
          const randAngle = (s * 2.39996) + seed;
          const progress = Math.pow(Math.sin(s * 6.7 + seed) * 0.5 + 0.5, 1.35);
          const rDist = progress * rx * 0.86;
          const gx = Math.cos(randAngle) * rDist + (peakX * (1 - progress));
          const gy = Math.sin(randAngle) * rDist + (peakY * (1 - progress));
          const lightBias = gx < 0 && gy < 0;
          ctx.fillStyle = lightBias
            ? `rgba(146, 108, 70, ${stainAlpha * 0.78})`
            : `rgba(45, 29, 15, ${stainAlpha * 0.82})`;
          const clodR = s % 3 === 0 ? 1.8 : 1.2;
          ctx.beginPath();
          ctx.arc(gx, gy, clodR, 0, Math.PI * 2);
          ctx.fill();
        }

      } else if (stain.type === 'water') {
        if (isFreezing) {
          const grad = safeRadialGradient(ctx, -rx * 0.1, -ry * 0.1, 0, 0, 0, rx);
          grad.addColorStop(0, `rgba(210, 228, 248, ${stainAlpha * 0.66})`);
          grad.addColorStop(0.55, `rgba(176, 214, 242, ${stainAlpha * 0.46})`);
          grad.addColorStop(0.86, `rgba(128, 152, 178, ${stainAlpha * 0.34})`);
          grad.addColorStop(1, `rgba(200, 225, 245, 0)`);

          ctx.fillStyle = grad;
          this.drawOrganicBlob(ctx, rx, ry, seed, rough * 0.5);
          ctx.fill();

          ctx.strokeStyle = `rgba(248, 252, 255, ${stainAlpha * 0.65})`;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(-rx * 0.3, -ry * 0.1);
          ctx.lineTo(0, 0);
          ctx.lineTo(rx * 0.35, ry * 0.2);
          ctx.stroke();

          ctx.fillStyle = `rgba(255, 255, 255, ${stainAlpha * 0.55})`;
          ctx.beginPath();
          safeEllipse(ctx, -rx * 0.2, -ry * 0.18, rx * 0.26, ry * 0.08, -0.2, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // Clear water: dark wet absorption + cool slate sky reflection tint (readable even without shaders!)
          ctx.save();
          ctx.scale(Math.max(0.5, rx), Math.max(0.5, ry));
          const grad = safeRadialGradient(ctx, -0.06 * sunState.sunDirX, -0.06 * sunState.sunDirY, 0, 0, 0, 1);
          if (isOnSnow) {
            grad.addColorStop(0, `rgba(112, 138, 168, ${stainAlpha * 0.52})`);
            grad.addColorStop(0.70, `rgba(88, 114, 144, ${stainAlpha * 0.44})`);
            grad.addColorStop(1, `rgba(88, 114, 144, 0)`);
          } else {
            grad.addColorStop(0, `rgba(${Math.round(52 * dayVis)}, ${Math.round(78 * dayVis)}, ${Math.round(104 * dayVis)}, ${stainAlpha * 0.46})`);
            grad.addColorStop(0.62, `rgba(${Math.round(24 * dayVis)}, ${Math.round(38 * dayVis)}, ${Math.round(52 * dayVis)}, ${stainAlpha * 0.48})`);
            grad.addColorStop(0.88, `rgba(12, 16, 22, ${stainAlpha * 0.50})`);
            grad.addColorStop(1, `rgba(12, 16, 22, 0)`);
          }
          ctx.fillStyle = grad;
          this.drawOrganicBlob(ctx, 1, 1, seed, rough);
          ctx.fill();
          ctx.restore();
          // Crisp thin sky-glint edge when shaders are off so water is clearly visible
          if (!useGpu && dayVis > 0.2) {
            ctx.strokeStyle = `rgba(198, 224, 246, ${(stainAlpha * 0.34 * dayVis).toFixed(3)})`;
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            safeEllipse(ctx, -rx * 0.14, -ry * 0.14, rx * 0.52, ry * 0.22, -0.3, Math.PI * 0.95, Math.PI * 1.85);
            ctx.stroke();
          }
        }
      } else if (stain.type === 'diesel') {
        const grad = safeRadialGradient(ctx, -rx * 0.10, -ry * 0.10, 0, 0, 0, rx);
        grad.addColorStop(0, `rgba(74, 62, 20, ${Math.min(0.86, stainAlpha * 0.78)})`);
        grad.addColorStop(0.55, `rgba(128, 98, 28, ${stainAlpha * 0.62})`);
        grad.addColorStop(0.84, `rgba(162, 128, 42, ${stainAlpha * 0.38})`);
        grad.addColorStop(1, `rgba(104, 96, 54, 0)`);

        ctx.fillStyle = grad;
        this.drawOrganicBlob(ctx, rx, ry, seed, rough);
        ctx.fill();

        if (showFuelRainbow && !useGpu) {
          const irid = safeRadialGradient(ctx, rx * 0.12, -ry * 0.1, rx * 0.1, 0, 0, rx * 0.9);
          irid.addColorStop(0, `rgba(192, 132, 252, ${stainAlpha * 0.18})`);
          irid.addColorStop(0.5, `rgba(56, 189, 248, ${stainAlpha * 0.16})`);
          irid.addColorStop(1, `rgba(250, 204, 21, 0)`);
          ctx.fillStyle = irid;
          this.drawOrganicBlob(ctx, rx * 0.88, ry * 0.88, seed, rough);
          ctx.fill();
        }

      } else if (stain.type === 'culinary_oil') {
        // Translucent golden-amber oil (soft natural edge, no thick plastic rim)
        const grad = safeRadialGradient(ctx, -rx * 0.10, -ry * 0.10, 0, 0, 0, rx);
        grad.addColorStop(0, `rgba(196, 138, 18, ${stainAlpha * (isOnSnow ? 0.68 : 0.48)})`);
        grad.addColorStop(0.62, `rgba(218, 166, 28, ${stainAlpha * (isOnSnow ? 0.56 : 0.38)})`);
        grad.addColorStop(0.90, `rgba(232, 190, 64, ${stainAlpha * 0.22})`);
        grad.addColorStop(1, `rgba(232, 190, 64, 0)`);

        ctx.fillStyle = grad;
        this.drawOrganicBlob(ctx, rx, ry, seed, rough);
        ctx.fill();

      } else if (stain.type === 'alcohol') {
        const grad = safeRadialGradient(ctx, -rx * 0.08, -ry * 0.08, 0, 0, 0, rx);
        if (isOnSnow) {
          grad.addColorStop(0, `rgba(124, 146, 170, ${stainAlpha * 0.44})`);
          grad.addColorStop(0.72, `rgba(148, 170, 194, ${stainAlpha * 0.26})`);
          grad.addColorStop(1, `rgba(148, 170, 194, 0)`);
        } else {
          grad.addColorStop(0, `rgba(22, 32, 46, ${stainAlpha * 0.36})`);
          grad.addColorStop(0.68, `rgba(34, 48, 66, ${stainAlpha * 0.28})`);
          grad.addColorStop(0.92, `rgba(148, 182, 210, ${stainAlpha * 0.20})`);
          grad.addColorStop(1, `rgba(148, 182, 210, 0)`);
        }
        ctx.fillStyle = grad;
        this.drawOrganicBlob(ctx, rx, ry, seed, rough);
        ctx.fill();
        if (!useGpu && dayVis > 0.2) {
          ctx.fillStyle = `rgba(235, 246, 255, ${(stainAlpha * 0.42 * dayVis).toFixed(3)})`;
          ctx.beginPath();
          safeEllipse(ctx, -rx * 0.22, -ry * 0.18, rx * 0.24, ry * 0.07, -0.35, 0, Math.PI * 2);
          ctx.fill();
        }

      } else if (stain.type === 'wine') {
        const grad = safeRadialGradient(ctx, -rx * 0.10, -ry * 0.10, 0, 0, 0, rx);
        grad.addColorStop(0, `rgba(68, 10, 28, ${Math.min(0.90, stainAlpha * 0.84)})`);
        grad.addColorStop(0.58, `rgba(116, 18, 46, ${stainAlpha * 0.72})`);
        grad.addColorStop(0.84, `rgba(136, 26, 56, ${stainAlpha * (0.48 + age01 * 0.20)})`);
        grad.addColorStop(1, `rgba(96, 18, 40, 0)`);

        ctx.fillStyle = grad;
        this.drawOrganicBlob(ctx, rx, ry, seed, rough);
        ctx.fill();
        // Tannin drying ring strengthens as wine ages
        if (age01 > 0.18) {
          ctx.strokeStyle = `rgba(74, 12, 30, ${(stainAlpha * Math.min(0.58, age01 * 0.72)).toFixed(3)})`;
          ctx.lineWidth = 1.2;
          this.drawOrganicBlob(ctx, rx * 0.90, ry * 0.90, seed, rough);
          ctx.stroke();
        }

      } else if (stain.type === 'beer') {
        const grad = safeRadialGradient(ctx, -rx * 0.08, -ry * 0.08, 0, 0, 0, rx);
        grad.addColorStop(0, `rgba(168, 104, 16, ${stainAlpha * 0.60})`);
        grad.addColorStop(0.62, `rgba(206, 138, 26, ${stainAlpha * 0.48})`);
        grad.addColorStop(0.88, `rgba(226, 184, 96, ${stainAlpha * 0.34})`);
        grad.addColorStop(1, `rgba(226, 184, 96, 0)`);

        ctx.fillStyle = grad;
        this.drawOrganicBlob(ctx, rx, ry, seed, rough);
        ctx.fill();
        // Foam collar settles over the first minutes
        const foamFade = Math.max(0, 1 - age01 * 2.2);
        if (foamFade > 0.08) {
          ctx.strokeStyle = `rgba(246, 240, 214, ${(stainAlpha * 0.46 * foamFade).toFixed(3)})`;
          ctx.lineWidth = 1.4;
          this.drawOrganicBlob(ctx, rx * 0.88, ry * 0.88, seed, rough);
          ctx.stroke();
        }

      } else if (stain.type === 'juice_sauce') {
        // Thick rounded sauce/puree mound with crisp glossy core
        const grad = safeRadialGradient(ctx, -rx * 0.10, -ry * 0.10, 0, 0, 0, rx);
        grad.addColorStop(0, `rgba(148, 24, 16, ${Math.min(0.94, stainAlpha * 0.92)})`);
        grad.addColorStop(0.62, `rgba(196, 44, 22, ${stainAlpha * 0.84})`);
        grad.addColorStop(0.90, `rgba(164, 34, 18, ${stainAlpha * 0.62})`);
        grad.addColorStop(1, `rgba(128, 26, 14, 0)`);

        ctx.fillStyle = grad;
        this.drawOrganicBlob(ctx, rx, ry, seed, rough);
        ctx.fill();

      } else if (stain.type === 'brake_fluid') {
        // Clear pale-amber DOT-4 oil (higher contrast on snow)
        const grad = safeRadialGradient(ctx, -rx * 0.08, -ry * 0.08, 0, 0, 0, rx);
        grad.addColorStop(0, `rgba(176, 134, 24, ${stainAlpha * (isOnSnow ? 0.72 : 0.56)})`);
        grad.addColorStop(0.62, `rgba(212, 168, 42, ${stainAlpha * (isOnSnow ? 0.58 : 0.42)})`);
        grad.addColorStop(0.90, `rgba(232, 198, 86, ${stainAlpha * 0.24})`);
        grad.addColorStop(1, `rgba(232, 198, 86, 0)`);

        ctx.fillStyle = grad;
        this.drawOrganicBlob(ctx, rx, ry, seed, rough);
        ctx.fill();

      } else if (stain.type === 'washer_fluid') {
        // Watery translucent cool-blue alcohol-surfactant fluid
        const grad = safeRadialGradient(ctx, -rx * 0.08, -ry * 0.08, 0, 0, 0, rx);
        grad.addColorStop(0, `rgba(28, 114, 198, ${stainAlpha * (isOnSnow ? 0.64 : 0.48)})`);
        grad.addColorStop(0.60, `rgba(54, 148, 224, ${stainAlpha * (isOnSnow ? 0.50 : 0.36)})`);
        grad.addColorStop(0.88, `rgba(120, 198, 244, ${stainAlpha * 0.22})`);
        grad.addColorStop(1, `rgba(120, 198, 244, 0)`);

        ctx.fillStyle = grad;
        this.drawOrganicBlob(ctx, rx, ry, seed, rough);
        ctx.fill();

      } else if (stain.type === 'milk') {
        // Creamy off-white Mie core (capped to prevent white clipping) with bluish-grey Tyndall whey rim
        const grad = safeRadialGradient(ctx, -rx * 0.08, -ry * 0.08, 0, 0, 0, rx);
        grad.addColorStop(0, `rgba(226, 230, 235, ${Math.min(0.92, stainAlpha * 0.90)})`);
        grad.addColorStop(0.58, `rgba(204, 214, 226, ${stainAlpha * 0.80})`);
        grad.addColorStop(0.84, `rgba(148, 174, 198, ${stainAlpha * (isOnSnow ? 0.68 : 0.52)})`);
        grad.addColorStop(1, `rgba(138, 166, 192, 0)`);

        ctx.fillStyle = grad;
        this.drawOrganicBlob(ctx, rx, ry, seed, rough);
        ctx.fill();

      } else if (stain.type === 'coffee_tea') {
        const grad = safeRadialGradient(ctx, -rx * 0.08, -ry * 0.08, 0, 0, 0, rx);
        grad.addColorStop(0, `rgba(48, 22, 10, ${Math.min(0.88, stainAlpha * 0.78)})`);
        grad.addColorStop(0.56, `rgba(92, 46, 18, ${stainAlpha * 0.62})`);
        grad.addColorStop(0.82, `rgba(54, 24, 10, ${stainAlpha * (0.52 + age01 * 0.24)})`);
        grad.addColorStop(1, `rgba(88, 42, 16, 0)`);

        ctx.fillStyle = grad;
        this.drawOrganicBlob(ctx, rx, ry, seed, rough);
        ctx.fill();
        // Characteristic dark capillary coffee-ring effect
        ctx.strokeStyle = `rgba(38, 16, 6, ${(stainAlpha * (0.36 + age01 * 0.34)).toFixed(3)})`;
        ctx.lineWidth = 1.2;
        this.drawOrganicBlob(ctx, rx * 0.90, ry * 0.90, seed, rough);
        ctx.stroke();

      } else if (stain.type === 'detergent') {
        const grad = safeRadialGradient(ctx, -rx * 0.08, -ry * 0.08, 0, 0, 0, rx);
        grad.addColorStop(0, `rgba(36, 148, 178, ${stainAlpha * (isOnSnow ? 0.72 : 0.58)})`);
        grad.addColorStop(0.62, `rgba(84, 184, 208, ${stainAlpha * (isOnSnow ? 0.56 : 0.44)})`);
        grad.addColorStop(0.88, `rgba(218, 242, 248, ${stainAlpha * 0.40})`);
        grad.addColorStop(1, `rgba(218, 242, 248, 0)`);

        ctx.fillStyle = grad;
        this.drawOrganicBlob(ctx, rx, ry, seed, rough);
        ctx.fill();
        if (!useGpu) {
          ctx.fillStyle = `rgba(240, 250, 255, ${(stainAlpha * 0.62).toFixed(3)})`;
          const bCount = Math.min(10, Math.max(4, Math.floor(rx * 0.45)));
          for (let bi = 0; bi < bCount; bi++) {
            const ang = bi * 2.399 + seed * 3.1;
            const dist = (0.35 + ((bi * 37) % 10) * 0.05) * rx;
            ctx.beginPath();
            ctx.arc(Math.cos(ang) * dist, Math.sin(ang) * dist * 0.85, 0.8 + (bi % 3) * 0.45, 0, Math.PI * 2);
            ctx.fill();
          }
        }

      } else if (stain.type === 'sewage') {
        const grad = safeRadialGradient(ctx, -rx * 0.1, -ry * 0.1, 0, 0, 0, rx);
        grad.addColorStop(0, `rgba(48, 54, 24, ${Math.min(0.92, stainAlpha * 0.88)})`);
        grad.addColorStop(0.58, `rgba(68, 74, 34, ${stainAlpha * 0.78})`);
        grad.addColorStop(0.86, `rgba(42, 38, 20, ${stainAlpha * 0.54})`);
        grad.addColorStop(1, `rgba(42, 38, 20, 0)`);

        ctx.fillStyle = grad;
        this.drawOrganicBlob(ctx, rx, ry, seed, rough);
        ctx.fill();
        // Floating organic detritus flecks
        const fCount = Math.min(12, Math.max(4, Math.floor(rx * 0.5)));
        for (let fi = 0; fi < fCount; fi++) {
          const ang = fi * 2.1 + seed * 5.7;
          const dist = (0.18 + ((fi * 29) % 10) * 0.06) * rx;
          ctx.fillStyle = fi % 2 === 0
            ? `rgba(28, 24, 12, ${(stainAlpha * 0.78).toFixed(3)})`
            : `rgba(116, 108, 76, ${(stainAlpha * 0.55).toFixed(3)})`;
          ctx.fillRect(Math.cos(ang) * dist, Math.sin(ang) * dist * 0.85, 1.5, 1.1);
        }

      } else if (stain.type === 'snow_footprint') {
        const fpAngle = stain.spreadAngle ?? 0;
        ctx.save();
        if (filmAngle === 0 && fpAngle !== 0) ctx.rotate(fpAngle);
        const fLen = Math.max(2.2, Math.max(0.1, stain.radius) * 1.15);
        const fWid = Math.max(1.2, Math.max(0.1, stain.radius) * 0.52);
        ctx.fillStyle = `rgba(248, 250, 252, ${(stainAlpha * 0.55).toFixed(3)})`;
        ctx.beginPath();
        safeEllipse(ctx, 0.4, 0.4, fLen * 1.12, fWid * 1.14, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(122, 146, 174, ${(stainAlpha * 0.62).toFixed(3)})`;
        ctx.beginPath();
        safeEllipse(ctx, fLen * 0.22, 0, fLen * 0.62, fWid * 0.88, 0, 0, Math.PI * 2);
        safeEllipse(ctx, -fLen * 0.46, 0, fLen * 0.36, fWid * 0.72, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(71, 93, 122, ${(stainAlpha * 0.38).toFixed(3)})`;
        ctx.beginPath();
        safeEllipse(ctx, fLen * 0.14, -fWid * 0.16, fLen * 0.44, fWid * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();

      } else if (stain.type === 'blood') {
        // Fresh bright arterial crimson gradually coagulates into dark rusty oxblood
        const coreR = Math.round(92 - age01 * 34);
        const coreG = Math.round(10 - age01 * 2);
        const coreB = Math.round(14 - age01 * 4);
        const edgeR = Math.round(156 - age01 * 64);
        const edgeG = Math.round(18 + age01 * 6);
        const edgeB = Math.round(24 - age01 * 8);
        const grad = safeRadialGradient(ctx, -rx * 0.10, -ry * 0.10, 0, 0, 0, rx);
        grad.addColorStop(0, `rgba(${coreR}, ${coreG}, ${coreB}, ${Math.min(0.94, stainAlpha * 0.92)})`);
        grad.addColorStop(0.58, `rgba(${edgeR}, ${edgeG}, ${edgeB}, ${stainAlpha * 0.82})`);
        grad.addColorStop(0.88, `rgba(68, 12, 14, ${stainAlpha * 0.50})`);
        grad.addColorStop(1, `rgba(48, 8, 12, 0)`);

        ctx.fillStyle = grad;
        this.drawOrganicBlob(ctx, rx, ry, seed, rough);
        ctx.fill();
      }

      // Surface micro-occlusion overlays so gravel stones and grass blades peek through spilled fluids
      if (isLiquid && (effSurface === 'gravel_road' || effSurface === 'grass')) {
        const pokeCount = Math.min(18, Math.max(5, Math.floor(rx * 0.7)));
        for (let pi = 0; pi < pokeCount; pi++) {
          const ang = pi * 2.39996 + seed * 1.7;
          const frac = 0.18 + ((pi * 41) % 10) * 0.068;
          const px = Math.cos(ang) * rx * frac;
          const py = Math.sin(ang) * ry * frac;
          if (effSurface === 'grass') {
            ctx.strokeStyle = pi % 2 === 0 ? `rgba(48, 78, 28, ${Math.min(0.75, baseAlpha * 0.72)})` : `rgba(74, 108, 38, ${Math.min(0.68, baseAlpha * 0.65)})`;
            ctx.lineWidth = 1.0;
            ctx.beginPath();
            ctx.moveTo(px, py);
            ctx.lineTo(px + Math.cos(ang) * 2.2, py - 2.4);
            ctx.stroke();
          } else {
            ctx.fillStyle = pi % 2 === 0 ? `rgba(92, 96, 102, ${Math.min(0.72, baseAlpha * 0.68)})` : `rgba(58, 62, 68, ${Math.min(0.75, baseAlpha * 0.72)})`;
            ctx.beginPath();
            ctx.arc(px, py, 1.0 + (pi % 3) * 0.55, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }

      if (isLiquid) {
        this.drawLiquidSurfaceFx(ctx, rx, ry, seed, stainAlpha, { x: stain.x, y: stain.y, angle: filmAngle }, rough);
      }

      if ((stain as any).onFire) {
        const fireInt = Math.max(0.1, (stain as any).fireIntensity || 0.25);
        const burnRatio = Math.min(1.0, stain.life / Math.max(1.0, stain.maxLife));
        const scorchRx = rx * (1.06 + burnRatio * 0.16);
        const scorchRy = ry * (1.06 + burnRatio * 0.16);

        const scorchGrad = safeRadialGradient(ctx, 0, 0, rx * 0.15, 0, 0, scorchRx);
        scorchGrad.addColorStop(0.0, `rgba(10, 12, 16, ${Math.min(0.88, 0.35 + burnRatio * 0.52)})`);
        scorchGrad.addColorStop(0.72, `rgba(15, 18, 24, ${Math.min(0.75, 0.25 + burnRatio * 0.42)})`);
        scorchGrad.addColorStop(1.0, 'rgba(15, 18, 24, 0)');
        ctx.fillStyle = scorchGrad;
        this.drawOrganicBlob(ctx, scorchRx, scorchRy, seed + 2, rough);
        ctx.fill();

        const nowSec = visualPerfNow() * 0.001;
        const flicker = 0.90 + 0.06 * Math.sin(nowSec * 14.3 + seed) + 0.04 * Math.cos(nowSec * 23.7 - seed);
        const glowRad = rx * 1.04 * flicker;
        const glowGrad = safeRadialGradient(ctx, 0, 0, rx * 0.1, 0, 0, glowRad);
        glowGrad.addColorStop(0.0, `rgba(255, 238, 150, ${stainAlpha * 0.65 * fireInt})`);
        glowGrad.addColorStop(0.55, `rgba(249, 115, 22, ${stainAlpha * 0.55 * fireInt})`);
        glowGrad.addColorStop(0.88, `rgba(185, 28, 28, ${stainAlpha * 0.32 * fireInt})`);
        glowGrad.addColorStop(1.0, 'rgba(120, 20, 10, 0)');

        ctx.fillStyle = glowGrad;
        this.drawOrganicBlob(ctx, glowRad, ry * 1.04 * flicker, seed + 1, rough);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  // --- PAVED SIDEWALKS, CURB STONES & BLOCK COURTYARDS ---
  private renderSidewalks(
    ctx: CanvasRenderingContext2D,
    sidewalks: SidewalkBlock[],
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    world?: GameWorld
  ) {
    const ww = world ? getEffectiveWeatherWeights(world) : null;
    const snowCover = ww ? ww.snowCover : (world?.calendar?.season === 'winter' ? 0.85 : 0);
    const surfWet = ww ? ww.surfaceWetness : 0;
    const isFrozen = ww ? ww.iceFreezeProgress >= 0.55 : false;
    const season = world?.calendar?.season;

    for (const sw of sidewalks) {
      if (sw.x + sw.width < minX || sw.x > maxX || sw.y + sw.height < minY || sw.y > maxY) {
        continue;
      }

      // 1. Concrete Paving Slab Base
      let paveColor = '#64748b'; // standard urban concrete
      let curbHighlight = '#94a3b8';
      let curbDark = '#334155';

      if (sw.style === 'commercial') {
        paveColor = '#94a3b8';
        curbHighlight = '#cbd5e1';
        curbDark = '#475569';
      } else if (sw.style === 'village') {
        paveColor = '#78716c'; // warm stone pavement
        curbHighlight = '#a8a29e';
        curbDark = '#44403c';
      } else if (sw.style === 'park') {
        paveColor = '#6b7280';
        curbHighlight = '#9ca3af';
        curbDark = '#374151';
      }

      if (snowCover > 0.35) {
        paveColor = '#94a3b8';
        curbHighlight = '#f8fafc';
      }

      // Outer sidewalk footprint with rounded corners (curb returns)
      const swRadius = 20;
      ctx.fillStyle = paveColor;
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(sw.x, sw.y, sw.width, sw.height, swRadius);
      } else {
        ctx.rect(sw.x, sw.y, sw.width, sw.height);
      }
      ctx.fill();

      // Continuous post-rain wet darkening on concrete slabs
      if (surfWet > 0.10 && !isFrozen && snowCover < 0.55) {
        ctx.fillStyle = `rgba(15, 23, 36, ${(Math.min(0.24, surfWet * 0.24) * (1 - snowCover)).toFixed(3)})`;
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(sw.x, sw.y, sw.width, sw.height, swRadius);
        } else {
          ctx.rect(sw.x, sw.y, sw.width, sw.height);
        }
        ctx.fill();
      }

      // Progressive sidewalk snow crust & trampled walkway (driven by physical snowCover, not calendar snap)
      if (snowCover > 0.08) {
        const swSnowAlpha = Math.min(0.76, Math.pow(Math.min(1, (snowCover - 0.06) / 0.78), 0.9) * 0.76);
        ctx.fillStyle = `rgba(241, 245, 249, ${swSnowAlpha.toFixed(3)})`;
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(sw.x, sw.y, sw.width, sw.height, swRadius);
        } else {
          ctx.rect(sw.x, sw.y, sw.width, sw.height);
        }
        ctx.fill();

        // Worn grey pedestrian trampled footpath in the middle once snow sticks
        if (snowCover > 0.22) {
          const treadAlpha = Math.min(0.42, (snowCover - 0.20) * 0.65);
          ctx.fillStyle = `rgba(100, 116, 139, ${treadAlpha.toFixed(3)})`;
          const pathThickness = Math.max(16, sw.sidewalkWidth * 0.55);
          if (sw.width > sw.height) {
            ctx.fillRect(sw.x + 8, sw.y + sw.height / 2 - pathThickness / 2, sw.width - 16, pathThickness);
          } else {
            ctx.fillRect(sw.x + sw.width / 2 - pathThickness / 2, sw.y + 8, pathThickness, sw.height - 16);
          }
        }
      }

      // 2. Concrete slab expansion joint lines (tile grid texture on walkway)
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.20)';
      ctx.lineWidth = 1;
      const tileStep = 32;

      ctx.beginPath();
      // Top & bottom horizontal sidewalk corridors
      for (let tx = sw.x; tx <= sw.x + sw.width; tx += tileStep) {
        ctx.moveTo(tx, sw.y);
        ctx.lineTo(tx, sw.y + sw.sidewalkWidth);
        ctx.moveTo(tx, sw.y + sw.height - sw.sidewalkWidth);
        ctx.lineTo(tx, sw.y + sw.height);
      }
      // Left & right vertical sidewalk corridors
      for (let ty = sw.y; ty <= sw.y + sw.height; ty += tileStep) {
        ctx.moveTo(sw.x, ty);
        ctx.lineTo(sw.x + sw.sidewalkWidth, ty);
        ctx.moveTo(sw.x + sw.width - sw.sidewalkWidth, ty);
        ctx.lineTo(sw.x + sw.width, ty);
      }
      ctx.stroke();

      // 3. Raised Curb Outer Bevel with rounded corners
      ctx.strokeStyle = curbHighlight;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(sw.x + 1, sw.y + 1, sw.width - 2, sw.height - 2, Math.max(0, swRadius - 1));
      } else {
        ctx.rect(sw.x + 1, sw.y + 1, sw.width - 2, sw.height - 2);
      }
      ctx.stroke();

      ctx.strokeStyle = curbDark;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      if (ctx.roundRect) {
        ctx.roundRect(sw.x, sw.y, sw.width, sw.height, swRadius);
      } else {
        ctx.rect(sw.x, sw.y, sw.width, sw.height);
      }
      ctx.stroke();

      // 4. Inner Lawn / Courtyard Garden (inside the sidewalk corridor)
      const innerX = sw.x + sw.sidewalkWidth;
      const innerY = sw.y + sw.sidewalkWidth;
      const innerW = sw.width - sw.sidewalkWidth * 2;
      const innerH = sw.height - sw.sidewalkWidth * 2;

      if (innerW > 0 && innerH > 0) {
        const innerRadius = Math.max(4, swRadius - sw.sidewalkWidth * 0.4);
        // Inner seasonal lawn with continuous snow cover blending
        if (season === 'autumn') {
          ctx.fillStyle = '#78541a'; // Autumn dry leaves lawn
        } else if (season === 'spring') {
          ctx.fillStyle = '#4d7c0f'; // Fresh tender lawn
        } else if (season === 'winter') {
          ctx.fillStyle = '#6c7a62'; // Dormant frost-dulled grass beneath snow
        } else {
          ctx.fillStyle = sw.innerLawnColor || '#15803d';
        }
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(innerX, innerY, innerW, innerH, innerRadius);
        } else {
          ctx.rect(innerX, innerY, innerW, innerH);
        }
        ctx.fill();

        if (snowCover > 0.05) {
          const lawnSnowAlpha = Math.min(0.92, Math.pow(Math.min(1, snowCover), 0.78) * 0.94);
          ctx.fillStyle = `rgba(232, 240, 248, ${lawnSnowAlpha.toFixed(3)})`;
          ctx.beginPath();
          if (ctx.roundRect) {
            ctx.roundRect(innerX, innerY, innerW, innerH, innerRadius);
          } else {
            ctx.rect(innerX, innerY, innerW, innerH);
          }
          ctx.fill();
        }

        // Rich micro-relief grass blades, clover patches & wildflowers on courtyard lawn
        TerrainRenderer.renderCourtyardLawnDetails(
          ctx,
          innerX,
          innerY,
          innerW,
          innerH,
          snowCover > 0.55 ? 'winter' : (season === 'winter' ? 'autumn' : season),
          (ww ? ww.soilMoisture > 0.22 : false) && snowCover < 0.45 && !isFrozen
        );

        // Lawn edging curb stone
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        if (ctx.roundRect) {
          ctx.roundRect(innerX, innerY, innerW, innerH, innerRadius);
        } else {
          ctx.rect(innerX, innerY, innerW, innerH);
        }
        ctx.stroke();

        // 4a. Inner Paved Plazas & Gathering Squares (Paved gathering squares, Fountain plazas)
        if (sw.plazas) {
          for (const pl of sw.plazas) {
            ctx.save();
            const plX = pl.x;
            const plY = pl.y;
            const plW = pl.width;
            const plH = pl.height;

            let plazaPave = '#94a3b8';
            let plazaBorder = '#cbd5e1';
            let plazaJoint = 'rgba(15, 23, 42, 0.18)';

            if (pl.style === 'cobblestone') {
              plazaPave = '#64748b';
              plazaBorder = '#94a3b8';
              plazaJoint = 'rgba(15, 23, 42, 0.28)';
            } else if (pl.style === 'tile') {
              plazaPave = '#cbd5e1';
              plazaBorder = '#f1f5f9';
              plazaJoint = 'rgba(30, 41, 59, 0.22)';
            } else if (pl.style === 'stone') {
              plazaPave = '#78716c';
              plazaBorder = '#a8a29e';
              plazaJoint = 'rgba(28, 25, 23, 0.25)';
            }

            if (pl.shape === 'circle') {
              const radius = plW / 2;
              const cx = plX + radius;
              const cy = plY + radius;

              // Shadow / curb
              ctx.fillStyle = 'rgba(15, 23, 42, 0.3)';
              ctx.beginPath();
              ctx.arc(cx + 2, cy + 2, radius + 2, 0, Math.PI * 2);
              ctx.fill();

              // Main circle fill
              ctx.fillStyle = plazaPave;
              ctx.beginPath();
              ctx.arc(cx, cy, radius, 0, Math.PI * 2);
              ctx.fill();

              // Outer curb
              ctx.strokeStyle = plazaBorder;
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ctx.arc(cx, cy, radius, 0, Math.PI * 2);
              ctx.stroke();

              // Decorative concentric rings
              ctx.strokeStyle = plazaJoint;
              ctx.lineWidth = 1.2;
              ctx.beginPath();
              ctx.arc(cx, cy, radius * 0.65, 0, Math.PI * 2);
              ctx.arc(cx, cy, radius * 0.35, 0, Math.PI * 2);
              ctx.stroke();

              // Radiating spoke joints
              ctx.beginPath();
              for (let a = 0; a < Math.PI * 2; a += Math.PI / 4) {
                ctx.moveTo(cx + Math.cos(a) * (radius * 0.35), cy + Math.sin(a) * (radius * 0.35));
                ctx.lineTo(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius);
              }
              ctx.stroke();
            } else {
              // Rectangular plaza
              ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
              ctx.fillRect(plX + 2, plY + 2, plW, plH);

              ctx.fillStyle = plazaPave;
              ctx.fillRect(plX, plY, plW, plH);

              // Grid joint lines
              ctx.strokeStyle = plazaJoint;
              ctx.lineWidth = 1;
              ctx.beginPath();
              const pTile = 24;
              for (let px = plX; px <= plX + plW; px += pTile) {
                ctx.moveTo(px, plY);
                ctx.lineTo(px, plY + plH);
              }
              for (let py = plY; py <= plY + plH; py += pTile) {
                ctx.moveTo(plX, py);
                ctx.lineTo(plX + plW, py);
              }
              ctx.stroke();

              // Outer curb border
              ctx.strokeStyle = plazaBorder;
              ctx.lineWidth = 2;
              ctx.strokeRect(plX, plY, plW, plH);
            }
            ctx.restore();
          }
        }

        // 4b. Inner Paved Walkways / Paths (Тротуары во дворах и парках)
        if (sw.walkways) {
          for (const wk of sw.walkways) {
            ctx.save();
            let pathColor = '#64748b'; // standard urban path
            let pathBorder = '#94a3b8';
            let pathJoint = 'rgba(15, 23, 42, 0.20)';

            if (wk.style === 'stone') {
              pathColor = '#78716c';
              pathBorder = '#a8a29e';
              pathJoint = 'rgba(28, 25, 23, 0.25)';
            } else if (wk.style === 'cobblestone') {
              pathColor = '#475569';
              pathBorder = '#64748b';
              pathJoint = 'rgba(15, 23, 42, 0.30)';
            } else if (wk.style === 'asphalt') {
              pathColor = '#334155';
              pathBorder = '#475569';
              pathJoint = 'transparent';
            }

            // Pavement base
            ctx.fillStyle = pathColor;
            ctx.fillRect(wk.x, wk.y, wk.width, wk.height);

            // Sidewalk tile joint lines
            if (pathJoint !== 'transparent') {
              ctx.strokeStyle = pathJoint;
              ctx.lineWidth = 1;
              ctx.beginPath();
              const wStep = Math.min(wk.width, wk.height) > 30 ? 24 : 18;
              if (wk.width > wk.height) {
                // Horizontal path: draw transverse joint lines
                for (let px = wk.x; px <= wk.x + wk.width; px += wStep) {
                  ctx.moveTo(px, wk.y);
                  ctx.lineTo(px, wk.y + wk.height);
                }
              } else {
                // Vertical path: draw transverse joint lines
                for (let py = wk.y; py <= wk.y + wk.height; py += wStep) {
                  ctx.moveTo(wk.x, py);
                  ctx.lineTo(wk.x + wk.width, py);
                }
              }
              ctx.stroke();
            }

            // Curb border edges
            ctx.strokeStyle = pathBorder;
            ctx.lineWidth = 1.5;
            ctx.strokeRect(wk.x, wk.y, wk.width, wk.height);
            ctx.restore();
          }
        }
      }

    }
  }

  private renderOsmPedestrianPaths(
    ctx: CanvasRenderingContext2D,
    world: GameWorld,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ) {
    const paths = world.pedestrianPaths;
    if (!paths || paths.length === 0) return;

    const ww = getEffectiveWeatherWeights(world);
    const isWet = ww.soilMoisture > 0.24 && ww.iceFreezeProgress < 0.55 && ww.snowCover < 0.45;
    const pHash = (n: number) => {
      const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
      return s - Math.floor(s);
    };

    interface RenderPathEntry {
      p: GameWorld['pedestrianPaths'][0];
      wps: { x: number; y: number }[];
      w: number;
      isCemPath: boolean;
      style: string;
      minX: number;
      maxX: number;
      minY: number;
      maxY: number;
      fill: string | CanvasPattern;
      tint: string;
      curb: string;
      verge: string;
      centerTint: string;
    }

    const gravelPat = GameRenderer.getGravelPattern(ctx);
    const dirtPat = isWet ? GameRenderer.getWetDirtPattern(ctx) : GameRenderer.getDirtPattern(ctx);
    const asphaltPat = GameRenderer.getAsphaltPattern(ctx);

    const visible: RenderPathEntry[] = [];
    for (let i = 0; i < paths.length; i++) {
      const p = paths[i];
      if (!p.visual || p.isCrosswalk || !p.waypoints || p.waypoints.length < 2) continue;
      const wps = p.waypoints;
      const rawW = p.width || 18;
      const isCemPath = Boolean(p.id && (p.id.startsWith('ped_cem_') || p.id.startsWith('old_cem_')));
      const style = p.style || 'dirt';
      // Realistic walkable path widths so trails and alleys do not look like skinny ribbons
      const w = style === 'stone'
        ? Math.max(rawW * 1.4, rawW + 12)
        : (style === 'dirt' ? Math.max(rawW * 1.38, rawW + 8) : Math.max(rawW * 1.25, rawW + 6));

      let pMinX = Infinity, pMaxX = -Infinity, pMinY = Infinity, pMaxY = -Infinity;
      for (let j = 0; j < wps.length; j++) {
        const pt = wps[j];
        if (pt.x < pMinX) pMinX = pt.x;
        if (pt.x > pMaxX) pMaxX = pt.x;
        if (pt.y < pMinY) pMinY = pt.y;
        if (pt.y > pMaxY) pMaxY = pt.y;
      }
      const pad = w + 24;
      if (pMaxX + pad < minX || pMinX - pad > maxX || pMaxY + pad < minY || pMinY - pad > maxY) continue;

      let fill: string | CanvasPattern = dirtPat;
      let tint = isWet ? 'rgba(42, 32, 22, 0.24)' : 'rgba(116, 94, 68, 0.22)';
      let curb = isCemPath ? '#3a4227' : '#4a3d2f';
      let verge = isCemPath ? 'rgba(28, 36, 16, 0.38)' : 'rgba(28, 34, 18, 0.28)';
      let centerTint = isWet ? 'rgba(72, 56, 40, 0.16)' : 'rgba(148, 124, 92, 0.20)';

      if (style === 'stone') {
        fill = gravelPat;
        tint = isCemPath ? 'rgba(108, 102, 90, 0.42)' : 'rgba(126, 120, 112, 0.40)';
        curb = isCemPath ? '#4a473f' : '#64625c';
        verge = isCemPath ? 'rgba(24, 32, 16, 0.42)' : 'rgba(28, 32, 22, 0.34)';
        centerTint = 'rgba(176, 170, 156, 0.18)';
      } else if (style === 'cycleway') {
        fill = asphaltPat;
        tint = 'rgba(108, 56, 52, 0.48)';
        curb = '#7d8590';
        verge = 'rgba(20, 24, 28, 0.30)';
        centerTint = 'rgba(190, 128, 120, 0.14)';
      } else if (style === 'asphalt') {
        fill = asphaltPat;
        tint = 'rgba(44, 50, 58, 0.26)';
        curb = '#5f6875';
        verge = 'rgba(20, 24, 28, 0.30)';
        centerTint = 'rgba(120, 126, 134, 0.16)';
      }

      visible.push({
        p, wps, w, isCemPath, style,
        minX: pMinX, maxX: pMaxX, minY: pMinY, maxY: pMaxY,
        fill, tint, curb, verge, centerTint
      });
    }

    if (visible.length === 0) return;

    const tracePath = (wps: { x: number; y: number }[]) => {
      ctx.beginPath();
      ctx.moveTo(wps[0].x, wps[0].y);
      if (wps.length === 2) {
        ctx.lineTo(wps[1].x, wps[1].y);
        return;
      }
      // Subtle curve rounding at polyline bends so trails flow organically instead of sharp kinks
      for (let j = 1; j < wps.length - 1; j++) {
        const prev = wps[j - 1];
        const curr = wps[j];
        const next = wps[j + 1];
        const d1 = Math.hypot(curr.x - prev.x, curr.y - prev.y);
        const d2 = Math.hypot(next.x - curr.x, next.y - curr.y);
        const trim = Math.min(18, d1 * 0.28, d2 * 0.28);
        if (trim > 2) {
          const sx = curr.x - ((curr.x - prev.x) / d1) * trim;
          const sy = curr.y - ((curr.y - prev.y) / d1) * trim;
          const ex = curr.x + ((next.x - curr.x) / d2) * trim;
          const ey = curr.y + ((next.y - curr.y) / d2) * trim;
          ctx.lineTo(sx, sy);
          ctx.quadraticCurveTo(curr.x, curr.y, ex, ey);
        } else {
          ctx.lineTo(curr.x, curr.y);
        }
      }
      ctx.lineTo(wps[wps.length - 1].x, wps[wps.length - 1].y);
    };

    // Concave curb-return fillets (city-style, strictly outside the asphalt edge — zero circles)
    interface PathFillet {
      ax: number; ay: number;
      cx: number; cy: number;
      bx: number; by: number;
      inx: number; iny: number;
      e: RenderPathEntry;
    }
    const fillets: PathFillet[] = [];
    const driveways = world.driveways;
    if (driveways && driveways.length > 0) {
      for (let i = 0; i < visible.length; i++) {
        const e = visible[i];
        if (!e.isCemPath) continue;
        const wps = e.wps;
        const hw = e.w * 0.5;
        const filletR = e.style === 'stone'
          ? Math.min(20, Math.max(12, e.w * 0.52))
          : Math.min(14, Math.max(9, e.w * 0.42));

        const ends: Array<{ tip: { x: number; y: number }; prev: { x: number; y: number } }> = [
          { tip: wps[0], prev: wps[1] },
          { tip: wps[wps.length - 1], prev: wps[wps.length - 2] }
        ];
        for (const end of ends) {
          const dxRaw = end.prev.x - end.tip.x;
          const dyRaw = end.prev.y - end.tip.y;
          const dLen = Math.hypot(dxRaw, dyRaw);
          if (dLen < 2) continue;
          const ox = dxRaw / dLen;
          const oy = dyRaw / dLen;

          for (let d = 0; d < driveways.length; d++) {
            const dw = driveways[d];
            if (!dw.id || !dw.id.startsWith('dw_cem_') || dw.type !== 'asphalt') continue;
            // Check each of the 4 edges; pick the edge the path exits from
            const reach = hw + 10;
            if (end.tip.x < dw.x - reach || end.tip.x > dw.x + dw.width + reach || end.tip.y < dw.y - reach || end.tip.y > dw.y + dw.height + reach) continue;

            const dLeft = Math.abs(end.tip.x - dw.x);
            const dRight = Math.abs(end.tip.x - (dw.x + dw.width));
            const dTop = Math.abs(end.tip.y - dw.y);
            const dBottom = Math.abs(end.tip.y - (dw.y + dw.height));

            let nx = 0, ny = 0, ex = 0, ey = 0, tx = 0, ty = 0;
            const minD = Math.min(dLeft, dRight, dTop, dBottom);
            if (minD > reach) continue;

            if (minD === dLeft && ox < -0.25) {
              nx = -1; ny = 0; ex = dw.x; ey = end.tip.y; tx = 0; ty = 1;
            } else if (minD === dRight && ox > 0.25) {
              nx = 1; ny = 0; ex = dw.x + dw.width; ey = end.tip.y; tx = 0; ty = 1;
            } else if (minD === dTop && oy < -0.25) {
              nx = 0; ny = -1; ex = end.tip.x; ey = dw.y; tx = 1; ty = 0;
            } else if (minD === dBottom && oy > 0.25) {
              nx = 0; ny = 1; ex = end.tip.x; ey = dw.y + dw.height; tx = 1; ty = 0;
            } else {
              continue;
            }

            // Ensure mouth doesn't spill past the driveway corner
            const proj = Math.max(0.55, ox * nx + oy * ny);
            const effHw = Math.min(hw * 1.4, hw / proj);
            for (const side of [-1, 1]) {
              const cx = ex + tx * side * effHw;
              const cy = ey + ty * side * effHw;
              const ax = cx + ox * filletR;
              const ay = cy + oy * filletR;
              const bx = cx + tx * side * filletR;
              const by = cy + ty * side * filletR;
              // Skip if B spills beyond the driveway span
              if (tx !== 0 && (bx < dw.x - 2 || bx > dw.x + dw.width + 2)) continue;
              if (ty !== 0 && (by < dw.y - 2 || by > dw.y + dw.height + 2)) continue;
              fillets.push({
                ax, ay, cx, cy, bx, by,
                inx: cx - nx * 3,
                iny: cy - ny * 3,
                e
              });
            }
            break;
          }
        }
      }
    }

    const drawFilletWedge = (f: PathFillet) => {
      ctx.beginPath();
      ctx.moveTo(f.cx, f.cy);
      ctx.lineTo(f.ax, f.ay);
      ctx.quadraticCurveTo(f.cx, f.cy, f.bx, f.by);
      ctx.lineTo(f.bx + (f.inx - f.cx), f.by + (f.iny - f.cy));
      ctx.lineTo(f.inx, f.iny);
      ctx.closePath();
    };
    const drawFilletCurve = (f: PathFillet) => {
      ctx.beginPath();
      ctx.moveTo(f.ax, f.ay);
      ctx.quadraticCurveTo(f.cx, f.cy, f.bx, f.by);
    };

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // PASS 1: Outer soft turf verge & recessed shadow (unified across all crossings)
    for (let i = 0; i < visible.length; i++) {
      const e = visible[i];
      ctx.strokeStyle = e.verge;
      ctx.lineWidth = e.w + (e.style === 'dirt' ? 12 : 10);
      tracePath(e.wps);
      ctx.stroke();
    }
    for (let k = 0; k < fillets.length; k++) {
      const f = fillets[k];
      ctx.strokeStyle = f.e.verge;
      ctx.lineWidth = f.e.style === 'dirt' ? 12 : 10;
      drawFilletCurve(f);
      ctx.stroke();
      ctx.fillStyle = f.e.verge;
      drawFilletWedge(f);
      ctx.fill();
    }

    // PASS 2: Outer curb / beveled stone edging / compacted soil shoulder
    for (let i = 0; i < visible.length; i++) {
      const e = visible[i];
      ctx.strokeStyle = e.curb;
      ctx.lineWidth = e.w + (e.style === 'stone' ? 5 : 4);
      tracePath(e.wps);
      ctx.stroke();
    }
    for (let k = 0; k < fillets.length; k++) {
      const f = fillets[k];
      ctx.strokeStyle = f.e.curb;
      ctx.lineWidth = f.e.style === 'stone' ? 5 : 4;
      drawFilletCurve(f);
      ctx.stroke();
      ctx.fillStyle = f.e.curb;
      drawFilletWedge(f);
      ctx.fill();
    }

    // PASS 3: Unified textured main surface (zero crossing seams!)
    for (let i = 0; i < visible.length; i++) {
      const e = visible[i];
      ctx.strokeStyle = e.fill;
      ctx.lineWidth = e.w;
      tracePath(e.wps);
      ctx.stroke();
      ctx.strokeStyle = e.tint;
      ctx.lineWidth = e.w;
      tracePath(e.wps);
      ctx.stroke();
    }
    for (let k = 0; k < fillets.length; k++) {
      const f = fillets[k];
      ctx.fillStyle = f.e.fill;
      drawFilletWedge(f);
      ctx.fill();
      ctx.fillStyle = f.e.tint;
      drawFilletWedge(f);
      ctx.fill();
    }

    // PASS 4: Subtle worn center walking track & micro-detail (flagstone seams / pebbles / frayed grass edges)
    for (let i = 0; i < visible.length; i++) {
      const e = visible[i];
      ctx.strokeStyle = e.centerTint;
      ctx.lineWidth = Math.max(4, e.w * 0.46);
      tracePath(e.wps);
      ctx.stroke();

      // Segment-aligned realistic detail (clipped to visible chunk)
      for (let j = 1; j < e.wps.length; j++) {
        const a = e.wps[j - 1];
        const b = e.wps[j];
        if (Math.max(a.x, b.x) + e.w < minX || Math.min(a.x, b.x) - e.w > maxX || Math.max(a.y, b.y) + e.w < minY || Math.min(a.y, b.y) - e.w > maxY) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        if (len < 10) continue;
        const ux = dx / len, uy = dy / len;
        const nx = -uy, ny = ux;

        if (e.style === 'stone') {
          // Subtle bevelled stone slab joints & occasional warm flagstone tone variation
          const slabStep = 14;
          const count = Math.floor(len / slabStep);
          const halfW = e.w * 0.46;
          for (let s = 1; s < count; s++) {
            const dist = s * slabStep;
            const cx = a.x + ux * dist;
            const cy = a.y + uy * dist;
            if (cx + e.w < minX || cx - e.w > maxX || cy + e.w < minY || cy - e.w > maxY) continue;
            const seed = i * 97 + j * 31 + s * 13.7;
            const h1 = pHash(seed);
            const h2 = pHash(seed + 19.3);
            ctx.strokeStyle = h1 > 0.5 ? 'rgba(34, 32, 28, 0.28)' : 'rgba(42, 39, 34, 0.20)';
            ctx.lineWidth = 1.0;
            ctx.beginPath();
            ctx.moveTo(cx - nx * halfW, cy - ny * halfW);
            ctx.lineTo(cx + nx * halfW, cy + ny * halfW);
            ctx.stroke();

            // Longitudinal staggered slab seam
            const splitOff = (h2 - 0.5) * e.w * 0.42;
            ctx.strokeStyle = 'rgba(36, 34, 30, 0.22)';
            ctx.beginPath();
            ctx.moveTo(cx + nx * splitOff, cy + ny * splitOff);
            ctx.lineTo(cx + ux * slabStep * 0.96 + nx * splitOff, cy + uy * slabStep * 0.96 + ny * splitOff);
            ctx.stroke();

            // Subtle inner curb highlight edge
            if (h1 > 0.35) {
              ctx.fillStyle = 'rgba(205, 198, 184, 0.14)';
              ctx.fillRect(cx + nx * (halfW - 1.5) - 1, cy + ny * (halfW - 1.5) - 1, 2.2, 2.2);
            }
          }
        } else if (e.style === 'dirt') {
          // Scattered pebbles and frayed grass blades invading the trail border
          const step = 18;
          const count = Math.floor(len / step);
          const halfW = e.w * 0.5;
          for (let s = 0; s <= count; s++) {
            const dist = s * step;
            const cx = a.x + ux * dist;
            const cy = a.y + uy * dist;
            if (cx + e.w < minX || cx - e.w > maxX || cy + e.w < minY || cy - e.w > maxY) continue;
            const seed = i * 131 + j * 43 + s * 17.9;
            const h1 = pHash(seed);
            const h2 = pHash(seed + 11.3);
            const h3 = pHash(seed + 29.7);

            // Pebbles inside the compacted trail
            const pOff = (h1 - 0.5) * e.w * 0.72;
            ctx.fillStyle = h3 > 0.5 ? 'rgba(138, 126, 108, 0.32)' : 'rgba(54, 42, 30, 0.34)';
            ctx.fillRect(cx + nx * pOff, cy + ny * pOff, 1.4 + h2 * 1.6, 1.2 + h1 * 1.4);

            // Small frayed grass tufts along either shoulder to break up straight edges
            if (h3 > 0.48) {
              const side = h2 > 0.5 ? 1 : -1;
              const edgeOff = side * (halfW + 0.5 - h1 * 3.5);
              const gx = cx + nx * edgeOff;
              const gy = cy + ny * edgeOff;
              ctx.strokeStyle = h1 > 0.5 ? 'rgba(52, 70, 32, 0.58)' : 'rgba(78, 86, 40, 0.52)';
              ctx.lineWidth = 1.0;
              ctx.beginPath();
              ctx.moveTo(gx, gy);
              ctx.lineTo(gx - 2.0 + h2 * 1.6, gy - 3.6);
              ctx.moveTo(gx, gy);
              ctx.lineTo(gx + 1.8 - h1 * 1.4, gy - 3.1);
              ctx.stroke();
            }
          }
        }
      }
    }

    ctx.restore();
  }

  private renderOsmCrosswalks(
    ctx: CanvasRenderingContext2D,
    world: GameWorld,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ) {
    const paths = world.pedestrianPaths;
    if (!paths || paths.length === 0) return;

    const roadSnow = getEffectiveWeatherWeights(world).roadSnowCover;
    ctx.save();
    for (let i = 0; i < paths.length; i++) {
      const p = paths[i];
      if (!p.visual || !p.isCrosswalk || !p.waypoints || p.waypoints.length < 2) continue;
      const wps = p.waypoints;
      const depth = p.width || 16;
      let pMinX = Infinity, pMaxX = -Infinity, pMinY = Infinity, pMaxY = -Infinity;
      for (let j = 0; j < wps.length; j++) {
        const pt = wps[j];
        if (pt.x < pMinX) pMinX = pt.x;
        if (pt.x > pMaxX) pMaxX = pt.x;
        if (pt.y < pMinY) pMinY = pt.y;
        if (pt.y > pMaxY) pMaxY = pt.y;
      }
      if (pMaxX + depth < minX || pMinX - depth > maxX || pMaxY + depth < minY || pMinY - depth > maxY) continue;

      for (let j = 1; j < wps.length; j++) {
        const a = wps[j - 1];
        const b = wps[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        if (len < 12) continue;
        const cx = (a.x + b.x) * 0.5;
        const cy = (a.y + b.y) * 0.5;
        const angle = Math.atan2(dy, dx);
        drawCrosswalkZebra(ctx, cx, cy, angle, len, depth, false, roadSnow);
      }
    }
    ctx.restore();
  }

  private traceMapAreaPath(ctx: CanvasRenderingContext2D, poly: { x: number; y: number }[], holes?: { x: number; y: number }[][]) {
    ctx.beginPath();
    ctx.moveTo(poly[0].x, poly[0].y);
    for (let j = 1; j < poly.length; j++) ctx.lineTo(poly[j].x, poly[j].y);
    ctx.closePath();
    if (holes && holes.length > 0) {
      for (let hi = 0; hi < holes.length; hi++) {
        const h = holes[hi];
        if (!h || h.length < 3) continue;
        ctx.moveTo(h[0].x, h[0].y);
        for (let j = 1; j < h.length; j++) ctx.lineTo(h[j].x, h[j].y);
        ctx.closePath();
      }
    }
  }

  private renderMapAreas(
    ctx: CanvasRenderingContext2D,
    world: GameWorld,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ) {
    const areas = world.mapAreas;
    if (!areas || areas.length === 0) return;

    ctx.save();
    for (let i = 0; i < areas.length; i++) {
      const a = areas[i];
      if (!a.polygon || a.polygon.length < 3) continue;
      if (a.maxX < minX || a.minX > maxX || a.maxY < minY || a.minY > maxY) continue;

      // Реки, каналы и ручьи рисуются как линия с радиусом: без самопересечений на изгибах.
      if (a.kind === 'water' && a.centerline && a.centerline.length >= 2 && a.halfWidthPx) {
        const line = a.centerline;
        const hw = a.halfWidthPx;
        ctx.beginPath();
        ctx.moveTo(line[0].x, line[0].y);
        for (let j = 1; j < line.length; j++) ctx.lineTo(line[j].x, line[j].y);
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.strokeStyle = '#6b6552';
        ctx.lineWidth = hw * 2 + 8;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(56, 128, 168, 1)';
        ctx.lineWidth = hw * 2;
        ctx.stroke();
        ctx.strokeStyle = a.color || '#1f4e70';
        ctx.lineWidth = Math.max(2, hw * 2 * 0.62);
        ctx.stroke();
        continue;
      }

      const style = WORLD_AREA_STYLES[a.kind] || WORLD_AREA_STYLES.grass;
      this.traceMapAreaPath(ctx, a.polygon, a.holes);

      if (a.kind === 'water') {
        // Shoreline bank rim
        ctx.strokeStyle = '#6b6552';
        ctx.lineWidth = 6;
        ctx.lineJoin = 'round';
        ctx.stroke();
        // Water fill (islands/holes stay transparent)
        ctx.fillStyle = a.color || style.fill;
        ctx.fill('evenodd');
        // Мелководье у берега: две полосы, чем ближе к кромке, тем светлее
        ctx.save();
        ctx.clip('evenodd');
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.16)';
        ctx.lineWidth = 34;
        ctx.stroke();
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.28)';
        ctx.lineWidth = 12;
        ctx.stroke();
        ctx.restore();
      } else if (a.kind === 'cemetery') {
        ctx.fillStyle = a.color || style.fill;
        ctx.fill('evenodd');

        // Deterministic organic ground weathering baked into static map chunks
        const cHash = (n: number) => {
          const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
          return s - Math.floor(s);
        };
        const aMinX = Math.max(a.minX, minX - 48);
        const aMaxX = Math.min(a.maxX, maxX + 48);
        const aMinY = Math.max(a.minY, minY - 48);
        const aMaxY = Math.min(a.maxY, maxY + 48);
        const cell = 52;
        const c0 = Math.floor(aMinX / cell);
        const c1 = Math.ceil(aMaxX / cell);
        const r0 = Math.floor(aMinY / cell);
        const r1 = Math.ceil(aMaxY / cell);
        const isBase = a.id ? a.id.includes('base') : (a.maxX - a.minX > 650);

        ctx.save();
        ctx.clip('evenodd');

        // Soft inner mossy shadow rim to break hard polygon borders
        ctx.strokeStyle = isBase ? 'rgba(24, 32, 18, 0.32)' : 'rgba(34, 42, 24, 0.22)';
        ctx.lineWidth = isBase ? 24 : 16;
        ctx.lineJoin = 'round';
        ctx.stroke();

        // Irregular organic turf weathering (ragged multi-vertex polygons, NOT uniform transparent ovals)
        const traceRaggedPatch = (cx: number, cy: number, baseR: number, seedBase: number, squashX: number, squashY: number) => {
          const verts = 9;
          ctx.beginPath();
          for (let v = 0; v < verts; v++) {
            const ang = (v / verts) * Math.PI * 2 + (cHash(seedBase + v * 7.3) - 0.5) * 0.42;
            const rad = baseR * (0.58 + cHash(seedBase + 53.1 + v * 11.7) * 0.72);
            const vx = cx + Math.cos(ang) * rad * squashX;
            const vy = cy + Math.sin(ang) * rad * squashY;
            if (v === 0) ctx.moveTo(vx, vy);
            else ctx.lineTo(vx, vy);
          }
          ctx.closePath();
        };

        for (let gy = r0; gy <= r1; gy++) {
          for (let gx = c0; gx <= c1; gx++) {
            const seed = gx * 73.1 + gy * 151.7 + (i + 1) * 17.3;
            const h1 = cHash(seed);
            const h2 = cHash(seed + 19.3);
            const h3 = cHash(seed + 41.9);
            const h4 = cHash(seed + 67.1);
            const px = (gx + 0.1 + h1 * 0.8) * cell;
            const py = (gy + 0.1 + h2 * 0.8) * cell;

            if (h4 > 0.32) {
              const squashX = 0.78 + h1 * 0.65;
              const squashY = 0.72 + h2 * 0.62;
              const baseR = 9 + h4 * 16;
              if (h3 < 0.45) {
                ctx.fillStyle = `rgba(34, 46, 24, ${isBase ? 0.14 : 0.11})`;
              } else if (h3 < 0.76) {
                ctx.fillStyle = `rgba(88, 82, 42, ${isBase ? 0.11 : 0.09})`;
              } else {
                ctx.fillStyle = `rgba(56, 44, 30, ${isBase ? 0.13 : 0.10})`;
              }
              traceRaggedPatch(px, py, baseR, seed + 211.7, squashX, squashY);
              ctx.fill();
            }

            // Tiny wild grass tufts
            if (h4 > 0.28) {
              const tx = px + (h2 - 0.5) * 26;
              const ty = py + (h1 - 0.5) * 26;
              ctx.strokeStyle = h3 < 0.55 ? 'rgba(50, 68, 30, 0.52)' : 'rgba(100, 92, 44, 0.46)';
              ctx.lineWidth = 1.0;
              ctx.beginPath();
              ctx.moveTo(tx, ty);
              ctx.lineTo(tx - 2.4, ty - 4.0);
              ctx.moveTo(tx, ty);
              ctx.lineTo(tx + 0.4, ty - 4.6);
              ctx.moveTo(tx, ty);
              ctx.lineTo(tx + 2.8, ty - 3.5);
              ctx.stroke();
            }

            // Scattered fallen russet / ochre leaves & soil grit
            const leafCount = isBase ? (h1 > 0.4 ? 2 : 1) : (h2 > 0.58 ? 2 : 1);
            for (let l = 0; l < leafCount; l++) {
              const lh1 = cHash(seed + 101.3 + l * 23.7);
              const lh2 = cHash(seed + 137.9 + l * 31.1);
              const lh3 = cHash(seed + 173.3 + l * 43.9);
              if (lh3 < 0.24) continue;
              const lx = px + (lh1 - 0.5) * cell * 0.92;
              const ly = py + (lh2 - 0.5) * cell * 0.92;
              ctx.fillStyle = lh3 > 0.72
                ? 'rgba(132, 84, 36, 0.56)'
                : (lh3 > 0.48 ? 'rgba(110, 80, 40, 0.48)' : 'rgba(144, 116, 50, 0.44)');
              ctx.save();
              ctx.translate(lx, ly);
              ctx.rotate(lh3 * Math.PI * 2);
              ctx.fillRect(-1.8, -0.8, 3.2 + lh1 * 1.1, 1.4 + lh2 * 0.7);
              ctx.restore();
            }
          }
        }
        ctx.restore();
      } else {
        ctx.fillStyle = a.color || style.fill;
        ctx.fill('evenodd');
        if (style.stroke) {
          ctx.strokeStyle = style.stroke;
          ctx.lineWidth = style.lineWidth ?? 1.5;
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }

  private renderWorldMapLabels(
    world: GameWorld,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    camera: Camera
  ) {
    const labels = world.mapLabels;
    if (!labels || labels.length === 0) return;
    const zoom = camera.zoom;
    if (zoom < 0.16) return;
    const ctx = this.ctx;
    const screenAngle = camera.angle + Math.PI / 2;
    const uiScale = 1 / Math.max(0.5, Math.min(2.5, zoom));
    const order: Record<MapLabel['kind'], number> = { place: 0, water: 1, area: 2, road: 3, rail: 4, building: 5 };
    const colors: Record<MapLabel['kind'], string> = {
      place: '#f0d9a8', water: '#8ec5da', area: '#a9c79a', road: '#d2cec3', rail: '#b9b4a8', building: '#c2beb3',
    };
    const maxLabels = isMobileOrLowEndDevice() ? 36 : 90;
    const candidates: MapLabel[] = [];
    for (let i = 0; i < labels.length; i++) {
      const l = labels[i];
      if (!l || !l.text) continue;
      if ((l.minZoom ?? 0.25) > zoom) continue;
      if (l.x < minX - 120 || l.x > maxX + 120 || l.y < minY - 120 || l.y > maxY + 120) continue;
      candidates.push(l);
    }
    if (candidates.length === 0) return;
    candidates.sort((a, b) => (order[a.kind] ?? 9) - (order[b.kind] ?? 9));
    const placed: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
    ctx.save();
    ctx.lineJoin = 'round';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let drawn = 0;
    for (const l of candidates) {
      if (drawn >= maxLabels) break;
      const fs = Math.max(8, Math.min(18, l.size ?? 11));
      const angle = screenAngle + (l.angle ?? 0);
      const lenWorld = l.text.length * fs * 0.55 * uiScale;
      const hWorld = fs * 1.25 * uiScale;
      const cos = Math.abs(Math.cos(angle));
      const sin = Math.abs(Math.sin(angle));
      const bw = (lenWorld * cos + hWorld * sin) * 0.5;
      const bh = (lenWorld * sin + hWorld * cos) * 0.5;
      const pad = hWorld * 0.3;
      const box = { x0: l.x - bw - pad, y0: l.y - bh - pad, x1: l.x + bw + pad, y1: l.y + bh + pad };
      const overlaps = placed.some((p) => box.x0 < p.x1 && box.x1 > p.x0 && box.y0 < p.y1 && box.y1 > p.y0);
      const isPlace = l.kind === 'place';
      if (overlaps && !isPlace) continue;
      placed.push(box);
      ctx.save();
      ctx.translate(l.x, l.y);
      ctx.rotate(angle);
      ctx.scale(uiScale, uiScale);
      ctx.font = `${l.kind === 'place' ? 700 : 600} ${fs}px "Barlow Condensed", "Arial Narrow", sans-serif`;
      ctx.globalAlpha = l.kind === 'road' ? 0.78 : l.kind === 'building' ? 0.75 : 0.9;
      ctx.lineWidth = Math.max(1.6, fs * 0.22);
      ctx.strokeStyle = 'rgba(11, 12, 14, 0.8)';
      ctx.strokeText(l.text, 0, 0);
      ctx.fillStyle = colors[l.kind] || colors.area;
      ctx.fillText(l.text, 0, 0);
      ctx.restore();
      drawn++;
    }
    ctx.restore();
  }

  private renderBridgeShadows(
    ctx: CanvasRenderingContext2D,
    roads: Road[],
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ) {
    ctx.save();
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      if (!r.isBridge && (r.layer ?? 0) <= 0) continue;
      const pts = r.curvePoints && r.curvePoints.length >= 2 ? r.curvePoints : [{ x: r.x1, y: r.y1 }, { x: r.x2, y: r.y2 }];
      const w = r.width || 60;
      const pad = w * 0.5 + 18;
      const rMinX = (r._minX ?? Math.min(r.x1, r.x2)) - pad;
      const rMaxX = (r._maxX ?? Math.max(r.x1, r.x2)) + pad;
      const rMinY = (r._minY ?? Math.min(r.y1, r.y2)) - pad;
      const rMaxY = (r._maxY ?? Math.max(r.y1, r.y2)) + pad;
      if (rMaxX < minX || rMinX > maxX || rMaxY < minY || rMinY > maxY) continue;
      const elev = Math.max(1, r.layer ?? 1);
      const ox = 5 * elev;
      const oy = 7 * elev;
      ctx.beginPath();
      ctx.moveTo(pts[0].x + ox, pts[0].y + oy);
      for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j].x + ox, pts[j].y + oy);
      ctx.lineWidth = w + 10;
      ctx.stroke();
    }
    ctx.restore();
  }

  private renderBridgeParapets(
    ctx: CanvasRenderingContext2D,
    roads: Road[],
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ) {
    ctx.save();
    ctx.lineCap = 'butt';
    ctx.lineJoin = 'round';
    for (let i = 0; i < roads.length; i++) {
      const r = roads[i];
      if (!r.isBridge) continue;
      const pts = r.curvePoints && r.curvePoints.length >= 2 ? r.curvePoints : [{ x: r.x1, y: r.y1 }, { x: r.x2, y: r.y2 }];
      const hw = (r.width || 60) * 0.5 + 3;
      const rMinX = (r._minX ?? Math.min(r.x1, r.x2)) - hw - 10;
      const rMaxX = (r._maxX ?? Math.max(r.x1, r.x2)) + hw + 10;
      const rMinY = (r._minY ?? Math.min(r.y1, r.y2)) - hw - 10;
      const rMaxY = (r._maxY ?? Math.max(r.y1, r.y2)) + hw + 10;
      if (rMaxX < minX || rMinX > maxX || rMaxY < minY || rMinY > maxY) continue;

      for (const side of [-1, 1] as const) {
        ctx.beginPath();
        for (let j = 1; j < pts.length; j++) {
          const a = pts[j - 1];
          const b = pts[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len = Math.hypot(dx, dy);
          if (len < 1) continue;
          const nx = (-dy / len) * hw * side;
          const ny = (dx / len) * hw * side;
          if (j === 1) ctx.moveTo(a.x + nx, a.y + ny);
          ctx.lineTo(b.x + nx, b.y + ny);
        }
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 5;
        ctx.stroke();
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private renderStaticDriveways(
    ctx: CanvasRenderingContext2D,
    world: GameWorld,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ) {
    if (!world.driveways) return;
    const dwHash = (n: number) => {
      const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
      return s - Math.floor(s);
    };
    for (const dw of world.driveways) {
      if (dw.x + dw.width < minX || dw.x > maxX || dw.y + dw.height < minY || dw.y > maxY) continue;

      const x0 = Math.max(dw.x, minX - 16);
      const y0 = Math.max(dw.y, minY - 16);
      const x1 = Math.min(dw.x + dw.width, maxX + 16);
      const y1 = Math.min(dw.y + dw.height, maxY + 16);
      const isCemDw = Boolean(dw.id && dw.id.startsWith('dw_cem_'));
      const horiz = dw.width >= dw.height;

      if (dw.type === 'dirt') {
        // Rustic earthy dirt driveway with wheel ruts
        ctx.fillStyle = '#5c3d23';
        ctx.fillRect(dw.x, dw.y, dw.width, dw.height);

        // Dark damp wheel tracks
        ctx.fillStyle = '#3a2514';
        if (dw.width > dw.height) {
          ctx.fillRect(dw.x, dw.y + dw.height * 0.2, dw.width, Math.max(3, dw.height * 0.2));
          ctx.fillRect(dw.x, dw.y + dw.height * 0.6, dw.width, Math.max(3, dw.height * 0.2));
        } else {
          ctx.fillRect(dw.x + dw.width * 0.2, dw.y, Math.max(3, dw.width * 0.2), dw.height);
          ctx.fillRect(dw.x + dw.width * 0.6, dw.y, Math.max(3, dw.width * 0.2), dw.height);
        }

        ctx.strokeStyle = '#3a2514';
        ctx.lineWidth = 1.2;
        ctx.strokeRect(dw.x, dw.y, dw.width, dw.height);
      } else if (dw.type === 'gravel') {
        if (isCemDw) {
          // Soft mossy verge blending gravel alley into cemetery turf (no hard box outline)
          ctx.fillStyle = 'rgba(42, 50, 30, 0.50)';
          ctx.fillRect(x0 - 5, y0 - 5, x1 - x0 + 10, y1 - y0 + 10);
          ctx.fillStyle = '#4e4b44';
          ctx.fillRect(x0 - 1.5, y0 - 1.5, x1 - x0 + 3, y1 - y0 + 3);
        }
        // Natural crushed stone / gravel driveway
        ctx.fillStyle = isCemDw ? '#5c5850' : '#57534e';
        ctx.fillRect(x0, y0, x1 - x0, y1 - y0);

        // Subtle compacted wheel-track wear
        if (isCemDw) {
          ctx.fillStyle = 'rgba(130, 124, 112, 0.22)';
          if (horiz) {
            ctx.fillRect(x0, dw.y + dw.height * 0.22, x1 - x0, dw.height * 0.16);
            ctx.fillRect(x0, dw.y + dw.height * 0.62, x1 - x0, dw.height * 0.16);
          } else {
            ctx.fillRect(dw.x + dw.width * 0.22, y0, dw.width * 0.16, y1 - y0);
            ctx.fillRect(dw.x + dw.width * 0.62, y0, dw.width * 0.16, y1 - y0);
          }
        }

        // Irregular aggregate pebbles, moss tufts at edges, and fallen leaves
        const step = isCemDw ? 18 : 16;
        const c0 = Math.floor(x0 / step);
        const c1 = Math.ceil(x1 / step);
        const r0 = Math.floor(y0 / step);
        const r1 = Math.ceil(y1 / step);
        for (let gy = r0; gy <= r1; gy++) {
          for (let gx = c0; gx <= c1; gx++) {
            const s = gx * 41.3 + gy * 89.7;
            const h1 = dwHash(s);
            const h2 = dwHash(s + 13.7);
            const h3 = dwHash(s + 29.1);
            const px = (gx + h1) * step;
            const py = (gy + h2) * step;
            if (px < x0 + 2 || px > x1 - 2 || py < y0 + 2 || py > y1 - 2) continue;

            ctx.fillStyle = h3 < 0.45
              ? 'rgba(42, 39, 34, 0.36)'
              : (h3 < 0.82 ? 'rgba(138, 132, 120, 0.34)' : 'rgba(92, 86, 76, 0.38)');
            ctx.fillRect(px, py, 1.5 + h1 * 1.8, 1.3 + h2 * 1.5);

            if (isCemDw) {
              const nearEdge = horiz
                ? (py < dw.y + 11 || py > dw.y + dw.height - 11)
                : (px < dw.x + 11 || px > dw.x + dw.width - 11);
              if (nearEdge && h3 > 0.56) {
                ctx.fillStyle = 'rgba(64, 84, 38, 0.46)';
                ctx.fillRect(px - 2.2, py - 1.5, 4.4 + h1 * 2.2, 2.8 + h2 * 1.4);
              } else if (nearEdge && h2 > 0.62) {
                ctx.fillStyle = h1 > 0.5 ? 'rgba(132, 84, 36, 0.52)' : 'rgba(144, 116, 50, 0.46)';
                ctx.fillRect(px - 1.2, py - 0.7, 2.6, 1.5);
              }
            }
          }
        }

        if (!isCemDw) {
          ctx.strokeStyle = '#44403c';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(dw.x, dw.y, dw.width, dw.height);
        }
      } else {
        if (isCemDw) {
          // Rendered in unified two-pass block below so curbs never cut across intersections
          continue;
        } else {
          // Draw textured asphalt surface matching road material & weather
          ctx.fillStyle = GameRenderer.getAsphaltPattern(ctx);
          ctx.fillRect(dw.x, dw.y, dw.width, dw.height);
          const dwMacro = GameRenderer.getAsphaltMacroPattern(ctx);
          if (dwMacro) {
            ctx.fillStyle = dwMacro;
            ctx.fillRect(dw.x, dw.y, dw.width, dw.height);
          }
          const dwWw = getEffectiveWeatherWeights(world);
          if (dwWw.surfaceWetness > 0.10 && dwWw.iceFreezeProgress < 0.55) {
            ctx.fillStyle = `rgba(10, 12, 16, ${(Math.min(0.28, dwWw.surfaceWetness * 0.28)).toFixed(3)})`;
            ctx.fillRect(dw.x, dw.y, dw.width, dw.height);
          }

          ctx.strokeStyle = '#52555a';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(dw.x, dw.y, dw.width, dw.height);
        }
      }
    }

    // Unified two-pass rendering for cemetery asphalt driveways + city-style R=20 concave corner fillets
    const cemDws = world.driveways.filter(d => d.id && d.id.startsWith('dw_cem_') && d.type === 'asphalt');
    if (cemDws.length > 0) {
      const asphaltPat = GameRenderer.getAsphaltPattern(ctx);
      const visibleCemDws = cemDws.filter(d => !(d.x + d.width < minX - 24 || d.x > maxX + 24 || d.y + d.height < minY - 24 || d.y > maxY + 24));
      interface DwCorner { x: number; y: number; dx: number; dy: number; r: number; }
      const dwCorners: DwCorner[] = [];
      for (let i = 0; i < cemDws.length; i++) {
        const a = cemDws[i];
        for (let j = i + 1; j < cemDws.length; j++) {
          const b = cemDws[j];
          const ox0 = Math.max(a.x, b.x);
          const oy0 = Math.max(a.y, b.y);
          const ox1 = Math.min(a.x + a.width, b.x + b.width);
          const oy1 = Math.min(a.y + a.height, b.y + b.height);
          if (ox1 < ox0 - 16 || oy1 < oy0 - 16) continue;
          if (ox1 < minX - 40 || ox0 > maxX + 40 || oy1 < minY - 40 || oy0 > maxY + 40) continue;
          const r = 20;
          if (ox0 > Math.min(a.x, b.x) && oy0 > Math.min(a.y, b.y)) dwCorners.push({ x: ox0, y: oy0, dx: -1, dy: -1, r });
          if (ox1 < Math.max(a.x + a.width, b.x + b.width) && oy0 > Math.min(a.y, b.y)) dwCorners.push({ x: ox1, y: oy0, dx: 1, dy: -1, r });
          if (ox0 > Math.min(a.x, b.x) && oy1 < Math.max(a.y + a.height, b.y + b.height)) dwCorners.push({ x: ox0, y: oy1, dx: -1, dy: 1, r });
          if (ox1 < Math.max(a.x + a.width, b.x + b.width) && oy1 < Math.max(a.y + a.height, b.y + b.height)) dwCorners.push({ x: ox1, y: oy1, dx: 1, dy: 1, r });
        }
      }
      const traceCornerWedge = (c: DwCorner) => {
        ctx.beginPath();
        ctx.moveTo(c.x, c.y);
        ctx.lineTo(c.x + c.dx * c.r, c.y);
        ctx.arcTo(c.x, c.y, c.x, c.y + c.dy * c.r, c.r);
        ctx.closePath();
      };
      const traceCornerArc = (c: DwCorner) => {
        ctx.beginPath();
        ctx.moveTo(c.x + c.dx * c.r, c.y);
        ctx.arcTo(c.x, c.y, c.x, c.y + c.dy * c.r, c.r);
      };

      // Pass 1: Soft mossy verge shadow & outer stone curb across all driveways and corner fillets
      for (const dw of visibleCemDws) {
        const x0 = Math.max(dw.x, minX - 16);
        const y0 = Math.max(dw.y, minY - 16);
        const x1 = Math.min(dw.x + dw.width, maxX + 16);
        const y1 = Math.min(dw.y + dw.height, maxY + 16);
        ctx.fillStyle = 'rgba(34, 42, 24, 0.34)';
        ctx.fillRect(x0 - 4, y0 - 4, x1 - x0 + 8, y1 - y0 + 8);
      }
      for (const c of dwCorners) {
        ctx.strokeStyle = 'rgba(34, 42, 24, 0.34)';
        ctx.lineWidth = 8;
        traceCornerArc(c);
        ctx.stroke();
      }
      for (const dw of visibleCemDws) {
        const x0 = Math.max(dw.x, minX - 16);
        const y0 = Math.max(dw.y, minY - 16);
        const x1 = Math.min(dw.x + dw.width, maxX + 16);
        const y1 = Math.min(dw.y + dw.height, maxY + 16);
        ctx.fillStyle = '#585b5e';
        ctx.fillRect(x0 - 2, y0 - 2, x1 - x0 + 4, y1 - y0 + 4);
      }
      for (const c of dwCorners) {
        ctx.strokeStyle = '#585b5e';
        ctx.lineWidth = 4;
        traceCornerArc(c);
        ctx.stroke();
        ctx.fillStyle = '#585b5e';
        traceCornerWedge(c);
        ctx.fill();
      }

      // Pass 2: Seamless textured asphalt surface & R=20 corner fillets (zero crossing curb lines!)
      for (const dw of visibleCemDws) {
        const x0 = Math.max(dw.x, minX - 16);
        const y0 = Math.max(dw.y, minY - 16);
        const x1 = Math.min(dw.x + dw.width, maxX + 16);
        const y1 = Math.min(dw.y + dw.height, maxY + 16);
        ctx.fillStyle = asphaltPat;
        ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
        ctx.fillStyle = 'rgba(28, 30, 34, 0.24)';
        ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
      }
      for (const c of dwCorners) {
        ctx.fillStyle = asphaltPat;
        traceCornerWedge(c);
        ctx.fill();
        ctx.fillStyle = 'rgba(28, 30, 34, 0.24)';
        traceCornerWedge(c);
        ctx.fill();
      }

      // Pass 3: Worn dual drive tracks, aggregate flecks & hairline cracks
      for (const dw of visibleCemDws) {
        const horiz = dw.width >= dw.height;
        const x0 = Math.max(dw.x, minX - 16);
        const y0 = Math.max(dw.y, minY - 16);
        const x1 = Math.min(dw.x + dw.width, maxX + 16);
        const y1 = Math.min(dw.y + dw.height, maxY + 16);
        ctx.fillStyle = 'rgba(138, 140, 144, 0.11)';
        if (horiz) {
          ctx.fillRect(x0, dw.y + dw.height * 0.22, x1 - x0, dw.height * 0.18);
          ctx.fillRect(x0, dw.y + dw.height * 0.60, x1 - x0, dw.height * 0.18);
        } else {
          ctx.fillRect(dw.x + dw.width * 0.22, y0, dw.width * 0.18, y1 - y0);
          ctx.fillRect(dw.x + dw.width * 0.60, y0, dw.width * 0.18, y1 - y0);
        }
        const step = 28;
        const c0 = Math.floor(x0 / step);
        const c1 = Math.ceil(x1 / step);
        const r0 = Math.floor(y0 / step);
        const r1 = Math.ceil(y1 / step);
        for (let gy = r0; gy <= r1; gy++) {
          for (let gx = c0; gx <= c1; gx++) {
            const s = gx * 53.7 + gy * 97.3;
            const h1 = dwHash(s);
            const h2 = dwHash(s + 17.9);
            const h3 = dwHash(s + 37.1);
            const px = (gx + h1) * step;
            const py = (gy + h2) * step;
            if (px < x0 + 3 || px > x1 - 3 || py < y0 + 3 || py > y1 - 3) continue;
            if (h3 > 0.62) {
              ctx.fillStyle = h1 > 0.5 ? 'rgba(30, 31, 34, 0.28)' : 'rgba(128, 130, 134, 0.22)';
              ctx.fillRect(px, py, 2.0 + h1 * 2.2, 1.8 + h2 * 1.6);
            }
            if (h1 > 0.84) {
              ctx.strokeStyle = 'rgba(20, 20, 22, 0.45)';
              ctx.lineWidth = 0.8;
              ctx.beginPath();
              ctx.moveTo(px - 6, py - 2);
              ctx.lineTo(px, py + 3);
              ctx.lineTo(px + 8, py + 1);
              ctx.stroke();
            }
          }
        }
      }
    }
  }

  // --- POLYGON PARKING BASE SURFACES (drawn under roads so internal parking_aisle roads sit on top) ---
  private renderPolygonParkingSurfaces(ctx: CanvasRenderingContext2D, world: GameWorld, minX: number, minY: number, maxX: number, maxY: number) {
    const asphaltPat = GameRenderer.getAsphaltPattern(ctx);
    const macroPat = GameRenderer.getAsphaltMacroPattern(ctx);
    const ww = getEffectiveWeatherWeights(world);
    const wetAlpha = ww.surfaceWetness > 0.10 && ww.iceFreezeProgress < 0.55
      ? Math.min(0.28, ww.surfaceWetness * 0.28)
      : 0;
    for (const pk of world.parkings) {
      if (!pk.polygon || pk.polygon.length < 3) continue;
      if (pk.x + pk.width < minX || pk.x > maxX || pk.y + pk.height < minY || pk.y > maxY) continue;
      ctx.beginPath();
      ctx.moveTo(pk.polygon[0].x, pk.polygon[0].y);
      for (let pi = 1; pi < pk.polygon.length; pi++) {
        ctx.lineTo(pk.polygon[pi].x, pk.polygon[pi].y);
      }
      ctx.closePath();
      ctx.fillStyle = asphaltPat;
      ctx.fill();
      if (macroPat) {
        ctx.fillStyle = macroPat;
        ctx.fill();
      }
      if (wetAlpha > 0) {
        ctx.fillStyle = `rgba(10, 12, 16, ${wetAlpha.toFixed(3)})`;
        ctx.fill();
      }
      ctx.strokeStyle = '#52555a';
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }
  }

  // --- PARKING LOTS ---
  private renderParkings(ctx: CanvasRenderingContext2D, world: GameWorld, minX: number, minY: number, maxX: number, maxY: number) {
    const asphaltPat = GameRenderer.getAsphaltPattern(ctx);
    const macroPat = GameRenderer.getAsphaltMacroPattern(ctx);
    const ww = getEffectiveWeatherWeights(world);
    const wetAlpha = ww.surfaceWetness > 0.10 && ww.iceFreezeProgress < 0.55
      ? Math.min(0.28, ww.surfaceWetness * 0.28)
      : 0;
    for (const pk of world.parkings) {
      if (pk.x + pk.width < minX || pk.x > maxX || pk.y + pk.height < minY || pk.y > maxY) continue;

      // 1. Rectangular parking asphalt surface (polygon parkings already rendered under roads in renderPolygonParkingSurfaces)
      if (!pk.polygon || pk.polygon.length < 3) {
        ctx.fillStyle = asphaltPat;
        ctx.fillRect(pk.x, pk.y, pk.width, pk.height);
        if (macroPat) {
          ctx.fillStyle = macroPat;
          ctx.fillRect(pk.x, pk.y, pk.width, pk.height);
        }
        if (wetAlpha > 0) {
          ctx.fillStyle = `rgba(10, 12, 16, ${wetAlpha.toFixed(3)})`;
          ctx.fillRect(pk.x, pk.y, pk.width, pk.height);
        }

        ctx.strokeStyle = '#52555a';
        ctx.lineWidth = 2.5;
        ctx.strokeRect(pk.x, pk.y, pk.width, pk.height);
      }

      // 2. Individual Direction Arrows from map.json (Разметка 1.18)
      if (pk.arrows && pk.arrows.length > 0) {
        for (const arrow of pk.arrows) {
          this.drawParkingArrow(ctx, arrow.x, arrow.y, arrow.angle, arrow.type || 'straight');
        }
      }

      // 3. Realistic U-shaped Parking Bays (Разметка 1.1) with Wheel Stops and Marking 1.24.3
      if (pk.spots && pk.spots.length > 0) {
        for (let idx = 0; idx < pk.spots.length; idx++) {
          const spot = pk.spots[idx];
          this.drawParkingSpot(ctx, spot);
        }
      }
    }
  }

  // --- REALISTIC PARKING BAY DRAWING (U-SHAPE STALL LINES & WHEEL STOP) ---
  private drawParkingSpot(ctx: CanvasRenderingContext2D, spot: ParkingSpot) {
    const w = spot.width || 28;
    const len = spot.length || 50;
    const hw = w / 2;
    const hl = len / 2;
    const openSide = spot.openSide || (spot.angle === 0 ? 'south' : (spot.angle === Math.PI ? 'north' : (spot.angle > 0 ? 'east' : 'west')));
    const isHandicap = !!spot.isHandicap;
    const bumperSpan = Math.round(w * 0.62);
    const bumperHalf = bumperSpan / 2;
    const bumperThick = 4;

    ctx.save();
    ctx.strokeStyle = 'rgba(226, 229, 232, 0.80)';
    ctx.lineWidth = 1.5;
    ctx.lineCap = 'square';
    ctx.lineJoin = 'miter';

    // 1. U-shaped stall lines: open towards drive aisle (NO closed rectangle box!)
    ctx.beginPath();
    let bumperX = spot.x;
    let bumperY = spot.y;
    let bumperW = bumperSpan;
    let bumperH = bumperThick;
    let iconAngle = 0;

    if (openSide === 'south') {
      // Open at South (+y). Dividers on Left (-x) and Right (+x), Back at North (-y)
      ctx.moveTo(spot.x - hw, spot.y + hl);
      ctx.lineTo(spot.x - hw, spot.y - hl);
      ctx.lineTo(spot.x + hw, spot.y - hl);
      ctx.lineTo(spot.x + hw, spot.y + hl);
      bumperX = spot.x - bumperHalf;
      bumperY = spot.y - hl + 6;
      bumperW = bumperSpan;
      bumperH = bumperThick;
      iconAngle = -Math.PI / 2;
    } else if (openSide === 'north') {
      // Open at North (-y). Dividers on Left and Right, Back at South (+y)
      ctx.moveTo(spot.x - hw, spot.y - hl);
      ctx.lineTo(spot.x - hw, spot.y + hl);
      ctx.lineTo(spot.x + hw, spot.y + hl);
      ctx.lineTo(spot.x + hw, spot.y - hl);
      bumperX = spot.x - bumperHalf;
      bumperY = spot.y + hl - 6 - bumperThick;
      bumperW = bumperSpan;
      bumperH = bumperThick;
      iconAngle = Math.PI / 2;
    } else if (openSide === 'east') {
      // Open at East (+x). Dividers on Top (-y) and Bottom (+y), Back at West (-x)
      ctx.moveTo(spot.x + hl, spot.y - hw);
      ctx.lineTo(spot.x - hl, spot.y - hw);
      ctx.lineTo(spot.x - hl, spot.y + hw);
      ctx.lineTo(spot.x + hl, spot.y + hw);
      bumperX = spot.x - hl + 6;
      bumperY = spot.y - bumperHalf;
      bumperW = bumperThick;
      bumperH = bumperSpan;
      iconAngle = 0;
    } else if (openSide === 'west') {
      // Open at West (-x). Dividers on Top and Bottom, Back at East (+x)
      ctx.moveTo(spot.x - hl, spot.y - hw);
      ctx.lineTo(spot.x + hl, spot.y - hw);
      ctx.lineTo(spot.x + hl, spot.y + hw);
      ctx.lineTo(spot.x - hl, spot.y + hw);
      bumperX = spot.x + hl - 6 - bumperThick;
      bumperY = spot.y - bumperHalf;
      bumperW = bumperThick;
      bumperH = bumperSpan;
      iconAngle = Math.PI;
    }
    ctx.stroke();

    // 2. Concrete Wheel Stop (Колесоотбойник) positioned near the rear curb
    ctx.fillStyle = '#64748b';
    ctx.fillRect(bumperX, bumperY, bumperW, bumperH);
    ctx.fillStyle = '#94a3b8';
    if (bumperW > bumperH) {
      ctx.fillRect(bumperX + 1, bumperY + 1, bumperW - 2, 1.5);
    } else {
      ctx.fillRect(bumperX + 1, bumperY + 1, 1.5, bumperH - 2);
    }

    // 3. Handicap Accessible Road Marking (Разметка 1.24.3 "Инвалиды")
    // White pictogram painted directly on asphalt, NO BLUE PAINT
    if (isHandicap) {
      this.drawWheelchairMarking(ctx, spot.x, spot.y, iconAngle);
    }

    ctx.restore();
  }

  // --- CANONICAL WHEELCHAIR PICTOGRAM (РАЗМЕТКА 1.24.3 "ИНВАЛИДЫ", БЕЛАЯ НА АСФАЛЬТЕ) ---
  private drawWheelchairMarking(ctx: CanvasRenderingContext2D, cx: number, cy: number, angle: number = 0) {
    ctx.save();
    ctx.translate(cx, cy);
    if (angle !== 0) ctx.rotate(angle);
    ctx.scale(0.7, 0.7);

    ctx.strokeStyle = '#f8fafc';
    ctx.fillStyle = '#f8fafc';
    ctx.lineWidth = 1.8;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // Head (solid circle)
    ctx.beginPath();
    ctx.arc(0, -9, 2.3, 0, Math.PI * 2);
    ctx.fill();

    // Spine & Seat & Leg & Foot
    ctx.beginPath();
    ctx.moveTo(0, -6);      // Neck
    ctx.lineTo(-2.5, 1);    // Pelvis/Hips
    ctx.lineTo(4.5, 1);     // Knee
    ctx.lineTo(4.5, 6.5);   // Lower leg
    ctx.lineTo(7, 6.5);     // Foot
    ctx.stroke();

    // Arm reaching to wheel
    ctx.beginPath();
    ctx.moveTo(-1.5, -2.5);
    ctx.lineTo(1.5, -1);
    ctx.lineTo(2, 2.5);
    ctx.stroke();

    // Wheel arc
    ctx.beginPath();
    ctx.arc(-2, 1.5, 5.2, 0.45, Math.PI * 1.82);
    ctx.stroke();

    // Front small caster wheel
    ctx.beginPath();
    ctx.arc(4.5, 7.5, 1.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // --- DIRECTION ARROWS ON PARKING DRIVEWAYS (РАЗМЕТКА 1.18) ---
  private drawParkingArrow(ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, type: 'straight' | 'turn_left' | 'turn_right' = 'straight') {
    const kind = type === 'turn_left' ? 'left' : type === 'turn_right' ? 'right' : 'straight';
    drawCisArrow118(ctx, x, y, angle, kind, '#f8fafc');
  }

  // --- BUILDINGS: BASE & ROOF SPLIT ENGINE ---
  private renderBuildingBases(
    buildings: Building[],
    nightAlpha: number = 0,
    player?: Player,
    timeHour: number = 12,
    minX: number = -Infinity,
    minY: number = -Infinity,
    maxX: number = Infinity,
    maxY: number = Infinity,
    world?: GameWorld
  ) {
    const ctx = this.ctx;

    for (const bld of buildings) {
      if (bld.x + bld.width + 40 < minX || bld.x - 40 > maxX || bld.y + bld.height + 40 < minY || bld.y - 40 > maxY) {
        continue;
      }
      if (bld.type === 'gas_station_canopy' || bld.type === 'gas_station_island') {
        // Open drive-through canopy / custom gas island: no solid base walls (rendered by GasStationRenderer)
        continue;
      }
      if (bld.type === 'park_monument') {
        if (!NewYearSystem.renderParkFountainPodiumBase(ctx, bld, world?.calendar)) {
          this.renderParkFountainBase(bld, nightAlpha);
        }
        continue;
      }
      // Render building interior if player is inside this specific building
      if (player && player.isInsideBuilding && player.insideBuildingId === bld.id) {
        const floor = player.currentFloor ?? 0;
        const layout = getBuildingLayout(bld, floor, player.insideApartmentId || undefined);
        renderBuildingInterior(ctx, bld, layout, player, timeHour);
        continue;
      }

      // Polygon buildings (e.g. OpenStreetMap) draw their exact rotated footprint in renderBuildingRoofsAndCanopies;
      // skip legacy AABB rectangular base/pad & rectangular garage slabs so no square pads peek out around walls.
      if (bld.polygon && bld.polygon.length >= 3) {
        continue;
      }

      if (
        bld.type === 'garage_cooperative' ||
        bld.type === 'garage_box' ||
        bld.type === 'garage_workshop' ||
        bld.type === 'garage_gatehouse' ||
        bld.type === 'garage_substation' ||
        bld.type === 'garage_ramp' ||
        (bld.id && bld.id.startsWith('garage_gsk_'))
      ) {
        GarageCooperativeRenderer.renderGarageBase(ctx, bld, nightAlpha, player, timeHour);
        continue;
      }

      // 1. Building shadow is projected dynamically in 3D via unified shadow shroud (shadowSystem.ts)

      // 2. BASE WALL STRUCTURE & FACADE TEXTURE
      ctx.fillStyle = bld.color;
      ctx.fillRect(bld.x, bld.y, bld.width, bld.height);

      // Distinctive architectural facade textures
      if (bld.type === 'panel_apartment') {
        // Concrete panel seam grid lines (швы между панелями)
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.18)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let px = bld.x + 20; px < bld.x + bld.width; px += 20) {
          ctx.moveTo(px, bld.y);
          ctx.lineTo(px, bld.y + bld.height);
        }
        for (let py = bld.y + 16; py < bld.y + bld.height; py += 16) {
          ctx.moveTo(bld.x, py);
          ctx.lineTo(bld.x + bld.width, py);
        }
        ctx.stroke();

        // Base plinth step
        ctx.fillStyle = '#475569';
        ctx.fillRect(bld.x, bld.y + bld.height - 3, bld.width, 3);
      } else if (bld.type === 'brick_residential') {
        // Red/Yellow brick mortar texture
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.12)';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        for (let py = bld.y + 6; py < bld.y + bld.height; py += 6) {
          ctx.moveTo(bld.x, py);
          ctx.lineTo(bld.x + bld.width, py);
        }
        ctx.stroke();
      } else if (bld.type === 'modern_residential') {
        // Ventilated facade panels with vibrant accent bands
        ctx.fillStyle = bld.accentColor;
        if (bld.width > bld.height) {
          ctx.fillRect(bld.x + 8, bld.y, 6, bld.height);
          ctx.fillRect(bld.x + bld.width - 14, bld.y, 6, bld.height);
        } else {
          ctx.fillRect(bld.x, bld.y + 8, bld.width, 6);
          ctx.fillRect(bld.x, bld.y + bld.height - 14, bld.width, 6);
        }
      } else if (bld.type === 'business_center') {
        // Glass curtain wall vertical mullions
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(bld.x, bld.y, bld.width, bld.height);
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let gx = bld.x + 10; gx < bld.x + bld.width; gx += 10) {
          ctx.moveTo(gx, bld.y);
          ctx.lineTo(gx, bld.y + bld.height);
        }
        ctx.stroke();
      } else if (bld.type === 'industrial') {
        // --- INDUSTRIAL WAREHOUSE / HANGAR FACADE & LOADING BAYS ---
        // Weathered corrugated sheet metal (профнастил)
        ctx.fillStyle = bld.color || '#334155';
        ctx.fillRect(bld.x, bld.y, bld.width, bld.height);

        // Corrugated metal vertical sheet ribs
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let gx = bld.x + 8; gx < bld.x + bld.width; gx += 8) {
          ctx.moveTo(gx, bld.y);
          ctx.lineTo(gx, bld.y + bld.height);
        }
        ctx.stroke();

        // Heavy concrete perimeter foundation plinth
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(bld.x, bld.y + bld.height - 4, bld.width, 4);
        ctx.fillRect(bld.x, bld.y, bld.width, 3);

        // Industrial Loading Bays / Freight Docks (дебаркадеры с воротами и номерами доков)
        if (bld.width >= 70 && bld.height >= 40) {
          const dockW = 20;
          const dockCount = Math.min(4, Math.floor((bld.width - 20) / 28));
          const startX = bld.x + (bld.width - (dockCount * 28 - 8)) / 2;

          for (let i = 0; i < dockCount; i++) {
            const dx = startX + i * 28;
            const dy = bld.y + bld.height - 6;

            // Roll-up overhead sectional garage door (секционные промышленные ворота)
            ctx.fillStyle = '#475569';
            ctx.fillRect(dx, dy - 12, dockW, 14);
            ctx.strokeStyle = '#0f172a';
            ctx.lineWidth = 1.0;
            ctx.strokeRect(dx, dy - 12, dockW, 14);

            // Horizontal sectional panel seams
            ctx.strokeStyle = '#334155';
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(dx, dy - 8); ctx.lineTo(dx + dockW, dy - 8);
            ctx.moveTo(dx, dy - 4); ctx.lineTo(dx + dockW, dy - 4);
            ctx.moveTo(dx, dy); ctx.lineTo(dx + dockW, dy);
            ctx.stroke();

            // Yellow/Black diagonal hazard warning border around dock portal
            ctx.fillStyle = '#eab308';
            ctx.fillRect(dx - 2, dy - 14, dockW + 4, 2);
            ctx.fillRect(dx - 2, dy - 14, 2, 16);
            ctx.fillRect(dx + dockW, dy - 14, 2, 16);

            // Dock number plate ("ДОК 1", "ДОК 2", ...)
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(dx + dockW / 2 - 8, dy - 17, 16, 5);
            ctx.fillStyle = '#ffffff';
            ctx.font = 'bold 3.5px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(`ДОК ${i + 1}`, dx + dockW / 2, dy - 14.5);

            // Rubber dock bumpers (резиновые отбойники для фур)
            ctx.fillStyle = '#18181b';
            ctx.fillRect(dx - 1, dy + 2, 2.5, 4);
            ctx.fillRect(dx + dockW - 1.5, dy + 2, 2.5, 4);
          }
        }
      } else if (bld.type === 'suburban') {
        // --- RURAL WOODEN IZBA / VILLAGE HOUSE LOG WALLS ---
        ctx.fillStyle = bld.roofColor || '#452e1e';
        ctx.fillRect(bld.x, bld.y, bld.width, bld.height);

        // Horizontal wooden log courses (сруб из брёвен)
        ctx.strokeStyle = 'rgba(20, 10, 5, 0.45)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        for (let ly = bld.y + 6; ly < bld.y + bld.height; ly += 6) {
          ctx.moveTo(bld.x, ly);
          ctx.lineTo(bld.x + bld.width, ly);
        }
        ctx.stroke();

        // Corner interlocking notched log joints ("в обло / в лапу")
        ctx.fillStyle = '#26170e';
        [bld.x + 3, bld.x + bld.width - 3].forEach(cx => {
          for (let cy = bld.y + 3; cy < bld.y + bld.height; cy += 6) {
            ctx.beginPath();
            ctx.arc(cx, cy, 2.2, 0, Math.PI * 2);
            ctx.fill();
          }
        });

        // Carved wooden window architraves ("наличники")
        const winColor = bld.accentColor || '#38bdf8';
        const winY = bld.y + bld.height - 4;
        const numWins = Math.max(2, Math.floor(bld.width / 24));
        const winSpacing = bld.width / (numWins + 1);
        for (let w = 1; w <= numWins; w++) {
          const wx = bld.x + w * winSpacing;
          // Outer carved frame
          ctx.fillStyle = winColor;
          ctx.fillRect(wx - 4, winY - 3, 8, 4);
          // Dark window glass
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(wx - 2.5, winY - 2, 5, 3);
        }
      } else if (bld.type === 'real_estate_agency') {
        // --- АГЕНТСТВО НЕДВИЖИМОСТИ «ГЛАВНЕДВИЖИМОСТЬ» FACADE ---
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(bld.x, bld.y, bld.width, bld.height);

        // Polished granite seam trim
        ctx.strokeStyle = 'rgba(234, 179, 8, 0.25)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(bld.x + 2, bld.y + 2, bld.width - 4, bld.height - 4);

        // Glass curtain windows
        const winW = Math.min(48, (bld.width - 60) / 2);
        ctx.fillStyle = 'rgba(56, 189, 248, 0.35)';
        ctx.fillRect(bld.x + 16, bld.y + bld.height - 24, winW, 20);
        ctx.fillRect(bld.x + bld.width - 16 - winW, bld.y + bld.height - 24, winW, 20);
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 1;
        ctx.strokeRect(bld.x + 16, bld.y + bld.height - 24, winW, 20);
        ctx.strokeRect(bld.x + bld.width - 16 - winW, bld.y + bld.height - 24, winW, 20);

        // Golden fascia sign board
        const signW = Math.min(180, bld.width - 20);
        const signX = bld.x + (bld.width - signW) / 2;
        const signY = bld.y + bld.height - 24;

        ctx.fillStyle = '#1e293b';
        ctx.fillRect(signX, signY, signW, 20);
        ctx.strokeStyle = '#ca8a04';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(signX, signY, signW, 20);

        ctx.fillStyle = '#fef08a';
        ctx.font = 'bold 8.5px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('ГЛАВНЕДВИЖИМОСТЬ • ЕДИНЫЙ РЕЕСТР', signX + signW / 2, signY + 10);
      } else if (bld.type === 'shopping_mall' || bld.type === 'commercial' || bld.type === 'shop' || bld.type === 'tactical_store' || bld.type === 'auto_service_center' || bld.type === 'car_wash_station' || bld.type === 'pharmacy_store' || bld.type === 'supermarket_store' || bld.type === 'bakery_cafe' || bld.type === 'coffee_bistro' || bld.type === 'electronics_store' || bld.type === 'sports_store' || bld.type === 'fast_food_restaurant' || bld.type === 'pizzeria_restaurant' || bld.type === 'commercial_gallery' || bld.shopBrand !== undefined) {
        if (bld.shopBrand === 'pharmacy_36_6' || bld.type === 'pharmacy_store') {
          // --- АПТЕКА "ПАНАЦЕЯ": MODERN PHARMACEUTICAL CLINICAL FACADE ---
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(bld.x, bld.y, bld.width, bld.height);

          // Top emerald green brand band
          ctx.fillStyle = '#065f46';
          ctx.fillRect(bld.x, bld.y, bld.width, 18);

          // Glass showcase windows at bottom with medicine displays
          ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
          ctx.fillRect(bld.x + 12, bld.y + bld.height - 18, bld.width - 24, 15);
          ctx.strokeStyle = '#059669';
          ctx.lineWidth = 1;
          ctx.strokeRect(bld.x + 12, bld.y + bld.height - 18, bld.width - 24, 15);

          // Animated pulsing green medical cross on the left & right
          const crossPulse = 0.7 + 0.3 * Math.sin(visualDateNow() / 300);
          const crossSize = 10;
          [bld.x + 22, bld.x + bld.width - 22].forEach(cx => {
            ctx.fillStyle = `rgba(16, 185, 129, ${0.4 * crossPulse})`;
            ctx.beginPath();
            ctx.arc(cx, bld.y + 9, 8, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#10b981';
            ctx.fillRect(cx - 2.5, bld.y + 9 - crossSize / 2, 5, crossSize);
            ctx.fillRect(cx - crossSize / 2, bld.y + 9 - 2.5, crossSize, 5);

            ctx.fillStyle = '#ffffff';
            ctx.fillRect(cx - 1, bld.y + 9 - crossSize / 2 + 1.5, 2, crossSize - 3);
            ctx.fillRect(cx - crossSize / 2 + 1.5, bld.y + 9 - 1, crossSize - 3, 2);
          });

          // Central Signboard
          const signW = Math.min(220, bld.width - 64);
          const signX = bld.x + (bld.width - signW) / 2;
          ctx.fillStyle = '#022c22';
          ctx.fillRect(signX, bld.y + 2, signW, 14);
          ctx.strokeStyle = '#10b981';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(signX, bld.y + 2, signW, 14);

          ctx.fillStyle = '#10b981';
          ctx.font = 'bold 8px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('АПТЕКА "ПАНАЦЕЯ" • МЕДИКАМЕНТЫ 24/7', signX + signW / 2, bld.y + 9);
        } else if (bld.shopBrand === 'pyaterochka') {
          // --- СУПЕРМАРКЕТ "РЕГУЛЯР 24/7": SIGNATURE RED & GREEN GROCERY ---
          ctx.fillStyle = '#15803d';
          ctx.fillRect(bld.x, bld.y, bld.width, bld.height);

          // Vibrant Red brand header
          ctx.fillStyle = '#dc2626';
          ctx.fillRect(bld.x, bld.y, bld.width, 22);

          // Glass showcase lower wall
          ctx.fillStyle = 'rgba(254, 240, 138, 0.28)';
          ctx.fillRect(bld.x + 15, bld.y + bld.height - 20, bld.width - 30, 17);
          ctx.strokeStyle = '#166534';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(bld.x + 15, bld.y + bld.height - 20, bld.width - 30, 17);

          // Red Round Emblem with Green Leaf & "Р"
          const emblemX = bld.x + 24;
          const emblemY = bld.y + 11;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(emblemX, emblemY, 9, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#dc2626';
          ctx.beginPath();
          ctx.arc(emblemX, emblemY, 7.5, 0, Math.PI * 2);
          ctx.fill();

          // Green leaf on top of emblem
          ctx.fillStyle = '#15803d';
          ctx.beginPath();
          ctx.ellipse(emblemX + 3, emblemY - 6, 3, 1.8, Math.PI / 4, 0, Math.PI * 2);
          ctx.fill();

          // White "Р" inside emblem
          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 9px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('Р', emblemX, emblemY);

          // Signboard Text
          const pSignW = Math.min(240, bld.width - 65);
          const pSignX = bld.x + (bld.width - pSignW) / 2;
          ctx.fillStyle = '#991b1b';
          ctx.fillRect(pSignX, bld.y + 3, pSignW, 16);
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(pSignX, bld.y + 3, pSignW, 16);

          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 9px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('РЕГУЛЯР 24/7 • ПРОДУКТЫ У ДОМА', pSignX + pSignW / 2, bld.y + 11);
        } else if (bld.shopBrand === 'cofix_bakery') {
          // --- КАФЕ & ПЕКАРНЯ "УРБАН": MATTE BLACK & ORANGE URBAN AESTHETIC ---
          ctx.fillStyle = '#18181b';
          ctx.fillRect(bld.x, bld.y, bld.width, bld.height);

          // Vertical natural wood slats texture
          ctx.strokeStyle = 'rgba(180, 83, 9, 0.45)';
          ctx.lineWidth = 1.2;
          ctx.beginPath();
          for (let wx = bld.x + 8; wx < bld.x + bld.width - 8; wx += 8) {
            ctx.moveTo(wx, bld.y);
            ctx.lineTo(wx, bld.y + bld.height);
          }
          ctx.stroke();

          // Bakery Warm Amber Glass Storefront
          ctx.fillStyle = 'rgba(251, 146, 60, 0.3)';
          ctx.fillRect(bld.x + 12, bld.y + bld.height - 20, bld.width - 24, 16);
          ctx.strokeStyle = '#ea580c';
          ctx.lineWidth = 1;
          ctx.strokeRect(bld.x + 12, bld.y + bld.height - 20, bld.width - 24, 16);

          // Orange Neon Sign
          const cSignW = Math.min(230, bld.width - 50);
          const cSignX = bld.x + (bld.width - cSignW) / 2;
          ctx.fillStyle = '#09090b';
          ctx.fillRect(cSignX, bld.y + 3, cSignW, 16);
          ctx.strokeStyle = '#ea580c';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(cSignX, bld.y + 3, cSignW, 16);

          ctx.fillStyle = '#ea580c';
          ctx.font = 'bold 8.5px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('УРБАН & БЕЙКЕРИ • СВЕЖИЙ КОФЕ И ВЫПЕЧКА', cSignX + cSignW / 2, bld.y + 11);
        } else if (bld.shopBrand === 'bean_bistro') {
          // --- КАФЕ & КОФЕЙНЯ "BEAN & BISTRO": COZY ROAST MAHOGANY & TERRACOTTA ---
          ctx.fillStyle = '#451a03';
          ctx.fillRect(bld.x, bld.y, bld.width, bld.height);

          // Terrace Awning over storefront
          ctx.fillStyle = '#78350f';
          ctx.fillRect(bld.x + 10, bld.y + bld.height - 18, bld.width - 20, 15);
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 1;
          ctx.strokeRect(bld.x + 10, bld.y + bld.height - 18, bld.width - 20, 15);

          // Golden Neon Sign
          const bSignW = Math.min(230, bld.width - 50);
          const bSignX = bld.x + (bld.width - bSignW) / 2;
          ctx.fillStyle = '#1c1917';
          ctx.fillRect(bSignX, bld.y + 3, bSignW, 16);
          ctx.strokeStyle = '#f59e0b';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(bSignX, bld.y + 3, bSignW, 16);

          ctx.fillStyle = '#f59e0b';
          ctx.font = 'bold 8.5px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('BEAN & BISTRO • SPECIALTY COFFEE & BRUNCH', bSignX + bSignW / 2, bld.y + 11);
        } else if (bld.type === 'car_dealership') {
          // --- ОФИЦИАЛЬНЫЙ АВТОСАЛОН "ПРЕМИУМ АВТО": PANORAMIC GLASS SHOWROOM & ARCHITECTURAL COMPOSITE ---
          ctx.fillStyle = '#09090b';
          ctx.fillRect(bld.x, bld.y, bld.width, bld.height);

          // Modern brushed steel & obsidian roof parapet perimeter
          ctx.strokeStyle = '#1e293b';
          ctx.lineWidth = 3;
          ctx.strokeRect(bld.x + 1.5, bld.y + 1.5, bld.width - 3, bld.height - 3);

          // LED Ambient cyan architectural crown accent along top edge
          ctx.fillStyle = '#0284c7';
          ctx.fillRect(bld.x + 4, bld.y + 2, bld.width - 8, 3);
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(bld.x + 8, bld.y + 2.5, bld.width - 16, 1.5);

          // Large Panoramic Glass Curtain Wall / Showroom Glazing facing South (Bottom facade)
          const glassH = 26;
          const glassY = bld.y + bld.height - glassH;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.95)';
          ctx.fillRect(bld.x + 6, glassY, bld.width - 12, glassH - 2);

          // Showroom interior spotlight warm glows shining through the glass
          const numPillars = Math.max(3, Math.floor((bld.width - 20) / 45));
          const pStep = (bld.width - 24) / numPillars;
          for (let p = 0; p < numPillars; p++) {
            const gx = bld.x + 12 + p * pStep;
            ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
            ctx.fillRect(gx + 2, glassY + 2, pStep - 4, glassH - 6);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.15)';
            ctx.beginPath();
            ctx.moveTo(gx + 4, glassY + 2);
            ctx.lineTo(gx + pStep - 4, glassY + 2);
            ctx.lineTo(gx + pStep - 8, glassY + glassH - 4);
            ctx.lineTo(gx + 8, glassY + glassH - 4);
            ctx.fill();
            // Vertical structural mullions
            ctx.strokeStyle = '#334155';
            ctx.lineWidth = 1.5;
            ctx.strokeRect(gx, glassY, pStep, glassH - 2);
          }

          // Rooftop Glass Atrium / Skylight (Central showroom illumination)
          const atriumW = Math.min(180, bld.width * 0.55);
          const atriumH = Math.min(65, bld.height * 0.38);
          const atriumX = bld.x + (bld.width - atriumW) / 2;
          const atriumY = bld.y + (bld.height - glassH - atriumH) / 2 + 8;
          ctx.fillStyle = 'rgba(2, 132, 199, 0.4)';
          ctx.fillRect(atriumX, atriumY, atriumW, atriumH);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(atriumX, atriumY, atriumW, atriumH);
          // Skylight structural steel geometric lattice
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
          ctx.lineWidth = 1;
          for (let sx = atriumX + 18; sx < atriumX + atriumW; sx += 18) {
            ctx.beginPath();
            ctx.moveTo(sx, atriumY);
            ctx.lineTo(sx, atriumY + atriumH);
            ctx.stroke();
          }
          for (let sy = atriumY + 16; sy < atriumY + atriumH; sy += 16) {
            ctx.beginPath();
            ctx.moveTo(atriumX, sy);
            ctx.lineTo(atriumX + atriumW, sy);
            ctx.stroke();
          }

          // Grand Showroom Fascia Marquee Sign (Top center)
          const dealSignW = Math.min(270, bld.width - 40);
          const dealSignX = bld.x + (bld.width - dealSignW) / 2;
          ctx.fillStyle = '#09090b';
          ctx.fillRect(dealSignX, bld.y + 4, dealSignW, 17);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(dealSignX, bld.y + 4, dealSignW, 17);

          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 9px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('ПРЕМИУМ АВТО • ОФИЦИАЛЬНЫЙ АВТОСАЛОН & ШОУРУМ', dealSignX + dealSignW / 2, bld.y + 12.5);
        } else if (bld.shopBrand === 'pitstop_service') {
          // --- АВТОМАСТЕРСКАЯ "PIT-STOP": INDUSTRIAL STEEL & RACING GARAGE BAYS ---
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(bld.x, bld.y, bld.width, bld.height);

          // Racing Blue & Yellow hazard warning band
          ctx.fillStyle = '#0284c7';
          ctx.fillRect(bld.x, bld.y, bld.width, 18);

          // Yellow caution hazard chevron lines
          ctx.strokeStyle = '#facc15';
          ctx.lineWidth = 2;
          ctx.beginPath();
          for (let hx = bld.x + 10; hx < bld.x + bld.width; hx += 16) {
            ctx.moveTo(hx, bld.y);
            ctx.lineTo(hx + 8, bld.y + 18);
          }
          ctx.stroke();

          // Overhead roll-up garage sectional doors
          const numBays = Math.max(1, Math.floor((bld.width - 30) / 50));
          const baySpacing = (bld.width - 20) / numBays;
          for (let b = 0; b < numBays; b++) {
            const gbx = bld.x + 10 + b * baySpacing + 4;
            const gbw = baySpacing - 8;
            const gby = bld.y + bld.height - 24;
            const gbh = 22;

            ctx.fillStyle = '#334155';
            ctx.fillRect(gbx, gby, gbw, gbh);
            ctx.strokeStyle = '#0f172a';
            ctx.lineWidth = 1;
            ctx.strokeRect(gbx, gby, gbw, gbh);

            ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
            ctx.beginPath();
            for (let sy = gby + 4; sy < gby + gbh; sy += 4) {
              ctx.moveTo(gbx, sy);
              ctx.lineTo(gbx + gbw, sy);
            }
            ctx.stroke();

            // Vision panel
            ctx.fillStyle = 'rgba(56, 189, 248, 0.4)';
            ctx.fillRect(gbx + 4, gby + 4, gbw - 8, 4);
          }

          // Center Signboard
          const pitSignW = Math.min(230, bld.width - 40);
          const pitSignX = bld.x + (bld.width - pitSignW) / 2;
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(pitSignX, bld.y + 2, pitSignW, 14);
          ctx.strokeStyle = '#0284c7';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(pitSignX, bld.y + 2, pitSignW, 14);

          ctx.fillStyle = '#38bdf8';
          ctx.font = 'bold 8.5px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('PIT-STOP • АВТОСЕРВИС & ЗАПЧАСТИ', pitSignX + pitSignW / 2, bld.y + 9);
        } else if (bld.shopBrand === 'splav_gear' || bld.type === 'tactical_store') {
          // --- СПЛАВ: TACTICAL MILITARY OLIVE & OUTDOOR EXPEDITION STORE ---
          ctx.fillStyle = '#365314';
          ctx.fillRect(bld.x, bld.y, bld.width, bld.height);

          // Tactical graphite header
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(bld.x + 8, bld.y + 4, bld.width - 16, 16);
          ctx.strokeStyle = '#84cc16';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(bld.x + 8, bld.y + 4, bld.width - 16, 16);

          // Storefront gear displays
          ctx.fillStyle = 'rgba(132, 204, 22, 0.25)';
          ctx.fillRect(bld.x + 12, bld.y + bld.height - 18, bld.width - 24, 15);
          ctx.strokeStyle = '#4d7c0f';
          ctx.lineWidth = 1;
          ctx.strokeRect(bld.x + 12, bld.y + bld.height - 18, bld.width - 24, 15);

          // Signboard Text
          ctx.fillStyle = '#84cc16';
          ctx.font = 'bold 8.5px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('СПЛАВ • ТУРИЗМ, ОХОТА & ЭКИПИРОВКА', bld.x + bld.width / 2, bld.y + 12);
        } else if (bld.shopBrand === 'perekrestok') {
          // --- СУПЕРМАРКЕТ "ПЕРЕКРЁСТОК 24/7": MODERN DEEP GREEN & FRESH PRODUCE ---
          ctx.fillStyle = '#14532d';
          ctx.fillRect(bld.x, bld.y, bld.width, bld.height);

          // Emerald brand header band
          ctx.fillStyle = '#166534';
          ctx.fillRect(bld.x, bld.y, bld.width, 22);

          // Lower panoramic glass storefront
          ctx.fillStyle = 'rgba(34, 197, 94, 0.22)';
          ctx.fillRect(bld.x + 12, bld.y + bld.height - 20, bld.width - 24, 17);
          ctx.strokeStyle = '#22c55e';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(bld.x + 12, bld.y + bld.height - 20, bld.width - 24, 17);

          // Clover 4-leaf brand emblem
          const emblemX = bld.x + 22;
          const emblemY = bld.y + 11;
          ctx.fillStyle = '#22c55e';
          ctx.beginPath();
          ctx.arc(emblemX - 3, emblemY - 3, 3.5, 0, Math.PI * 2);
          ctx.arc(emblemX + 3, emblemY - 3, 3.5, 0, Math.PI * 2);
          ctx.arc(emblemX - 3, emblemY + 3, 3.5, 0, Math.PI * 2);
          ctx.arc(emblemX + 3, emblemY + 3, 3.5, 0, Math.PI * 2);
          ctx.fill();

          // Signboard Text
          const pSignW = Math.min(260, bld.width - 60);
          const pSignX = bld.x + (bld.width - pSignW) / 2;
          ctx.fillStyle = '#052e16';
          ctx.fillRect(pSignX, bld.y + 3, pSignW, 16);
          ctx.strokeStyle = '#22c55e';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(pSignX, bld.y + 3, pSignW, 16);

          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 9px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('АЗИМУТ 24/7 • СУПЕРМАРКЕТ', pSignX + pSignW / 2, bld.y + 11);
        } else if (bld.shopBrand === 'dodo_pizza') {
          // --- ПИЦЦЕРИЯ "ПИЦЦА-ИМПЕРИЯ": VIBRANT ORANGE & TERRACOTTA BRICK ---
          ctx.fillStyle = '#7c2d12';
          ctx.fillRect(bld.x, bld.y, bld.width, bld.height);

          // Bright orange brand band
          ctx.fillStyle = '#ea580c';
          ctx.fillRect(bld.x, bld.y, bld.width, 22);

          // Warm illuminated pizzeria glass front
          ctx.fillStyle = 'rgba(249, 115, 22, 0.28)';
          ctx.fillRect(bld.x + 12, bld.y + bld.height - 20, bld.width - 24, 17);
          ctx.strokeStyle = '#ea580c';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(bld.x + 12, bld.y + bld.height - 20, bld.width - 24, 17);

          // Round bird/pizza emblem
          const emblemX = bld.x + 22;
          const emblemY = bld.y + 11;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(emblemX, emblemY, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#ea580c';
          ctx.beginPath();
          ctx.arc(emblemX, emblemY, 6.5, 0, Math.PI * 2);
          ctx.fill();

          // Signboard Text
          const dSignW = Math.min(250, bld.width - 60);
          const dSignX = bld.x + (bld.width - dSignW) / 2;
          ctx.fillStyle = '#431407';
          ctx.fillRect(dSignX, bld.y + 3, dSignW, 16);
          ctx.strokeStyle = '#ea580c';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(dSignX, bld.y + 3, dSignW, 16);

          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 9px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('ПИЦЦА-ИМПЕРИЯ • ПИЦЦЕРИЯ & ДОСТАВКА', dSignX + dSignW / 2, bld.y + 11);
        } else if (bld.shopBrand === 'vkusno_tochka') {
          // --- РЕСТОРАН "БУРГЕР-КЛАБ": BURGUNDY & WARM MUSTARD ---
          ctx.fillStyle = '#7f1d1d';
          ctx.fillRect(bld.x, bld.y, bld.width, bld.height);

          // Deep red brand header
          ctx.fillStyle = '#991b1b';
          ctx.fillRect(bld.x, bld.y, bld.width, 22);

          // Glass front
          ctx.fillStyle = 'rgba(234, 179, 8, 0.25)';
          ctx.fillRect(bld.x + 12, bld.y + bld.height - 20, bld.width - 24, 17);
          ctx.strokeStyle = '#eab308';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(bld.x + 12, bld.y + bld.height - 20, bld.width - 24, 17);

          // Emblem: Two orange fries & green circle
          const emblemX = bld.x + 22;
          const emblemY = bld.y + 11;
          ctx.fillStyle = '#ea580c';
          ctx.beginPath();
          ctx.rect(emblemX - 5, emblemY - 5, 3, 10);
          ctx.rect(emblemX, emblemY - 5, 3, 10);
          ctx.fill();
          ctx.fillStyle = '#22c55e';
          ctx.beginPath();
          ctx.arc(emblemX + 7, emblemY + 1, 3.5, 0, Math.PI * 2);
          ctx.fill();

          // Signboard Text
          const vSignW = Math.min(260, bld.width - 60);
          const vSignX = bld.x + (bld.width - vSignW) / 2;
          ctx.fillStyle = '#450a0a';
          ctx.fillRect(vSignX, bld.y + 3, vSignW, 16);
          ctx.strokeStyle = '#eab308';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(vSignX, bld.y + 3, vSignW, 16);

          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 9px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('БУРГЕР-КЛАБ • БЫСТРОЕ ПИТАНИЕ', vSignX + vSignW / 2, bld.y + 11);
        } else if (bld.shopBrand === 'mvideo') {
          // --- ЭЛЕКТРОНИКА "ЭЛЕКТРО-МАРКЕТ": ROYAL BLUE & CRIMSON LOGO ---
          ctx.fillStyle = '#1e3a8a';
          ctx.fillRect(bld.x, bld.y, bld.width, bld.height);

          // Red brand ribbon
          ctx.fillStyle = '#dc2626';
          ctx.fillRect(bld.x, bld.y, bld.width, 22);

          // Showcase glass with tech glow
          ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
          ctx.fillRect(bld.x + 12, bld.y + bld.height - 20, bld.width - 24, 17);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(bld.x + 12, bld.y + bld.height - 20, bld.width - 24, 17);

          // Red badge with cursive 'Э'
          const emblemX = bld.x + 22;
          const emblemY = bld.y + 11;
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(emblemX, emblemY, 8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#dc2626';
          ctx.font = 'bold 9px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('Э', emblemX, emblemY + 1);

          // Signboard Text
          const mSignW = Math.min(260, bld.width - 60);
          const mSignX = bld.x + (bld.width - mSignW) / 2;
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(mSignX, bld.y + 3, mSignW, 16);
          ctx.strokeStyle = '#ef4444';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(mSignX, bld.y + 3, mSignW, 16);

          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 9px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('ЭЛЕКТРО-МАРКЕТ • ГИПЕРМАРКЕТ ТЕХНИКИ', mSignX + mSignW / 2, bld.y + 11);
        } else if (bld.shopBrand === 'sportmaster') {
          // --- СПОРТТОВАРЫ "СПОРТ-ОЛИМП": BLUE & TRI-COLOR CHEVRONS ---
          ctx.fillStyle = '#0369a1';
          ctx.fillRect(bld.x, bld.y, bld.width, bld.height);

          // Blue brand header
          ctx.fillStyle = '#0284c7';
          ctx.fillRect(bld.x, bld.y, bld.width, 22);

          // Storefront glass
          ctx.fillStyle = 'rgba(14, 165, 233, 0.25)';
          ctx.fillRect(bld.x + 12, bld.y + bld.height - 20, bld.width - 24, 17);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(bld.x + 12, bld.y + bld.height - 20, bld.width - 24, 17);

          // Signboard Text
          const sSignW = Math.min(260, bld.width - 60);
          const sSignX = bld.x + (bld.width - sSignW) / 2;
          ctx.fillStyle = '#082f49';
          ctx.fillRect(sSignX, bld.y + 3, sSignW, 16);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1.2;
          ctx.strokeRect(sSignX, bld.y + 3, sSignW, 16);

          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 9px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('СПОРТ-ОЛИМП • СПОРТИВНЫЙ МАГАЗИН', sSignX + sSignW / 2, bld.y + 11);
        } else {
          // --- STANDALONE LOCAL RETAIL STORE / CAFE ---
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(bld.x, bld.y, bld.width, bld.height);

          // Clean modern glass storefront
          ctx.fillStyle = 'rgba(56, 189, 248, 0.2)';
          ctx.fillRect(bld.x + 12, bld.y + bld.height - 18, bld.width - 24, 15);
          ctx.strokeStyle = '#38bdf8';
          ctx.lineWidth = 1;
          ctx.strokeRect(bld.x + 12, bld.y + bld.height - 18, bld.width - 24, 15);

          // Signboard with real building name
          const signW = Math.min(220, bld.width - 40);
          const signX = bld.x + (bld.width - signW) / 2;
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(signX, bld.y + 3, signW, 16);
          ctx.strokeStyle = '#64748b';
          ctx.lineWidth = 1;
          ctx.strokeRect(signX, bld.y + 3, signW, 16);

          ctx.fillStyle = '#f8fafc';
          ctx.font = 'bold 8.5px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText((bld.nameRu || 'МАГАЗИН').toUpperCase(), signX + signW / 2, bld.y + 11);
        }
      }

      // 3. BUILDING GROUND-LEVEL ENTRANCES & PORCH (ПОДЪЕЗДЫ)
      // Collect all entrances (either bld.entrances array or fallback entranceSide)
      const entranceList: { side: 'north' | 'south' | 'east' | 'west'; offsetRatio: number; number?: number }[] = [];
      if (bld.entrances && bld.entrances.length > 0) {
        entranceList.push(...bld.entrances);
      } else if (bld.entranceSide) {
        entranceList.push({ side: bld.entranceSide, offsetRatio: 0.5, number: 1 });
      }

      // Dedicated Country Garage Door Renderer for suburban garages
      if (bld.id && bld.id.startsWith('garage_suburban_')) {
        const entSide = bld.entranceSide || 'north';
        const gdw = Math.min(bld.width - 10, 42);
        const gdx = bld.x + (bld.width - gdw) / 2;
        const gdy = entSide === 'north' ? bld.y - 2 : bld.y + bld.height - 2;

        // Concrete / gravel entrance ramp apron
        const rampH = 8;
        const rampY = entSide === 'north' ? bld.y - rampH : bld.y + bld.height;
        ctx.fillStyle = '#64748b';
        ctx.fillRect(gdx - 2, rampY, gdw + 4, rampH);
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1;
        ctx.strokeRect(gdx - 2, rampY, gdw + 4, rampH);

        // Sectional overhead garage door
        ctx.fillStyle = '#334155';
        ctx.fillRect(gdx, gdy, gdw, 4);

        // Horizontal panel ribs
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(gdx, gdy, gdw, 4);

        // Chrome door lock handle
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(gdx + gdw / 2 - 2, gdy + 1, 4, 1.5);
        continue;
      }

      for (const ent of entranceList) {
        let ex = 0, ey = 0, ew = 0, eh = 0;
        let doorX = 0, doorY = 0, doorW = 0, doorH = 0;
        let lightCX = 0, lightCY = 0;
        let rampX = 0, rampY = 0, rampW = 0, rampH = 0;

        const isSuburbanHouse = bld.type === 'suburban';
        const canopyDepth = isSuburbanHouse ? 10 : 14;
        const canopyWidth = isSuburbanHouse ? 20 : 28;

        const ratio = (ent.offsetRatio !== undefined && Number.isFinite(ent.offsetRatio))
          ? ent.offsetRatio
          : ((ent as any).x !== undefined && Number.isFinite((ent as any).x)
              ? Math.max(0, Math.min(1, ((ent as any).x - bld.x) / (bld.width || 1)))
              : 0.5);

        if (ent.side === 'north') {
          ex = bld.x + bld.width * ratio - canopyWidth / 2;
          ey = bld.y - canopyDepth;
          ew = canopyWidth;
          eh = canopyDepth;
          doorX = ex + 5; doorY = bld.y; doorW = canopyWidth - 10; doorH = 2.5;
          lightCX = ex + canopyWidth / 2; lightCY = bld.y - 6;
          rampX = ex - 6; rampY = ey; rampW = 5; rampH = eh;
        } else if (ent.side === 'south') {
          ex = bld.x + bld.width * ratio - canopyWidth / 2;
          ey = bld.y + bld.height;
          ew = canopyWidth;
          eh = canopyDepth;
          doorX = ex + 5; doorY = bld.y + bld.height - 2.5; doorW = canopyWidth - 10; doorH = 2.5;
          lightCX = ex + canopyWidth / 2; lightCY = bld.y + bld.height + 6;
          rampX = ex + ew + 1; rampY = ey; rampW = 5; rampH = eh;
        } else if (ent.side === 'west') {
          ex = bld.x - canopyDepth;
          ey = bld.y + bld.height * ratio - canopyWidth / 2;
          ew = canopyDepth;
          eh = canopyWidth;
          doorX = bld.x; doorY = ey + 5; doorW = 2.5; doorH = canopyWidth - 10;
          lightCX = bld.x - 6; lightCY = ey + canopyWidth / 2;
          rampX = ex; rampY = ey - 6; rampW = ew; rampH = 5;
        } else if (ent.side === 'east') {
          ex = bld.x + bld.width;
          ey = bld.y + bld.height * ratio - canopyWidth / 2;
          ew = canopyDepth;
          eh = canopyWidth;
          doorX = bld.x + bld.width - 2.5; doorY = ey + 5; doorW = 2.5; doorH = canopyWidth - 10;
          lightCX = bld.x + bld.width + 6; lightCY = ey + canopyWidth / 2;
          rampX = ex; rampY = ey + eh + 1; rampW = ew; rampH = 5;
        }

        // A. Paved entrance path connecting entrance directly to ground/walkway
        ctx.fillStyle = '#cbd5e1'; // Paved concrete walkway
        if (ent.side === 'north') {
          ctx.fillRect(ex, ey - 8, ew, 8);
        } else if (ent.side === 'south') {
          ctx.fillRect(ex, ey + eh, ew, 8);
        } else if (ent.side === 'west') {
          ctx.fillRect(ex - 8, ey, 8, eh);
        } else if (ent.side === 'east') {
          ctx.fillRect(ex + ew, ey, 8, eh);
        }

        // B. Entrance light radial cast on sidewalk ground
        try {
          const entranceGlow = ctx.createRadialGradient(lightCX, lightCY, 1, lightCX, lightCY, 22);
          entranceGlow.addColorStop(0, 'rgba(254, 240, 138, 0.45)');
          entranceGlow.addColorStop(0.5, 'rgba(254, 240, 138, 0.15)');
          entranceGlow.addColorStop(1, 'rgba(254, 240, 138, 0)');
          ctx.fillStyle = entranceGlow;
          ctx.beginPath();
          ctx.arc(lightCX, lightCY, 22, 0, Math.PI * 2);
          ctx.fill();
        } catch {}

        // C. Concrete Porch Step Slab (Крыльцо подъезда)
        ctx.fillStyle = '#cbd5e1';
        ctx.fillRect(ex - 1, ey - (ent.side === 'north' || ent.side === 'south' ? 0 : 1), ew + 2, eh + (ent.side === 'north' || ent.side === 'south' ? 0 : 2));
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1;
        ctx.strokeRect(ex - 1, ey - (ent.side === 'north' || ent.side === 'south' ? 0 : 1), ew + 2, eh + (ent.side === 'north' || ent.side === 'south' ? 0 : 2));

        // D. Stroller / Wheelchair Ramp (Пандус)
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(rampX, rampY, rampW, rampH);
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(rampX, rampY, rampW, rampH);

        // E. Entrance Door Frame & Glass Intercom Door (Металлическая дверь с домофоном)
        ctx.fillStyle = '#1e293b'; // Dark metal entrance door
        ctx.fillRect(doorX, doorY, doorW, doorH);

        // Door Glass Panel / Intercom
        ctx.fillStyle = '#38bdf8'; // Glowing entry glass window
        ctx.fillRect(doorX + 1, doorY + (ent.side === 'north' || ent.side === 'south' ? 0.5 : 1), doorW - 2, doorH - (ent.side === 'north' || ent.side === 'south' ? 1 : 2));

        // Red glowing intercom LED dot (Домофон)
        ctx.fillStyle = '#ef4444';
        if (ent.side === 'north' || ent.side === 'south') {
          ctx.fillRect(doorX - 2, doorY, 1.5, 1.5);
        } else {
          ctx.fillRect(doorX, doorY - 2, 1.5, 1.5);
        }

        // F. Small Porch Bench (Скамейка) & Trash Urn (Урна) next to porch
        if (ent.side === 'north' || ent.side === 'south') {
          const benchX = ex + ew + 3;
          const benchY = ey + 2;
          ctx.fillStyle = '#b45309'; // Wood bench
          ctx.fillRect(benchX, benchY, 10, 3);
          ctx.fillStyle = '#1e293b'; // Bench legs
          ctx.fillRect(benchX, benchY, 2, 3);
          ctx.fillRect(benchX + 8, benchY, 2, 3);

          // Trash urn
          ctx.fillStyle = '#475569';
          ctx.fillRect(ex - 6, ey + 4, 3.5, 3.5);
        } else {
          const benchX = ex + 2;
          const benchY = ey + eh + 3;
          ctx.fillStyle = '#b45309';
          ctx.fillRect(benchX, benchY, 3, 10);
          ctx.fillStyle = '#475569';
          ctx.fillRect(ex + 4, ey - 6, 3.5, 3.5);
        }
      }

      // 4. GROUND-LEVEL COMMERCIAL SIDEWALK FEATURES (Terraces, Plazas, Car Lifts, Cart Corrals, Tents)
      const isCommercialSidewalk =
        bld.shopBrand !== undefined ||
        bld.type === 'commercial' ||
        bld.type === 'shop' ||
        bld.type === 'shopping_mall' ||
        bld.type === 'car_dealership';
      if (isCommercialSidewalk && entranceList.length > 0) {
        const canopyDepth = 18;
        const canopyWidth = 44;
        for (let idx = 0; idx < entranceList.length; idx++) {
          const ent = entranceList[idx];
          const ratio = ent.offsetRatio ?? 0.5;
          let ex = 0, ey = 0, ew = 0, eh = 0;
          if (ent.side === 'north') {
            ex = bld.x + bld.width * ratio - canopyWidth / 2;
            ey = bld.y - canopyDepth;
            ew = canopyWidth;
            eh = canopyDepth;
          } else if (ent.side === 'south') {
            ex = bld.x + bld.width * ratio - canopyWidth / 2;
            ey = bld.y + bld.height;
            ew = canopyWidth;
            eh = canopyDepth;
          } else if (ent.side === 'west') {
            ex = bld.x - canopyDepth;
            ey = bld.y + bld.height * ratio - canopyWidth / 2;
            ew = canopyDepth;
            eh = canopyWidth;
          } else {
            ex = bld.x + bld.width;
            ey = bld.y + bld.height * ratio - canopyWidth / 2;
            ew = canopyDepth;
            eh = canopyWidth;
          }

          if (bld.shopBrand === 'pharmacy_36_6') {
            ctx.fillStyle = 'rgba(241, 245, 249, 0.6)';
            ctx.fillRect(ex - 2, ey + eh, ew + 4, 6);
          } else if (bld.shopBrand === 'cofix_bakery' || bld.shopBrand === 'bean_bistro') {
            const deckW = 42;
            const deckH = 26;
            const deckX = ex - (deckW - ew) / 2;
            const deckY = ent.side === 'south' ? ey + eh + 2 : ey - deckH - 2;

            ctx.fillStyle = '#78350f';
            ctx.fillRect(deckX, deckY, deckW, deckH);
            ctx.strokeStyle = '#451a03';
            ctx.lineWidth = 1;
            ctx.strokeRect(deckX, deckY, deckW, deckH);

            ctx.strokeStyle = 'rgba(0,0,0,0.2)';
            for (let py = deckY + 4; py < deckY + deckH; py += 5) {
              ctx.beginPath(); ctx.moveTo(deckX, py); ctx.lineTo(deckX + deckW, py); ctx.stroke();
            }

            for (let t = 0; t < 2; t++) {
              const tx = deckX + 11 + t * 20;
              const ty = deckY + deckH / 2;
              ctx.fillStyle = '#1e293b';
              ctx.fillRect(tx - 6, ty - 2, 3, 4);
              ctx.fillRect(tx + 3, ty - 2, 3, 4);
              ctx.fillStyle = '#f8fafc';
              ctx.beginPath(); ctx.arc(tx, ty, 5, 0, Math.PI * 2); ctx.fill();
              ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1; ctx.stroke();
              ctx.fillStyle = '#451a03';
              ctx.beginPath(); ctx.arc(tx + 1, ty - 1, 1.5, 0, Math.PI * 2); ctx.fill();
            }

            const umbColor = bld.shopBrand === 'cofix_bakery' ? '#ea580c' : '#f59e0b';
            const ux = deckX + deckW / 2;
            const uy = deckY + deckH / 2;
            ctx.fillStyle = umbColor;
            ctx.beginPath(); ctx.arc(ux, uy, 10, 0, Math.PI * 2); ctx.fill();
            ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1.2; ctx.stroke();

            ctx.fillStyle = '#1e293b';
            ctx.fillRect(deckX - 8, deckY + 4, 5, 8);
            ctx.strokeStyle = '#78350f'; ctx.lineWidth = 1; ctx.strokeRect(deckX - 8, deckY + 4, 5, 8);
            ctx.fillStyle = '#ffffff'; ctx.fillRect(deckX - 7, deckY + 6, 3, 1);
            ctx.fillRect(deckX - 7, deckY + 8, 2, 1);
          } else if (bld.type === 'car_dealership') {
            const plazaW = Math.min(90, bld.width * 0.4);
            const plazaX = ex + (ew - plazaW) / 2;
            const plazaY = ey + eh;

            ctx.fillStyle = '#1e293b';
            ctx.fillRect(plazaX, plazaY, plazaW, 14);
            ctx.strokeStyle = '#38bdf8';
            ctx.lineWidth = 1;
            ctx.strokeRect(plazaX, plazaY, plazaW, 14);

            ctx.fillStyle = '#0f172a';
            ctx.fillRect(plazaX + 12, plazaY + 2, plazaW - 24, 10);
            ctx.strokeStyle = '#eab308';
            ctx.lineWidth = 0.8;
            ctx.strokeRect(plazaX + 12, plazaY + 2, plazaW - 24, 10);

            ctx.fillStyle = '#eab308';
            ctx.font = 'bold 7px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('ПРЕМИУМ АВТО', plazaX + plazaW / 2, plazaY + 7);

            ctx.fillStyle = '#94a3b8';
            ctx.fillRect(plazaX + 3, plazaY + 3, 2, 8);
            ctx.fillRect(plazaX + plazaW - 5, plazaY + 3, 2, 8);
            ctx.fillStyle = '#38bdf8';
            ctx.beginPath();
            ctx.arc(plazaX + 4, plazaY + 3, 1.5, 0, Math.PI * 2);
            ctx.arc(plazaX + plazaW - 4, plazaY + 3, 1.5, 0, Math.PI * 2);
            ctx.fill();
          } else if (bld.shopBrand === 'pitstop_service') {
            const garageW = bld.width * 0.7;
            const garageX = bld.x + (bld.width - garageW) / 2;
            const garageY = bld.y + bld.height;

            ctx.fillStyle = 'rgba(15, 23, 42, 0.5)';
            ctx.beginPath();
            ctx.ellipse(garageX + 20, garageY + 12, 12, 6, 0, 0, Math.PI * 2);
            ctx.ellipse(garageX + garageW - 20, garageY + 16, 16, 8, 0, 0, Math.PI * 2);
            ctx.fill();

            ctx.fillStyle = '#eab308';
            ctx.fillRect(garageX, garageY - 2, garageW, 4);
            ctx.fillStyle = '#0f172a';
            for (let sz = garageX; sz < garageX + garageW; sz += 8) {
              ctx.beginPath();
              ctx.moveTo(sz, garageY - 2);
              ctx.lineTo(sz + 4, garageY + 2);
              ctx.lineTo(sz + 2, garageY + 2);
              ctx.lineTo(sz - 2, garageY - 2);
              ctx.fill();
            }

            const liftX = garageX + 15;
            const liftY = garageY + 18;
            ctx.fillStyle = '#0284c7';
            ctx.fillRect(liftX - 12, liftY - 2, 4, 16);
            ctx.fillRect(liftX + 8, liftY - 2, 4, 16);
            ctx.strokeStyle = '#64748b'; ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(liftX - 8, liftY + 6); ctx.lineTo(liftX + 8, liftY + 6);
            ctx.stroke();

            for (let tr = 0; tr < 3; tr++) {
              ctx.fillStyle = '#0f172a';
              ctx.beginPath(); ctx.arc(garageX + garageW - 12 + (tr % 2) * 5, garageY + 10 + Math.floor(tr / 2) * 6, 4, 0, Math.PI * 2); ctx.fill();
              ctx.fillStyle = '#475569';
              ctx.beginPath(); ctx.arc(garageX + garageW - 12 + (tr % 2) * 5, garageY + 10 + Math.floor(tr / 2) * 6, 1.8, 0, Math.PI * 2); ctx.fill();
            }

            ctx.fillStyle = '#dc2626'; ctx.fillRect(garageX + garageW - 28, garageY + 18, 7, 5);
            ctx.fillStyle = '#0369a1'; ctx.beginPath(); ctx.arc(garageX + garageW - 36, garageY + 20, 3.5, 0, Math.PI * 2); ctx.fill();
          } else if (bld.shopBrand === 'dodo_pizza') {
            const px = ex - 10;
            const py = ey + eh + 4;
            ctx.fillStyle = '#dc2626'; ctx.fillRect(px, py, 10, 4);
            ctx.fillStyle = '#0f172a'; ctx.beginPath(); ctx.arc(px + 2, py + 2, 2, 0, Math.PI * 2); ctx.arc(px + 8, py + 2, 2, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#ea580c'; ctx.fillRect(px - 3, py - 1, 4, 4);
          } else if (bld.shopBrand === 'pyaterochka' || bld.shopBrand === 'perekrestok') {
            const cx = ex + ew + 6;
            const cy = ey + 2;
            ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 1.5;
            ctx.strokeRect(cx, cy, 18, 10);
            for (let cart = 0; cart < 3; cart++) {
              ctx.fillStyle = '#cbd5e1';
              ctx.fillRect(cx + 2 + cart * 5, cy + 2, 4, 6);
              ctx.fillStyle = bld.shopBrand === 'pyaterochka' ? '#dc2626' : '#16a34a';
              ctx.fillRect(cx + 2 + cart * 5, cy + 1, 4, 1.5);
            }
          } else if (bld.shopBrand === 'splav_gear') {
            const tx = ex - 22;
            const ty = ey + 2;
            ctx.fillStyle = '#365314';
            ctx.beginPath(); ctx.moveTo(tx, ty + 10); ctx.lineTo(tx + 8, ty); ctx.lineTo(tx + 16, ty + 10); ctx.closePath(); ctx.fill();
            ctx.fillStyle = '#78350f'; ctx.fillRect(tx + 18, ty + 4, 6, 6);
          }
        }
      }
    }
  }

  // --- DETAILED GRAND CENTRAL FOUNTAIN BASE RENDERER ---
  private renderParkFountainBase(bld: Building, nightAlpha: number = 0) {
    const ctx = this.ctx;
    const now = visualDateNow();
    const cx = bld.x + bld.width / 2;
    const cy = bld.y + bld.height / 2;
    const outerR = bld.width / 2; // ~38px

    // 1. Base Tier: Outer Stepped Granite Plinth (3D shadows rendered via Unified Shadow System)
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.arc(cx, cy, outerR + 2, 0, Math.PI * 2);
    ctx.fill();

    // 3. Classical Carved Granite/Marble Basin Rim
    const stoneGradient = ctx.createLinearGradient(cx - outerR, cy - outerR, cx + outerR, cy + outerR);
    stoneGradient.addColorStop(0, '#f1f5f9');
    stoneGradient.addColorStop(0.4, '#cbd5e1');
    stoneGradient.addColorStop(1, '#94a3b8');
    ctx.fillStyle = stoneGradient;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fill();

    // Outer and Inner Stone Bevel Mouldings
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR - 4, 0, Math.PI * 2);
    ctx.stroke();

    // 4. 8 Carved Stone Rosettes & Bronze Nozzle Mounts around perimeter
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4;
      const px = cx + Math.cos(ang) * (outerR - 2.5);
      const py = cy + Math.sin(ang) * (outerR - 2.5);

      // Stone Rosette block
      ctx.fillStyle = '#f8fafc';
      ctx.beginPath();
      ctx.arc(px, py, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 0.8;
      ctx.stroke();

      // Bronze/Gold Nozzle
      ctx.fillStyle = '#ca8a04';
      ctx.beginPath();
      ctx.arc(px, py, 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Deep Basin Water Pool (Floor & Submerged Mosaic Pattern)
    const poolR = outerR - 5;
    const poolGrad = ctx.createRadialGradient(cx, cy, 2, cx, cy, poolR);
    poolGrad.addColorStop(0, '#0284c7');  // Bright clear center
    poolGrad.addColorStop(0.6, '#0369a1'); // Deep azure mid
    poolGrad.addColorStop(1, '#082f49');  // Deep sapphire edge shadow
    ctx.fillStyle = poolGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, poolR, 0, Math.PI * 2);
    ctx.fill();

    // Submerged Mosaic Star Medallion Inlay
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.22)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4;
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(ang) * (poolR - 4), cy + Math.sin(ang) * (poolR - 4));
    }
    ctx.stroke();

    // 6. Translucent Caustic Water Shimmer & Concentric Ripples
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, poolR - 0.5, 0, Math.PI * 2);
    ctx.clip();

    // Animated water caustics wave ribbons
    const waveOffset = now * 0.003;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    for (let w = 0; w < 3; w++) {
      const wAng = waveOffset + (w * Math.PI * 2) / 3;
      const wx = cx + Math.cos(wAng) * 12;
      const wy = cy + Math.sin(wAng) * 12;
      ctx.beginPath();
      ctx.arc(wx, wy, 16, 0, Math.PI * 2);
      ctx.fill();
    }

    // Expanding Concentric Ripple Waves
    for (let r = 0; r < 3; r++) {
      const ripProgress = ((now * 0.015 + r * 10) % 28);
      const ripR = ripProgress;
      const ripAlpha = Math.max(0, 0.45 * (1 - ripR / 28));
      ctx.strokeStyle = `rgba(224, 242, 254, ${ripAlpha.toFixed(2)})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, ripR, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // 7. Middle Elevated Stone Tier (Carved Chalice Bowl; 3D shadow rendered via Unified Shadow System)
    const midR = 17;
    // Chalice Outer Stone Pedestal
    const midStoneGrad = ctx.createLinearGradient(cx - midR, cy - midR, cx + midR, cy + midR);
    midStoneGrad.addColorStop(0, '#f8fafc');
    midStoneGrad.addColorStop(0.5, '#cbd5e1');
    midStoneGrad.addColorStop(1, '#94a3b8');
    ctx.fillStyle = midStoneGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, midR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Middle Chalice Water Bowl
    const midPoolR = midR - 3.5;
    ctx.fillStyle = '#0ea5e9';
    ctx.beginPath();
    ctx.arc(cx, cy, midPoolR, 0, Math.PI * 2);
    ctx.fill();

    // Overflowing Cascading Water Sheets (spilling over middle chalice into lower pool)
    for (let i = 0; i < 4; i++) {
      const ang = (i * Math.PI) / 2;
      const sx = cx + Math.cos(ang) * (midR - 2);
      const sy = cy + Math.sin(ang) * (midR - 2);
      const ex = cx + Math.cos(ang) * (midR + 5);
      const ey = cy + Math.sin(ang) * (midR + 5);

      const spillGrad = ctx.createLinearGradient(sx, sy, ex, ey);
      spillGrad.addColorStop(0, 'rgba(255, 255, 255, 0.9)');
      spillGrad.addColorStop(1, 'rgba(186, 230, 253, 0.3)');
      ctx.strokeStyle = spillGrad;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(ex, ey);
      ctx.stroke();
    }

    // 8. Upper Pinnacle Tier & Bronze Finial Spire
    const topR = 6.5;
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.arc(cx, cy, topR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#475569';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Golden Bronze Central Nozzle Finial
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#a16207';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 9. Atmospheric Underwater LED Illumination at Night
    if (nightAlpha > 0.05) {
      try {
        const glowR = outerR + 25;
        const ledGlow = ctx.createRadialGradient(cx, cy, 2, cx, cy, glowR);
        ledGlow.addColorStop(0, `rgba(56, 189, 248, ${(0.42 * nightAlpha).toFixed(2)})`);
        ledGlow.addColorStop(0.5, `rgba(14, 165, 233, ${(0.22 * nightAlpha).toFixed(2)})`);
        ledGlow.addColorStop(1, 'rgba(2, 132, 199, 0)');
        ctx.fillStyle = ledGlow;
        ctx.beginPath();
        ctx.arc(cx, cy, glowR, 0, Math.PI * 2);
        ctx.fill();
      } catch {}
    }
  }

  // --- DETAILED GRAND CENTRAL FOUNTAIN SPRAY RENDERER (TOP PASS) ---
  private renderParkFountainSpray(bld: Building, nightAlpha: number = 0) {
    const ctx = this.ctx;
    const now = visualDateNow();
    const cx = bld.x + bld.width / 2;
    const cy = bld.y + bld.height / 2;
    const outerR = bld.width / 2;

    // 1. Center Vertical Froth Geyser & Mist Plume
    const plumePulse = Math.sin(now * 0.008) * 1.5 + 4.5;
    
    // Core white water bubbling froth
    ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
    ctx.beginPath();
    ctx.arc(cx, cy, plumePulse, 0, Math.PI * 2);
    ctx.fill();

    // Sparkling mist halo
    ctx.fillStyle = 'rgba(186, 230, 253, 0.55)';
    ctx.beginPath();
    ctx.arc(cx, cy, plumePulse + 3.5, 0, Math.PI * 2);
    ctx.fill();

    // Leaping center spray droplets
    for (let d = 0; d < 6; d++) {
      const dropAng = (now * 0.004 + (d * Math.PI * 2) / 6);
      const dropDist = 2 + ((now * 0.01 + d * 4) % 9);
      const dx = cx + Math.cos(dropAng) * dropDist;
      const dy = cy + Math.sin(dropAng) * dropDist;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(dx, dy, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. 8 Graceful Arched Water Jets (Shooting from outer perimeter inward towards middle chalice)
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4;
      const startR = outerR - 4;
      const endR = 14;

      const sx = cx + Math.cos(ang) * startR;
      const sy = cy + Math.sin(ang) * startR;
      const ex = cx + Math.cos(ang) * endR;
      const ey = cy + Math.sin(ang) * endR;

      // Arched mid-point (raised apex)
      const midDist = (startR + endR) / 2;
      const mx = cx + Math.cos(ang) * midDist;
      const my = cy + Math.sin(ang) * midDist - 7;

      // Smooth parabolic water arc
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(mx, my, ex, ey);
      ctx.stroke();

      // Shimmering inner core arc
      ctx.strokeStyle = 'rgba(186, 230, 253, 0.7)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.quadraticCurveTo(mx, my, ex, ey);
      ctx.stroke();

      // Animated traveling water bead along the arc
      const t = ((now * 0.0028 + i * 0.125) % 1);
      const oneMinusT = 1 - t;
      const bx = oneMinusT * oneMinusT * sx + 2 * oneMinusT * t * mx + t * t * ex;
      const by = oneMinusT * oneMinusT * sy + 2 * oneMinusT * t * my + t * t * ey;

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(bx, by, 1.8, 0, Math.PI * 2);
      ctx.fill();

      // Impact splash & foam bubble at landing point in the pool
      const splashProgress = ((now * 0.012 + i * 2) % 6);
      ctx.strokeStyle = `rgba(255, 255, 255, ${(0.85 * (1 - splashProgress / 6)).toFixed(2)})`;
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.arc(ex, ey, 1.5 + splashProgress, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  private renderBuildingRoofsAndCanopies(
    buildings: Building[],
    nightAlpha: number = 0,
    player?: Player,
    world?: GameWorld,
    minX: number = -Infinity,
    minY: number = -Infinity,
    maxX: number = Infinity,
    maxY: number = Infinity
  ) {
    const ctx = this.ctx;
    const now = visualDateNow();
    const sunState = getCurrentSunShadowState();
    const sorted = sortBuildingsBackToFront(
      buildings,
      this.renderCameraX,
      this.renderCameraY,
      this.renderCameraAngle,
      minX,
      minY,
      maxX,
      maxY
    );

    for (let si = 0; si < sorted.length; si++) {
      const { bld, proj } = sorted[si];

      if (bld.type === 'gas_station_canopy') {
        GasStationRenderer.renderCanopyRoof(ctx, nightAlpha, player, world, proj);
        continue;
      }
      if (bld.type === 'gas_station_island') {
        continue;
      }
      if (bld.type === 'park_monument') {
        if (!NewYearSystem.renderGrandTreeTop(ctx, bld, proj, world?.calendar, nightAlpha, now)) {
          this.renderParkFountainSpray(bld, nightAlpha);
        }
        continue;
      }

      // Skip rendering exterior 3D walls & roof if the player is inside this specific building
      const isPlayerInside = player && (
        (player.isInsideBuilding && player.insideBuildingId === bld.id) ||
        isPointInBuildingFootprint(bld, player.x, player.y, 4)
      );
      if (isPlayerInside) {
        continue;
      }

      const hasPoly = Boolean(bld.polygon && bld.polygon.length >= 3);
      const isGarage =
        !hasPoly && (
          bld.type === 'garage_cooperative' ||
          bld.type === 'garage_box' ||
          bld.type === 'garage_workshop' ||
          bld.type === 'garage_gatehouse' ||
          bld.type === 'garage_substation' ||
          bld.type === 'garage_ramp' ||
          (bld.id && bld.id.startsWith('garage_gsk_'))
        );

      if (isGarage) {
        const isRamp = bld.type === 'garage_ramp' || bld.garageSubtype === 'ramp';
        if (!isRamp) {
          renderBuilding3DWalls(ctx, bld, proj, sunState, nightAlpha);
        }
        ctx.save();
        if (!isRamp) {
          ctx.translate(proj.vx, proj.vy);
          ctx.scale(proj.scale, proj.scale);
          ctx.translate(-proj.vx, -proj.vy);
        }
        GarageCooperativeRenderer.renderGarageRoof(ctx, bld, nightAlpha, player, world, isRamp ? undefined : proj);
        ctx.restore();
        NewYearSystem.renderBuildingGarlands(ctx, bld, proj, world?.calendar, nightAlpha, now);
        continue;
      }

      if (
        !hasPoly && (
          bld.type === 'railway_station' ||
          bld.type === 'railway_warehouse' ||
          bld.type === 'railway_crossing_post'
        )
      ) {
        renderBuilding3DWalls(ctx, bld, proj, sunState, nightAlpha);
        ctx.save();
        ctx.translate(proj.vx, proj.vy);
        ctx.scale(proj.scale, proj.scale);
        ctx.translate(-proj.vx, -proj.vy);
        RailwayRenderer.renderRailwayBuildingRoof(ctx, bld, nightAlpha, proj);
        ctx.restore();
        NewYearSystem.renderBuildingGarlands(ctx, bld, proj, world?.calendar, nightAlpha, now);
        continue;
      }

      const fadeAlpha = this.stepBuildingFade(bld.id);
      const drawGeneric = (c: CanvasRenderingContext2D) => {
        if (hasPoly) {
          renderPolygonBuildingEntrances(c, bld, proj, player, nightAlpha, false);
          renderBuilding3DWalls(c, bld, proj, sunState, nightAlpha);
          renderPolygonBuildingEntrances(c, bld, proj, player, nightAlpha, true);
          renderPolygonBuildingRoof(c, bld, proj, nightAlpha);
          NewYearSystem.renderBuildingGarlands(c, bld, proj, world?.calendar, nightAlpha, now);
          return;
        }
        // 1. Far/hidden-wall protrusions peeking behind the building silhouette
        renderBuilding3DEntranceCanopies(c, bld, proj, player, false);
        renderBuilding3DBalconies(c, bld, proj, false);
        renderBuilding3DFireEscapes(c, bld, proj, false);

        // 2. Upright 3D walls with floor-accurate windows, seams, night lighting, and sun shading
        renderBuilding3DWalls(c, bld, proj, sunState, nightAlpha);

        // 3. Visible-wall protruding attachments (fire escapes, stacked balconies, 1st-floor entrance canopies)
        renderBuilding3DFireEscapes(c, bld, proj, true);
        renderBuilding3DBalconies(c, bld, proj, true);
        renderBuilding3DEntranceCanopies(c, bld, proj, player, true);

        // 4. Perspective-projected roof (retains full rooftop weather, puddles, snow, signage, HVAC)
        c.save();
        c.translate(proj.vx, proj.vy);
        c.scale(proj.scale, proj.scale);
        c.translate(-proj.vx, -proj.vy);
        if (bld.type === 'suburban') {
          RoofRenderer.renderSuburbanGableRoof(c, bld, nightAlpha, now, world, proj);
        } else if (bld.type === 'industrial') {
          RoofRenderer.renderIndustrialRoof(c, bld, nightAlpha, now, world, proj);
        } else {
          RoofRenderer.renderFlatBuildingRoof(c, bld, nightAlpha, now, world, proj);
        }
        c.restore();
        NewYearSystem.renderBuildingGarlands(c, bld, proj, world?.calendar, nightAlpha, now);
      };
      if (fadeAlpha >= 0.99) {
        drawGeneric(ctx);
      } else {
        this.drawBuildingFaded(ctx, fadeAlpha, bld, proj, drawGeneric);
      }
    }
  }

  private stepBuildingFade(id: string): number {
    const target = this.buildingsToReveal.has(id) ? 0.5 : 1;
    const cur = this.buildingFadeAlpha.get(id) ?? 1;
    if (cur === target) return cur;
    const next = cur + Math.sign(target - cur) * Math.min(Math.abs(target - cur), 0.09);
    if (next >= 0.999) this.buildingFadeAlpha.delete(id);
    else this.buildingFadeAlpha.set(id, next);
    return next;
  }

  /**
   * Renders a building into a scratch layer and blends it back. Only the part leaning OUT over the ground
   * becomes see-through; everything above the footprint stays opaque so the interior floors never show.
   * Work is limited to the building's screen bounding box instead of the whole canvas.
   */
  private drawBuildingFaded(
    ctx: CanvasRenderingContext2D,
    alpha: number,
    bld: Building,
    proj: Building3DProjection,
    draw: (c: CanvasRenderingContext2D) => void
  ) {
    const main = ctx.canvas;
    if (typeof document === 'undefined') { draw(ctx); return; }
    let layer = this.buildingFadeLayer;
    if (!layer) layer = this.buildingFadeLayer = document.createElement('canvas');
    if (layer.width !== main.width || layer.height !== main.height) {
      layer.width = main.width;
      layer.height = main.height;
    }
    const lc = layer.getContext('2d');
    if (!lc) { draw(ctx); return; }

    const m = ctx.getTransform();
    const pad = 12;
    const xs = [proj.hx0 - pad, proj.hx1 + pad];
    const ys = [proj.hy0 - pad, proj.hy1 + pad];
    let bx0 = Infinity, by0 = Infinity, bx1 = -Infinity, by1 = -Infinity;
    for (const wx of xs) {
      for (const wy of ys) {
        const px = m.a * wx + m.c * wy + m.e;
        const py = m.b * wx + m.d * wy + m.f;
        if (px < bx0) bx0 = px;
        if (px > bx1) bx1 = px;
        if (py < by0) by0 = py;
        if (py > by1) by1 = py;
      }
    }
    bx0 = Math.max(0, Math.floor(bx0));
    by0 = Math.max(0, Math.floor(by0));
    bx1 = Math.min(main.width, Math.ceil(bx1));
    by1 = Math.min(main.height, Math.ceil(by1));
    const bw = bx1 - bx0;
    const bh = by1 - by0;
    if (bw <= 0 || bh <= 0) return;

    lc.setTransform(1, 0, 0, 1, 0, 0);
    lc.clearRect(bx0, by0, bw, bh);
    lc.save();
    lc.beginPath();
    lc.rect(bx0, by0, bw, bh);
    lc.clip();
    lc.setTransform(m);
    draw(lc);
    lc.restore();

    // Real footprint: exact polygon for OSM/rotated/concave buildings, bounding rect otherwise.
    const poly = bld.polygon && bld.polygon.length >= 3 ? bld.polygon : null;
    const addFootprintPath = () => {
      if (poly) {
        ctx.moveTo(poly[0].x, poly[0].y);
        for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
        ctx.closePath();
      } else {
        ctx.rect(bld.x, bld.y, bld.width, bld.height);
      }
    };

    // Opaque part: the building's own footprint (roof over the interior).
    ctx.save();
    ctx.beginPath();
    addFootprintPath();
    ctx.clip();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(layer, bx0, by0, bw, bh, bx0, by0, bw, bh);
    ctx.restore();

    // See-through part: walls and roof overhanging the ground outside the footprint.
    ctx.save();
    ctx.beginPath();
    ctx.rect(proj.hx0 - pad, proj.hy0 - pad, proj.hx1 - proj.hx0 + pad * 2, proj.hy1 - proj.hy0 + pad * 2);
    addFootprintPath();
    ctx.clip('evenodd');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = alpha;
    ctx.drawImage(layer, bx0, by0, bw, bh, bx0, by0, bw, bh);
    ctx.restore();
  }

  // --- UNIFIED STREET LITTER, BOTANICAL LEAVES & FLYING DEBRIS ---
  private renderLitter(
    litter: GameWorld['litter'],
    _minX: number,
    _minY: number,
    _maxX: number,
    _maxY: number,
    nightAlpha: number = 0
  ) {
    if (!litter || litter.length === 0) return;
    LitterSystem.renderLitterBatch(this.ctx, litter, nightAlpha);
  }

  // --- DROPPED / COLLECTIBLE GROUND ITEMS (3D Relief, Contact AO, Wet Meniscus & Specular Glint) ---
  private renderGroundItems(
    groundItems: GroundItem[] | undefined,
    player: Player,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ) {
    if (!groundItems || groundItems.length === 0) return;
    const ctx = this.ctx;
    const sunState = getCurrentSunShadowState();
    const sunLx = sunState.sunDirX ?? 0.42;
    const sunLy = sunState.sunDirY ?? 0.91;

    for (const gi of groundItems) {
      if (gi.x < minX - 30 || gi.x > maxX + 30 || gi.y < minY - 30 || gi.y > maxY + 30) continue;
      if (!gi.item) continue;

      const zLift = gi.z ?? 0;
      const wet = Math.max((gi.wetness ?? 0), (gi.item.wetness ?? 0) * 0.01);
      const mud = gi.mudCoat ?? 0;
      const rot = gi.angle ?? (((gi.x * 13 + gi.y * 31) % 628) * 0.01);

      ctx.save();
      ctx.translate(gi.x, gi.y - zLift * 0.85);

      // 1. Soft 3D Ground Contact Ambient Occlusion & Wet Puddle Meniscus Ring
      if (zLift < 2.0) {
        ctx.fillStyle = wet > 0.18
          ? `rgba(8, 16, 28, ${0.34 + wet * 0.24})`
          : 'rgba(10, 15, 25, 0.28)';
        ctx.beginPath();
        safeEllipse(ctx, -sunLx * 0.4, -sunLy * 0.4, 4.6, 3.5, rot, 0, Math.PI * 2);
        ctx.fill();

        if (wet > 0.22) {
          ctx.strokeStyle = `rgba(186, 226, 253, ${wet * 0.34})`;
          ctx.lineWidth = 0.55;
          ctx.beginPath();
          safeEllipse(ctx, sunLx * 0.3, sunLy * 0.3, 5.0, 3.8, rot, 0, Math.PI * 2);
          ctx.stroke();
        }
      } else {
        // Airborne ground shadow when kicked/thrown
        const shScale = Math.max(0.45, 1.0 - zLift * 0.02);
        ctx.fillStyle = `rgba(10, 15, 25, ${0.26 * shScale})`;
        ctx.beginPath();
        safeEllipse(ctx, -sunLx * zLift * 0.2, zLift * 0.85 - sunLy * zLift * 0.2, 4.2 * shScale, 3.2 * shScale, rot, 0, Math.PI * 2);
        ctx.fill();
      }

      const scaleZ = 1.0 + Math.min(0.22, zLift * 0.008);
      ctx.scale(scaleZ, scaleZ);
      ctx.rotate(rot);

      // 2. Item 2D Procedural Model (proportional to 0.74x adult human scale)
      if (gi.item.itemId) {
        drawItemModel2D(ctx, gi.item.itemId, 0, 0, 8.0, gi.item);
      }

      // 3. Mud splash coat or wet dielectric solar glint on metallic/glass/packaged items
      if (mud > 0.1) {
        ctx.fillStyle = `rgba(58, 38, 22, ${mud * 0.42})`;
        ctx.beginPath();
        safeEllipse(ctx, 0.6, 0.4, 1.8, 1.2, 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      if (wet > 0.15 || gi.item.category === 'valuable' || gi.item.category === 'electronics' || gi.item.category === 'tool' || gi.item.category === 'drink') {
        const cosR = Math.cos(rot);
        const sinR = Math.sin(rot);
        const lx = sunLx * cosR + sunLy * sinR;
        const ly = -sunLx * sinR + sunLy * cosR;
        ctx.fillStyle = `rgba(255, 255, 255, ${0.28 + wet * 0.32})`;
        ctx.beginPath();
        safeEllipse(ctx, lx * 1.0, ly * 1.0, 0.8, 0.45, -rot * 0.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  // --- TREES & STREET PROPS ---
  private renderGroundProps(
    props: StreetProp[],
    minX: number, minY: number, maxX: number, maxY: number
  ) {
    const ctx = this.ctx;

    // Pass 1: Stationary ground foundations (concrete pads, bolted flanges, underground hydrant pipes & geysers)
    // Always rendered at (originX, originY, originAngle) so foundations never slide when a bin or bench moves!
    for (const prop of props) {
      if (
        prop.type !== 'bench' &&
        prop.type !== 'dumpster' &&
        prop.type !== 'trash_can' &&
        prop.type !== 'mailbox' &&
        prop.type !== 'hydrant'
      ) {
        continue;
      }
      const ox = prop.originX ?? prop.x;
      const oy = prop.originY ?? prop.y;
      if (ox < minX - 120 || ox > maxX + 120 || oy < minY - 120 || oy > maxY + 120) continue;

      ctx.save();
      ctx.translate(ox, oy);
      const oAngle = prop.originAngle ?? prop.angle ?? 0;
      if (oAngle) ctx.rotate(oAngle);
      renderStreetPropFoundation(ctx, prop);
      ctx.restore();
    }

    // Pass 2: Street Prop Bodies (High-Detail Vector Rendering & Progressive Structural Deformation)
    for (const prop of props) {
      if ((isStreetLampProp(prop) || prop.type === 'cctv_pole') && !prop.isBroken) continue;
      if (prop.type === 'traffic_light' || prop.type === 'railway_signal') continue;

      if (prop.x < minX - 120 || prop.x > maxX + 120 || prop.y < minY - 120 || prop.y > maxY + 120) continue;

      ctx.save();
      ctx.translate(prop.x, prop.y);

      if (!isStreetLampProp(prop) && prop.type !== 'cctv_pole') {
        const bodyAngle = prop.angle ?? 0;
        if (bodyAngle) {
          ctx.rotate(bodyAngle);
        }
      }

      renderStreetProp(ctx, prop);

      ctx.restore();
    }
  }

  private fillBotanicalCluster(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    rotAngle: number,
    seed: number,
    serration: number = 0.14,
    pointsCount: number = 14
  ) {
    const cosR = Math.cos(rotAngle);
    const sinR = Math.sin(rotAngle);
    ctx.beginPath();
    for (let i = 0; i < pointsCount; i++) {
      const a = (i / pointsCount) * Math.PI * 2;
      const wave1 = Math.sin(a * 5 + (seed & 31) * 0.45);
      const wave2 = Math.cos(a * 3 - ((seed >> 4) & 31) * 0.35);
      const tipAlt = (i & 1) === 0 ? 1 + serration * 0.52 : 1 - serration * 0.42;
      const mod = tipAlt + (wave1 * 0.58 + wave2 * 0.42) * serration;
      const lx = Math.cos(a) * rx * mod;
      const ly = Math.sin(a) * ry * mod;
      const px = cx + lx * cosR - ly * sinR;
      const py = cy + lx * sinR + ly * cosR;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  private drawTaperedLimb(
    ctx: CanvasRenderingContext2D,
    x0: number,
    y0: number,
    r0: number,
    cx: number,
    cy: number,
    x1: number,
    y1: number,
    r1: number
  ) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const rMid = (r0 + r1) * 0.52;

    ctx.beginPath();
    ctx.moveTo(x0 + nx * r0, y0 + ny * r0);
    ctx.quadraticCurveTo(cx + nx * rMid, cy + ny * rMid, x1 + nx * r1, y1 + ny * r1);
    ctx.arc(x1, y1, r1, Math.atan2(ny, nx), Math.atan2(-ny, -nx), false);
    ctx.quadraticCurveTo(cx - nx * rMid, cy - ny * rMid, x0 - nx * r0, y0 - ny * r0);
    ctx.closePath();
    ctx.fill();
  }

  private traceBotanicalCluster(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    rotAngle: number,
    seed: number,
    serrationAmp: number = 0.15,
    pointsCount: number = 14
  ) {
    const cosR = Math.cos(rotAngle);
    const sinR = Math.sin(rotAngle);
    for (let i = 0; i < pointsCount; i++) {
      const a = (i / pointsCount) * Math.PI * 2;
      const wave1 = Math.sin(a * 5 + (seed & 31) * 0.45);
      const wave2 = Math.cos(a * 3 - ((seed >> 4) & 31) * 0.35);
      const jag = (i & 1) === 0 ? 1 + serrationAmp * 0.55 : 1 - serrationAmp * 0.45;
      const mod = jag + (wave1 * 0.6 + wave2 * 0.4) * serrationAmp;
      const lx = Math.cos(a) * rx * mod;
      const ly = Math.sin(a) * ry * mod;
      const px = cx + lx * cosR - ly * sinR;
      const py = cy + lx * sinR + ly * cosR;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  private traceTaperedLimb(
    ctx: CanvasRenderingContext2D,
    x0: number,
    y0: number,
    r0: number,
    cx: number,
    cy: number,
    x1: number,
    y1: number,
    r1: number
  ) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const rMid = (r0 + r1) * 0.52;

    ctx.moveTo(x0 + nx * r0, y0 + ny * r0);
    ctx.quadraticCurveTo(cx + nx * rMid, cy + ny * rMid, x1 + nx * r1, y1 + ny * r1);
    ctx.arc(x1, y1, r1, Math.atan2(ny, nx), Math.atan2(-ny, -nx), false);
    ctx.quadraticCurveTo(cx - nx * rMid, cy - ny * rMid, x0 - nx * r0, y0 - ny * r0);
    ctx.closePath();
  }

  private treeSpriteCache = new Map<string, { canvas: HTMLCanvasElement; maskCanvas: HTMLCanvasElement | null; half: number; scale: number }>();

  /**
   * Cache key of a tree sprite. The colour pass and the GPU material pass must both use it: a key that differs
   * makes the material pass miss the silhouette mask and stamp a plain disc around every tree.
   */
  private getTreeSpriteKey(
    tree: Tree,
    species: ReturnType<typeof classifyTreeSpecies>,
    seed: number,
    season: Season | undefined,
    snowTier: number,
    sunState: ReturnType<typeof getCurrentSunShadowState>
  ): { key: string; qRad: number; qSeed: number } {
    const qSeed = seed & 7;
    const qRad = Math.max(8, Math.round(Math.max(8, tree.radius || 16) / 4) * 4);
    const sunKeyX = Math.round(-sunState.shadowDirX * 2);
    const sunKeyY = Math.round(-sunState.shadowDirY * 2);
    return {
      key: `${species}_${qRad}_${tree.color || ''}_${qSeed}_${season || 'summer'}_sn${snowTier}_${sunKeyX}_${sunKeyY}`,
      qRad,
      qSeed,
    };
  }

  /** Places a cached tree canvas (crown or its mask) in the world: swayed, tilted or lying on the ground. */
  private drawTreeSprite(
    ctx: CanvasRenderingContext2D,
    sprite: HTMLCanvasElement,
    half: number,
    tree: Tree,
    sway: { swayX: number; swayY: number }
  ) {
    const r = Math.max(8, tree.radius || 16);
    const dim = half * 2;
    if (tree.isBroken) {
      const fallAng = tree.breakAngle ?? tree.tiltAngle ?? 0;
      const fallDist = r * 1.15;
      ctx.save();
      ctx.translate(tree.x + Math.cos(fallAng) * fallDist, tree.y + Math.sin(fallAng) * fallDist);
      ctx.rotate(fallAng);
      ctx.scale(1.06, 0.84);
      ctx.drawImage(sprite, -half, -half, dim, dim);
      ctx.restore();
      return;
    }
    const tiltAmt = Math.max(0, Math.min(1, tree.tiltAmount || 0));
    const tiltAng = tree.tiltAngle ?? 0;
    const shift = tiltAmt > 0.02 ? r * 0.42 * tiltAmt : 0;
    ctx.drawImage(
      sprite,
      tree.x - half + sway.swayX + Math.cos(tiltAng) * shift,
      tree.y - half + sway.swayY + Math.sin(tiltAng) * shift,
      dim,
      dim
    );
  }

  private renderTreesAndTallProps(
    trees: GameWorld['trees'],
    props: StreetProp[],
    minX: number, minY: number, maxX: number, maxY: number,
    nightAlpha: number = 0,
    season?: Season,
    world?: GameWorld
  ) {
    const ctx = this.ctx;
    const sunState = getCurrentSunShadowState();
    const sunX = -sunState.shadowDirX;
    const sunY = -sunState.shadowDirY;
    const canUseOffscreenCache = typeof document !== 'undefined' && typeof document.createElement === 'function';
    const snowCover = world
      ? (world.snowCover ?? (season === 'winter' ? 0.85 : 0))
      : (season === 'winter' ? 0.85 : 0);
    const snowTier = Math.round(Math.max(0, Math.min(1, snowCover)) * 4);
    const maxTreeSprites = isMobileOrLowEndDevice() ? 384 : 512;
    const needMask = performanceConfig.enableGpuPostFx;
    const targetTreeScale = this.getTargetSpriteScale(this.currentEffectiveZoom);
    const buildTreeMask = (srcCanvas: HTMLCanvasElement, reuseMask: HTMLCanvasElement | null): HTMLCanvasElement | null => {
      const pxDim = srcCanvas.width;
      const maskCanvas = reuseMask || this.treeCanvasPool.pop() || document.createElement('canvas');
      if (maskCanvas.width !== pxDim || maskCanvas.height !== pxDim) {
        maskCanvas.width = pxDim;
        maskCanvas.height = pxDim;
      }
      const maskCtx = maskCanvas.getContext('2d');
      if (!maskCtx) return null;
      maskCtx.setTransform(1, 0, 0, 1, 0, 0);
      maskCtx.globalCompositeOperation = 'source-over';
      maskCtx.clearRect(0, 0, pxDim, pxDim);
      maskCtx.drawImage(srcCanvas, 0, 0);
      maskCtx.globalCompositeOperation = 'source-in';
      maskCtx.fillStyle = '#000000';
      maskCtx.fillRect(0, 0, pxDim, pxDim);
      return maskCanvas;
    };

    // Trees
    const nowSec = visualPerfNow() * 0.001;
    this.lastTreeWindNowSec = nowSec;
    for (const tree of trees) {
      const r = Math.max(8, tree.radius || 16);
      const cullPad = tree.isBroken ? r * 2.5 : r * 1.45;
      if (tree.x + cullPad < minX || tree.x - cullPad > maxX ||
          tree.y + cullPad < minY || tree.y - cullPad > maxY) continue;

      const species = classifyTreeSpecies(tree);
      const seed = Math.abs(Math.floor(tree.x * 12.9898 + tree.y * 78.233));
      const tiltAmt = tree.isBroken ? 0 : Math.max(0, Math.min(1, tree.tiltAmount || 0));
      const tiltAng = tree.tiltAngle ?? 0;
      const sway = world && !tree.isBroken
        ? ForestSystem.getTreeWindSway(tree, world, nowSec)
        : { swayX: 0, swayY: 0 };

      const crownShiftX = tiltAmt > 0.02 ? Math.cos(tiltAng) * r * 0.42 * tiltAmt : 0;
      const crownShiftY = tiltAmt > 0.02 ? Math.sin(tiltAng) * r * 0.42 * tiltAmt : 0;

      // Stationary root collar shadow / tilted trunk base / splintered stump
      if (tree.isBroken) {
        const stumpR = Math.max(2.5, r * 0.18);
        const fallAng = tree.breakAngle ?? tiltAng;
        const fc = Math.cos(fallAng);
        const fs = Math.sin(fallAng);
        ctx.fillStyle = '#3f2a18';
        ctx.beginPath();
        ctx.arc(tree.x, tree.y, stumpR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#eab308';
        ctx.beginPath();
        ctx.arc(tree.x + fc * 0.35, tree.y + fs * 0.35, stumpR * 0.68, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.moveTo(tree.x - fs * stumpR * 0.4, tree.y + fc * stumpR * 0.4);
        ctx.lineTo(tree.x + fc * stumpR * 1.15, tree.y + fs * stumpR * 1.15);
        ctx.lineTo(tree.x + fs * stumpR * 0.4, tree.y - fc * stumpR * 0.4);
        ctx.closePath();
        ctx.fill();
      } else if (tiltAmt > 0.02 || Math.abs(sway.swayX) > 0.3 || Math.abs(sway.swayY) > 0.3) {
        ctx.fillStyle = 'rgba(20, 15, 10, 0.34)';
        ctx.beginPath();
        ctx.arc(tree.x, tree.y, Math.max(2.2, r * 0.17), 0, Math.PI * 2);
        ctx.fill();
        if (tiltAmt > 0.02) {
          ctx.strokeStyle = species === 'birch' ? '#d6d3d1' : '#5c3a21';
          ctx.lineWidth = Math.max(2.4, r * 0.24);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(tree.x, tree.y);
          ctx.lineTo(tree.x + crownShiftX * 0.65, tree.y + crownShiftY * 0.65);
          ctx.stroke();
        }
      }

      if (canUseOffscreenCache) {
        const { key: cacheKey, qRad, qSeed } = this.getTreeSpriteKey(tree, species, seed, season, snowTier, sunState);
        let cached = this.treeSpriteCache.get(cacheKey);
        if (!cached) {
          if (this.treeSpriteCache.size >= maxTreeSprites) {
            const oldestKey = this.treeSpriteCache.keys().next().value;
            if (oldestKey !== undefined) {
              const evicted = this.treeSpriteCache.get(oldestKey);
              this.treeSpriteCache.delete(oldestKey);
              if (evicted) {
                if (this.treeCanvasPool.length < 32) {
                  this.treeCanvasPool.push(evicted.canvas);
                } else {
                  evicted.canvas.width = 0;
                  evicted.canvas.height = 0;
                }
                if (evicted.maskCanvas) {
                  if (this.treeCanvasPool.length < 32) {
                    this.treeCanvasPool.push(evicted.maskCanvas);
                  } else {
                    evicted.maskCanvas.width = 0;
                    evicted.maskCanvas.height = 0;
                  }
                }
              }
            }
          }
          const half = Math.ceil(qRad * 1.32 + 6);
          const dim = half * 2;
          const pxDim = Math.max(2, Math.round(dim * targetTreeScale));
          const actualScale = pxDim / dim;
          const offCanvas = this.treeCanvasPool.pop() || document.createElement('canvas');
          if (offCanvas.width !== pxDim || offCanvas.height !== pxDim) {
            offCanvas.width = pxDim;
            offCanvas.height = pxDim;
          }
          const offCtx = offCanvas.getContext('2d');
          if (offCtx) {
            // A pooled canvas may be a former mask still set to 'source-in', which would erase the crown
            offCtx.setTransform(actualScale, 0, 0, actualScale, 0, 0);
            offCtx.imageSmoothingEnabled = performanceConfig.imageSmoothing;
            if ('imageSmoothingQuality' in offCtx) {
              offCtx.imageSmoothingQuality = 'high';
            }
            offCtx.globalCompositeOperation = 'source-over';
            offCtx.clearRect(0, 0, dim, dim);
            this.renderSingleTreeGeometry(offCtx, tree, half, half, qRad, species, qSeed * 199 + 17, sunState, sunX, sunY, season, snowCover);
            // GPU-only silhouette mask (no getImageData readback stall!), built lazily only when PostFX is active
            const maskCanvas = needMask ? buildTreeMask(offCanvas, null) : null;
            cached = { canvas: offCanvas, maskCanvas, half, scale: targetTreeScale };
            this.treeSpriteCache.set(cacheKey, cached);
          }
        } else {
          // Promote to MRU
          this.treeSpriteCache.delete(cacheKey);
          this.treeSpriteCache.set(cacheKey, cached);
          if (cached.scale !== targetTreeScale && this.treeSpritesUpgradedThisFrame < 10) {
            const dim = cached.half * 2;
            const pxDim = Math.max(2, Math.round(dim * targetTreeScale));
            const actualScale = pxDim / dim;
            if (cached.canvas.width !== pxDim || cached.canvas.height !== pxDim) {
              cached.canvas.width = pxDim;
              cached.canvas.height = pxDim;
            }
            const offCtx = cached.canvas.getContext('2d');
            if (offCtx) {
              offCtx.setTransform(actualScale, 0, 0, actualScale, 0, 0);
              offCtx.imageSmoothingEnabled = performanceConfig.imageSmoothing;
              if ('imageSmoothingQuality' in offCtx) {
                offCtx.imageSmoothingQuality = 'high';
              }
              offCtx.globalCompositeOperation = 'source-over';
              offCtx.clearRect(0, 0, dim, dim);
              this.renderSingleTreeGeometry(offCtx, tree, cached.half, cached.half, qRad, species, qSeed * 199 + 17, sunState, sunX, sunY, season, snowCover);
              cached.scale = targetTreeScale;
              if (needMask) {
                cached.maskCanvas = buildTreeMask(cached.canvas, cached.maskCanvas);
              } else if (cached.maskCanvas) {
                if (this.treeCanvasPool.length < 32) {
                  this.treeCanvasPool.push(cached.maskCanvas);
                } else {
                  cached.maskCanvas.width = 0;
                  cached.maskCanvas.height = 0;
                }
                cached.maskCanvas = null;
              }
              this.treeSpritesUpgradedThisFrame++;
            }
          } else if (needMask && (!cached.maskCanvas || cached.maskCanvas.width !== cached.canvas.width)) {
            cached.maskCanvas = buildTreeMask(cached.canvas, cached.maskCanvas);
          }
        }
        if (cached) {
          const prevAlpha = ctx.globalAlpha;
          if (tree.isBroken) ctx.globalAlpha = prevAlpha * 0.92;
          this.drawTreeSprite(ctx, cached.canvas, cached.half, tree, sway);
          ctx.globalAlpha = prevAlpha;
          continue;
        }
      }

      if (tree.isBroken) {
        const fallAng = tree.breakAngle ?? tiltAng;
        const fallDist = r * 1.15;
        this.renderSingleTreeGeometry(ctx, tree, tree.x + Math.cos(fallAng) * fallDist, tree.y + Math.sin(fallAng) * fallDist, r * 0.92, species, seed, sunState, sunX, sunY, season, snowCover);
      } else {
        this.renderSingleTreeGeometry(ctx, tree, tree.x + sway.swayX + crownShiftX, tree.y + sway.swayY + crownShiftY, r, species, seed, sunState, sunX, sunY, season, snowCover);
      }
    }

    this.renderTallLampProps(props, minX, minY, maxX, maxY, nightAlpha, season, world, 'rest');
  }

  private collectBuildingOcclusionHulls(buildings: Building[], player: Player): Building3DHull[] {
    const hulls: Building3DHull[] = [];
    for (let i = 0; i < buildings.length; i++) {
      const bld = buildings[i];
      if (
        bld.type === 'gas_station_canopy' ||
        bld.type === 'gas_station_island' ||
        bld.type === 'park_monument' ||
        bld.type === 'railway_platform' ||
        bld.type === 'garage_ramp'
      ) continue;
      const insideThis =
        (player.isInsideBuilding && player.insideBuildingId === bld.id) ||
        isPointInBuildingFootprint(bld, player.x, player.y, 4);
      if (insideThis) continue;
      const proj = computeBuilding3DProjection(bld, this.renderCameraX, this.renderCameraY, this.renderCameraAngle);
      if (proj.k <= 0.0001) continue;
      hulls.push(computeBuilding3DHull(bld, proj));
    }
    return hulls;
  }

  /**
   * Finds buildings whose leaning wall/roof covers the player on foot, the vehicle they drive or the one they
   * just left (with its trailer). Those buildings fade to see-through instead of hiding the subject.
   */
  private collectBuildingsToReveal(vehicles: Vehicle[], player: Player, hulls: Building3DHull[]) {
    const reveal = this.buildingsToReveal;
    reveal.clear();
    if (player.isInVehicle && player.currentVehicleId) this.lastDrivenVehicleId = player.currentVehicleId;
    if (hulls.length === 0) return;

    const test = (px: number[]) => {
      // Subject whose centre stands inside a footprint is indoors: handled by the building itself.
      for (let i = 0; i < hulls.length; i++) {
        if (isPointInBuildingFootprint(hulls[i].bld, px[0], px[1], 0)) return;
      }
      for (let i = 0; i < hulls.length; i++) {
        for (let j = 0; j < px.length; j += 2) {
          if (isPointInBuilding3DHull(hulls[i], px[j], px[j + 1])) { reveal.add(hulls[i].bld.id); break; }
        }
      }
    };

    if (!player.isInVehicle && !player.insideCarId && !player.insideBusId) {
      const r = 12;
      test([player.x, player.y, player.x + r, player.y, player.x - r, player.y, player.x, player.y + r, player.x, player.y - r]);
    }

    const ownId = this.lastDrivenVehicleId;
    if (!ownId) return;
    const own = vehicles.find((v) => v.id === ownId);
    if (!own) return;
    for (let i = 0; i < vehicles.length; i++) {
      const v = vehicles[i];
      if (v !== own && v.id !== own.trailerId && v.id !== own.towedById) continue;
      const cos = Math.cos(v.angle);
      const sin = Math.sin(v.angle);
      const hl = v.length / 2;
      const hw = v.width / 2;
      const pts = [v.x, v.y];
      for (let c = 0; c < 4; c++) {
        const lx = (c & 1) ? hl : -hl;
        const ly = (c & 2) ? hw : -hw;
        pts.push(v.x + cos * lx - sin * ly, v.y + sin * lx + cos * ly);
      }
      test(pts);
    }
  }

  private collectLampsUnderBuildings(props: StreetProp[], hulls: Building3DHull[]) {
    const set = this.lampsUnderBuildings;
    set.clear();
    let tall: Building3DHull[] | null = null;
    for (let i = 0; i < hulls.length; i++) {
      if (hulls[i].proj.heightPx > STREET_LAMP_HEIGHT_PX) (tall ??= []).push(hulls[i]);
    }
    if (!tall) return;
    for (let i = 0; i < props.length; i++) {
      const prop = props[i];
      if (!isTallLampOrCameraProp(prop) || prop.isBroken) continue;
      const reach = prop.armLength ?? 14;
      const ang = getPropEffectiveAngle(prop);
      const hx = prop.x + Math.cos(ang) * reach;
      const hy = prop.y + Math.sin(ang) * reach;
      for (let hi = 0; hi < tall.length; hi++) {
        const h = tall[hi];
        if (isPointInBuildingFootprint(h.bld, prop.x, prop.y, 0)) continue;
        if (isPointInBuilding3DHull(h, prop.x, prop.y, 2) || isPointInBuilding3DHull(h, hx, hy, 2)) {
          set.add(prop);
          break;
        }
      }
    }
  }

  private renderOverheadPowerLines(
    world: GameWorld,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    nightAlpha: number
  ) {
    const lines = world.powerLines;
    if (!lines || lines.length === 0) return;
    const ctx = this.ctx;
    const sunState = getCurrentSunShadowState();
    const pad = 160;
    const vMinX = minX - pad;
    const vMaxX = maxX + pad;
    const vMinY = minY - pad;
    const vMaxY = maxY + pad;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const shadowAlpha = sunState.isNight ? 0.12 : 0.22;

    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      const pts = line.points;
      if (!pts || pts.length < 2) continue;

      let bMinX = Infinity, bMaxX = -Infinity, bMinY = Infinity, bMaxY = -Infinity;
      for (let pi = 0; pi < pts.length; pi++) {
        const p = pts[pi];
        if (p.x < bMinX) bMinX = p.x;
        if (p.x > bMaxX) bMaxX = p.x;
        if (p.y < bMinY) bMinY = p.y;
        if (p.y > bMaxY) bMaxY = p.y;
      }
      if (bMaxX < vMinX || bMinX > vMaxX || bMaxY < vMinY || bMinY > vMaxY) continue;

      const isTransmission = line.kind === 'transmission';
      const isUltraHv = isTransmission && (line.voltageKv ?? 110) >= 220;
      const offsets = isTransmission ? [-14, 0, 14] : line.cables === 1 ? [0] : [-8, 0, 8];
      const shieldOffsets = isUltraHv ? [-9, 9] : null;
      const wireHeight = isTransmission ? 113 : 82;
      const shieldHeight = 128;
      const shDx = sunState.castX * wireHeight;
      const shDy = sunState.castY * wireHeight;
      const shieldShDx = sunState.castX * shieldHeight;
      const shieldShDy = sunState.castY * shieldHeight;

      // Pass 1: ground shadows cast by overhead conductors
      ctx.strokeStyle = `rgba(15, 23, 42, ${shadowAlpha})`;
      ctx.lineWidth = isUltraHv ? 1.3 : isTransmission ? 1.1 : 0.85;
      ctx.beginPath();
      for (let pi = 1; pi < pts.length; pi++) {
        const a = pts[pi - 1];
        const b = pts[pi];
        const maxShX = Math.max(Math.abs(shDx), Math.abs(shieldShDx));
        const maxShY = Math.max(Math.abs(shDy), Math.abs(shieldShDy));
        if (
          Math.max(a.x, b.x) + maxShX < vMinX ||
          Math.min(a.x, b.x) - maxShX > vMaxX ||
          Math.max(a.y, b.y) + maxShY < vMinY ||
          Math.min(a.y, b.y) - maxShY > vMaxY
        ) {
          continue;
        }
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        if (len < 2) continue;
        const nx = -dy / len;
        const ny = dx / len;
        const sag = isTransmission ? Math.min(18, len * 0.032) : Math.min(9, len * 0.025);

        for (let oi = 0; oi < offsets.length; oi++) {
          const off = offsets[oi];
          const ax = a.x + nx * off + shDx;
          const ay = a.y + ny * off + shDy;
          const bx = b.x + nx * off + shDx;
          const by = b.y + ny * off + shDy;
          const mx = (ax + bx) * 0.5;
          const my = (ay + by) * 0.5 + sag;
          ctx.moveTo(ax, ay);
          ctx.quadraticCurveTo(mx, my, bx, by);
        }
        if (shieldOffsets) {
          const shieldSag = Math.min(13, len * 0.022);
          for (let oi = 0; oi < shieldOffsets.length; oi++) {
            const off = shieldOffsets[oi];
            const ax = a.x + nx * off + shieldShDx;
            const ay = a.y + ny * off + shieldShDy;
            const bx = b.x + nx * off + shieldShDx;
            const by = b.y + ny * off + shieldShDy;
            ctx.moveTo(ax, ay);
            ctx.quadraticCurveTo((ax + bx) * 0.5, (ay + by) * 0.5 + shieldSag, bx, by);
          }
        }
      }
      ctx.stroke();

      // Pass 2: elevated sagged multi-conductor wires
      ctx.strokeStyle = isTransmission
        ? `rgba(30, 41, 59, ${nightAlpha > 0.4 ? 0.72 : 0.60})`
        : `rgba(15, 23, 42, ${nightAlpha > 0.4 ? 0.62 : 0.52})`;
      ctx.lineWidth = isUltraHv ? 1.5 : isTransmission ? 1.25 : 0.9;
      ctx.beginPath();
      for (let pi = 1; pi < pts.length; pi++) {
        const a = pts[pi - 1];
        const b = pts[pi];
        if (
          Math.max(a.x, b.x) < vMinX ||
          Math.min(a.x, b.x) > vMaxX ||
          Math.max(a.y, b.y) < vMinY ||
          Math.min(a.y, b.y) > vMaxY
        ) {
          continue;
        }
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        if (len < 2) continue;
        const nx = -dy / len;
        const ny = dx / len;
        const sag = isTransmission ? Math.min(18, len * 0.032) : Math.min(9, len * 0.025);

        for (let oi = 0; oi < offsets.length; oi++) {
          const off = offsets[oi];
          const ax = a.x + nx * off;
          const ay = a.y + ny * off;
          const bx = b.x + nx * off;
          const by = b.y + ny * off;
          const mx = (ax + bx) * 0.5;
          const my = (ay + by) * 0.5 + sag;
          ctx.moveTo(ax, ay);
          ctx.quadraticCurveTo(mx, my, bx, by);
        }
      }
      ctx.stroke();

      // Pass 2b: thinner upper lightning shield wires (грозозащитные тросы) on >= 220 kV lines
      if (shieldOffsets) {
        ctx.strokeStyle = `rgba(71, 85, 105, ${nightAlpha > 0.4 ? 0.62 : 0.5})`;
        ctx.lineWidth = 0.85;
        ctx.beginPath();
        for (let pi = 1; pi < pts.length; pi++) {
          const a = pts[pi - 1];
          const b = pts[pi];
          if (
            Math.max(a.x, b.x) < vMinX ||
            Math.min(a.x, b.x) > vMaxX ||
            Math.max(a.y, b.y) < vMinY ||
            Math.min(a.y, b.y) > vMaxY
          ) {
            continue;
          }
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len = Math.hypot(dx, dy);
          if (len < 2) continue;
          const nx = -dy / len;
          const ny = dx / len;
          const shieldSag = Math.min(13, len * 0.022);
          for (let oi = 0; oi < shieldOffsets.length; oi++) {
            const off = shieldOffsets[oi];
            const ax = a.x + nx * off;
            const ay = a.y + ny * off;
            const bx = b.x + nx * off;
            const by = b.y + ny * off;
            ctx.moveTo(ax, ay);
            ctx.quadraticCurveTo((ax + bx) * 0.5, (ay + by) * 0.5 + shieldSag, bx, by);
          }
        }
        ctx.stroke();
      }

      // Pass 3: high-visibility aviation marker balls on long HV transmission spans
      if (isTransmission) {
        for (let pi = 1; pi < pts.length; pi++) {
          const a = pts[pi - 1];
          const b = pts[pi];
          const len = Math.hypot(b.x - a.x, b.y - a.y);
          if (len < 260) continue;
          const sag = Math.min(18, len * 0.032);
          for (const t of [0.36, 0.64]) {
            const mt = 1 - t;
            const mx = (a.x + b.x) * 0.5;
            const my = (a.y + b.y) * 0.5 + sag;
            const wx = mt * mt * a.x + 2 * mt * t * mx + t * t * b.x;
            const wy = mt * mt * a.y + 2 * mt * t * my + t * t * b.y;
            if (wx < vMinX || wx > vMaxX || wy < vMinY || wy > vMaxY) continue;
            ctx.fillStyle = '#ea580c';
            ctx.beginPath();
            ctx.arc(wx, wy, 2.7, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = '#f8fafc';
            ctx.lineWidth = 0.7;
            ctx.stroke();
          }
        }
      }
    }

    ctx.restore();
  }

  /**
   * Renders multi-pipe municipal/industrial water & heat pipelines:
   * - 'ground': overground concrete-sleeper surface runs + subtle buried-route concrete inspection strips
   * - 'overhead': elevated road-crossing pipe bridges with long cast shadows, П-expansion loops, bolted flanges & ГОСТ color rings
   */
  private renderWaterPipelines(
    world: GameWorld,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    nightAlpha: number,
    pass: 'ground' | 'overhead'
  ) {
    const pipes = world.waterPipelines;
    if (!pipes || pipes.length === 0) return;
    const ctx = this.ctx;
    const pad = 90;
    const vMinX = minX - pad;
    const vMaxX = maxX + pad;
    const vMinY = minY - pad;
    const vMaxY = maxY + pad;

    const sunState = getCurrentSunShadowState();
    const shScale = pass === 'overhead' ? 16 : 5;
    const shDx = sunState.sunDirX * shScale;
    const shDy = sunState.sunDirY * shScale;
    const isNight = nightAlpha > 0.35;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const getSubstanceColors = (sub: WaterPipeline['substance']) => {
      switch (sub) {
        case 'hot_water':
        case 'steam':
          return {
            shell: isNight ? '#7c8591' : '#b8c2cc',
            band: sub === 'steam' ? '#f97316' : '#ea580c',
            sheen: 'rgba(255, 255, 255, 0.42)',
            rim: 'rgba(30, 41, 59, 0.48)',
          };
        case 'coolant':
          return {
            shell: isNight ? '#64748b' : '#94a3b8',
            band: '#0d9488',
            sheen: 'rgba(255, 255, 255, 0.40)',
            rim: 'rgba(15, 23, 42, 0.46)',
          };
        case 'sewage':
          return {
            shell: isNight ? '#3f3f46' : '#57534e',
            band: '#854d0e',
            sheen: 'rgba(214, 211, 209, 0.24)',
            rim: 'rgba(12, 10, 9, 0.55)',
          };
        default:
          return {
            shell: isNight ? '#4b6584' : '#7a95b0',
            band: '#0284c7',
            sheen: 'rgba(224, 242, 254, 0.42)',
            rim: 'rgba(15, 23, 42, 0.48)',
          };
      }
    };

    for (let i = 0; i < pipes.length; i++) {
      const wp = pipes[i];
      const isOverhead = wp.kind === 'overhead';
      if (pass === 'overhead' ? !isOverhead : isOverhead) continue;

      const pts = wp.points;
      if (!pts || pts.length < 2) continue;

      let pMinX = Infinity, pMaxX = -Infinity, pMinY = Infinity, pMaxY = -Infinity;
      for (let j = 0; j < pts.length; j++) {
        const p = pts[j];
        if (p.x < pMinX) pMinX = p.x;
        if (p.x > pMaxX) pMaxX = p.x;
        if (p.y < pMinY) pMinY = p.y;
        if (p.y > pMaxY) pMaxY = p.y;
      }
      if (pMaxX < vMinX || pMinX > vMaxX || pMaxY < vMinY || pMinY > vMaxY) continue;

      const cols = getSubstanceColors(wp.substance);
      const count = Math.max(1, Math.min(3, wp.pipeCount ?? (wp.substance === 'hot_water' ? 2 : 1)));
      const pipeD = Math.max(3.2, Math.min(8.5, wp.diameterPx ?? 4.8));
      const spacing = pipeD + 2.4;
      const totalSpread = (count - 1) * spacing;

      if (wp.kind === 'underground') {
        // Subtle buried pipeline inspection trace: faint utility marker dashes + valve stem dots
        ctx.strokeStyle = isNight ? 'rgba(56, 189, 248, 0.14)' : 'rgba(14, 116, 144, 0.16)';
        ctx.lineWidth = Math.max(2.0, pipeD * 0.55);
        ctx.setLineDash([12, 18]);
        ctx.beginPath();
        ctx.moveTo(pts[0].x, pts[0].y);
        for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j].x, pts[j].y);
        ctx.stroke();
        ctx.setLineDash([]);
        continue;
      }

      const offsets: number[] = [];
      for (let k = 0; k < count; k++) {
        offsets.push(-totalSpread * 0.5 + k * spacing);
      }

      // Build per-segment geometry with optional П-shaped thermal expansion loop on straight long spans
      const tracePipeRun = (offX: number, offY: number, lateralOff: number, drawExpansionLoops: boolean) => {
        ctx.beginPath();
        for (let j = 1; j < pts.length; j++) {
          const a = pts[j - 1];
          const b = pts[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const len = Math.hypot(dx, dy);
          if (len < 1) continue;
          const ux = dx / len;
          const uy = dy / len;
          const nx = -uy;
          const ny = ux;
          const ax = a.x + nx * lateralOff + offX;
          const ay = a.y + ny * lateralOff + offY;
          const bx = b.x + nx * lateralOff + offX;
          const by = b.y + ny * lateralOff + offY;

          if (j === 1) ctx.moveTo(ax, ay);
          else ctx.lineTo(ax, ay);

          if (drawExpansionLoops && len > 240 && !isOverhead && wp.substance === 'hot_water') {
            const loopHalfW = 14;
            const loopDepth = 15;
            const mid = len * 0.5;
            const p1x = ax + ux * (mid - loopHalfW);
            const p1y = ay + uy * (mid - loopHalfW);
            const p2x = p1x + nx * loopDepth;
            const p2y = p1y + ny * loopDepth;
            const p4x = ax + ux * (mid + loopHalfW);
            const p4y = ay + uy * (mid + loopHalfW);
            const p3x = p4x + nx * loopDepth;
            const p3y = p4y + ny * loopDepth;
            ctx.lineTo(p1x, p1y);
            ctx.lineTo(p2x, p2y);
            ctx.lineTo(p3x, p3y);
            ctx.lineTo(p4x, p4y);
          }
          ctx.lineTo(bx, by);
        }
        ctx.stroke();
      };

      // 1. Overhead structural cross-ties every ~56px before pipe cylinders
      if (isOverhead && count >= 1) {
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        for (let j = 1; j < pts.length; j++) {
          const a = pts[j - 1];
          const b = pts[j];
          const len = Math.hypot(b.x - a.x, b.y - a.y);
          if (len < 12) continue;
          const nx = -(b.y - a.y) / len;
          const ny = (b.x - a.x) / len;
          const hw = totalSpread * 0.5 + pipeD * 0.9;
          const steps = Math.max(1, Math.floor(len / 56));
          for (let s = 1; s <= steps; s++) {
            const t = s / (steps + 1);
            const cx = a.x + (b.x - a.x) * t;
            const cy = a.y + (b.y - a.y) * t;
            ctx.moveTo(cx - nx * hw, cy - ny * hw);
            ctx.lineTo(cx + nx * hw, cy + ny * hw);
          }
        }
        ctx.stroke();
      }

      // 2. Ground cast sun shadows
      ctx.strokeStyle = isOverhead ? 'rgba(0, 0, 0, 0.24)' : 'rgba(0, 0, 0, 0.28)';
      ctx.lineWidth = pipeD + 1.2;
      for (const off of offsets) tracePipeRun(shDx, shDy, off, true);

      // 3. Outer dark rim (underside curvature)
      ctx.strokeStyle = cols.rim;
      ctx.lineWidth = pipeD + 1.6;
      for (const off of offsets) tracePipeRun(0, 0, off, true);

      // 4. Cylindrical metallic / insulated aluminum cladding shell
      ctx.strokeStyle = cols.shell;
      ctx.lineWidth = pipeD;
      for (const off of offsets) tracePipeRun(0, 0, off, true);

      // 5. Crisp upper-edge specular reflection along pipe curvature
      ctx.strokeStyle = cols.sheen;
      ctx.lineWidth = Math.max(1.0, pipeD * 0.28);
      for (const off of offsets) tracePipeRun(-0.7, -0.7, off, true);

      // 6. Bolted flanged collars & ГОСТ identification bands along straight segments
      for (let j = 1; j < pts.length; j++) {
        const a = pts[j - 1];
        const b = pts[j];
        if (Math.max(a.x, b.x) < vMinX || Math.min(a.x, b.x) > vMaxX || Math.max(a.y, b.y) < vMinY || Math.min(a.y, b.y) > vMaxY) {
          continue;
        }
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const len = Math.hypot(dx, dy);
        if (len < 16) continue;
        const ang = Math.atan2(dy, dx);
        const step = 48;
        let idx = 0;
        for (let d = 24; d < len - 10; d += step, idx++) {
          const fx = a.x + (dx / len) * d;
          const fy = a.y + (dy / len) * d;
          ctx.save();
          ctx.translate(fx, fy);
          ctx.rotate(ang);
          for (const off of offsets) {
            // Bolted flange coupling
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(-1.3, off - pipeD * 0.65, 2.6, pipeD * 1.3);
            ctx.fillStyle = '#cbd5e1';
            ctx.fillRect(-0.5, off - pipeD * 0.52, 1.0, pipeD * 1.04);

            // Periodic ГОСТ identification color band + flow arrow
            if (idx % 2 === 0 && d + 12 < len) {
              ctx.fillStyle = cols.band;
              ctx.fillRect(6, off - pipeD * 0.5, 6.5, pipeD);
            }
          }
          ctx.restore();
        }
      }

      // 7. Elbow corner joint sleeves at interior vertices
      if (pts.length > 2) {
        ctx.fillStyle = cols.band;
        for (let j = 1; j < pts.length - 1; j++) {
          const p = pts[j];
          if (p.x < vMinX || p.x > vMaxX || p.y < vMinY || p.y > vMaxY) continue;
          ctx.beginPath();
          ctx.arc(p.x, p.y, pipeD * 0.62, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 0.9;
          ctx.stroke();
        }
      }
    }

    ctx.restore();
  }

  private renderTallLampProps(
    props: StreetProp[],
    minX: number, minY: number, maxX: number, maxY: number,
    nightAlpha: number,
    season: Season | undefined,
    world: GameWorld | undefined,
    pass: 'under' | 'rest'
  ) {
    const ctx = this.ctx;
    const under = this.lampsUnderBuildings;
    if (pass === 'under' && under.size === 0) return;
    // Tall Intact Lampposts, Surveillance Camera Masts & Power Poles
    const lampNowMs = visualDateNow();
    const lampTimeHour = world?.timeHour ?? (nightAlpha > 0.25 ? 23 : 12);
    const lampCalSeason = world?.calendar?.season ?? world?.season ?? season;
    const lampSunrise =
      world?.calendar?.sunriseHour ??
      (lampCalSeason === 'winter' ? 8.8 : lampCalSeason === 'summer' ? 3.9 : lampCalSeason === 'autumn' ? 6.8 : 6.0);
    const lampSunset =
      world?.calendar?.sunsetHour ??
      (lampCalSeason === 'winter' ? 16.2 : lampCalSeason === 'summer' ? 21.1 : lampCalSeason === 'autumn' ? 18.2 : 19.0);

    for (const prop of props) {
      if (!isTallLampOrCameraProp(prop) || prop.isBroken) continue;
      if ((pass === 'under') !== under.has(prop)) continue;
      const cullPad = prop.type === 'wind_turbine' ? 120 : prop.type === 'water_tower' ? 70 : prop.type === 'power_pylon_hv' ? 64 : 42;
      if (prop.x < minX - cullPad || prop.x > maxX + cullPad || prop.y < minY - cullPad || prop.y > maxY + cullPad) continue;

      const emission = isStreetLampProp(prop)
        ? getStreetLampEmissionInfo(prop, lampTimeHour, nightAlpha, lampSunrise, lampSunset, 1, lampNowMs)
        : null;

      ctx.save();
      ctx.translate(prop.x, prop.y);
      renderTallStreetProp(ctx, prop, {
        isLit: Boolean(emission?.isOn),
        litIntensity: emission?.intensity ?? 0,
        nowMs: lampNowMs
      });
      ctx.restore();
      NewYearSystem.renderLampBracket(ctx, prop, world?.calendar, nightAlpha, lampNowMs, world);
    }
  }

  private renderSingleTreeGeometry(
    ctx: CanvasRenderingContext2D,
    origTree: GameWorld['trees'][0],
    treeX: number,
    treeY: number,
    r: number,
    species: ReturnType<typeof classifyTreeSpecies>,
    seed: number,
    sunState: ReturnType<typeof getCurrentSunShadowState>,
    sunX: number,
    sunY: number,
    season?: Season,
    snowCover: number = 0
  ) {
    {
      const tree = { x: treeX, y: treeY, radius: r, color: origTree.color };

      if (species === 'dead') {
        // ====================================================================
        // 1. DEAD TREE / SNAG / СУХОСТОЙ (TAPERED GNARLED WOOD SKELETON)
        // ====================================================================
        // Subtle root-humus ground anchor
        ctx.fillStyle = 'rgba(28, 25, 23, 0.28)';
        this.fillBotanicalCluster(ctx, tree.x, tree.y, r * 0.42, r * 0.36, seed * 0.1, seed, 0.18, 10);

        // Flared buttress roots tapering into the soil
        const numRoots = 5;
        for (let ri = 0; ri < numRoots; ri++) {
          const rootAngle = (ri / numRoots) * Math.PI * 2 + (seed % 11) * 0.17;
          const rootLen = r * (0.38 + (ri % 2) * 0.12);
          const rx1 = tree.x + Math.cos(rootAngle) * rootLen;
          const ry1 = tree.y + Math.sin(rootAngle) * rootLen;
          const rcx = tree.x + Math.cos(rootAngle + 0.28) * (rootLen * 0.52);
          const rcy = tree.y + Math.sin(rootAngle + 0.28) * (rootLen * 0.52);

          ctx.fillStyle = '#44403c';
          this.drawTaperedLimb(ctx, tree.x, tree.y, Math.max(2.2, r * 0.15), rcx, rcy, rx1, ry1, 0.7);
          ctx.fillStyle = '#78716c';
          this.drawTaperedLimb(
            ctx,
            tree.x + sunX * 0.5,
            tree.y + sunY * 0.5,
            Math.max(1.2, r * 0.09),
            rcx + sunX * 0.5,
            rcy + sunY * 0.5,
            rx1,
            ry1,
            0.4
          );
        }

        // Main gnarled deadwood limbs (tapered from thick trunk collar to splintered tips)
        const numBranches = 6;
        for (let b = 0; b < numBranches; b++) {
          const ang = (b / numBranches) * Math.PI * 2 + ((seed * (b + 1)) % 10) * 0.15;
          const len = r * (0.8 + ((seed + b * 7) % 6) * 0.09);

          const bx = tree.x + Math.cos(ang) * len;
          const by = tree.y + Math.sin(ang) * len;
          const midX = tree.x + Math.cos(ang + 0.25) * (len * 0.52);
          const midY = tree.y + Math.sin(ang + 0.25) * (len * 0.52);

          const baseW = Math.max(2.2, r * 0.15);
          const tipW = Math.max(0.8, r * 0.045);

          // Dark weathered bark underside
          ctx.fillStyle = '#44403c';
          this.drawTaperedLimb(ctx, tree.x, tree.y, baseW, midX, midY, bx, by, tipW);

          // Bleached silver-taupe heartwood core
          ctx.fillStyle = '#a8a29e';
          this.drawTaperedLimb(
            ctx,
            tree.x + sunX * 0.4,
            tree.y + sunY * 0.4,
            baseW * 0.68,
            midX + sunX * 0.4,
            midY + sunY * 0.4,
            bx,
            by,
            tipW * 0.65
          );

          // Sunlit silver-white ridge along sunward edge
          ctx.strokeStyle = '#f1f5f9';
          ctx.lineWidth = Math.max(0.9, r * 0.055);
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(tree.x + sunX * 1.1, tree.y + sunY * 1.1);
          ctx.quadraticCurveTo(midX + sunX * 1.0, midY + sunY * 1.0, bx + sunX * 0.6, by + sunY * 0.6);
          ctx.stroke();

          // Secondary fork A (near tip)
          const twigAngA = ang + (b % 2 === 0 ? 0.46 : -0.46);
          const twigLenA = r * 0.36;
          const txA = bx + Math.cos(twigAngA) * twigLenA;
          const tyA = by + Math.sin(twigAngA) * twigLenA;
          const tMidXA = bx + Math.cos(twigAngA - 0.15) * (twigLenA * 0.5);
          const tMidYA = by + Math.sin(twigAngA - 0.15) * (twigLenA * 0.5);

          ctx.fillStyle = '#57534e';
          this.drawTaperedLimb(ctx, bx, by, tipW * 1.15, tMidXA, tMidYA, txA, tyA, 0.55);
          ctx.strokeStyle = '#e2e8f0';
          ctx.lineWidth = Math.max(0.6, r * 0.035);
          ctx.beginPath();
          ctx.moveTo(bx + sunX * 0.5, by + sunY * 0.5);
          ctx.lineTo(txA + sunX * 0.4, tyA + sunY * 0.4);
          ctx.stroke();

          // Secondary fork B (from mid-bough)
          const twigAngB = ang + (b % 2 === 0 ? -0.52 : 0.52);
          const twigLenB = r * 0.28;
          const txB = midX + Math.cos(twigAngB) * twigLenB;
          const tyB = midY + Math.sin(twigAngB) * twigLenB;
          ctx.fillStyle = '#57534e';
          this.drawTaperedLimb(ctx, midX, midY, baseW * 0.52, (midX + txB) * 0.5, (midY + tyB) * 0.5, txB, tyB, 0.5);

          // Clinging dry russet leaf tuft or winter frost rime on outer twigs
          if ((seed + b) % 2 === 0) {
            ctx.fillStyle =
              season === 'winter'
                ? '#f1f5f9'
                : (seed + b) % 3 === 0
                ? '#c2410c'
                : (seed + b) % 3 === 1
                ? '#b45309'
                : '#9a3412';
            this.fillBotanicalCluster(
              ctx,
              txA,
              tyA,
              Math.max(2.2, r * 0.11),
              Math.max(1.8, r * 0.085),
              twigAngA,
              seed + b * 19,
              0.25,
              8
            );
          }
        }

        // Fluted central snag trunk collar (organic lobed cross-section, not a geometric circle)
        const stumpR = Math.max(4.0, r * 0.26);
        ctx.fillStyle = '#292524';
        this.fillBotanicalCluster(ctx, tree.x, tree.y, stumpR * 1.08, stumpR * 1.02, seed * 0.2, seed, 0.14, 10);
        ctx.fillStyle = '#78716c';
        this.fillBotanicalCluster(ctx, tree.x, tree.y, stumpR * 0.86, stumpR * 0.82, seed * 0.2, seed + 3, 0.12, 10);
        ctx.fillStyle = '#d6d3d1';
        this.fillBotanicalCluster(
          ctx,
          tree.x + sunX * (stumpR * 0.14),
          tree.y + sunY * (stumpR * 0.14),
          stumpR * 0.56,
          stumpR * 0.52,
          seed * 0.2,
          seed + 7,
          0.1,
          8
        );

        // Dark heartwood radial checks / splits
        ctx.strokeStyle = '#1c1917';
        ctx.lineWidth = 0.85;
        for (let c = 0; c < 4; c++) {
          const crackAngle = (c / 4) * Math.PI * 2 + (seed % 10) * 0.2;
          ctx.beginPath();
          ctx.moveTo(tree.x, tree.y);
          ctx.lineTo(
            tree.x + Math.cos(crackAngle) * (stumpR * 0.78),
            tree.y + Math.sin(crackAngle) * (stumpR * 0.78)
          );
          ctx.stroke();
        }

      } else if (species === 'pine') {
        // ====================================================================
        // 2. PINE / SPRUCE (ЕЛЬ / СОСНА: МНОГОЯРУСНЫЕ ХВОЙНЫЕ ЛАПЫ И ХВОЯ)
        // ====================================================================
        // 1. Deep forest-floor needle litter & root-collar shadow under the lowest whorl
        ctx.fillStyle = 'rgba(6, 24, 14, 0.42)';
        this.fillBotanicalCluster(
          ctx,
          tree.x + sunState.shadowDirX * (r * 0.08),
          tree.y + sunState.shadowDirY * (r * 0.08),
          r * 0.92,
          r * 0.88,
          seed * 0.13,
          seed,
          0.22,
          14
        );

        // 2. Woody reddish-brown pine bark bough ribs in the lower crown (batched in a single fill!)
        const numLowerRibs = 7;
        ctx.fillStyle = '#3e2723';
        ctx.beginPath();
        for (let rb = 0; rb < numLowerRibs; rb++) {
          const rAng = (rb / numLowerRibs) * Math.PI * 2 + (seed % 13) * 0.19;
          const rLen = r * 0.68;
          this.traceTaperedLimb(
            ctx,
            tree.x,
            tree.y,
            Math.max(1.8, r * 0.11),
            tree.x + Math.cos(rAng) * (rLen * 0.5),
            tree.y + Math.sin(rAng) * (rLen * 0.5),
            tree.x + Math.cos(rAng) * rLen,
            tree.y + Math.sin(rAng) * rLen,
            0.6
          );
        }
        ctx.fill();

        // 3. Multi-Tier Radiating Coniferous Whorls (5 stacked tiers of serrated needle boughs)
        const baseTint = (tree.color || '#124c2c').toLowerCase();
        const isDarkSpruce = baseTint === '#0f3e24' || baseTint === '#124c2c';
        const tierShadowCols = isDarkSpruce
          ? ['#071f12', '#0a2918', '#0e3620', '#124228', '#175232']
          : ['#092616', '#0d331e', '#124227', '#175231', '#1e633c'];
        const tierMidCols = isDarkSpruce
          ? ['#0f3e24', '#144d2e', '#195e38', '#207043', '#288250']
          : ['#14492b', '#195935', '#206b40', '#277d4b', '#309158'];
        const tierSunCols = isDarkSpruce
          ? ['#1d633b', '#247547', '#2d8754', '#389962', '#47ad73']
          : ['#237043', '#2c8250', '#36965e', '#42ab6d', '#52bf7f'];

        const numWhorls = 5;
        for (let w = 0; w < numWhorls; w++) {
          const frac = w / (numWhorls - 1);
          const whorlR = r * (1.04 - frac * 0.66);
          const numBoughs = 10 - w; // 10 boughs at bottom skirt -> 6 at top whorl
          const whorlRot = (seed % 29) * 0.21 + w * 0.54;
          // Slight parallax shift toward sun for higher tiers
          const tierCx = tree.x + sunX * (r * 0.06 * frac);
          const tierCy = tree.y + sunY * (r * 0.06 * frac);

          for (let b = 0; b < numBoughs; b++) {
            const bHash = ((seed + w * 37 + b * 13) * 2654435761) >>> 0;
            const bAng = (b / numBoughs) * Math.PI * 2 + whorlRot + ((bHash & 7) - 3.5) * 0.035;
            const bCos = Math.cos(bAng);
            const bSin = Math.sin(bAng);
            const pCos = -bSin;
            const pSin = bCos;

            const bLen = whorlR * (0.86 + ((bHash >> 3) & 7) * 0.038);
            const bWidth = whorlR * (0.28 + (1 - frac) * 0.07);

            // Solar illumination of this individual bough based on its orientation toward the sun
            const sunDot = bCos * sunX + bSin * sunY;

            // Feathered evergreen bough polygon (serrated lateral needle shoots along the bough)
            const tipX = tierCx + bCos * bLen;
            const tipY = tierCy + bSin * bLen;

            ctx.fillStyle = sunDot > 0.18 ? tierMidCols[w] : tierShadowCols[w];
            ctx.beginPath();
            ctx.moveTo(tierCx + pCos * (bWidth * 0.32), tierCy + pSin * (bWidth * 0.32));
            // Left serrated needle shoots (3 lateral barbs)
            ctx.lineTo(
              tierCx + bCos * (bLen * 0.34) + pCos * (bWidth * 0.95),
              tierCy + bSin * (bLen * 0.34) + pSin * (bWidth * 0.95)
            );
            ctx.lineTo(
              tierCx + bCos * (bLen * 0.30) + pCos * (bWidth * 0.58),
              tierCy + bSin * (bLen * 0.30) + pSin * (bWidth * 0.58)
            );
            ctx.lineTo(
              tierCx + bCos * (bLen * 0.64) + pCos * (bWidth * 0.78),
              tierCy + bSin * (bLen * 0.64) + pSin * (bWidth * 0.78)
            );
            ctx.lineTo(
              tierCx + bCos * (bLen * 0.58) + pCos * (bWidth * 0.44),
              tierCy + bSin * (bLen * 0.58) + pSin * (bWidth * 0.44)
            );
            ctx.lineTo(
              tierCx + bCos * (bLen * 0.86) + pCos * (bWidth * 0.46),
              tierCy + bSin * (bLen * 0.86) + pSin * (bWidth * 0.46)
            );
            // Bough tip
            ctx.lineTo(tipX, tipY);
            // Right serrated needle shoots
            ctx.lineTo(
              tierCx + bCos * (bLen * 0.86) - pCos * (bWidth * 0.46),
              tierCy + bSin * (bLen * 0.86) - pSin * (bWidth * 0.46)
            );
            ctx.lineTo(
              tierCx + bCos * (bLen * 0.58) - pCos * (bWidth * 0.44),
              tierCy + bSin * (bLen * 0.58) - pSin * (bWidth * 0.44)
            );
            ctx.lineTo(
              tierCx + bCos * (bLen * 0.64) - pCos * (bWidth * 0.78),
              tierCy + bSin * (bLen * 0.64) - pSin * (bWidth * 0.78)
            );
            ctx.lineTo(
              tierCx + bCos * (bLen * 0.30) - pCos * (bWidth * 0.58),
              tierCy + bSin * (bLen * 0.30) - pSin * (bWidth * 0.58)
            );
            ctx.lineTo(
              tierCx + bCos * (bLen * 0.34) - pCos * (bWidth * 0.95),
              tierCy + bSin * (bLen * 0.34) - pSin * (bWidth * 0.95)
            );
            ctx.lineTo(tierCx - pCos * (bWidth * 0.32), tierCy - pSin * (bWidth * 0.32));
            ctx.closePath();
            ctx.fill();

            // Upper sunlit needle ridge on each bough
            ctx.fillStyle = sunDot > -0.15 ? tierSunCols[w] : tierMidCols[w];
            const ridgeShiftX = sunX * (bWidth * 0.14);
            const ridgeShiftY = sunY * (bWidth * 0.14);
            ctx.beginPath();
            ctx.moveTo(tierCx + ridgeShiftX, tierCy + ridgeShiftY);
            ctx.lineTo(
              tierCx + bCos * (bLen * 0.45) + pCos * (bWidth * 0.52) + ridgeShiftX,
              tierCy + bSin * (bLen * 0.45) + pSin * (bWidth * 0.52) + ridgeShiftY
            );
            ctx.lineTo(
              tierCx + bCos * (bLen * 0.76) + pCos * (bWidth * 0.34) + ridgeShiftX,
              tierCy + bSin * (bLen * 0.76) + pSin * (bWidth * 0.34) + ridgeShiftY
            );
            ctx.lineTo(tipX, tipY);
            ctx.lineTo(
              tierCx + bCos * (bLen * 0.76) - pCos * (bWidth * 0.34) + ridgeShiftX,
              tierCy + bSin * (bLen * 0.76) - pSin * (bWidth * 0.34) + ridgeShiftY
            );
            ctx.lineTo(
              tierCx + bCos * (bLen * 0.45) - pCos * (bWidth * 0.52) + ridgeShiftX,
              tierCy + bSin * (bLen * 0.45) - pSin * (bWidth * 0.52) + ridgeShiftY
            );
            ctx.closePath();
            ctx.fill();

            // Progressive snow pillows resting on individual spruce boughs (first snow sticks to evergreens early!)
            if (snowCover > 0.14 && (bHash & 3) !== 0) {
              const pillowStrength = Math.min(1, (snowCover - 0.12) / 0.65);
              const pillowScale = 0.55 + 0.45 * pillowStrength;
              ctx.fillStyle = sunDot >= 0
                ? `rgba(248, 250, 252, ${(0.90 * pillowStrength).toFixed(3)})`
                : `rgba(203, 213, 225, ${(0.85 * pillowStrength).toFixed(3)})`;
              this.fillBotanicalCluster(
                ctx,
                tierCx + bCos * (bLen * 0.52) + sunX * 0.8,
                tierCy + bSin * (bLen * 0.52) + sunY * 0.8,
                bLen * 0.28 * pillowScale,
                bWidth * 0.46 * pillowScale,
                bAng,
                bHash,
                0.16,
                8
              );
            }
          }
        }

        // 4. Apical Shoot Star-Tuft (молодая верхушечная мутовка, never a flat circle or brown dot!)
        const apexX = tree.x + sunX * (r * 0.07);
        const apexY = tree.y + sunY * (r * 0.07);
        ctx.fillStyle = snowCover > 0.35 ? '#f1f5f9' : '#52bf7f';
        this.fillBotanicalCluster(ctx, apexX, apexY, r * 0.22, r * 0.20, seed * 0.3, seed + 99, 0.32, 10);

      } else if (species === 'birch') {
        // ====================================================================
        // 3. RUSSIAN BIRCH (БЕРЁЗА: БЕЛАЯ БЕРЕСТА С ЧЕЧЕВИЧКАМИ И АЖУРНАЯ КРОНА)
        // ====================================================================
        if (season === 'winter') {
          // --- BARE WINTER BIRCH (Forked white birch trunk + delicate weeping reddish-brown twigs & frost) ---
          ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
          this.fillBotanicalCluster(ctx, tree.x, tree.y, r * 0.32, r * 0.28, seed * 0.1, seed, 0.15, 10);

          const numBranches = 6;
          for (let b = 0; b < numBranches; b++) {
            const ang = (b / numBranches) * Math.PI * 2 + ((seed * (b + 1)) % 10) * 0.14;
            const len = r * (0.78 + ((seed + b * 5) % 6) * 0.08);
            const midX = tree.x + Math.cos(ang + 0.20) * (len * 0.48);
            const midY = tree.y + Math.sin(ang + 0.20) * (len * 0.48);
            const bx = tree.x + Math.cos(ang) * len;
            const by = tree.y + Math.sin(ang) * len;

            // Primary white birch limb tapering into dark reddish-brown weeping outer twigs
            ctx.fillStyle = '#cbd5e1';
            this.drawTaperedLimb(
              ctx,
              tree.x,
              tree.y,
              Math.max(2.0, r * 0.13),
              midX,
              midY,
              (midX + bx) * 0.5,
              (midY + by) * 0.5,
              Math.max(1.0, r * 0.06)
            );
            ctx.fillStyle = '#f8fafc';
            this.drawTaperedLimb(
              ctx,
              tree.x + sunX * 0.5,
              tree.y + sunY * 0.5,
              Math.max(1.4, r * 0.09),
              midX + sunX * 0.4,
              midY + sunY * 0.4,
              (midX + bx) * 0.5,
              (midY + by) * 0.5,
              Math.max(0.7, r * 0.04)
            );

            // Black lenticel dashes along white primary boughs
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(midX - 1.2, midY - 0.6, 2.4, 1.1);

            // Outer weeping dark-brown birch twigs + hoarfrost
            for (let tw = -1; tw <= 1; tw += 2) {
              const twAng = ang + tw * 0.36;
              const twLen = len * 0.52;
              const tx = midX + Math.cos(twAng) * twLen;
              const ty = midY + Math.sin(twAng) * twLen;
              ctx.strokeStyle = '#3f2314';
              ctx.lineWidth = Math.max(1.0, r * 0.06);
              ctx.lineCap = 'round';
              ctx.beginPath();
              ctx.moveTo(midX, midY);
              ctx.quadraticCurveTo(
                midX + Math.cos(twAng + tw * 0.15) * (twLen * 0.5),
                midY + Math.sin(twAng + tw * 0.15) * (twLen * 0.5),
                tx,
                ty
              );
              ctx.stroke();

              // Frost rime highlight
              ctx.strokeStyle = 'rgba(241, 245, 249, 0.85)';
              ctx.lineWidth = Math.max(0.6, r * 0.035);
              ctx.beginPath();
              ctx.moveTo(midX + sunX * 0.5, midY + sunY * 0.5);
              ctx.lineTo(tx + sunX * 0.5, ty + sunY * 0.5);
              ctx.stroke();
            }
          }

          // Central forked birch trunk collar (dark fissured base + chalk-white bark + black lenticels)
          const trunkR = Math.max(3.0, r * 0.19);
          ctx.fillStyle = '#1e293b';
          this.fillBotanicalCluster(ctx, tree.x, tree.y, trunkR * 1.12, trunkR * 1.05, seed * 0.2, seed, 0.14, 8);
          ctx.fillStyle = '#f8fafc';
          this.fillBotanicalCluster(
            ctx,
            tree.x + sunX * 0.5,
            tree.y + sunY * 0.5,
            trunkR * 0.86,
            trunkR * 0.82,
            seed * 0.2,
            seed + 5,
            0.1,
            8
          );
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(tree.x - trunkR * 0.45, tree.y - 0.8, trunkR * 0.9, 1.3);
        } else {
          // --- LEAFY BIRCH (SPRING / SUMMER / AUTUMN) ---
          let deepShadowCol = '#2d4f0c';
          let darkCol = '#3f6212';
          let midCol = '#65a30d';
          let brightCol = '#84cc16';
          let sunTipCol = '#bef264';

          if (season === 'autumn') {
            deepShadowCol = '#78350f';
            darkCol = '#b45309';
            midCol = '#d97706';
            brightCol = '#f59e0b';
            sunTipCol = '#fde047';
          } else if (season === 'spring') {
            deepShadowCol = '#365314';
            darkCol = '#4d7c0f';
            midCol = '#84cc16';
            brightCol = '#a3e635';
            sunTipCol = '#d9f99d';
          }

          // 1. Deep under-canopy shadow foliage clusters (batched into a SINGLE fill!)
          const numDomes = 7;
          ctx.fillStyle = deepShadowCol;
          ctx.beginPath();
          for (let i = 0; i < numDomes; i++) {
            const ang = (i / numDomes) * Math.PI * 2 + (seed % 17) * 0.18;
            const dist = r * (0.44 + ((seed + i * 3) % 4) * 0.05);
            const lx = tree.x + Math.cos(ang) * dist + sunState.shadowDirX * (r * 0.08);
            const ly = tree.y + Math.sin(ang) * dist + sunState.shadowDirY * (r * 0.08);
            this.traceBotanicalCluster(
              ctx,
              lx,
              ly,
              r * 0.46,
              r * 0.40,
              ang,
              seed + i * 31,
              0.20,
              10
            );
          }
          ctx.fill();

          // 2. Forked White Birch Trunk & Slender Weeping Boughs (drawn UNDER the upper leaf clusters so they peek through natural crown gaps!)
          const trunkR = Math.max(2.6, r * 0.16);
          // Dark rough basal collar (комель берёзы)
          ctx.fillStyle = '#1e293b';
          this.fillBotanicalCluster(ctx, tree.x, tree.y, trunkR * 1.15, trunkR * 1.08, seed * 0.1, seed, 0.14, 8);

          // 4 primary forked white birch boughs radiating into the sub-crowns
          const numForks = 4;
          for (let f = 0; f < numForks; f++) {
            const fAng = (f / numForks) * Math.PI * 2 + (seed % 11) * 0.25;
            const fLen = r * 0.56;
            const fMidX = tree.x + Math.cos(fAng + 0.16) * (fLen * 0.5);
            const fMidY = tree.y + Math.sin(fAng + 0.16) * (fLen * 0.5);
            const fx = tree.x + Math.cos(fAng) * fLen;
            const fy = tree.y + Math.sin(fAng) * fLen;

            // Shaded birch bark edge
            ctx.fillStyle = '#cbd5e1';
            this.drawTaperedLimb(ctx, tree.x, tree.y, trunkR * 0.82, fMidX, fMidY, fx, fy, Math.max(0.9, r * 0.045));
            // Sunlit chalk-white birch bark
            ctx.fillStyle = '#f8fafc';
            this.drawTaperedLimb(
              ctx,
              tree.x + sunX * 0.5,
              tree.y + sunY * 0.5,
              trunkR * 0.62,
              fMidX + sunX * 0.4,
              fMidY + sunY * 0.4,
              fx,
              fy,
              Math.max(0.6, r * 0.03)
            );
            // Black horizontal birch lenticels (чечевички на бересте)
            ctx.fillStyle = '#0f172a';
            const lx1 = tree.x + Math.cos(fAng) * (fLen * 0.28);
            const ly1 = tree.y + Math.sin(fAng) * (fLen * 0.28);
            const lx2 = tree.x + Math.cos(fAng) * (fLen * 0.52);
            const ly2 = tree.y + Math.sin(fAng) * (fLen * 0.52);
            ctx.fillRect(lx1 - 1.3, ly1 - 0.6, 2.6, 1.2);
            ctx.fillRect(lx2 - 1.0, ly2 - 0.5, 2.0, 1.0);
          }

          // 3. Lacy Mid-Canopy & Sunlit Sub-Crowns (arranged around the bough tips, leaving airy fenestrations over the forked white trunk)
          for (let i = 0; i < numDomes; i++) {
            const ang = (i / numDomes) * Math.PI * 2 + (seed % 17) * 0.18 + 0.12;
            const dist = r * (0.48 + ((seed + i * 5) % 4) * 0.055);
            const cx = tree.x + Math.cos(ang) * dist;
            const cy = tree.y + Math.sin(ang) * dist;
            const domeRx = r * (0.42 + (i & 1) * 0.06);
            const domeRy = r * (0.36 + ((i + 1) & 1) * 0.05);
            const sunDot = Math.cos(ang) * sunX + Math.sin(ang) * sunY;

            // Shaded lower part of sub-crown
            ctx.fillStyle = sunDot > 0.1 ? midCol : darkCol;
            this.fillBotanicalCluster(ctx, cx, cy, domeRx, domeRy, ang, seed + i * 43, 0.22, 12);

            // Brighter mid-upper leaf cluster shifted toward sun
            ctx.fillStyle = sunDot > -0.1 ? brightCol : midCol;
            this.fillBotanicalCluster(
              ctx,
              cx + sunX * (r * 0.06),
              cy + sunY * (r * 0.06),
              domeRx * 0.80,
              domeRy * 0.78,
              ang + 0.3,
              seed + i * 59,
              0.24,
              10
            );
          }

          // 4. Upper Central Crown Bridge (partial airy cluster that lets glimpses of white bark show through)
          ctx.fillStyle = midCol;
          this.fillBotanicalCluster(
            ctx,
            tree.x + sunX * (r * 0.14),
            tree.y + sunY * (r * 0.14),
            r * 0.44,
            r * 0.38,
            seed * 0.4,
            seed + 101,
            0.22,
            12
          );
          ctx.fillStyle = brightCol;
          this.fillBotanicalCluster(
            ctx,
            tree.x + sunX * (r * 0.22),
            tree.y + sunY * (r * 0.22),
            r * 0.32,
            r * 0.28,
            seed * 0.4 + 0.5,
            seed + 107,
            0.22,
            10
          );

          // 5. Fluttering Peripheral Leaf Tufts & Sun-Dappled Highlights (ажурная мелкая листва по краям)
          const numTufts = 16;
          for (let t = 0; t < numTufts; t++) {
            const tHash = ((seed + t * 71) * 2654435761) >>> 0;
            const tAng = (t / numTufts) * Math.PI * 2 + ((tHash & 15) * 0.04);
            const tDist = r * (0.64 + ((tHash >> 4) & 7) * 0.04);
            const tx = tree.x + Math.cos(tAng) * tDist;
            const ty = tree.y + Math.sin(tAng) * tDist;
            const sunDot = Math.cos(tAng) * sunX + Math.sin(tAng) * sunY;

            ctx.fillStyle = sunDot > 0.15 ? sunTipCol : sunDot > -0.2 ? brightCol : midCol;
            this.fillBotanicalCluster(
              ctx,
              tx,
              ty,
              r * 0.20,
              r * 0.15,
              tAng + 0.4,
              tHash,
              0.28,
              8
            );
          }
        }

      } else {
        // ====================================================================
        // 4. BROADLEAF DECIDUOUS (OAK / MAPLE / LINDEN — ДУБ, КЛЁН, ЛИПА)
        // ====================================================================
        if (season === 'winter') {
          // --- BARE WINTER BROADLEAF SKELETON (3-tier fractal woody branches + snow ridges) ---
          ctx.fillStyle = 'rgba(28, 25, 23, 0.26)';
          this.fillBotanicalCluster(ctx, tree.x, tree.y, r * 0.38, r * 0.34, seed * 0.1, seed, 0.16, 10);

          // Root buttresses
          const numRoots = 4;
          for (let ri = 0; ri < numRoots; ri++) {
            const rAng = (ri / numRoots) * Math.PI * 2 + (seed % 9) * 0.2;
            const rLen = r * 0.36;
            ctx.fillStyle = '#2d241e';
            this.drawTaperedLimb(
              ctx,
              tree.x,
              tree.y,
              Math.max(2.0, r * 0.15),
              tree.x + Math.cos(rAng + 0.2) * (rLen * 0.5),
              tree.y + Math.sin(rAng + 0.2) * (rLen * 0.5),
              tree.x + Math.cos(rAng) * rLen,
              tree.y + Math.sin(rAng) * rLen,
              0.7
            );
          }

          // Primary spreading woody boughs + secondary forks + tertiary fine twigs
          const numBranches = 5 + (seed & 1);
          for (let b = 0; b < numBranches; b++) {
            const ang = (b / numBranches) * Math.PI * 2 + ((seed * (b + 1)) % 10) * 0.14;
            const len = r * (0.76 + ((seed + b * 5) % 6) * 0.08);
            const bx = tree.x + Math.cos(ang) * len;
            const by = tree.y + Math.sin(ang) * len;
            const midX = tree.x + Math.cos(ang + 0.22) * (len * 0.52);
            const midY = tree.y + Math.sin(ang + 0.22) * (len * 0.52);

            const baseW = Math.max(2.2, r * 0.15);
            const tipW = Math.max(0.9, r * 0.05);

            // Dark fissured bark limb
            ctx.fillStyle = '#3b2f2f';
            this.drawTaperedLimb(ctx, tree.x, tree.y, baseW, midX, midY, bx, by, tipW);

            // Warm wood highlight
            ctx.fillStyle = '#57443b';
            this.drawTaperedLimb(
              ctx,
              tree.x + sunX * 0.4,
              tree.y + sunY * 0.4,
              baseW * 0.62,
              midX + sunX * 0.4,
              midY + sunY * 0.4,
              bx,
              by,
              tipW * 0.6
            );

            // Snow ridge resting along sunward/upper edge of bough
            ctx.strokeStyle = '#f8fafc';
            ctx.lineWidth = Math.max(1.0, r * 0.075);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(tree.x + sunX * 0.9, tree.y + sunY * 0.9);
            ctx.quadraticCurveTo(midX + sunX * 0.9, midY + sunY * 0.9, bx + sunX * 0.6, by + sunY * 0.6);
            ctx.stroke();

            // Secondary forks (left and right)
            for (let side = -1; side <= 1; side += 2) {
              const subAng = ang + side * (0.38 + ((seed + b + side) & 3) * 0.06);
              const subLen = r * (side === 1 ? 0.36 : 0.28);
              const originX = side === 1 ? bx : midX;
              const originY = side === 1 ? by : midY;
              const tx = originX + Math.cos(subAng) * subLen;
              const ty = originY + Math.sin(subAng) * subLen;

              ctx.fillStyle = '#4a3b32';
              this.drawTaperedLimb(
                ctx,
                originX,
                originY,
                side === 1 ? tipW * 1.1 : baseW * 0.55,
                (originX + tx) * 0.5,
                (originY + ty) * 0.5,
                tx,
                ty,
                0.55
              );

              ctx.strokeStyle = '#e2e8f0';
              ctx.lineWidth = Math.max(0.6, r * 0.04);
              ctx.beginPath();
              ctx.moveTo(originX + sunX * 0.5, originY + sunY * 0.5);
              ctx.lineTo(tx + sunX * 0.5, ty + sunY * 0.5);
              ctx.stroke();
            }
          }

          // Central trunk collar with snow cap
          const trunkR = Math.max(3.2, r * 0.22);
          ctx.fillStyle = '#2d241e';
          this.fillBotanicalCluster(ctx, tree.x, tree.y, trunkR * 1.08, trunkR * 1.02, seed * 0.2, seed, 0.14, 10);
          ctx.fillStyle = '#f8fafc';
          this.fillBotanicalCluster(
            ctx,
            tree.x + sunX * (trunkR * 0.22),
            tree.y + sunY * (trunkR * 0.22),
            trunkR * 0.68,
            trunkR * 0.62,
            seed * 0.2,
            seed + 11,
            0.14,
            8
          );

        } else {
          // --- LEAFY BROADLEAF CROWN (OAK & MAPLE IN SPRING / SUMMER / AUTUMN) ---
          const isMaple = species === 'maple';
          const serration = isMaple ? 0.21 : 0.15;

          let shadowFoliage = '#092e18';
          let darkFoliage = '#114224';
          let midFoliage = '#166534';
          let brightFoliage = '#15803d';
          let sunCrownCol = '#22c55e';

          if (season === 'autumn') {
            const autumnPalette = seed % 4;
            if (autumnPalette === 0) {
              // Golden Oak / Linden
              shadowFoliage = '#451a03';
              darkFoliage = '#78350f';
              midFoliage = '#b45309';
              brightFoliage = '#d97706';
              sunCrownCol = '#f59e0b';
            } else if (autumnPalette === 1) {
              // Crimson / Scarlet Maple
              shadowFoliage = '#450a0a';
              darkFoliage = '#7f1d1d';
              midFoliage = '#b91c1c';
              brightFoliage = '#dc2626';
              sunCrownCol = '#f87171';
            } else if (autumnPalette === 2) {
              // Flame Amber Elm / Beech
              shadowFoliage = '#431407';
              darkFoliage = '#7c2d12';
              midFoliage = '#c2410c';
              brightFoliage = '#ea580c';
              sunCrownCol = '#fb923c';
            } else {
              // Bronze Russet Oak
              shadowFoliage = '#3b1806';
              darkFoliage = '#713f12';
              midFoliage = '#a16207';
              brightFoliage = '#ca8a04';
              sunCrownCol = '#eab308';
            }
          } else if (season === 'spring') {
            shadowFoliage = '#1a2e05';
            darkFoliage = '#365314';
            midFoliage = '#4d7c0f';
            brightFoliage = '#65a30d';
            sunCrownCol = '#a3e635';
          } else {
            // Summer palette variations based on tree.color and oak vs maple
            const rawCol = (tree.color || '#15803d').toLowerCase();
            if (rawCol === '#14532d' || rawCol === '#166534' || !isMaple) {
              // Deep Mighty Oak / Linden
              shadowFoliage = '#072413';
              darkFoliage = '#0f3d21';
              midFoliage = '#165930';
              brightFoliage = '#1e753f';
              sunCrownCol = '#349e5a';
            } else {
              // Vibrant Broadleaf Maple
              shadowFoliage = '#0a2b16';
              darkFoliage = '#124725';
              midFoliage = '#176635';
              brightFoliage = '#208245';
              sunCrownCol = '#3eb068';
            }
          }

          const numSubCrowns = 6;

          // 1. Deep Under-Canopy Shadow Layer (batched into a SINGLE fill!)
          ctx.fillStyle = shadowFoliage;
          ctx.beginPath();
          this.traceBotanicalCluster(
            ctx,
            tree.x + sunState.shadowDirX * (r * 0.10),
            tree.y + sunState.shadowDirY * (r * 0.10),
            r * 0.84,
            r * 0.78,
            seed * 0.17,
            seed,
            serration,
            14
          );

          for (let i = 0; i < numSubCrowns; i++) {
            const ang = (i / numSubCrowns) * Math.PI * 2 + (seed % 19) * 0.16;
            const dist = r * (0.46 + ((seed + i * 3) % 4) * 0.05);
            const lx = tree.x + Math.cos(ang) * dist + sunState.shadowDirX * (r * 0.08);
            const ly = tree.y + Math.sin(ang) * dist + sunState.shadowDirY * (r * 0.08);
            this.traceBotanicalCluster(
              ctx,
              lx,
              ly,
              r * 0.52,
              r * 0.45,
              ang,
              seed + i * 23,
              serration,
              10
            );
          }
          ctx.fill();

          // 2. Gnarled Wooden Trunk & Forked Boughs (batched by color into 2 fills instead of 13!)
          const trunkR = Math.max(3.0, r * 0.19);
          ctx.fillStyle = '#261c15';
          this.fillBotanicalCluster(ctx, tree.x, tree.y, trunkR * 1.12, trunkR * 1.06, seed * 0.2, seed, 0.14, 8);

          ctx.fillStyle = '#2d2118';
          ctx.beginPath();
          for (let i = 0; i < numSubCrowns; i++) {
            const ang = (i / numSubCrowns) * Math.PI * 2 + (seed % 19) * 0.16;
            const bLen = r * 0.58;
            const midX = tree.x + Math.cos(ang + 0.18) * (bLen * 0.5);
            const midY = tree.y + Math.sin(ang + 0.18) * (bLen * 0.5);
            const bx = tree.x + Math.cos(ang) * bLen;
            const by = tree.y + Math.sin(ang) * bLen;
            this.traceTaperedLimb(ctx, tree.x, tree.y, trunkR * 0.78, midX, midY, bx, by, Math.max(1.1, r * 0.055));
          }
          ctx.fill();

          ctx.fillStyle = '#4a3728';
          ctx.beginPath();
          for (let i = 0; i < numSubCrowns; i++) {
            const ang = (i / numSubCrowns) * Math.PI * 2 + (seed % 19) * 0.16;
            const bLen = r * 0.58;
            const midX = tree.x + Math.cos(ang + 0.18) * (bLen * 0.5);
            const midY = tree.y + Math.sin(ang + 0.18) * (bLen * 0.5);
            const bx = tree.x + Math.cos(ang) * bLen;
            const by = tree.y + Math.sin(ang) * bLen;
            this.traceTaperedLimb(
              ctx,
              tree.x + sunX * 0.5,
              tree.y + sunY * 0.5,
              trunkR * 0.48,
              midX + sunX * 0.4,
              midY + sunY * 0.4,
              bx,
              by,
              Math.max(0.7, r * 0.035)
            );
          }
          ctx.fill();

          // 3. Billowy Asymmetric Sub-Crown Domes (with dark inter-dome valleys so the crown never looks like a single flat circle)
          for (let i = 0; i < numSubCrowns; i++) {
            const ang = (i / numSubCrowns) * Math.PI * 2 + (seed % 19) * 0.16;
            const dist = r * (0.48 + ((seed + i * 7) % 4) * 0.055);
            const cx = tree.x + Math.cos(ang) * dist;
            const cy = tree.y + Math.sin(ang) * dist;
            const domeRx = r * (0.48 + (i & 1) * 0.06);
            const domeRy = r * (0.42 + ((i + 1) & 1) * 0.05);
            const sunDot = Math.cos(ang) * sunX + Math.sin(ang) * sunY;

            // Sub-crown base mass
            ctx.fillStyle = sunDot > 0.05 ? midFoliage : darkFoliage;
            this.fillBotanicalCluster(ctx, cx, cy, domeRx, domeRy, ang, seed + i * 41, serration, 12);

            // Sub-crown upper sunlit dome (shifted toward the sun)
            ctx.fillStyle = sunDot > -0.15 ? brightFoliage : midFoliage;
            this.fillBotanicalCluster(
              ctx,
              cx + sunX * (r * 0.065),
              cy + sunY * (r * 0.065),
              domeRx * 0.78,
              domeRy * 0.74,
              ang + 0.35,
              seed + i * 67,
              serration * 1.1,
              10
            );
          }

          // 4. Upper Crown Foliage Clusters (offset slightly from center so a natural cleft reveals the primary wooden bough fork)
          const upperClusters = 3;
          for (let u = 0; u < upperClusters; u++) {
            const uAng = (u / upperClusters) * Math.PI * 2 + (seed % 13) * 0.25 + 0.4;
            const uDist = r * 0.22;
            const ux = tree.x + Math.cos(uAng) * uDist + sunX * (r * 0.08);
            const uy = tree.y + Math.sin(uAng) * uDist + sunY * (r * 0.08);
            const uSun = Math.cos(uAng) * sunX + Math.sin(uAng) * sunY;

            ctx.fillStyle = uSun >= 0 ? brightFoliage : midFoliage;
            this.fillBotanicalCluster(
              ctx,
              ux,
              uy,
              r * 0.40,
              r * 0.35,
              uAng,
              seed + u * 89,
              serration,
              10
            );
          }

          // 5. Sun-Dappled Leaf Rosettes & Peripheral Serrated Tufts (batched into 2 fills by brightness!)
          const numRosettes = 14;
          ctx.fillStyle = brightFoliage;
          ctx.beginPath();
          for (let k = 0; k < numRosettes; k++) {
            const kHash = ((seed + k * 97) * 2654435761) >>> 0;
            const kAng = (k / numRosettes) * Math.PI * 2 + ((kHash & 15) * 0.045);
            const kSun = Math.cos(kAng) * sunX + Math.sin(kAng) * sunY;
            if (kSun > -0.25 && kSun <= 0.22) {
              const kDist = r * (0.34 + ((kHash >> 4) & 15) * 0.032);
              const kx = tree.x + Math.cos(kAng) * kDist + sunX * (r * 0.05);
              const ky = tree.y + Math.sin(kAng) * kDist + sunY * (r * 0.05);
              this.traceBotanicalCluster(
                ctx,
                kx,
                ky,
                r * (0.21 + (k & 1) * 0.04),
                r * (0.17 + ((k + 1) & 1) * 0.03),
                kAng + 0.25,
                kHash,
                serration * 1.2,
                8
              );
            }
          }
          ctx.fill();

          ctx.fillStyle = sunCrownCol;
          ctx.beginPath();
          for (let k = 0; k < numRosettes; k++) {
            const kHash = ((seed + k * 97) * 2654435761) >>> 0;
            const kAng = (k / numRosettes) * Math.PI * 2 + ((kHash & 15) * 0.045);
            const kSun = Math.cos(kAng) * sunX + Math.sin(kAng) * sunY;
            if (kSun > 0.22) {
              const kDist = r * (0.34 + ((kHash >> 4) & 15) * 0.032);
              const kx = tree.x + Math.cos(kAng) * kDist + sunX * (r * 0.05);
              const ky = tree.y + Math.sin(kAng) * kDist + sunY * (r * 0.05);
              this.traceBotanicalCluster(
                ctx,
                kx,
                ky,
                r * (0.21 + (k & 1) * 0.04),
                r * (0.17 + ((k + 1) & 1) * 0.03),
                kAng + 0.25,
                kHash,
                serration * 1.2,
                8
              );
            }
          }
          ctx.fill();
        }
      }
    }
  }

  // --- TRAFFIC LIGHTS ---
  private renderTrafficLights(
    intersections: GameWorld['intersections'],
    props: StreetProp[],
    minX: number, minY: number, maxX: number, maxY: number,
    nightAlpha: number = 0
  ) {
    const ctx = this.ctx;

    for (const prop of props) {
      if (prop.type !== 'traffic_light') continue;
      if (prop.x < minX - 60 || prop.x > maxX + 60 ||
          prop.y < minY - 60 || prop.y > maxY + 60) continue;

      const inter = intersections.find((i) => i.id === prop.intersectionId);
      const phase = inter ? inter.phases[inter.currentPhaseIndex] : null;

      const isBroken = prop.isBroken;

      // Determine signal state from intersection
      let lightState: 'red' | 'yellow' | 'green' | 'red_yellow' | 'green_flashing' | 'off' = 'red';
      let pedSignal: 'walk' | 'wait' = 'wait';

      if (inter && phase && prop.direction) {
        if (inter.isSignalLost) {
          const isFlashOn = Math.floor(visualPerfNow() / 500) % 2 === 0;
          lightState = isFlashOn ? 'yellow' : 'off';
          pedSignal = 'wait';
        } else {
          if (prop.direction === 'north' || prop.direction === 'south') {
            lightState = phase.nsState;
          } else {
            lightState = phase.ewState;
          }
          const cw = inter.crosswalks?.find((c) => c.direction === prop.direction);
          pedSignal = cw?.pedestrianSignal || 'wait';
        }
      }

      const isRed = lightState === 'red' || lightState === 'red_yellow';
      const isYellow = lightState === 'yellow' || lightState === 'red_yellow';
      const isGreen = lightState === 'green' || (lightState === 'green_flashing' && Math.floor(visualDateNow() / 250) % 2 === 0);

      const facingAngle = prop.angle;

      let pedFacingAngle = 0;
      if (prop.direction === 'north') pedFacingAngle = 0;
      else if (prop.direction === 'south') pedFacingAngle = Math.PI;
      else if (prop.direction === 'east') pedFacingAngle = Math.PI / 2;
      else if (prop.direction === 'west') pedFacingAngle = -Math.PI / 2;

      const bracketLength = 6;
      const pedBracketLen = 5.5;

      ctx.save();
      ctx.translate(prop.x, prop.y);

      if (isBroken) {
        // Broken traffic light shadow is projected in world space via unified shadow shroud

        ctx.rotate(prop.breakAngle ?? prop.tiltAngle ?? prop.angle ?? 0);

        // Broken Pole / Column lying flat
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(18, 0);
        ctx.stroke();

        // Base stub
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.fill();

        // Master Control Box (Broken)
        if (prop.isMasterLight) {
          ctx.save();
          // Positioned along the broken pole
          ctx.translate(8, 0);
          ctx.fillStyle = '#64748b';
          ctx.fillRect(-3, -4, 6, 8);
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1;
          ctx.strokeRect(-3, -4, 6, 8);
          
          // Dead LED
          ctx.fillStyle = '#1c1917';
          ctx.beginPath();
          ctx.arc(0, 0, 1.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }

        // Non-working vehicle head at the end
        ctx.save();
        ctx.translate(18, 0);
        ctx.rotate(-Math.PI / 2);

        // Mounting bracket connector (вынос)
        ctx.fillStyle = '#475569';
        ctx.fillRect(-5.2, -0.8, 5.2, 1.6);

        // Housing box (корпус светоблоков) - restored depth 3.0, 2x narrower width (6.5)
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        safeRoundRect(ctx, -3.0, -3.25, 3.0, 6.5, 0.8);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 0.5;
        ctx.stroke();

        // Backboard (Flat panel with white border containing the signal lens)
        ctx.fillStyle = '#0a0f1d';
        ctx.beginPath();
        safeRoundRect(ctx, 0, -7.5, 1.8, 15, 1);
        ctx.fill();
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 0.75;
        ctx.stroke();

        // Broken, dark lens (Directly on the flat board)
        ctx.fillStyle = '#111827';
        ctx.beginPath();
        ctx.arc(0.9, 0, 1.6, -Math.PI * 0.35, Math.PI * 0.35);
        ctx.fill();
        ctx.restore();

        // Non-working side pedestrian head (Flat panel with white border)
        ctx.save();
        ctx.translate(10, 3);

        // Mounting bracket connector (вынос)
        ctx.fillStyle = '#475569';
        ctx.fillRect(-3.8, -0.6, 3.8, 1.2);

        // Housing box (корпус светоблоков) - restored depth 2.0, 2x narrower width (3.8)
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        safeRoundRect(ctx, -2.0, -1.9, 2.0, 3.8, 0.6);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 0.4;
        ctx.stroke();

        ctx.fillStyle = '#0a0f1d';
        ctx.beginPath();
        safeRoundRect(ctx, 0, -4.5, 1.8, 9, 1);
        ctx.fill();
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 0.6;
        ctx.stroke();

        ctx.fillStyle = '#111827';
        ctx.beginPath();
        ctx.arc(0.9, 0, 1.2, -Math.PI * 0.35, Math.PI * 0.35);
        ctx.fill();
        ctx.restore();

      } else {
        // Intact or plastically bent assembly
        const tilt = prop.tiltAmount ?? 0;
        const tiltDir = prop.tiltAngle ?? 0;
        const leanX = Math.cos(tiltDir) * tilt * 7;
        const leanY = Math.sin(tiltDir) * tilt * 7;

        // Ground base collar at (0, 0)
        ctx.fillStyle = '#475569';
        ctx.beginPath();
        ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
        ctx.fill();

        if (tilt > 0.04) {
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = 3.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(leanX, leanY);
          ctx.stroke();
          ctx.translate(leanX, leanY);
        }

        const headX = Math.cos(facingAngle) * bracketLength;
        const headY = Math.sin(facingAngle) * bracketLength;

        const pedHeadX = Math.cos(pedFacingAngle) * pedBracketLen;
        const pedHeadY = Math.sin(pedFacingAngle) * pedBracketLen;

        // Traffic light mast & head shadows are projected in 3D via unified shadow shroud

        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(headX, headY);
        ctx.stroke();

        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(pedHeadX, pedHeadY);
        ctx.stroke();

        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
        ctx.fill();

        // Master Control Box
        if (prop.isMasterLight) {
          ctx.save();
          ctx.rotate(facingAngle);
          
          // Draw a prominent silver/grey box attached to the back of the pole
          ctx.fillStyle = '#94a3b8'; 
          ctx.fillRect(-4.5, -6, 9, 6);
          
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(-4.5, -6, 9, 6);
          
          // Draw a bright glowing LED indicator on it
          ctx.fillStyle = inter?.isSignalLost ? '#1c1917' : '#22c55e'; // Green if OK, dark if broken
          ctx.beginPath();
          ctx.arc(0, -3, 1.8, 0, Math.PI * 2);
          ctx.fill();
          
          // Glow effect for the green LED
          if (!inter?.isSignalLost) {
            ctx.fillStyle = 'rgba(34, 197, 94, 0.4)';
            ctx.beginPath();
            ctx.arc(0, -3, 3.5, 0, Math.PI * 2);
            ctx.fill();
          }
          
          ctx.restore();
        }

        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.arc(-0.8, -0.8, 1.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.save();
        ctx.translate(headX, headY);
        ctx.rotate(facingAngle);

        // Mounting bracket connector (вынос)
        ctx.fillStyle = '#475569';
        ctx.fillRect(-5.2, -0.8, 5.2, 1.6);

        // Housing box (корпус светоблоков) - restored depth 3.0, 2x narrower width (6.5)
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        safeRoundRect(ctx, -3.0, -3.25, 3.0, 6.5, 0.8);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 0.5;
        ctx.stroke();

        // Flat backing board (plate)
        ctx.fillStyle = '#0a0f1d';
        ctx.beginPath();
        safeRoundRect(ctx, 0, -7.5, 1.8, 15, 1);
        ctx.fill();
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 0.75;
        ctx.stroke();

        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.arc(0.9, 0, 1.5, -Math.PI * 0.35, Math.PI * 0.35); // Masked dark lens background
        ctx.fill();

        ctx.fillStyle = '#020617';
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0.9, 0, 2.2, -Math.PI * 0.45, Math.PI * 0.45);
        ctx.stroke();

        ctx.strokeStyle = '#090d16';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.moveTo(0.9, -3.2);
        ctx.quadraticCurveTo(2.9, 0, 0.9, 3.2);
        ctx.stroke();

        let activeColor = '';
        let auraColorInner = '';
        let auraColorOuter = '';

        if (isRed) {
          activeColor = '#ef4444';
          auraColorInner = 'rgba(239, 68, 68, 0.45)';
          auraColorOuter = 'rgba(239, 68, 68, 0)';
        } else if (isYellow) {
          activeColor = '#eab308';
          auraColorInner = 'rgba(234, 179, 8, 0.45)';
          auraColorOuter = 'rgba(234, 179, 8, 0)';
        } else if (isGreen) {
          activeColor = '#22c55e';
          auraColorInner = 'rgba(34, 197, 94, 0.45)';
          auraColorOuter = 'rgba(34, 197, 94, 0)';
        }

        if (activeColor) {
          const auraGrad = ctx.createRadialGradient(0.9, 0, 1, 3.7, 0, 16);
          auraGrad.addColorStop(0, auraColorInner);
          auraGrad.addColorStop(0.5, auraColorInner.replace('0.45', '0.2'));
          auraGrad.addColorStop(1, auraColorOuter);

          ctx.fillStyle = auraGrad;
          ctx.beginPath();
          ctx.moveTo(0.9, 0);
          ctx.arc(0.9, 0, 16, -Math.PI * 0.42, Math.PI * 0.42);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = activeColor;
          ctx.beginPath();
          ctx.arc(0.9, 0, 1.6, -Math.PI * 0.35, Math.PI * 0.35);
          ctx.fill();
        }
        ctx.restore();

        ctx.save();
        ctx.translate(pedHeadX, pedHeadY);
        ctx.rotate(pedFacingAngle);

        // Mounting bracket connector (вынос)
        ctx.fillStyle = '#475569';
        ctx.fillRect(-3.8, -0.6, 3.8, 1.2);

        // Housing box (корпус светоблоков) - restored depth 2.0, 2x narrower width (3.8)
        ctx.fillStyle = '#1e293b';
        ctx.beginPath();
        safeRoundRect(ctx, -2.0, -1.9, 2.0, 3.8, 0.6);
        ctx.fill();
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 0.4;
        ctx.stroke();

        // Flat backing board (plate)
        ctx.fillStyle = '#0a0f1d';
        ctx.beginPath();
        safeRoundRect(ctx, 0, -4.5, 1.8, 9, 1);
        ctx.fill();
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 0.6;
        ctx.stroke();

        ctx.strokeStyle = '#020617';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(0.9, 0, 2.0, -Math.PI * 0.4, Math.PI * 0.4);
        ctx.stroke();

        const isPedWalk = pedSignal === 'walk';
        const pedColor = isPedWalk ? '#22c55e' : '#ef4444';
        const pedAuraInner = isPedWalk ? 'rgba(34, 197, 94, 0.5)' : 'rgba(239, 68, 68, 0.5)';
        const pedAuraOuter = isPedWalk ? 'rgba(34, 197, 94, 0)' : 'rgba(239, 68, 68, 0)';

        const pedAuraGrad = ctx.createRadialGradient(0.9, 0, 0.5, 2.5, 0, 10);
        pedAuraGrad.addColorStop(0, pedAuraInner);
        pedAuraGrad.addColorStop(1, pedAuraOuter);

        ctx.fillStyle = pedAuraGrad;
        ctx.beginPath();
        ctx.moveTo(0.9, 0);
        ctx.arc(0.9, 0, 10, -Math.PI * 0.38, Math.PI * 0.38);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = pedColor;
        ctx.beginPath();
        ctx.arc(0.9, 0, 1.2, -Math.PI * 0.35, Math.PI * 0.35); // Masked pedestrian signal!
        ctx.fill();
        ctx.restore();
      }

      ctx.restore();
    }
  }

  // --- PUDDLES (Continuous liquid -> brittle freezing crust -> solid cracked ice) ---
  private renderPuddles(puddles: Puddle[], minX: number, minY: number, maxX: number, maxY: number, freezeProgress: number = 0) {
    const ctx = this.ctx;
    const freeze = Math.max(0, Math.min(1, freezeProgress));
    const puddleStart = Math.max(0, puddles.length - performanceConfig.puddlesLimit);
    for (let pi = puddleStart; pi < puddles.length; pi++) {
      const p = puddles[pi];
      const cullMargin = Math.max(p.radiusX || 16, p.radiusY || 16) + 24;
      if (p.x + cullMargin < minX || p.x - cullMargin > maxX || p.y + cullMargin < minY || p.y - cullMargin > maxY) continue;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);

      const rX = Math.max(0.5, p.radiusX);
      const rY = Math.max(0.5, p.radiusY);
      const seed = hashString(p.id);

      if (freeze >= 0.75) {
        // =====================================================================
        // SOLID FROZEN PUDDLE (НАЛЕДЬ / ТОНКИЙ ЛЁД НА ДОРОГЕ)
        // =====================================================================
        const solidK = Math.min(1, 0.72 + (freeze - 0.75) * 1.12);
        const grad = safeRadialGradient(ctx, -rX * 0.1, -rY * 0.1, 0, 0, 0, rX);
        grad.addColorStop(0, `rgba(219, 234, 254, ${(0.68 * solidK).toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(186, 230, 253, ${(0.48 * solidK).toFixed(3)})`);
        grad.addColorStop(0.88, `rgba(71, 85, 105, ${(0.45 * solidK).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(71, 85, 105, 0)');

        ctx.fillStyle = grad;
        this.drawOrganicBlob(ctx, rX, rY, seed);
        ctx.fill();

        // Crystalline stress fractures (паутина трещин на льду)
        ctx.strokeStyle = `rgba(255, 255, 255, ${(0.65 * solidK).toFixed(3)})`;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        for (let c = 0; c < 3; c++) {
          const crackAngle = (seed * 1.7 + c * 2.1) % (Math.PI * 2);
          let cx = Math.cos(crackAngle) * rX * 0.12;
          let cy = Math.sin(crackAngle) * rY * 0.12;
          ctx.moveTo(cx, cy);
          for (let s = 0; s < 4; s++) {
            const segAngle = crackAngle + (Math.sin(seed + s * 2.3) * 0.6);
            const segLen = (rX / 4) * 0.7;
            cx += Math.cos(segAngle) * segLen;
            cy += Math.sin(segAngle) * segLen;
            ctx.lineTo(cx, cy);
          }
        }
        ctx.stroke();

        // Trapped frozen air bubbles
        ctx.fillStyle = `rgba(255, 255, 255, ${(0.55 * solidK).toFixed(3)})`;
        for (let b = 0; b < 5; b++) {
          const bx = Math.sin(seed + b * 2.3) * rX * 0.6;
          const by = Math.cos(seed + b * 3.7) * rY * 0.6;
          const bRad = 0.8 + Math.abs(Math.sin(b * 1.7)) * 1.3;
          ctx.beginPath();
          ctx.arc(bx, by, bRad, 0, Math.PI * 2);
          ctx.fill();
        }

        // Glaze ice glossy specular reflection
        ctx.fillStyle = `rgba(255, 255, 255, ${(0.62 * solidK).toFixed(3)})`;
        ctx.beginPath();
        safeEllipse(ctx, -rX * 0.25, -rY * 0.2, rX * 0.35, rY * 0.14, -0.2, 0, Math.PI * 2);
        ctx.fill();

        // Frosted white perimeter ring
        ctx.strokeStyle = 'rgba(241, 245, 249, 0.42)';
        ctx.lineWidth = 1.0;
        this.drawOrganicBlob(ctx, rX * 0.96, rY * 0.96, seed);
        ctx.stroke();
      } else {
        // Natural shallow rainwater: darkened wet asphalt floor + subtle slate sky tint
        const sunState = getCurrentSunShadowState();
        const dayVis = Math.max(0.24, 1 - (sunState.isNight ? 0.85 : 0) * 0.72);
        const crustT = freeze > 0.22 ? Math.min(1, (freeze - 0.22) / 0.53) : 0;

        ctx.save();
        ctx.scale(rX, rY);
        const grad = safeRadialGradient(ctx, -0.08 * sunState.sunDirX, -0.08 * sunState.sunDirY, 0, 0, 0, 1);
        grad.addColorStop(0, `rgba(${Math.round(20 * dayVis)}, ${Math.round(30 * dayVis)}, ${Math.round(42 * dayVis)}, 0.36)`);
        grad.addColorStop(0.62, `rgba(${Math.round(16 * dayVis)}, ${Math.round(24 * dayVis)}, ${Math.round(34 * dayVis)}, 0.40)`);
        grad.addColorStop(0.88, 'rgba(10, 14, 20, 0.44)');
        grad.addColorStop(1, 'rgba(10, 14, 20, 0)');

        ctx.fillStyle = grad;
        this.drawOrganicBlob(ctx, 1, 1, seed);
        ctx.fill();
        ctx.restore();

        // Attenuate liquid ripples as thin ice crust stiffens the surface
        this.drawLiquidSurfaceFx(ctx, rX, rY, seed, Math.max(0.18, 1 - crustT * 0.82), { x: p.x, y: p.y, angle: p.angle });

        // Transitional freezing crust (0.22..0.75): frosted edge needles closing inward over liquid core
        if (crustT > 0.01) {
          const rimGrad = safeRadialGradient(ctx, 0, 0, rX * Math.max(0.08, 0.66 - crustT * 0.52), 0, 0, rX);
          rimGrad.addColorStop(0, `rgba(203, 224, 245, ${(crustT * 0.22).toFixed(3)})`);
          rimGrad.addColorStop(0.65, `rgba(219, 234, 254, ${(0.18 + crustT * 0.36).toFixed(3)})`);
          rimGrad.addColorStop(0.92, `rgba(241, 245, 249, ${(0.22 + crustT * 0.34).toFixed(3)})`);
          rimGrad.addColorStop(1, 'rgba(241, 245, 249, 0)');
          ctx.fillStyle = rimGrad;
          this.drawOrganicBlob(ctx, rX, rY, seed);
          ctx.fill();

          ctx.strokeStyle = `rgba(241, 245, 249, ${(0.16 + crustT * 0.28).toFixed(3)})`;
          ctx.lineWidth = 0.8 + crustT * 0.5;
          this.drawOrganicBlob(ctx, rX * 0.95, rY * 0.95, seed);
          ctx.stroke();
        }
      }

      ctx.restore();
    }
  }

  /**
   * Renders the exact GPU Material G-Buffer (`this.materialCanvas`) in world space:
   * - R channel encodes discrete Material ID:
   *     0   = MAT_OCCLUDER (Vehicles, Roofs, Buildings, Bridges, Piers, Boulders, Trees, Props, Humans, Sand)
   *     32  = MAT_EARTH (Natural ground, grass, fields, snow-covered soil)
   *     64  = MAT_DIRT (Dirt/gravel roads, unpaved tracks, muddy riverbanks)
   *     96  = MAT_CONCRETE (Sidewalks, concrete slabs, industrial/garage aprons)
   *     128 = MAT_ASPHALT (Paved asphalt roads, intersections, parkings, gas station apron)
   *     160 = MAT_WATER_BODY (River "Быстрица", Salt Lakes, Park Fountain basin)
   *     192 = MAT_PUDDLE_WATER (Road/ground water puddles & spilled water stains)
   *     224 = MAT_LIQUID_A (Hydrocarbons, oils, spirits, fermented liquids: sub 0..7 in B>>5)
   *     255 = MAT_LIQUID_B (Glycols, sewage, blood, brake/washer fluid, dairy, coffee/tea, detergent: sub 0..7 in B>>5)
   * - G channel encodes continuous surface parameter:
   *     For fluids (192..255): radial film/pool thickness (1.0 at center -> 0.04 at outer meniscus rim)
   *     For asphalt/dirt roads (64, 128): tire-polished wheel track weight (0.55 on crown -> 0.92 in wheel ruts)
   * - B channel encodes fluid alpha/opacity (for 192: 0..255; for 224/255: sub*32 + alphaLevel[4..30])
   */
  private renderMaterialStaticRegion(
    ctx: CanvasRenderingContext2D,
    world: GameWorld,
    sidewalks: SidewalkBlock[],
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ) {
    // The hardcoded ground below belongs to Flatbody; other (smaller) maps must not draw it.
    const flatbodyStatics = hasFlatbodyStatics(world);
    // 1b. Agricultural Field Biomes & Silica Sand / Salt Shores (MAT_EARTH = 32, G encodes sub-biome)
    const agParcels = [
      { x: 10300, y: 1200, w: 6100, h: 2500, g: 160 },
      { x: 10300, y: 4300, w: 6100, h: 2600, g: 32 },
      { x: 17000, y: 1200, w: 5400, h: 2500, g: 160 },
      { x: 17000, y: 4300, w: 5400, h: 2600, g: 160 },
      { x: 23000, y: 1200, w: 4600, h: 2500, g: 32 },
      { x: 23000, y: 4300, w: 4600, h: 2600, g: 160 },
      { x: 28200, y: 1200, w: 6200, h: 2500, g: 160 },
      { x: 28200, y: 4300, w: 6200, h: 2600, g: 160 }
    ];
    for (let pi = 0; flatbodyStatics && pi < agParcels.length; pi++) {
      const fp = agParcels[pi];
      if (fp.x + fp.w >= minX && fp.x <= maxX && fp.y + fp.h >= minY && fp.y <= maxY) {
        ctx.fillStyle = `rgb(32, ${fp.g}, 128)`;
        ctx.fillRect(fp.x, fp.y, fp.w, fp.h);
      }
    }
    // (Square salt lake water bodies and shore rectangles removed)

    // 3. Industrial Concrete Yard & Garage Cooperative Grounds
    if (flatbodyStatics && maxX >= 5600 && minX <= 8000 && maxY >= 0 && minY <= 3300) {
      ctx.fillStyle = 'rgb(96, 150, 128)';
      ctx.fillRect(5600, 0, 2400, 3300);
    }
    const gskZones = [
      { x1: 70, y1: 870, x2: 730, y2: 1545 },
      { x1: 70, y1: 1655, x2: 730, y2: 2330 },
      { x1: 865, y1: 870, x2: 1535, y2: 1545 }
    ];
    for (const z of gskZones) {
      if (z.x2 >= minX && z.x1 <= maxX && z.y2 >= minY && z.y1 <= maxY) {
        ctx.fillStyle = 'rgb(64, 82, 128)';
        ctx.fillRect(z.x1, z.y1, z.x2 - z.x1, z.y2 - z.y1);
      }
    }

    // 4. Sidewalks (MAT_CONCRETE = 96)
    ctx.fillStyle = 'rgb(96, 150, 128)';
    for (let i = 0; i < sidewalks.length; i++) {
      const sw = sidewalks[i];
      if (sw.x + sw.width < minX || sw.x > maxX || sw.y + sw.height < minY || sw.y > maxY) continue;
      ctx.fillRect(sw.x, sw.y, sw.width, sw.height);
    }

    // 4b. Static Driveways (MAT_DIRT / MAT_ASPHALT)
    if (world.driveways) {
      for (let i = 0; i < world.driveways.length; i++) {
        const dw = world.driveways[i];
        if (dw.x + dw.width < minX || dw.x > maxX || dw.y + dw.height < minY || dw.y > maxY) continue;
        if (dw.type === 'dirt') ctx.fillStyle = 'rgb(64, 145, 128)';
        else if (dw.type === 'gravel') ctx.fillStyle = 'rgb(64, 80, 128)';
        else ctx.fillStyle = 'rgb(128, 175, 128)';
        ctx.fillRect(dw.x, dw.y, dw.width, dw.height);
      }
    }

    // 5. Gas Station Asphalt Lot, Entrance/Exit Driveways & Concrete Pump Island Pad
    if (flatbodyStatics && maxX >= 4848 && minX <= 5504 && maxY >= 4848 && minY <= 5560) {
      ctx.fillStyle = 'rgb(128, 175, 128)';
      ctx.fillRect(4940, 4900, 520, 580);
      // West entrance flared driveway
      ctx.beginPath();
      ctx.moveTo(4848, 4940);
      ctx.lineTo(4944, 4900);
      ctx.lineTo(4944, 5160);
      ctx.lineTo(4848, 5120);
      ctx.closePath();
      ctx.fill();
      // South exit driveway
      ctx.fillRect(5000, 5476, 70, 76);
      // Reinforced concrete pump island pad (MAT_CONCRETE = 96)
      ctx.fillStyle = 'rgb(96, 150, 128)';
      ctx.fillRect(
        GAS_STATION_CONFIG.canopyX - 10,
        GAS_STATION_CONFIG.canopyY - 10,
        GAS_STATION_CONFIG.canopyW + 20,
        GAS_STATION_CONFIG.canopyH + 20
      );
    }

    // 6. Roads (Horizontal, Vertical, Curved Bezier & Diagonal) & Tire-Polished Wheel Tracks
    ctx.lineCap = 'butt';
    const roads = world.roads || [];
    for (let i = 0; i < roads.length; i++) {
      const road = roads[i];
      if (road.isRoundabout) continue;
      const rw = road.width || 60;
      const surfT = (road as any).surfaceType;
      const isDirtRoad = !!road.isDirt || !!road.isGravel || surfT === 'dirt' || surfT === 'gravel' || rw <= 28;
      const dirtG = (road.isGravel || surfT === 'gravel') ? 80 : 145;

      if (road.curvePoints && road.curvePoints.length > 1) {
        const pts = road.curvePoints;
        const n = pts.length;
        const halfW = rw * 0.5;
        if (road._minX === undefined) {
          let minPX = Infinity, maxPX = -Infinity, minPY = Infinity, maxPY = -Infinity;
          for (let pi = 0; pi < n; pi++) {
            if (pts[pi].x < minPX) minPX = pts[pi].x;
            if (pts[pi].x > maxPX) maxPX = pts[pi].x;
            if (pts[pi].y < minPY) minPY = pts[pi].y;
            if (pts[pi].y > maxPY) maxPY = pts[pi].y;
          }
          road._minX = minPX;
          road._maxX = maxPX;
          road._minY = minPY;
          road._maxY = maxPY;
        }
        if (road._maxX! + halfW + 16 < minX || road._minX! - halfW - 16 > maxX || road._maxY! + halfW + 16 < minY || road._minY! - halfW - 16 > maxY) continue;

        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (isDirtRoad) {
          ctx.strokeStyle = `rgb(64, ${dirtG}, 128)`;
          ctx.lineWidth = rw + 4;
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let pi = 1; pi < n; pi++) ctx.lineTo(pts[pi].x, pts[pi].y);
          ctx.stroke();
        } else {
          ctx.strokeStyle = 'rgb(64, 85, 128)';
          ctx.lineWidth = rw + 12;
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let pi = 1; pi < n; pi++) ctx.lineTo(pts[pi].x, pts[pi].y);
          ctx.stroke();

          ctx.strokeStyle = 'rgb(128, 135, 128)';
          ctx.lineWidth = rw;
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let pi = 1; pi < n; pi++) ctx.lineTo(pts[pi].x, pts[pi].y);
          ctx.stroke();

          ensureCurveScratchCapacity(n);
          const lx = scratchCurveLeftX;
          const ly = scratchCurveLeftY;
          const rx = scratchCurveRightX;
          const ry = scratchCurveRightY;
          const laneOff = rw * 0.24;
          for (let pi = 0; pi < n; pi++) {
            let pdx = 0, pdy = 0;
            if (pi === 0) { pdx = pts[1].x - pts[0].x; pdy = pts[1].y - pts[0].y; }
            else if (pi === n - 1) { pdx = pts[n - 1].x - pts[n - 2].x; pdy = pts[n - 1].y - pts[n - 2].y; }
            else { pdx = pts[pi + 1].x - pts[pi - 1].x; pdy = pts[pi + 1].y - pts[pi - 1].y; }
            const plen = Math.hypot(pdx, pdy) || 1;
            const pnx = -pdy / plen;
            const pny = pdx / plen;
            lx[pi] = pts[pi].x - pnx * laneOff;
            ly[pi] = pts[pi].y - pny * laneOff;
            rx[pi] = pts[pi].x + pnx * laneOff;
            ry[pi] = pts[pi].y + pny * laneOff;
          }
          ctx.strokeStyle = 'rgb(128, 235, 128)';
          ctx.lineWidth = Math.max(8, rw * 0.22);
          ctx.beginPath();
          ctx.moveTo(lx[0], ly[0]);
          for (let pi = 1; pi < n; pi++) ctx.lineTo(lx[pi], ly[pi]);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(rx[0], ry[0]);
          for (let pi = 1; pi < n; pi++) ctx.lineTo(rx[pi], ry[pi]);
          ctx.stroke();
        }
        ctx.lineCap = 'butt';
        ctx.lineJoin = 'miter';
        continue;
      }

      if (road._minX === undefined) {
        road._minX = Math.min(road.x1, road.x2);
        road._maxX = Math.max(road.x1, road.x2);
        road._minY = Math.min(road.y1, road.y2);
        road._maxY = Math.max(road.y1, road.y2);
      }
      const margin = rw * 0.5 + 20;
      if (road._maxX! + margin < minX || road._minX! - margin > maxX || road._maxY! + margin < minY || road._minY! - margin > maxY) continue;

      const dx = road.x2 - road.x1;
      const dy = road.y2 - road.y1;
      const len = Math.hypot(dx, dy);
      if (len < 0.5) continue;

      const isAxisAligned = road.direction === 'horizontal' || road.direction === 'vertical';
      ctx.save();
      if (!isAxisAligned) {
        ctx.translate(road.x1, road.y1);
        ctx.rotate(Math.atan2(dy, dx));
      }
      const xStart = isAxisAligned ? road.x1 : 0;
      const yStart = isAxisAligned ? road.y1 : 0;
      const xEnd = isAxisAligned ? road.x2 : len;
      const yEnd = isAxisAligned ? road.y2 : 0;
      const uLen = isAxisAligned ? len : len;
      const nx = isAxisAligned ? -dy / uLen : 0;
      const ny = isAxisAligned ? dx / uLen : 1;

      if (isDirtRoad) {
        ctx.strokeStyle = `rgb(64, ${dirtG}, 128)`;
        ctx.lineWidth = rw + 4;
        ctx.beginPath();
        ctx.moveTo(xStart, yStart);
        ctx.lineTo(xEnd, yEnd);
        ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgb(64, 85, 128)';
        ctx.lineWidth = rw + 12;
        ctx.beginPath();
        ctx.moveTo(xStart, yStart);
        ctx.lineTo(xEnd, yEnd);
        ctx.stroke();

        ctx.strokeStyle = 'rgb(128, 135, 128)';
        ctx.lineWidth = rw;
        ctx.beginPath();
        ctx.moveTo(xStart, yStart);
        ctx.lineTo(xEnd, yEnd);
        ctx.stroke();

        const laneOff = rw * 0.24;
        ctx.strokeStyle = 'rgb(128, 235, 128)';
        ctx.lineWidth = Math.max(8, rw * 0.22);
        ctx.beginPath();
        ctx.moveTo(xStart + nx * laneOff, yStart + ny * laneOff);
        ctx.lineTo(xEnd + nx * laneOff, yEnd + ny * laneOff);
        ctx.moveTo(xStart - nx * laneOff, yStart - ny * laneOff);
        ctx.lineTo(xEnd - nx * laneOff, yEnd - ny * laneOff);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 7. Intersections, Roundabouts & Parking Lots (MAT_ASPHALT = 128)
    ctx.fillStyle = 'rgb(128, 180, 128)';
    if (world.intersections) {
      const junctionShapes = getJunctionShapes(world);
      for (let i = 0; i < world.intersections.length; i++) {
        const inter = world.intersections[i];
        if (inter.x + inter.width < minX || inter.x - inter.width > maxX || inter.y + inter.height < minY || inter.y - inter.height > maxY) continue;
        if (junctionShapes.has(inter.id)) continue;
        ctx.fillRect(inter.x - inter.width * 0.5, inter.y - inter.height * 0.5, inter.width, inter.height);
      }
      for (const shape of junctionShapes.values()) {
        if (shape.maxX < minX || shape.minX > maxX || shape.maxY < minY || shape.minY > maxY) continue;
        ctx.beginPath();
        ctx.moveTo(shape.outline[0], shape.outline[1]);
        for (let k = 2; k < shape.outline.length; k += 2) ctx.lineTo(shape.outline[k], shape.outline[k + 1]);
        ctx.closePath();
        ctx.fill();
      }
    }
    if (world.roundabouts) {
      for (let i = 0; i < world.roundabouts.length; i++) {
        const rb = world.roundabouts[i];
        const pad = rb.radius + 10;
        if (rb.x + pad < minX || rb.x - pad > maxX || rb.y + pad < minY || rb.y - pad > maxY) continue;
        ctx.fillStyle = 'rgb(128, 135, 128)';
        ctx.beginPath();
        safeArc(ctx, rb.x, rb.y, rb.radius, 0, Math.PI * 2);
        ctx.fill();
        for (const poly of getRoundaboutMouthGeometry(rb, world.roads).fills) {
          ctx.beginPath();
          ctx.moveTo(poly[0], poly[1]);
          for (let pi = 2; pi < poly.length; pi += 2) ctx.lineTo(poly[pi], poly[pi + 1]);
          ctx.closePath();
          ctx.fill();
        }

        const midR = (rb.radius + rb.innerRadius) * 0.5;
        ctx.strokeStyle = 'rgb(128, 235, 128)';
        ctx.lineWidth = Math.max(10, (rb.radius - rb.innerRadius) * 0.45);
        ctx.beginPath();
        safeArc(ctx, rb.x, rb.y, midR, 0, Math.PI * 2);
        ctx.stroke();

        ctx.fillStyle = 'rgb(32, 160, 128)';
        ctx.beginPath();
        safeArc(ctx, rb.x, rb.y, rb.innerRadius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = 'rgb(128, 180, 128)';
    }
    if (world.parkings) {
      for (let i = 0; i < world.parkings.length; i++) {
        const pk = world.parkings[i];
        if (pk.x + pk.width < minX || pk.x > maxX || pk.y + pk.height < minY || pk.y > maxY) continue;
        ctx.fillRect(pk.x, pk.y, pk.width, pk.height);
      }
    }

    // 7b. Railway Concrete Platforms (MAT_CONCRETE = 96)
    if (world.railwayPlatforms) {
      ctx.fillStyle = 'rgb(96, 150, 128)';
      for (let i = 0; i < world.railwayPlatforms.length; i++) {
        const plat = world.railwayPlatforms[i];
        if (plat.x + plat.width < minX || plat.x > maxX || plat.y + plat.height < minY || plat.y > maxY) continue;
        ctx.fillRect(plat.x, plat.y, plat.width, plat.height);
      }
    }

    // 8. River "Быстрица" Channel, Banks, Boulders, Bridge & Piers
    renderRiverMaterialMask(ctx, minX, minY, maxX, maxY);

    // 9b. Garage Cooperative Static Alley Puddles (MAT_PUDDLE_WATER = 192)
    for (const z of gskZones) {
      if (z.x2 < minX || z.x1 > maxX || z.y2 < minY || z.y1 > maxY) continue;
      const alleyPuddles = [
        { x: z.x1 + 160, y: z.y1 + 120, rx: 18, ry: 9, angle: 0.1 },
        { x: z.x1 + 420, y: z.y1 + 115, rx: 24, ry: 11, angle: -0.05 },
        { x: z.x1 + 270, y: z.y1 + 305, rx: 22, ry: 10, angle: 0.15 },
        { x: z.x1 + 540, y: z.y1 + 310, rx: 20, ry: 10, angle: -0.2 },
        { x: z.x1 + 210, y: z.y1 + 495, rx: 26, ry: 12, angle: 0.05 },
        { x: z.x1 + 480, y: z.y1 + 500, rx: 22, ry: 9, angle: 0.1 }
      ];
      for (const ap of alleyPuddles) {
        if (ap.x + ap.rx < minX || ap.x - ap.rx > maxX || ap.y + ap.ry < minY || ap.y - ap.ry > maxY) continue;
        ctx.save();
        ctx.translate(ap.x, ap.y);
        ctx.rotate(ap.angle);
        ctx.scale(ap.rx, ap.ry);
        const grad = safeRadialGradient(ctx, 0, 0, 0, 0, 0, 1);
        grad.addColorStop(0.0, 'rgb(192, 230, 220)');
        grad.addColorStop(0.68, 'rgb(192, 150, 220)');
        grad.addColorStop(0.92, 'rgb(192, 32, 220)');
        grad.addColorStop(1.0, 'rgb(192, 10, 220)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(0, 0, 1, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
  }

  private renderMaterialBuffer(
    world: GameWorld,
    player: Player,
    camera: Camera,
    shakeX: number,
    shakeY: number,
    visibleBuildings: Building[],
    visibleVehicles: Vehicle[],
    visiblePedestrians: Pedestrian[],
    vpTrees: Tree[],
    vpProps: StreetProp[],
    vpSidewalks: SidewalkBlock[],
    remotePlayers: RemotePlayerState[],
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ) {
    const ctx = this.materialCtx;
    const matScale = this.getMaterialBufferScale();
    const targetMatW = Math.max(1, Math.round(this.width * matScale));
    const targetMatH = Math.max(1, Math.round(this.height * matScale));
    if (this.materialCanvas.width !== targetMatW || this.materialCanvas.height !== targetMatH) {
      this.materialCanvas.width = targetMatW;
      this.materialCanvas.height = targetMatH;
    }
    const msX = this.materialCanvas.width / Math.max(1, this.width);
    const msY = this.materialCanvas.height / Math.max(1, this.height);

    ctx.setTransform(msX, 0, 0, msY, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.globalCompositeOperation = 'source-over';

    // 1. Base Terrain: Natural Meadow / Steppe Grass (MAT_EARTH = 32, G = 128 -> matParam = 0.502)
    ctx.fillStyle = 'rgb(32, 128, 128)';
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.save();
    ctx.translate(this.width / 2, this.height / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.rotate(-camera.angle - Math.PI / 2);
    ctx.translate(-camera.x + shakeX, -camera.y + shakeY);

    const startChunkX = Math.floor(minX / this.chunkSize);
    const endChunkX = Math.floor(maxX / this.chunkSize);
    const startChunkY = Math.floor(minY / this.chunkSize);
    const endChunkY = Math.floor(maxY / this.chunkSize);

    for (let cx = startChunkX; cx <= endChunkX; cx++) {
      for (let cy = startChunkY; cy <= endChunkY; cy++) {
        const matChunk = this.getMaterialChunkCanvas(cx, cy, world);
        ctx.drawImage(matChunk, cx * this.chunkSize, cy * this.chunkSize, this.chunkSize, this.chunkSize);
      }
    }

    // 8b. Tire SkidMarks, Dual Rear Ruts & 3D Offroad/Snow Wheel Ruts encoded into uMat.b (> 134 -> 0.525..1.0)
    // Width-stratified batched paths + dual-channel spacing so GPU PostFX computes true 3D wall normals and wet reflections
    if (world.skidMarks && world.skidMarks.length > 0) {
      const smStart = Math.max(0, world.skidMarks.length - performanceConfig.skidMarksLimit);
      ctx.lineCap = 'butt';
      const drawBatchedBucket = (
        style: string,
        lineW: number,
        predicate: (sm: GameWorld['skidMarks'][number]) => boolean
      ) => {
        let count = 0;
        ctx.beginPath();
        for (let i = smStart; i < world.skidMarks.length; i++) {
          const sm = world.skidMarks[i];
          if (sm.alpha < 0.08) continue;
          if (Math.max(sm.x1, sm.x2) < minX - 12 || Math.min(sm.x1, sm.x2) > maxX + 12 ||
              Math.max(sm.y1, sm.y2) < minY - 12 || Math.min(sm.y1, sm.y2) > maxY + 12) continue;
          if (!predicate(sm)) continue;
          if (sm.isDual) {
            const dx = sm.x2 - sm.x1;
            const dy = sm.y2 - sm.y1;
            const segLen = Math.hypot(dx, dy);
            if (segLen > 0.2) {
              const nx = -dy / segLen;
              const ny = dx / segLen;
              const off = sm.width * 0.5 + (sm.dualGap ?? 1.25) * 0.5;
              ctx.moveTo(sm.x1 - nx * off, sm.y1 - ny * off);
              ctx.lineTo(sm.x2 - nx * off, sm.y2 - ny * off);
              ctx.moveTo(sm.x1 + nx * off, sm.y1 + ny * off);
              ctx.lineTo(sm.x2 + nx * off, sm.y2 + ny * off);
              count += 2;
            }
          } else {
            ctx.moveTo(sm.x1, sm.y1);
            ctx.lineTo(sm.x2, sm.y2);
            count++;
          }
        }
        if (count > 0) {
          ctx.lineWidth = lineW;
          ctx.strokeStyle = style;
          ctx.stroke();
        }
      };

      const isDeep = (sm: GameWorld['skidMarks'][number]) =>
        !!((sm.depth && sm.depth > 0.04) || sm.trackKind === 'snow_rut' || sm.trackKind === 'compaction' || sm.trackKind === 'rut');
      const isRoadSurf = (sm: GameWorld['skidMarks'][number]) =>
        sm.surfaceType === 'asphalt' || sm.surfaceType === 'concrete';

      // Soft terrain ruts (dry / wet) stratified by tire width (narrow bike/moto vs standard vs tractor/roller)
      drawBatchedBucket('rgb(64, 135, 196)', 2.2, (sm) => isDeep(sm) && !isRoadSurf(sm) && !sm.isWet && sm.width < 3.4);
      drawBatchedBucket('rgb(64, 135, 196)', 4.8, (sm) => isDeep(sm) && !isRoadSurf(sm) && !sm.isWet && sm.width >= 3.4 && sm.width <= 6.2);
      drawBatchedBucket('rgb(64, 135, 196)', 8.2, (sm) => isDeep(sm) && !isRoadSurf(sm) && !sm.isWet && sm.width > 6.2);

      drawBatchedBucket('rgb(64, 210, 210)', 2.2, (sm) => isDeep(sm) && !isRoadSurf(sm) && !!sm.isWet && sm.width < 3.4);
      drawBatchedBucket('rgb(64, 210, 210)', 4.8, (sm) => isDeep(sm) && !isRoadSurf(sm) && !!sm.isWet && sm.width >= 3.4 && sm.width <= 6.2);
      drawBatchedBucket('rgb(64, 210, 210)', 8.2, (sm) => isDeep(sm) && !isRoadSurf(sm) && !!sm.isWet && sm.width > 6.2);

      // Paved road tracks (rubber, wet water tracks, road snow compaction)
      drawBatchedBucket('rgb(128, 235, 202)', 4.8, (sm) => (!isDeep(sm) || isRoadSurf(sm)) && sm.surfaceType !== 'concrete' && sm.width <= 6.2);
      drawBatchedBucket('rgb(128, 235, 202)', 8.2, (sm) => (!isDeep(sm) || isRoadSurf(sm)) && sm.surfaceType !== 'concrete' && sm.width > 6.2);
      drawBatchedBucket('rgb(96, 235, 202)', 4.8, (sm) => (!isDeep(sm) || isRoadSurf(sm)) && sm.surfaceType === 'concrete');
    }

    // 8b-blade. Tractor Blade & Brush Cleared Lanes encoded continuously in uMat.b (240..251) so GPU PostFX reflects residual "накат" vs bare brush finish
    if (world.bladeSwaths && world.bladeSwaths.length > 0) {
      const swaths = world.bladeSwaths;
      ctx.lineCap = 'round';
      const drawBladeMatBucket = (
        style: string,
        predicate: (sw: NonNullable<GameWorld['bladeSwaths']>[number]) => boolean
      ) => {
        const buckets = new Map<number, typeof swaths>();
        for (let i = 0; i < swaths.length; i++) {
          const sw = swaths[i];
          if (Math.max(sw.x1, sw.x2) < minX - 48 || Math.min(sw.x1, sw.x2) > maxX + 48 ||
              Math.max(sw.y1, sw.y2) < minY - 48 || Math.min(sw.y1, sw.y2) > maxY + 48) continue;
          if (!predicate(sw)) continue;
          const wQ = Math.max(8, Math.round(sw.width * 0.5) * 2);
          let arr = buckets.get(wQ);
          if (!arr) {
            arr = [];
            buckets.set(wQ, arr);
          }
          arr.push(sw);
        }
        if (buckets.size === 0) return;
        ctx.strokeStyle = style;
        buckets.forEach((arr, wQ) => {
          ctx.lineWidth = wQ;
          ctx.beginPath();
          for (let i = 0; i < arr.length; i++) {
            const sw = arr[i];
            ctx.moveTo(sw.x1, sw.y1);
            ctx.lineTo(sw.x2, sw.y2);
          }
          ctx.stroke();
        });
      };

      const isBladeNakat = (sw: NonNullable<GameWorld['bladeSwaths']>[number]) =>
        sw.kind === 'snow_clear' && (sw.residual ?? 0.25) > 0.20;
      const isDeepSnowClear = (sw: NonNullable<GameWorld['bladeSwaths']>[number]) =>
        sw.kind === 'brush_snow_sweep' || sw.kind === 'brush_dry_sweep' || (sw.kind === 'snow_clear' && (sw.residual ?? 0.25) <= 0.20);

      // Asphalt: single-pass blade "накат" (B=241) vs deep blade / brush clean sweep (B=250) vs wet slush smear (B=245, G=205)
      drawBladeMatBucket('rgb(128, 130, 241)', (sw) => isBladeNakat(sw) && sw.surfaceType === 'asphalt');
      drawBladeMatBucket('rgb(128, 130, 250)', (sw) => isDeepSnowClear(sw) && sw.surfaceType === 'asphalt');
      drawBladeMatBucket('rgb(128, 205, 245)', (sw) => sw.kind === 'brush_slush_smear' && sw.surfaceType === 'asphalt');

      // Concrete: single-pass blade "накат" vs brush clean vs wet slush smear
      drawBladeMatBucket('rgb(96, 130, 241)', (sw) => isBladeNakat(sw) && sw.surfaceType === 'concrete');
      drawBladeMatBucket('rgb(96, 130, 250)', (sw) => isDeepSnowClear(sw) && sw.surfaceType === 'concrete');
      drawBladeMatBucket('rgb(96, 205, 245)', (sw) => sw.kind === 'brush_slush_smear' && sw.surfaceType === 'concrete');

      // Dirt/Gravel/Grass snow cleared or graded surfaces (matId=2)
      drawBladeMatBucket(
        'rgb(64, 145, 242)',
        (sw) => isBladeNakat(sw) && sw.surfaceType !== 'asphalt' && sw.surfaceType !== 'concrete'
      );
      drawBladeMatBucket(
        'rgb(64, 145, 250)',
        (sw) => ((isDeepSnowClear(sw) || sw.kind === 'brush_slush_smear') && sw.surfaceType !== 'asphalt' && sw.surfaceType !== 'concrete') ||
                 sw.kind === 'grade_earth' || sw.kind === 'grade_gravel'
      );
      // Stripped turf & sand soil (matId=1 earth chernozem G=32, bladeEarthClear B=249)
      drawBladeMatBucket('rgb(32, 32, 249)', (sw) => sw.kind === 'turf_strip' || sw.kind === 'grade_sand');
    }

    // 8c. Footprints in snow/mud/wet encoded into uMat.b for subtle 3D shader relief & specular highlights
    if (world.footprints && world.footprints.length > 0) {
      const fpStart = Math.max(0, world.footprints.length - 500);
      ctx.fillStyle = 'rgb(64, 165, 190)';
      ctx.beginPath();
      let fpCount = 0;
      for (let i = fpStart; i < world.footprints.length; i++) {
        const fp = world.footprints[i];
        if (fp.alpha < 0.08 || (fp.depth < 0.12 && !fp.isWet)) continue;
        if (fp.x < minX || fp.x > maxX || fp.y < minY || fp.y > maxY) continue;
        const r = Math.max(0.9, 1.45 * fp.scale);
        ctx.moveTo(fp.x + r, fp.y);
        ctx.arc(fp.x, fp.y, r, 0, Math.PI * 2);
        fpCount++;
      }
      if (fpCount > 0) ctx.fill();
    }

    // 9. Road & Ground Puddles (MAT_PUDDLE_WATER = 192, G = radial depth/meniscus 255->10, B = alpha)
    if (world.puddles && world.puddles.length > 0) {
      if (!this.matPuddleGrad) {
        const grad = safeRadialGradient(ctx, 0, 0, 0, 0, 0, 1);
        grad.addColorStop(0.0, 'rgb(192, 255, 235)');
        grad.addColorStop(0.62, 'rgb(192, 170, 235)');
        grad.addColorStop(0.86, 'rgb(192, 38, 235)');
        grad.addColorStop(1.0, 'rgb(192, 10, 235)');
        this.matPuddleGrad = grad;
      }
      ctx.fillStyle = this.matPuddleGrad;
      const puddleStart = Math.max(0, world.puddles.length - performanceConfig.puddlesLimit);
      for (let pi = puddleStart; pi < world.puddles.length; pi++) {
        const p = world.puddles[pi];
        const rX = Math.max(0.5, p.radiusX);
        const rY = Math.max(0.5, p.radiusY);
        const cullMargin = Math.max(rX, rY) + 24;
        if (p.x + cullMargin < minX || p.x - cullMargin > maxX || p.y + cullMargin < minY || p.y - cullMargin > maxY) continue;
        const seed = (p as any)._matSeed ?? ((p as any)._matSeed = hashString(p.id));
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle);
        ctx.scale(rX, rY);
        this.drawOrganicBlob(ctx, 1, 1, seed);
        ctx.fill();
        ctx.restore();
      }
    }

    // 10. Fluid Stains: Water (192), Liquid Group A (224 + sub 0..7 in B), Liquid Group B (255 + sub 0..7 in B)
    if (world.stains && world.stains.length > 0) {
      const matSnowCover = world.snowCover ?? 0;
      const stainStart = Math.max(0, world.stains.length - performanceConfig.stainsLimit);
      for (let si = stainStart; si < world.stains.length; si++) {
        const stain = world.stains[si];
        if (stain.type === 'sand' || stain.type === 'soil' || stain.type === 'snow_footprint') continue; // Solid mounds & snow impressions are not liquids
        const pad = 34 + stain.radius * 1.1;
        if (stain.x < minX - pad || stain.x > maxX + pad || stain.y < minY - pad || stain.y > maxY + pad) continue;
        const baseSurf = stain.surfaceType || 'asphalt';
        const effSurf = (baseSurf !== 'ice' && baseSurf !== 'water' && matSnowCover > 0.35) ? 'snow' : baseSurf;
        const { rx, ry, rough, filmAngle } = this.getStainShapeParams(stain, effSurf);
        const thin = stain.radius > 3 ? Math.max(0.55, Math.sqrt(3.2 / stain.radius)) : 1;
        const baseAlpha = typeof stain.alpha === 'number' && isFinite(stain.alpha) ? Math.max(0, Math.min(1, stain.alpha)) : 0.85;
        const isOilyOrThick = stain.type === 'oil' || stain.type === 'diesel' || stain.type === 'culinary_oil' || stain.type === 'blood' || stain.type === 'juice_sauce';
        const surfAlphaMult =
          effSurf === 'grass' ? (isOilyOrThick ? 0.65 : 0.48) :
          effSurf === 'gravel_road' ? (isOilyOrThick ? 0.72 : 0.56) :
          effSurf === 'dirt_road' ? (isOilyOrThick ? 0.72 : 0.55) :
          effSurf === 'sand' ? (isOilyOrThick ? 0.66 : 0.48) :
          effSurf === 'mud' ? (isOilyOrThick ? 0.82 : 0.48) : 1.0;
        const stainAlpha = Math.min(0.95, baseAlpha * thin * surfAlphaMult);
        if (stainAlpha <= 0.01) continue;

        const seed = (stain as any)._matSeed ?? ((stain as any)._matSeed = hashString(stain.id));

        ctx.save();
        ctx.translate(stain.x, stain.y);
        if (filmAngle !== 0) ctx.rotate(filmAngle);
        ctx.scale(Math.max(0.5, rx), Math.max(0.5, ry));

        let matR = 192;
        let subId = 0;
        switch (stain.type) {
          case 'water': matR = 192; subId = 0; break;
          // Group A (R = 224): hydrocarbons, oils, alcohols, fermented, juices
          case 'fuel': matR = 224; subId = 0; break;
          case 'diesel': matR = 224; subId = 1; break;
          case 'oil': matR = 224; subId = 2; break;
          case 'culinary_oil': matR = 224; subId = 3; break;
          case 'alcohol': matR = 224; subId = 4; break;
          case 'wine': matR = 224; subId = 5; break;
          case 'beer': matR = 224; subId = 6; break;
          case 'juice_sauce': matR = 224; subId = 7; break;
          // Group B (R = 255): glycols, biological, technical, colloidal, infusions, surfactant
          case 'coolant': matR = 255; subId = 0; break;
          case 'sewage': matR = 255; subId = 1; break;
          case 'blood': matR = 255; subId = 2; break;
          case 'brake_fluid': matR = 255; subId = 3; break;
          case 'washer_fluid': matR = 255; subId = 4; break;
          case 'milk': matR = 255; subId = 5; break;
          case 'coffee_tea': matR = 255; subId = 6; break;
          case 'detergent': matR = 255; subId = 7; break;
          default: matR = 192; subId = 0; break;
        }

        // Quantize alpha into 8 cached unit-radius radial gradients to avoid createRadialGradient allocations per frame
        const alphaStep = Math.max(1, Math.min(8, Math.round(stainAlpha * 8)));
        const gradKey = `${matR}_${subId}_${alphaStep}`;
        let grad = this.matStainGradCache.get(gradKey);
        if (!grad) {
          const alphaB = matR === 192
            ? Math.max(16, Math.min(255, alphaStep * 32 - 1))
            : subId * 32 + Math.min(30, Math.max(4, Math.round((alphaStep / 8) * 30)));
          grad = safeRadialGradient(ctx, 0, 0, 0, 0, 0, 1);
          grad.addColorStop(0.0, `rgb(${matR}, 255, ${alphaB})`);
          grad.addColorStop(0.55, `rgb(${matR}, 180, ${alphaB})`);
          grad.addColorStop(0.84, `rgb(${matR}, 75, ${alphaB})`);
          grad.addColorStop(1.0, `rgb(${matR}, 14, ${alphaB})`);
          this.matStainGradCache.set(gradKey, grad);
        }
        ctx.fillStyle = grad;
        this.drawOrganicBlob(ctx, 1, 1, seed, rough);
        ctx.fill();
        ctx.restore();
      }
    }

    // =========================================================================
    // 11. SOLID OCCLUDERS (destination-out clears alpha -> 0 so AA borders
    // never bleed into intermediate Earth/Dirt/Concrete/Water RGB material IDs!)
    // =========================================================================
    ctx.globalCompositeOperation = 'destination-out';
    ctx.fillStyle = 'rgba(0, 0, 0, 1)';
    ctx.strokeStyle = 'rgba(0, 0, 0, 1)';

    // 11a. Sand mounds on ground
    if (world.stains && world.stains.length > 0) {
      const stainStart = Math.max(0, world.stains.length - performanceConfig.stainsLimit);
      for (let si = stainStart; si < world.stains.length; si++) {
        const stain = world.stains[si];
        if (stain.type !== 'sand' && stain.type !== 'soil') continue;
        const grow = stain.filmCap ? Math.min(1, stain.radius / stain.filmCap) : 0;
        const stretch = 1 + (stain.spreadElong ?? 0.6) * 0.8 * grow;
        const pad = 30 + stain.radius * 0.8 * grow;
        if (stain.x < minX - pad || stain.x > maxX + pad || stain.y < minY - pad || stain.y > maxY + pad) continue;
        const rough = grow * 0.9;
        const rOut = Math.max(0.5, stain.radius);
        const rx = rOut * Math.sqrt(stretch);
        const ry = rOut * 0.85 / Math.sqrt(stretch);
        const seed = hashString(stain.id);
        ctx.save();
        ctx.translate(stain.x, stain.y);
        const filmAngle = grow > 0.02 ? (stain.spreadAngle ?? 0) : 0;
        if (filmAngle !== 0) ctx.rotate(filmAngle);
        this.drawOrganicBlob(ctx, rx, ry, seed, rough);
        ctx.fill();
        ctx.restore();
      }
    }

    // 11b. Buildings, 3D Walls, Roofs, Balconies, Gas Station Canopy & Park Fountain
    for (let i = 0; i < visibleBuildings.length; i++) {
      const bld = visibleBuildings[i];
      if (bld.type === 'gas_station_island') continue; // Concrete island pad is ground; pumps are masked in 11c

      if (bld.type === 'gas_station_canopy') {
        const canopyProj = computeBuilding3DProjection(bld, camera.x, camera.y, camera.angle);
        if (GasStationRenderer.getCanopyAlpha() >= 0.35) {
          ctx.fillRect(canopyProj.rx, canopyProj.ry, canopyProj.rw, canopyProj.rh);
        } else {
          // Canopy faded see-through: mask only the 4 steel support columns so cars & fuel spills under canopy retain road/fluid shaders
          const cy = GAS_STATION_CONFIG.canopyY;
          const ch = GAS_STATION_CONFIG.canopyH;
          const cols = [
            { x: 5020, y: cy + 36 },
            { x: 5160, y: cy + 36 },
            { x: 5020, y: cy + ch - 36 },
            { x: 5160, y: cy + ch - 36 }
          ];
          for (let ci = 0; ci < cols.length; ci++) {
            ctx.fillRect(cols[ci].x - 7, cols[ci].y - 7, 14, 14);
          }
        }
        continue;
      }

      if (bld.type === 'park_monument') {
        const cx = bld.x + bld.width * 0.5;
        const cy = bld.y + bld.height * 0.5;
        const outerR = bld.width * 0.5;
        // Stone fountain rim
        ctx.beginPath();
        ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
        ctx.fill();
        // Inner fountain water basin (MAT_WATER_BODY = 160)
        ctx.globalCompositeOperation = 'source-over';
        ctx.fillStyle = 'rgb(160, 220, 255)';
        ctx.beginPath();
        ctx.arc(cx, cy, Math.max(2, outerR - 5), 0, Math.PI * 2);
        ctx.fill();
        // Central bronze/granite fountain pedestal
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = 'rgba(0, 0, 0, 1)';
        ctx.beginPath();
        ctx.arc(cx, cy, 12, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }

      if (bld.type === 'garage_ramp' || bld.garageSubtype === 'ramp') {
        ctx.fillRect(bld.x, bld.y, bld.width, bld.height);
        continue;
      }

      const proj = computeBuilding3DProjection(bld, camera.x, camera.y, camera.angle);
      fillBuilding3DHull(ctx, bld, proj);

      if (bld.balconies && !bld.polygon) {
        for (let bi = 0; bi < bld.balconies.length; bi++) {
          const bal = bld.balconies[bi];
          let bx = 0, by = 0, bw = 0, bh = 0;
          if (bal.side === 'north') {
            bx = bld.x + bld.width * bal.offset - bal.length / 2;
            by = bld.y - bal.depth;
            bw = bal.length;
            bh = bal.depth;
          } else if (bal.side === 'south') {
            bx = bld.x + bld.width * bal.offset - bal.length / 2;
            by = bld.y + bld.height;
            bw = bal.length;
            bh = bal.depth;
          } else if (bal.side === 'west') {
            bx = bld.x - bal.depth;
            by = bld.y + bld.height * bal.offset - bal.length / 2;
            bw = bal.depth;
            bh = bal.length;
          } else if (bal.side === 'east') {
            bx = bld.x + bld.width;
            by = bld.y + bld.height * bal.offset - bal.length / 2;
            bw = bal.depth;
            bh = bal.length;
          }
          // Mask projected top balcony region and ground balcony edge
          ctx.fillRect(
            proj.vx + (bx - proj.vx) * proj.scale,
            proj.vy + (by - proj.vy) * proj.scale,
            bw * proj.scale,
            bh * proj.scale
          );
        }
      }
    }

    // 11b2. Railway Platform Overhead Canopies
    if (world.railwayPlatforms) {
      for (let i = 0; i < world.railwayPlatforms.length; i++) {
        const plat = world.railwayPlatforms[i];
        if (!plat.canopySegments || plat.x + plat.width < minX || plat.x > maxX || plat.y + plat.height < minY || plat.y > maxY) continue;
        for (let ci = 0; ci < plat.canopySegments.length; ci++) {
          const can = plat.canopySegments[ci];
          ctx.fillRect(can.x, can.y, can.w, can.h);
        }
      }
    }

    // 11c. Gas Station Pump Islands & Highway Guardrails
    if (world.gasPumps) {
      for (let i = 0; i < world.gasPumps.length; i++) {
        const gp = world.gasPumps[i];
        ctx.fillRect(gp.x - 16, gp.y - 10, 32, 20);
      }
    }
    if (world.guardrails && world.guardrails.length > 0) {
      ctx.lineCap = 'round';
      let currentW = -1;
      let pathOpen = false;
      for (let i = 0; i < world.guardrails.length; i++) {
        const rail = world.guardrails[i];
        if (!railOverlapsRect(rail, minX - 20, minY - 20, maxX + 20, maxY + 20)) continue;
        const w = rail.width || 6;
        if (w !== currentW) {
          if (pathOpen) ctx.stroke();
          currentW = w;
          ctx.lineWidth = w;
          ctx.beginPath();
          pathOpen = true;
        }
        for (const run of getRailRuns(rail, minX - 20, minY - 20, maxX + 20, maxY + 20)) {
          ctx.moveTo(run[0].x, run[0].y);
          for (let j = 1; j < run.length; j++) ctx.lineTo(run[j].x, run[j].y);
        }
      }
      if (pathOpen) ctx.stroke();
      ctx.lineCap = 'butt';
    }

    // 11d & 11e. Street Props, Ground Items, Pedestrians & Players (exact physical footprints, zero dead shell)
    let hasBatchedCircles = false;
    ctx.beginPath();
    for (let i = 0; i < vpProps.length; i++) {
      const p = vpProps[i];
      const pt = p.type as string;
      let hw = 0;
      let hh = 0;
      if (pt === 'bench') { hw = 8; hh = 4; }
      else if (pt === 'dumpster') { hw = 8; hh = 5.5; }
      else if (pt === 'kiosk') { hw = 10; hh = 10; }
      else if (pt === 'bus_stop') { hw = 15; hh = 9; }
      else if (pt === 'shipping_container') {
        let cLen = (p as any)._cLen as number | undefined;
        if (cLen === undefined) {
          let ph = 0;
          for (let ci = 0; ci < p.id.length; ci++) ph = (ph * 31 + p.id.charCodeAt(ci)) >>> 0;
          cLen = (ph % 3) === 0 ? 94 : 58;
          (p as any)._cLen = cLen;
        }
        hw = cLen * 0.5;
        hh = 13;
      } else if (pt === 'industrial_tank') { hw = 23; hh = 12; }
      else if (pt === 'concrete_barrier') { hw = 17; hh = 8; }
      else if (pt === 'rustic_car_wreck') { hw = 20; hh = 10; }
      else if (pt === 'sandbox') { hw = 10.5; hh = 10.5; }
      else if (pt === 'woodpile') { hw = 10.5; hh = 5.5; }

      if (hw > 0) {
        if (p.angle) {
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(p.angle);
          ctx.fillRect(-hw, -hh, hw * 2, hh * 2);
          ctx.restore();
        } else {
          ctx.fillRect(p.x - hw, p.y - hh, hw * 2, hh * 2);
        }
      } else {
        const rad = pt === 'grain_silo' ? 48 : (pt === 'silo_tank' || pt === 'yard_rotunda' || pt === 'haystack') ? 15.5 : 3.2;
        ctx.moveTo(p.x + rad, p.y);
        ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
        hasBatchedCircles = true;
      }
    }
    if (world.groundItems) {
      for (let i = 0; i < world.groundItems.length; i++) {
        const gi = world.groundItems[i];
        if (gi.x < minX - 20 || gi.x > maxX + 20 || gi.y < minY - 20 || gi.y > maxY + 30) continue;
        ctx.moveTo(gi.x + 2.2, gi.y);
        ctx.arc(gi.x, gi.y, 2.2, 0, Math.PI * 2);
        hasBatchedCircles = true;
      }
    }
    if (hasBatchedCircles) {
      ctx.fill();
    }

    const traceHumanSilhouette = (hx: number, hy: number, hAngle: number, scale: number, lying: boolean) => {
      ctx.save();
      ctx.translate(hx, hy);
      ctx.rotate(hAngle);
      ctx.beginPath();
      if (lying) {
        safeEllipse(ctx, 0, 0, 5.2 * scale, 3.2 * scale, 0, 0, Math.PI * 2);
      } else {
        safeEllipse(ctx, 0, 0, 3.0 * scale, 4.0 * scale, 0, 0, Math.PI * 2);
        ctx.moveTo(4.15 * scale, 0);
        ctx.arc(1.95 * scale, 0, 2.2 * scale, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.restore();
    };

    for (let i = 0; i < visiblePedestrians.length; i++) {
      const ped = visiblePedestrians[i];
      if (((ped as any).waterDepth || 0) > 0.14) continue;
      const hScale = ((ped as any).bio?.heightScale ?? ((ped as any).isChild ? 0.72 : 1.0)) * 0.74;
      const lying = Boolean((ped as any).isDead || (ped as any).isDowned || (ped as any).isSleeping);
      traceHumanSilhouette(ped.x, ped.y, ped.angle || 0, hScale, lying);
    }
    if (!player.isInVehicle && !player.insideCarId && !player.insideBusId) {
      const pDepth = player.waterDepth || 0;
      const jumpM = (player as any).jumpHeight || 0;
      if (pDepth <= 0.14 && jumpM < 0.22) {
        const lying = Boolean(player.isSleeping || (player as any).isUnconscious);
        traceHumanSilhouette(player.x, player.y, player.angle || 0, 0.74, lying);
      }
    }
    if (remotePlayers && remotePlayers.length > 0) {
      for (let i = 0; i < remotePlayers.length; i++) {
        const rp = remotePlayers[i];
        if (!rp.isInVehicle && !(rp as any).insideCarId && !(rp as any).insideBusId) {
          if (((rp as any).waterDepth || 0) > 0.14) continue;
          const lying = Boolean((rp as any).isSleeping || (rp as any).isUnconscious);
          traceHumanSilhouette(rp.x, rp.y, rp.angle || 0, 0.74, lying);
        }
      }
    }

    // 11f. Vehicles (Exact body contour + softbody deform vertices, Cars, Trucks, Trailers, Buses, Excavators & Cranes)
    for (let i = 0; i < visibleVehicles.length; i++) {
      const car = visibleVehicles[i];
      if (isExcavatorVehicle(car)) {
        traceExcavatorOccluderMask(ctx, car, camera.angle);
        continue;
      }
      const maxWDepth = Math.max(
        car.waterDepth || 0,
        car.frontWaterDepth || 0,
        car.rearWaterDepth || 0,
        car.cabinWaterLevel || 0
      );
      if (maxWDepth < 0.78) {
        ctx.save();
        ctx.translate(car.x, car.y);
        ctx.rotate(car.angle);
        if (maxWDepth < 0.16) {
          this.traceVehicleMaterialHull(ctx, car);
          ctx.fill();
        } else {
          this.traceVehicleMaterialHull(ctx, car);
          ctx.clip();
          ctx.fillRect(-car.length * 0.28, -car.width * 0.5, car.length * 0.52, car.width);
          if ((car.frontWaterDepth || 0) < 0.16) {
            ctx.fillRect(car.length * 0.18, -car.width * 0.5, car.length * 0.34, car.width);
          }
          if ((car.rearWaterDepth || 0) < 0.16) {
            ctx.fillRect(-car.length * 0.52, -car.width * 0.5, car.length * 0.34, car.width);
          }
        }
        ctx.restore();
      }

      if (isVehicleCraneTruck(car)) {
        const cg = getVehicleCraneGeometry(car);
        ctx.lineCap = 'round';
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(cg.worldTurretX, cg.worldTurretY);
        ctx.lineTo(cg.worldBoomTipX, cg.worldBoomTipY);
        ctx.stroke();
        ctx.lineCap = 'butt';
      }
    }

    // 11g. Railway Rolling Stock (world.rollingStock locomotives & freight/passenger cars)
    if (world.rollingStock && world.rollingStock.length > 0) {
      for (let ri = 0; ri < world.rollingStock.length; ri++) {
        const rs = world.rollingStock[ri];
        const rsLen = rs.length || 140;
        const rsWid = rs.width || 34;
        const maxDim = Math.max(rsLen, rsWid) * 0.8 + 40;
        if (rs.x + maxDim < minX || rs.x - maxDim > maxX || rs.y + maxDim < minY || rs.y - maxDim > maxY) continue;
        ctx.save();
        ctx.translate(rs.x, rs.y);
        ctx.rotate(rs.angle);
        ctx.fillRect(-rsLen * 0.5, -rsWid * 0.5, rsLen, rsWid);
        ctx.restore();
      }
    }

    // 11h. Tree Canopies (Exact wind-swayed botanical silhouette matching renderTreesAndTallProps)
    const season = world.calendar?.season;
    const gBufSnowCover = world.snowCover ?? (season === 'winter' ? 0.85 : 0);
    const gBufSnowTier = Math.round(Math.max(0, Math.min(1, gBufSnowCover)) * 4);
    const sunState = getCurrentSunShadowState();
    const treeNowSec = this.lastTreeWindNowSec || visualPerfNow() * 0.001;
    for (let i = 0; i < vpTrees.length; i++) {
      const t = vpTrees[i];
      if ((t as any).isStump) continue;
      const sway = t.isBroken ? { swayX: 0, swayY: 0 } : ForestSystem.getTreeWindSway(t, world, treeNowSec);
      const species = classifyTreeSpecies(t);
      const seed = Math.abs(Math.floor(t.x * 12.9898 + t.y * 78.233));
      const { key: cacheKey } = this.getTreeSpriteKey(t, species, seed, season, gBufSnowTier, sunState);
      const cached = this.treeSpriteCache.get(cacheKey);
      if (cached && cached.maskCanvas) {
        this.drawTreeSprite(ctx, cached.maskCanvas, cached.half, t, sway);
      }
      // No sprite in the cache: leave the tree out. A plain disc here shows up as a dark circle on night snow.
    }

    ctx.restore();
  }

  // --- UNIFIED BIRDS FAUNA ---
  private renderBirds(
    birds: Bird[],
    world: GameWorld,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    nightAlpha: number = 0
  ) {
    BirdSystem.renderBirds(this.ctx, birds, world, minX, minY, maxX, maxY, nightAlpha);
  }

  // --- PEDESTRIANS (Redrawn Realistic Detailed Renderer with Zoom LOD) ---
  private renderPedestrians(pedestrians: Pedestrian[], world?: GameWorld, cameraZoom: number = 1.0) {
    renderDetailedPedestrians(this.ctx, pedestrians, world, cameraZoom);
  }

  // --- PLAYER ON FOOT ---
  private renderPlayerPedestrian(
    player: Player | (RemotePlayerState & { insideBuildingId?: string | null }),
    isRemote: boolean = false,
    outsideTempC: number = 18
  ) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(player.x, player.y);

    const waterDepth = !player.insideBuildingId && !player.isFlying ? ((player as Player).waterDepth || 0) : 0;
    const isSwimming = !!(player as Player).isSwimming || waterDepth > 0.85;
    const isWading = !isSwimming && waterDepth > 0.06;
    const jumpMeters = Math.max(0, (player as Player).z || 0);
    const nowSec = visualPerfNow() * 0.001;
    const pose = computeHumanPose(player as Player, true, nowSec);

    // Кольцо только у чужих игроков и только когда ники выключены (в воде скрыто)
    if (isRemote && !performanceConfig.enableNameTags && waterDepth < 0.30) {
      const ringAlpha = Math.max(0.14, 0.45 * (1 - jumpMeters * 0.7));
      ctx.strokeStyle = `rgba(34, 197, 94, ${ringAlpha.toFixed(3)})`;
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.arc(0, 0, 7.6, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Anchored ground contact shadow that shrinks and softens while airborne
    if (jumpMeters > 0.02 && waterDepth < 0.25 && !isSwimming) {
      const shadowScale = Math.max(0.45, 1.0 - jumpMeters * 0.65);
      const shadowAlpha = Math.max(0.08, 0.22 * (1.0 - jumpMeters * 0.75));
      ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha.toFixed(3)})`;
      ctx.beginPath();
      safeEllipse(ctx, 0, 0, 4.2 * shadowScale, 4.8 * shadowScale, player.angle, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.save();
    ctx.rotate(player.angle);

    // Directional facing dot on ground
    if (waterDepth < 0.30) {
      ctx.fillStyle = isRemote ? 'rgba(34, 197, 94, 0.55)' : 'rgba(226, 232, 240, 0.45)';
      ctx.beginPath();
      ctx.arc(8.2, 0, 1.0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Scale human silhouette to balanced 0.74x adult top-down world scale (+ subtle aerial perspective lift during jump)
    const aerialScale = 0.74 * (1.0 + Math.min(0.28, jumpMeters * 0.34));
    ctx.scale(aerialScale, aerialScale);

    // Dodge Roll Motion Trail
    if (player.isDashing && !isSwimming) {
      ctx.fillStyle = isRemote ? 'rgba(34, 197, 94, 0.25)' : 'rgba(56, 189, 248, 0.25)';
      ctx.beginPath();
      ctx.arc(-8, 0, 7, 0, Math.PI * 2);
      ctx.arc(-16, 0, 5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Determine colors based on equipped clothing
    let cSkin = player.skinColor;
    let cPants = player.pantsColor;
    let cShirt = player.shirtColor;
    let cHair = player.hairColor;
    let cShoes = '#111111';
    let cHat = null;
    let cBack = null;
    let cHands = cSkin;

    if (player.equippedClothing) {
      if (player.equippedClothing.legs?.outerwear) cPants = player.equippedClothing.legs.outerwear.clothingStats?.color || cPants;
      else if (player.equippedClothing.legs?.jacket) cPants = player.equippedClothing.legs.jacket.clothingStats?.color || cPants;
      else if (player.equippedClothing.legs?.shirt) cPants = player.equippedClothing.legs.shirt.clothingStats?.color || cPants;

      if (player.equippedClothing.torso?.outerwear) cShirt = player.equippedClothing.torso.outerwear.clothingStats?.color || cShirt;
      else if (player.equippedClothing.torso?.jacket) cShirt = player.equippedClothing.torso.jacket.clothingStats?.color || cShirt;
      else if (player.equippedClothing.torso?.shirt) cShirt = player.equippedClothing.torso.shirt.clothingStats?.color || cShirt;

      if (player.equippedClothing.feet?.outerwear) cShoes = player.equippedClothing.feet.outerwear.clothingStats?.color || cShoes;
      else if (player.equippedClothing.feet?.jacket) cShoes = player.equippedClothing.feet.jacket.clothingStats?.color || cShoes;

      if (player.equippedClothing.head?.outerwear) cHat = player.equippedClothing.head.outerwear.clothingStats?.color;

      if (player.equippedClothing.back?.outerwear) cBack = player.equippedClothing.back.outerwear.clothingStats?.color;

      if (player.equippedClothing.hands?.outerwear) cHands = player.equippedClothing.hands.outerwear.clothingStats?.color || cHands;
    }

    // Wet fabric darkening
    const wetness = Math.max((player as any).bodyState?.wetness || 0, waterDepth > 0.15 ? Math.min(100, waterDepth * 85) : 0);
    if (wetness > 8) {
      const wetDarkenFactor = Math.max(0.55, 1.0 - (wetness / 100) * 0.40);
      cPants = darkenHexColor(cPants, wetDarkenFactor);
      cShirt = darkenHexColor(cShirt, wetDarkenFactor);
      if (cHat) cHat = darkenHexColor(cHat, wetDarkenFactor);
      if (cBack) cBack = darkenHexColor(cBack, wetDarkenFactor);
      if (cShoes) cShoes = darkenHexColor(cShoes, wetDarkenFactor);
    }

    const playerWalkCycle = player.walkCycle || 0;

    if (isSwimming) {
      // =====================================================================
      // HORIZONTAL PRONE SWIMMING POSTURE (First-Principles Breaststroke / Crawl)
      // =====================================================================
      const strokePhase = (player as Player).swimStrokePhase ?? (playerWalkCycle * 0.75);
      const refrShift = Math.sin(nowSec * 3.8 + player.x * 0.06) * 0.85;
      const kickL = Math.sin(strokePhase * 2.0) * 2.2;
      const kickR = -kickL;
      const reachX = Math.cos(strokePhase) * 3.8 + 2.6;
      const sweepY = Math.max(0, Math.sin(strokePhase)) * 4.2 + 4.0;

      // 1. Submerged Kicking Legs & Feet
      ctx.save();
      ctx.globalAlpha = 0.58;
      ctx.fillStyle = cShoes;
      ctx.fillRect(-13.5 + kickL * 0.4, -3.6 + kickL * 0.5 + refrShift, 3.2, 2.1);
      ctx.fillRect(-13.5 + kickR * 0.4, 1.5 + kickR * 0.5 + refrShift, 3.2, 2.1);

      ctx.fillStyle = cPants;
      ctx.beginPath();
      safeEllipse(ctx, -8.5, -2.3 + kickL * 0.35 + refrShift * 0.7, 4.6, 1.85, -0.08 * kickL, 0, Math.PI * 2);
      safeEllipse(ctx, -8.5, 2.3 + kickR * 0.35 + refrShift * 0.7, 4.6, 1.85, 0.08 * kickR, 0, Math.PI * 2);
      ctx.fill();

      // 2. Prone Horizontal Torso
      ctx.globalAlpha = 0.78;
      ctx.fillStyle = cShirt;
      ctx.beginPath();
      safeEllipse(ctx, -1.8, refrShift * 0.35, 6.2, 4.8, 0, 0, Math.PI * 2);
      ctx.fill();

      if (cBack) {
        ctx.fillStyle = cBack;
        ctx.fillRect(-5.2, -2.8 + refrShift * 0.3, 4.8, 5.6);
      }
      ctx.restore();

      // 3. Underwater Beer-Lambert Teal Attenuation Veil
      const subGrad = ctx.createLinearGradient(-15, 0, 5, 0);
      subGrad.addColorStop(0, 'rgba(10, 58, 74, 0.82)');
      subGrad.addColorStop(0.55, 'rgba(14, 78, 96, 0.62)');
      subGrad.addColorStop(0.88, 'rgba(20, 102, 120, 0.28)');
      subGrad.addColorStop(1, 'rgba(20, 102, 120, 0.0)');
      ctx.fillStyle = subGrad;
      ctx.beginPath();
      safeEllipse(ctx, -5.2, 0, 10.5, 6.4, 0, 0, Math.PI * 2);
      ctx.fill();

      // 4. Sweeping Breaststroke Arms & Hands
      ctx.strokeStyle = cShirt;
      ctx.lineWidth = 2.7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0.8, -3.8);
      ctx.quadraticCurveTo(reachX * 0.55, -sweepY - 1.1, reachX, -sweepY * 0.72);
      ctx.moveTo(0.8, 3.8);
      ctx.quadraticCurveTo(reachX * 0.55, sweepY + 1.1, reachX, sweepY * 0.72);
      ctx.stroke();

      ctx.fillStyle = cHands;
      ctx.beginPath();
      ctx.arc(reachX + 0.8, -sweepY * 0.72, 1.35, 0, Math.PI * 2);
      ctx.arc(reachX + 0.8, sweepY * 0.72, 1.35, 0, Math.PI * 2);
      ctx.fill();

      const pullFoamAlpha = Math.max(0, Math.sin(strokePhase)) * 0.55;
      if (pullFoamAlpha > 0.05) {
        ctx.strokeStyle = `rgba(226, 246, 255, ${pullFoamAlpha.toFixed(3)})`;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.arc(reachX + 0.8, -sweepY * 0.72, 2.4 + (1 - pullFoamAlpha) * 2.2, 0, Math.PI * 2);
        ctx.arc(reachX + 0.8, sweepY * 0.72, 2.4 + (1 - pullFoamAlpha) * 2.2, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 5. Emergent Head
      ctx.strokeStyle = 'rgba(224, 245, 254, 0.52)';
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.arc(2.6, 0, 4.6, -Math.PI * 0.68, Math.PI * 0.68);
      ctx.stroke();

      ctx.fillStyle = cSkin;
      ctx.beginPath();
      ctx.arc(3.0, 0, 3.4, 0, Math.PI * 2);
      ctx.fill();

      if (cHat) {
        ctx.fillStyle = cHat;
        ctx.beginPath();
        ctx.arc(2.7, 0, 3.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = cHair;
        ctx.beginPath();
        ctx.arc(1.9, 0, 3.25, Math.PI * 0.45, Math.PI * 1.55);
        ctx.fill();
      }
    } else if (pose.isLyingDown) {
      // =====================================================================
      // HORIZONTAL SLEEPING / UNCONSCIOUS POSTURE (Synchronized with 3D shadow)
      // =====================================================================
      ctx.save();
      // Legs stretched back
      ctx.strokeStyle = cPants;
      ctx.lineWidth = 3.1;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pose.legL.hip.x, pose.legL.hip.y);
      ctx.lineTo(pose.legL.knee.x, pose.legL.knee.y);
      ctx.lineTo(pose.legL.foot.x, pose.legL.foot.y);
      ctx.moveTo(pose.legR.hip.x, pose.legR.hip.y);
      ctx.lineTo(pose.legR.knee.x, pose.legR.knee.y);
      ctx.lineTo(pose.legR.foot.x, pose.legR.foot.y);
      ctx.stroke();

      ctx.fillStyle = cShoes;
      ctx.fillRect(pose.legL.foot.x - 1.5, pose.legL.foot.y - 1.2, 3.0, 2.4);
      ctx.fillRect(pose.legR.foot.x - 1.5, pose.legR.foot.y - 1.2, 3.0, 2.4);

      // Supine Torso with slow breathing
      ctx.fillStyle = cShirt;
      ctx.beginPath();
      safeEllipse(ctx, pose.torso.x, pose.torso.y, 6.2 * pose.torso.breathScale, 4.8 * pose.torso.breathScale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Arms resting along sides/chest
      ctx.strokeStyle = cShirt;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(pose.armL.shoulder.x, pose.armL.shoulder.y);
      ctx.lineTo(pose.armL.elbow.x, pose.armL.elbow.y);
      ctx.lineTo(pose.armL.hand.x, pose.armL.hand.y);
      ctx.moveTo(pose.armR.shoulder.x, pose.armR.shoulder.y);
      ctx.lineTo(pose.armR.elbow.x, pose.armR.elbow.y);
      ctx.lineTo(pose.armR.hand.x, pose.armR.hand.y);
      ctx.stroke();

      ctx.fillStyle = cHands;
      ctx.beginPath();
      ctx.arc(pose.armL.hand.x, pose.armL.hand.y, 1.2, 0, Math.PI * 2);
      ctx.arc(pose.armR.hand.x, pose.armR.hand.y, 1.2, 0, Math.PI * 2);
      ctx.fill();

      // Head on pillow
      ctx.fillStyle = cSkin;
      ctx.beginPath();
      ctx.arc(pose.head.x, pose.head.y, 3.4, 0, Math.PI * 2);
      ctx.fill();
      if (cHat) {
        ctx.fillStyle = cHat;
        ctx.beginPath();
        ctx.arc(pose.head.x - 0.3, pose.head.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = cHair;
        ctx.beginPath();
        ctx.arc(pose.head.x - 1.0, pose.head.y, 3.2, Math.PI * 0.45, Math.PI * 1.55);
        ctx.fill();
      }
      ctx.restore();
    } else {
      // =====================================================================
      // ARTICULATED STANDING / WALKING / SITTING / CROUCHING / ACTION POSTURE
      // =====================================================================
      const wadeRatio = isWading ? Math.min(1, waterDepth / 0.85) : 0;

      // 1-3. Realistic Detailed Legs, Shaded Torso, Backpack & Articulated Arms (shared with NPCs!)
      renderDetailedPlayerStandingBody(
        ctx,
        player,
        pose,
        { cSkin, cPants, cShirt, cHair, cShoes, cHat, cBack, cHands },
        wadeRatio,
        outsideTempC
      );

      // 4. Held Hand Items & Active Consumption Item (positioned at exact articulated hand coordinates)
      const consItem = ((player as Player).consumption as any)?.item;
      const nowWpnSec = visualPerfNow() * 0.001;
      if (player.leftHandItem) {
        if (isWeaponItemId(player.leftHandItem.itemId)) {
          drawHeldWeaponTopDown(ctx, player as Player, player.leftHandItem, pose, 'left', nowWpnSec);
        } else {
          const hx = pose.props.handItemL ? pose.props.handItemL.x : pose.armL.hand.x + 0.8;
          const hy = pose.props.handItemL ? pose.props.handItemL.y : pose.armL.hand.y;
          drawItemModel2D(ctx, player.leftHandItem.itemId, hx, hy, 6.2, player.leftHandItem);
        }
      }
      if (player.rightHandItem) {
        if (isWeaponItemId(player.rightHandItem.itemId)) {
          drawHeldWeaponTopDown(ctx, player as Player, player.rightHandItem, pose, 'right', nowWpnSec);
        } else {
          const hx = pose.props.handItemR ? pose.props.handItemR.x : pose.armR.hand.x + 0.8;
          const hy = pose.props.handItemR ? pose.props.handItemR.y : pose.armR.hand.y;
          drawItemModel2D(ctx, player.rightHandItem.itemId, hx, hy, 6.2, player.rightHandItem);
        }
      } else if (consItem) {
        // If consuming from inventory without item in right hand, show the item in the active right hand!
        drawItemModel2D(ctx, consItem.itemId, pose.armR.hand.x + 0.6, pose.armR.hand.y, 5.8, consItem);
      }

      // 5. Bespoke Action Visual Effects (Bandage gauze, Wrench, Pouring stream, Sand arc, Knife slash, Lighter flame, Crumbs, Med mist)
      if (pose.props.actionEffect) {
        const fx = pose.props.actionEffect;
        ctx.save();
        if (fx.type === 'bandage_gauze') {
          // White sterile gauze strip stretching between left arm and orbiting right hand
          ctx.strokeStyle = '#f8fafc';
          ctx.lineWidth = 1.35;
          ctx.beginPath();
          ctx.moveTo(pose.armL.hand.x, pose.armL.hand.y);
          ctx.quadraticCurveTo(
            (pose.armL.hand.x + pose.armR.hand.x) * 0.5 + 1.0,
            (pose.armL.hand.y + pose.armR.hand.y) * 0.5,
            pose.armR.hand.x,
            pose.armR.hand.y
          );
          ctx.stroke();
          // Wrap band around left forearm
          ctx.fillStyle = '#f1f5f9';
          ctx.beginPath();
          ctx.arc(pose.armL.hand.x - 0.5, pose.armL.hand.y, 1.55, 0, Math.PI * 2);
          ctx.fill();
        } else if (fx.type === 'med_mist') {
          // Antiseptic / analgesic aerosol mist puff
          const mistR = 1.2 + (fx.progress * 3.5) % 2.8;
          ctx.fillStyle = 'rgba(125, 211, 252, 0.42)';
          ctx.beginPath();
          ctx.arc(fx.x, fx.y, mistR, 0, Math.PI * 2);
          ctx.arc(fx.x - 0.8, fx.y - 0.6, mistR * 0.7, 0, Math.PI * 2);
          ctx.fill();
        } else if (fx.type === 'wrench_tool') {
          // Chrome mechanic wrench turning with right hand
          ctx.translate(fx.x, fx.y);
          ctx.rotate(fx.angle);
          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 1.25;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(-1.0, 0);
          ctx.lineTo(3.2, 0);
          ctx.stroke();
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.arc(3.6, 0, 1.0, -Math.PI * 0.65, Math.PI * 0.65);
          ctx.stroke();
        } else if (fx.type === 'pour_stream') {
          // Liquid stream pouring from tilted canister spout
          ctx.strokeStyle = 'rgba(245, 158, 11, 0.78)';
          ctx.lineWidth = 1.3;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(pose.armR.hand.x + 1.0, pose.armR.hand.y - 0.5);
          ctx.quadraticCurveTo(fx.x + 1.2, fx.y, fx.x + 2.2 + Math.sin(nowSec * 14) * 0.4, fx.y + 0.3);
          ctx.stroke();
          ctx.fillStyle = 'rgba(251, 191, 36, 0.55)';
          ctx.beginPath();
          ctx.arc(fx.x + 2.2, fx.y + 0.3, 1.2 + Math.sin(nowSec * 18) * 0.35, 0, Math.PI * 2);
          ctx.fill();
        } else if (fx.type === 'sand_arc') {
          // Golden silica sand granules scattering in a wide arc from the sack
          ctx.fillStyle = '#eab308';
          for (let i = 0; i < 7; i++) {
            const a = (i - 3) * 0.25 + Math.sin(nowSec * 12 + i) * 0.15;
            const d = 1.5 + ((nowSec * 10 + i * 0.7) % 4.5);
            ctx.beginPath();
            ctx.arc(fx.x + Math.cos(a) * d, fx.y + Math.sin(a) * d, 0.65, 0, Math.PI * 2);
            ctx.fill();
          }
        } else if (fx.type === 'knife_arc') {
          // Gleaming steel blade & kinetic slash arc
          ctx.strokeStyle = 'rgba(226, 232, 240, 0.65)';
          ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.arc(pose.torso.x + 2.5, pose.torso.y, 6.2, -0.65, 0.55);
          ctx.stroke();
          ctx.save();
          ctx.translate(pose.armR.hand.x, pose.armR.hand.y);
          ctx.rotate(fx.angle);
          ctx.fillStyle = '#e2e8f0';
          ctx.beginPath();
          ctx.moveTo(0.8, -0.45);
          ctx.lineTo(4.2, 0);
          ctx.lineTo(0.8, 0.45);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        } else if (fx.type === 'lighter_flame') {
          // Warm flickering Zippo flame glow & teardrop core
          const flicker = Math.sin(nowSec * 28) * 0.25;
          const glow = ctx.createRadialGradient(fx.x, fx.y, 0.2, fx.x, fx.y, 4.5);
          glow.addColorStop(0, 'rgba(251, 191, 36, 0.65)');
          glow.addColorStop(1, 'rgba(249, 115, 22, 0.0)');
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(fx.x, fx.y, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#fde047';
          ctx.beginPath();
          ctx.arc(fx.x + flicker, fx.y, 0.95, 0, Math.PI * 2);
          ctx.fill();
        } else if (fx.type === 'crumbs') {
          // Tiny food crumbs / wrapper rustle near mouth during bite
          if (Math.sin(fx.progress * Math.PI * 6) > 0.3) {
            ctx.fillStyle = '#fde68a';
            ctx.beginPath();
            ctx.arc(fx.x + 0.8, fx.y - 0.6, 0.42, 0, Math.PI * 2);
            ctx.arc(fx.x + 1.1, fx.y + 0.5, 0.35, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      // 6. Sculpted Realistic Head, Hair, Hat & Cold Breath Vapor
      renderDetailedPlayerHead(ctx, player, pose, cSkin, cHair, cHat, outsideTempC);
    }

    ctx.restore(); // end rotated part

    // Flying levitation aura & indicator
    if (player.isFlying) {
      const flyPulse = Math.sin(visualDateNow() * 0.008) * 1.5;
      ctx.strokeStyle = '#06b6d4';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(0, 0, 8 + flyPulse, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(165, 243, 252, 0.5)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.arc(0, 0, 11.5 + flyPulse, 0, Math.PI * 2);
      ctx.stroke();

      // Badge above head
      ctx.font = 'bold 10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#0f172a';
      safeRoundRect(ctx, -24, -22, 48, 16, 8);
      ctx.fill();
      ctx.strokeStyle = '#06b6d4';
      ctx.lineWidth = 1;
      safeRoundRect(ctx, -24, -22, 48, 16, 8);
      ctx.stroke();

      ctx.fillStyle = '#22d3ee';
      ctx.fillText('ФЛАЙ', 0, -10.5);
    }

    ctx.restore(); // end translate
  }

  /**
   * For a remote player riding inside a bus saloon, returns a copy of the state whose position and
   * heading are computed from the local copy of that bus (so the passenger moves with the bus
   * instead of lagging behind or hanging in the air). Returns null for everybody else.
   */
  private resolveRemoteBusPassenger(rp: RemotePlayerState, world?: GameWorld): RemotePlayerState | null {
    if (rp.isInVehicle || !rp.insideBusId || !world) return null;
    const bus = world.vehicles.find((v) => v.id === rp.insideBusId);
    if (!bus) return null;
    const lx = rp.busLocalX ?? 0;
    const ly = rp.busLocalY ?? 0;
    const cos = Math.cos(bus.angle);
    const sin = Math.sin(bus.angle);
    return {
      ...rp,
      x: bus.x + lx * cos - ly * sin,
      y: bus.y + lx * sin + ly * cos,
      angle: bus.angle + (rp.busRelAngle ?? 0)
    };
  }

  /**
   * Computes a vertical world-space offset above a character or vehicle so overhead
   * nametags and speech bubbles sit cleanly above the head or vehicle body.
   */
  private computeOverheadWorldLift(
    isDriving: boolean,
    veh: { width?: number; height?: number; angle?: number } | undefined,
    screenAngle: number
  ): number {
    if (!isDriving) return 13;
    if (veh && typeof veh.width === 'number' && typeof veh.height === 'number') {
      const rel = (veh.angle ?? 0) - screenAngle;
      const halfExtY =
        Math.abs(veh.width * 0.5 * Math.sin(rel)) +
        Math.abs(veh.height * 0.5 * Math.cos(rel));
      return Math.max(16, Math.min(54, halfExtY + 5));
    }
    return 22;
  }

  /**
   * Renders overhead nametags and speech bubbles for both local player and remote players.
   */
  private renderMultiplayerOverhead(
    localPlayer: Player,
    remotePlayers: RemotePlayerState[] = [],
    speechBubbles?: Map<string, SpeechBubble>,
    world?: GameWorld,
    camera?: Camera
  ) {
    // Labels are drawn in the camera-rotated world space; cancel the camera rotation so that
    // they always stay upright and face the screen, whatever the heading of the map is.
    const screenAngle = camera ? camera.angle + Math.PI / 2 : 0;
    const zoom = camera?.zoom ?? 1;
    const now = visualDateNow();

    // 1. Remote Players Overhead Tags & Bubbles
    if (remotePlayers && remotePlayers.length > 0) {
      for (const rp of remotePlayers) {
        let posX = rp.x;
        let posY = rp.y;
        const isDriving = rp.isInVehicle;
        let veh: Vehicle | undefined;

        if (rp.isInVehicle && rp.currentVehicleId && world) {
          veh = world.vehicles.find((v) => v.id === rp.currentVehicleId);
          if (veh) {
            posX = veh.x;
            posY = veh.y;
          }
        } else {
          const anchored = this.resolveRemoteBusPassenger(rp, world);
          if (anchored) {
            posX = anchored.x;
            posY = anchored.y;
          }
        }

        const worldLift = this.computeOverheadWorldLift(isDriving, veh, screenAngle);
        const bubble = performanceConfig.enableSpeechBubbles ? speechBubbles?.get(rp.peerId) : undefined;
        this.renderNametagAndSpeechBubble(
          rp.name,
          posX,
          posY,
          isDriving,
          bubble,
          false,
          screenAngle,
          zoom,
          worldLift,
          now
        );
      }
    }

    // 2. Local Player Overhead Speech Bubble (if chatting)
    const localBubble = performanceConfig.enableSpeechBubbles ? speechBubbles?.get('local') : undefined;
    if (localBubble && localBubble.text) {
      let posX = localPlayer.x;
      let posY = localPlayer.y;
      const isDriving = localPlayer.isInVehicle;
      let veh: Vehicle | undefined;

      if (localPlayer.isInVehicle && localPlayer.currentVehicleId && world) {
        veh = world.vehicles.find((v) => v.id === localPlayer.currentVehicleId);
        if (veh) {
          posX = veh.x;
          posY = veh.y;
        }
      }

      const worldLift = this.computeOverheadWorldLift(isDriving, veh, screenAngle);
      this.renderNametagAndSpeechBubble(
        (localPlayer as any).name || 'Вы',
        posX,
        posY,
        isDriving,
        localBubble,
        true,
        screenAngle,
        zoom,
        worldLift,
        now
      );
    }
  }

  /**
   * Wraps text by actual pixel width, preserving explicit line breaks and capping at maxLines.
   */
  private wrapBubbleLines(
    ctx: CanvasRenderingContext2D,
    rawText: string,
    maxTextW: number,
    maxLines: number
  ): string[] {
    const paragraphs = rawText.split(/\r?\n/);
    const lines: string[] = [];
    let truncated = false;

    const pushLine = (line: string): boolean => {
      if (lines.length < maxLines) {
        lines.push(line);
        return true;
      }
      truncated = true;
      return false;
    };

    outer: for (let pIdx = 0; pIdx < paragraphs.length; pIdx++) {
      const para = paragraphs[pIdx].trim();
      if (!para) {
        if (lines.length > 0 && pIdx < paragraphs.length - 1) {
          if (!pushLine('')) break outer;
        }
        continue;
      }
      const words = para.split(/\s+/);
      let curLine = '';

      for (const word of words) {
        const candidate = curLine ? `${curLine} ${word}` : word;
        if (ctx.measureText(candidate).width <= maxTextW) {
          curLine = candidate;
          continue;
        }

        if (curLine) {
          if (!pushLine(curLine)) break outer;
          curLine = '';
        }

        if (ctx.measureText(word).width <= maxTextW) {
          curLine = word;
        } else {
          // Break a single very long token so it never overflows the bubble
          let chunk = '';
          for (const ch of word) {
            if (ctx.measureText(chunk + ch).width > maxTextW && chunk.length > 0) {
              if (!pushLine(chunk)) break outer;
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          curLine = chunk;
        }
      }

      if (curLine) {
        if (!pushLine(curLine)) break outer;
      }
    }

    if (lines.length === 0) {
      lines.push(rawText.slice(0, 24));
    }

    if (truncated && lines.length > 0) {
      let last = lines[lines.length - 1];
      while (last.length > 1 && ctx.measureText(`${last}…`).width > maxTextW) {
        last = last.slice(0, -1);
      }
      lines[lines.length - 1] = `${last}…`;
    }

    return lines;
  }

  /**
   * Renders an overhead nametag pill and unified dark speech bubble above a character or vehicle.
   */
  private renderNametagAndSpeechBubble(
    name: string,
    x: number,
    y: number,
    isDriving: boolean,
    bubble?: SpeechBubble,
    isLocalPlayer: boolean = false,
    screenAngle: number = 0,
    zoom: number = 1,
    worldLift: number = 13,
    now: number = visualDateNow()
  ) {
    const showNameTag = !isLocalPlayer && performanceConfig.enableNameTags;
    const rawBubbleText = bubble?.text?.trim() || '';
    const showBubble = rawBubbleText.length > 0;
    if (!showNameTag && !showBubble) return;

    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);
    // Keep the label upright on screen (cancels the camera rotation applied to the whole world layer)
    if (screenAngle !== 0) ctx.rotate(screenAngle);
    // Lift above the character head or vehicle body in world units, then switch to consistent screen-pixel units
    ctx.translate(0, -worldLift);
    const uiScale = 1 / Math.max(0.85, Math.min(2.5, zoom));
    if (uiScale !== 1) ctx.scale(uiScale, uiScale);

    // Reset any drawing state leaked from previous world layers so the card and its text always render
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.shadowBlur = 0;
    ctx.shadowColor = 'transparent';
    ctx.shadowOffsetX = 0;
    ctx.shadowOffsetY = 0;
    ctx.setLineDash([]);

    const tagH = 20;
    const tagBottomY = 0;

    // 1. Remote Player Nametag Pill
    if (showNameTag) {
      ctx.font = '600 11px "Barlow", system-ui, -apple-system, sans-serif';
      const displayName = name || 'Игрок';
      const textW = ctx.measureText(displayName).width;
      const dotR = 3;
      const dotGap = 6;
      const padX = 8;
      const innerW = dotR * 2 + dotGap + textW;
      const tagW = innerW + padX * 2;
      const tagLeft = -tagW / 2;
      const tagTop = tagBottomY - tagH;

      // Always begin a fresh path so previous world shapes never leak into the nametag
      ctx.beginPath();
      safeRoundRect(ctx, tagLeft, tagTop, tagW, tagH, 6);
      ctx.fillStyle = 'rgba(14, 16, 21, 0.88)';
      ctx.fill();
      ctx.strokeStyle = isDriving ? 'rgba(56, 189, 248, 0.65)' : 'rgba(154, 201, 133, 0.55)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // Status indicator dot (cyan while driving, sage green on foot)
      const dotCx = tagLeft + padX + dotR;
      const dotCy = tagTop + tagH / 2;
      ctx.beginPath();
      ctx.arc(dotCx, dotCy, dotR, 0, Math.PI * 2);
      ctx.fillStyle = isDriving ? '#38bdf8' : '#9ac985';
      ctx.fill();

      // Player nickname text
      ctx.fillStyle = '#f1f5f9';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(displayName, dotCx + dotR + dotGap, dotCy + 0.5);
    }

    // 2. Speech Bubble (dark obsidian card with seamless unified pointer tail)
    if (showBubble && bubble) {
      const remainingMs = bubble.expiresAt - now;
      if (remainingMs <= 0) {
        ctx.restore();
        return;
      }
      const fadeOut = remainingMs < 600 ? Math.max(0, remainingMs / 600) : 1;
      const elapsedMs = bubble.createdAt ? Math.max(0, now - bubble.createdAt) : 200;
      const fadeIn = elapsedMs < 140 ? Math.min(1, elapsedMs / 140) : 1;
      const alpha = fadeIn * fadeOut;
      const popScale = elapsedMs < 140 ? 0.94 + 0.06 * fadeIn : 1;

      ctx.font = '500 12px "Barlow", system-ui, -apple-system, sans-serif';
      const displayBubbleText =
        rawBubbleText.length > 140 ? `${rawBubbleText.slice(0, 137)}...` : rawBubbleText;
      const maxTextW = 192;
      const lines = this.wrapBubbleLines(ctx, displayBubbleText, maxTextW, 3);

      const lineH = 16;
      let maxLineW = 18;
      for (const l of lines) {
        const w = ctx.measureText(l).width;
        if (w > maxLineW) maxLineW = w;
      }

      const padX = 10;
      const padY = 6;
      const tailH = 6;
      const tailHalfW = 5;
      const bubbleW = Math.max(36, maxLineW + padX * 2);
      const bubbleH = lines.length * lineH + padY * 2;
      const anchorY = showNameTag ? tagBottomY - tagH - 6 : -2;
      const bubbleBottomY = anchorY - tailH;
      const bubbleTopY = bubbleBottomY - bubbleH;
      const left = -bubbleW / 2;
      const right = bubbleW / 2;
      const r = Math.min(8, bubbleW / 2, bubbleH / 2);

      ctx.save();
      ctx.globalAlpha = alpha;
      if (popScale !== 1) {
        ctx.translate(0, anchorY);
        ctx.scale(popScale, popScale);
        ctx.translate(0, -anchorY);
      }

      // Single seamless path combining rounded card + downward pointer tail (no seam line)
      ctx.beginPath();
      ctx.moveTo(left + r, bubbleTopY);
      ctx.lineTo(right - r, bubbleTopY);
      ctx.arcTo(right, bubbleTopY, right, bubbleTopY + r, r);
      ctx.lineTo(right, bubbleBottomY - r);
      ctx.arcTo(right, bubbleBottomY, right - r, bubbleBottomY, r);
      ctx.lineTo(tailHalfW, bubbleBottomY);
      ctx.lineTo(0, bubbleBottomY + tailH);
      ctx.lineTo(-tailHalfW, bubbleBottomY);
      ctx.lineTo(left + r, bubbleBottomY);
      ctx.arcTo(left, bubbleBottomY, left, bubbleBottomY - r, r);
      ctx.lineTo(left, bubbleTopY + r);
      ctx.arcTo(left, bubbleTopY, left + r, bubbleTopY, r);
      ctx.closePath();

      // Soft drop shadow for separation over bright asphalt/snow
      ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
      ctx.shadowBlur = 8;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = 'rgba(16, 18, 24, 0.92)';
      ctx.fill();

      // Clear shadow before border & text
      ctx.shadowBlur = 0;
      ctx.shadowColor = 'transparent';
      ctx.shadowOffsetY = 0;

      ctx.strokeStyle = isLocalPlayer
        ? 'rgba(224, 171, 69, 0.85)'
        : isDriving
        ? 'rgba(56, 189, 248, 0.8)'
        : 'rgba(154, 201, 133, 0.8)';
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Bubble text lines
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      lines.forEach((line, idx) => {
        ctx.fillText(line, 0, bubbleTopY + padY + idx * lineH);
      });

      ctx.restore();
    }

    ctx.restore();
  }

  /**
   * Renders a crisp white world-space contour around the hovered (PC) or held (mobile long-tap)
   * interactive object or vehicle sub-zone (hood, roof, vacuum pump bay, crane cab, furniture, etc.).
   * Contains strictly geometry — no text, no key badges, no floating labels.
   */
  private renderInteractionOutline(
    target: InteractionTarget,
    camera: Camera,
    world?: GameWorld
  ) {
    if (!target || !target.outline || target.type === 'hand_item') return;

    const ctx = this.ctx;
    let outline = target.outline;

    // Re-anchor outlines that belong to a moving vehicle or railway car using the body's live transform at draw
    // time. The cached world position was sampled earlier in the frame, so on a moving parent it trailed the
    // body and looked like it was jittering against the road.
    if (outline.anchor && world) {
      const a = outline.anchor;
      const parent: { x: number; y: number; angle: number } | undefined =
        a.kind === 'vehicle'
          ? world.vehicles?.find((v) => v.id === a.id)
          : world.rollingStock?.find((c) => c.id === a.id);
      if (parent) {
        const pc = Math.cos(parent.angle);
        const ps = Math.sin(parent.angle);
        const toWorld = (lx: number, ly: number) => ({
          x: parent.x + lx * pc - ly * ps,
          y: parent.y + lx * ps + ly * pc,
        });
        if (outline.kind === 'rect') {
          const w = toWorld(a.localX, a.localY);
          outline = { ...outline, cx: w.x, cy: w.y, angle: parent.angle + a.angleOffset };
        } else if (outline.kind === 'circle') {
          const w = toWorld(a.localX, a.localY);
          outline = { ...outline, cx: w.x, cy: w.y };
        } else if (outline.kind === 'polygon' && a.localPoints) {
          outline = { ...outline, points: a.localPoints.map((pt) => toWorld(pt.x, pt.y)) };
        }
      }
    }

    if (outline.kind === 'rect') {
      if (
        !Number.isFinite(outline.cx) ||
        !Number.isFinite(outline.cy) ||
        !Number.isFinite(outline.width) ||
        !Number.isFinite(outline.height) ||
        !Number.isFinite(outline.angle)
      ) {
        return;
      }
    } else if (outline.kind === 'circle') {
      if (
        !Number.isFinite(outline.cx) ||
        !Number.isFinite(outline.cy) ||
        !Number.isFinite(outline.radius) ||
        outline.radius < 0
      ) {
        return;
      }
    } else if (outline.kind === 'polygon') {
      if (
        outline.points.length < 3 ||
        outline.points.some((p) => !Number.isFinite(p.x) || !Number.isFinite(p.y))
      ) {
        return;
      }
    }

    const z = Math.max(0.4, camera.zoom || 1);
    const lw = Math.max(0.85, Math.min(2.2, 1.85 / z));

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    const buildPath = () => {
      ctx.beginPath();
      if (outline.kind === 'rect') {
        const hw = outline.width / 2;
        const hh = outline.height / 2;
        const r = Math.min(outline.radius ?? 2, hw, hh);
        if (r > 0.25) {
          safeRoundRect(ctx, -hw, -hh, outline.width, outline.height, r);
        } else {
          ctx.rect(-hw, -hh, outline.width, outline.height);
        }
      } else if (outline.kind === 'circle') {
        ctx.arc(outline.cx, outline.cy, outline.radius, 0, Math.PI * 2);
      } else if (outline.kind === 'polygon' && outline.points.length >= 3) {
        ctx.moveTo(outline.points[0].x, outline.points[0].y);
        for (let i = 1; i < outline.points.length; i++) {
          ctx.lineTo(outline.points[i].x, outline.points[i].y);
        }
        ctx.closePath();
      }
    };

    if (outline.kind === 'rect') {
      ctx.translate(outline.cx, outline.cy);
      ctx.rotate(outline.angle);
    }

    // 1. Subtle inner white sheen
    buildPath();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fill();

    // 2. Subtle dark contrast backing stroke so white contour pops against snow & bright paint
    buildPath();
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.lineWidth = lw + 1.4 / z;
    ctx.stroke();

    // 3. Crisp pure-white outer contour
    buildPath();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.lineWidth = lw;
    if (performanceConfig.enableSoftShadowBlur) {
      ctx.shadowColor = 'rgba(255, 255, 255, 0.6)';
      ctx.shadowBlur = 5;
    }
    ctx.stroke();
    ctx.shadowBlur = 0;

    ctx.restore();
  }

  /**
   * Renders the ghost/placement preview for Creative Mode object spawning.
   */
  private renderPlacementPreview(placement: ActivePlacement, pos: { x: number; y: number }) {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(pos.x, pos.y);

    const now = visualDateNow();
    const pulse = Math.sin(now * 0.008) * 0.15 + 0.85;

    // 1. Placement ring on ground
    ctx.strokeStyle = '#22c55e'; // Vibrant Green
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 4]);
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Crosshair lines
    ctx.strokeStyle = 'rgba(34, 197, 94, 0.6)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-16, 0); ctx.lineTo(16, 0);
    ctx.moveTo(0, -16); ctx.lineTo(0, 16);
    ctx.stroke();

    // 2. Rotated Entity Shape Preview
    ctx.save();
    ctx.rotate(placement.angle);

    ctx.fillStyle = 'rgba(34, 197, 94, 0.28)';
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 2.5;

    if (placement.type === 'vehicle') {
      const w = 48;
      const h = 24;
      ctx.beginPath();
      safeRoundRect(ctx, -w / 2, -h / 2, w, h, 6);
      ctx.fill();
      ctx.stroke();

      // Front windshield & headlight direction marker
      ctx.fillStyle = '#4ade80';
      ctx.beginPath();
      ctx.fillRect(w / 4, -h / 2 + 3, 6, h - 6);

      // Direction arrow pointing forward (+X)
      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.moveTo(w / 2 + 12, 0);
      ctx.lineTo(w / 2 + 2, -8);
      ctx.lineTo(w / 2 + 2, 8);
      ctx.closePath();
      ctx.fill();
    } else if (placement.type === 'prop') {
      const size = 22;
      ctx.beginPath();
      safeRoundRect(ctx, -size / 2, -size / 2, size, size, 4);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#22c55e';
      ctx.beginPath();
      ctx.moveTo(size / 2 + 10, 0);
      ctx.lineTo(size / 2, -6);
      ctx.lineTo(size / 2, 6);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore(); // end rotated entity preview

    // 3. Name & Angle Badge
    const deg = Math.round((((placement.angle * 180) / Math.PI) % 360 + 360) % 360);
    ctx.font = 'bold 12px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const text = `${placement.nameRu} (${deg}°)`;
    const tw = ctx.measureText(text).width;
    const padW = tw + 20;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    safeRoundRect(ctx, -padW / 2, -48, padW, 22, 11);
    ctx.fill();
    ctx.strokeStyle = '#22c55e';
    ctx.lineWidth = 1.2;
    safeRoundRect(ctx, -padW / 2, -48, padW, 22, 11);
    ctx.stroke();

    ctx.fillStyle = '#4ade80';
    ctx.fillText(text, 0, -37);

    // Tip line
    ctx.font = '10px sans-serif';
    ctx.fillStyle = '#cbd5e1';
    ctx.fillText('R — повернуть | Клик — спавн | Esc — отмена', 0, 42);

    ctx.restore();
  }

  // --- VEHICLES ---
  private renderVehicles(vehicles: Vehicle[], nightAlpha: number, gridMode?: boolean, player?: Player) {
    const ctx = this.ctx;

    // Sort vehicles only when a trailer/towed vehicle is present so tractors draw before trailers
    let needsTrailerSort = false;
    for (let vi = 0; vi < vehicles.length; vi++) {
      const v = vehicles[vi];
      if (v.isTrailer || v.trailerId || v.towedById || v.type.startsWith('trailer_')) {
        needsTrailerSort = true;
        break;
      }
    }
    const sortedVehicles = needsTrailerSort
      ? [...vehicles].sort((a, b) => {
          if (a.trailerId === b.id || b.towedById === a.id) return -1;
          if (b.trailerId === a.id || a.towedById === b.id) return 1;
          const aIsTrailer = a.type.startsWith('trailer_') || a.isTrailer;
          const bIsTrailer = b.type.startsWith('trailer_') || b.isTrailer;
          if (!aIsTrailer && bIsTrailer) return -1;
          if (aIsTrailer && !bIsTrailer) return 1;
          return 0;
        })
      : vehicles;

    for (const car of sortedVehicles) {
      if (player) {
        car.isPlayerInsideSaloon = !!(player.insideBusId === car.id || (player.sittingState?.type === 'bus_seat' && player.sittingState?.targetId === car.id));
      }
      ctx.save();
      if (car.ghostingAlpha !== undefined) {
        ctx.globalAlpha = car.ghostingAlpha;
      }
      ctx.translate(car.x, car.y);
      ctx.rotate(car.angle);

      const halfL = car.length / 2;
      const halfW = car.width / 2;

      // 3. Body Shell Contours (with Crumple/Dent deform calculations)
      const dmg: VehicleDamage = car.damage || ({
        health: 100, frontCrumple: 0, rearCrumple: 0, leftDent: 0, rightDent: 0,
        frontLeftDent: 0, frontRightDent: 0, rearLeftDent: 0, rearRightDent: 0,
        hoodBuckled: false, windshieldCracked: false, rearGlassCracked: false,
        leftHeadlightBroken: false, rightHeadlightBroken: false,
        leftTaillightBroken: false, rightTaillightBroken: false,
        engineSmoking: false, underHoodSmolder: false, engineFire: false, cabinFire: false,
        fireProgress: 0, fireIntensity: 0, isFullyBurnt: false, scratches: [], deformedVertices: []
      } as unknown as VehicleDamage);

      const fc = Math.min(halfL * 0.68, dmg.frontCrumple || 0);
      const rc = Math.min(halfL * 0.55, dmg.rearCrumple || 0);
      const ld = Math.min(halfW * 0.65, dmg.leftDent || 0);
      const rd = Math.min(halfW * 0.65, dmg.rightDent || 0);
      const fld = Math.min(halfL * 0.50, dmg.frontLeftDent || 0);
      const frd = Math.min(halfL * 0.50, dmg.frontRightDent || 0);
      const rld = Math.min(halfL * 0.45, dmg.rearLeftDent || 0);
      const rrd = Math.min(halfL * 0.45, dmg.rearRightDent || 0);

      const hasSoftbody = !!(dmg.deformedVertices && dmg.deformedVertices.length >= 16);
      const effFc = hasSoftbody ? 0 : fc;
      const effRc = hasSoftbody ? 0 : rc;
      const effLd = hasSoftbody ? 0 : ld;
      const effRd = hasSoftbody ? 0 : rd;
      const effFld = hasSoftbody ? 0 : fld;
      const effFrd = hasSoftbody ? 0 : frd;
      const effRld = hasSoftbody ? 0 : rld;
      const effRrd = hasSoftbody ? 0 : rrd;

      const rawBasePoly = getVehicleBasePolygon(car, halfL, halfW, effFc, effRc, effLd, effRd, effFld, effFrd, effRld, effRrd);
      const perimCount = dmg.nodeBeam?.perimeterCount ?? 0;
      const basePoly = hasSoftbody
        ? densifyBasePolyForSoftbody(rawBasePoly, dmg.deformedVertices!, perimCount)
        : rawBasePoly;

      // Вершины контура (углы + середины рёбер) сопоставляются с узлами по геометрии, а не по индексу
      const polyDvs = hasSoftbody
        ? mapPolyToDeformVerts(basePoly, dmg.deformedVertices!, perimCount)
        : dmg.deformedVertices;

      let bodyPoly = basePoly;
      if (hasSoftbody) {
        bodyPoly = basePoly.map((bv, idx) => {
          const dv = polyDvs![idx];
          if (!dv) return bv;
          const ox = isFinite(dv.offsetX) ? dv.offsetX : 0;
          const oy = isFinite(dv.offsetY) ? dv.offsetY : 0;
          const ex = isFinite(dv.elasticX) ? Math.max(-10.0, Math.min(10.0, dv.elasticX)) : 0;
          const ey = isFinite(dv.elasticY) ? Math.max(-10.0, Math.min(10.0, dv.elasticY)) : 0;

          return {
            x: bv.x + ox + ex,
            y: bv.y + oy + ey
          };
        });
      }

      // 3b. Inverse Distance Weighting deformation function for car attachments & interior
      let hasDeformation = false;
      const polyLen = Math.min(basePoly.length, bodyPoly.length);
      for (let i = 0; i < polyLen; i++) {
        const bp = basePoly[i];
        const bvp = bodyPoly[i];
        if (bp && bvp && (Math.abs(bvp.x - bp.x) > 0.05 || Math.abs(bvp.y - bp.y) > 0.05)) {
          hasDeformation = true;
          break;
        }
      }

      const deform = hasDeformation ? (px: number, py: number): [number, number] => {
        const nbNodes = dmg.nodeBeam?.nodes;
        if (nbNodes && nbNodes.length > 0) {
          let totalWeight = 0;
          let dx = 0;
          let dy = 0;
          for (let i = 0; i < nbNodes.length; i++) {
            const n = nbNodes[i];
            const ndx = isFinite(n.offsetX) ? n.offsetX : 0;
            const ndy = isFinite(n.offsetY) ? n.offsetY : 0;
            const distSq = (px - n.origX) * (px - n.origX) + (py - n.origY) * (py - n.origY);
            if (distSq < 0.25) {
              return [px + ndx, py + ndy];
            }
            const denom = distSq + 4;
            const weight = 1 / (denom * denom);
            totalWeight += weight;
            dx += ndx * weight;
            dy += ndy * weight;
          }
          if (totalWeight > 0) {
            return [px + dx / totalWeight, py + dy / totalWeight];
          }
          return [px, py];
        }

        let totalWeight = 0;
        let dx = 0;
        let dy = 0;
        for (let i = 0; i < polyLen; i++) {
          const bp = basePoly[i];
          const bvp = bodyPoly[i];
          if (!bp || !bvp) continue;
          const distSq = (px - bp.x) * (px - bp.x) + (py - bp.y) * (py - bp.y);
          if (distSq < 0.25) {
            return [bvp.x, bvp.y];
          }
          const denom = distSq + 4;
          const weight = 1 / (denom * denom);
          totalWeight += weight;
          dx += (bvp.x - bp.x) * weight;
          dy += (bvp.y - bp.y) * weight;
        }
        if (totalWeight > 0) {
          return [px + dx / totalWeight, py + dy / totalWeight];
        }
        return [px, py];
      } : (px: number, py: number): [number, number] => [px, py];

      // 1. Vehicle 3D extruded shadow is projected in world space via unified shadow shroud (shadowSystem.ts)

      const drawDeformedRect = hasDeformation ? (rx: number, ry: number, rw: number, rh: number, fillStyle: string | CanvasGradient) => {
        const p1 = deform(rx, ry);
        const p2 = deform(rx + rw, ry);
        const p3 = deform(rx + rw, ry + rh);
        const p4 = deform(rx, ry + rh);
        ctx.fillStyle = fillStyle;
        ctx.beginPath();
        ctx.moveTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.lineTo(p3[0], p3[1]);
        ctx.lineTo(p4[0], p4[1]);
        ctx.closePath();
        ctx.fill();
      } : (rx: number, ry: number, rw: number, rh: number, fillStyle: string | CanvasGradient) => {
        ctx.fillStyle = fillStyle;
        ctx.fillRect(rx, ry, rw, rh);
      };

      const drawDeformedLine = hasDeformation ? (x1: number, y1: number, x2: number, y2: number, strokeStyle: string, lineWidth: number, isDashed = false) => {
        const p1 = deform(x1, y1);
        const p2 = deform(x2, y2);
        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth = lineWidth;
        ctx.save();
        if (isDashed) ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.stroke();
        ctx.restore();
      } : (x1: number, y1: number, x2: number, y2: number, strokeStyle: string, lineWidth: number, isDashed = false) => {
        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth = lineWidth;
        ctx.save();
        if (isDashed) ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
        ctx.restore();
      };

      const drawDeformedCircle = hasDeformation ? (cx: number, cy: number, r: number, color: string, strokeColor?: string, lineWidth?: number) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        const steps = 12;
        for (let i = 0; i <= steps; i++) {
          const angle = (i / steps) * Math.PI * 2;
          const px = cx + Math.cos(angle) * r;
          const py = cy + Math.sin(angle) * r;
          const [dpx, dpy] = deform(px, py);
          if (i === 0) ctx.moveTo(dpx, dpy);
          else ctx.lineTo(dpx, dpy);
        }
        ctx.fill();
        if (strokeColor) {
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = lineWidth || 1.0;
          ctx.stroke();
        }
      } : (cx: number, cy: number, r: number, color: string, strokeColor?: string, lineWidth?: number) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        if (strokeColor) {
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = lineWidth || 1.0;
          ctx.stroke();
        }
      };

      // 2. Wheels - Tucked realistically inside wheel wells & deformed organically
      const isTractor = car.type === 'tractor_mtz82' || car.type === 'tractor_mtz80' || car.type === 'tractor_mtz80_old';
      const isSoloMoto = car.type === 'moto_izh_jupiter' || car.type === 'moto_jawa350' || 
                         car.type === 'moto_sport' || car.type === 'moto_chopper' || car.type === 'moped_soviet';
      const isUralSidecar = car.type === 'moto_ural_sidecar';
      const isTrailer = car.type.startsWith('trailer_') || car.isTrailer || car.type === 'trailer_barrel' || car.type === 'trailer_flatbed_2axle';

      const isThreeAxle = car.type === 'truck_flatbed' || car.type === 'truck_water' || car.type === 'truck_semi';
      const isHeavyTruck = isThreeAxle || car.type === 'truck_zil_dump' || car.type === 'bus' || car.type === 'delivery_truck' || car.type === 'pickup_heavy';

      const isDually = car.type === 'pickup_heavy';
      const isSport = car.type === 'sports' || car.type === 'supercar' || car.type === 'coupe_gt' || car.type === 'hatch_hot' || car.type === 'muscle' || car.type === 'muscle_classic';
      const isMicro = car.type === 'micro_car' || car.type === 'compact_matiz' || car.type === 'retro_bubble' || car.type === 'liftback_tavria';
      const isOffroadOrVan = car.type === 'offroad_hardcore' || car.type === 'suv_classic_box' || car.type === 'suv' || car.type === 'suv_luxury' ||
                             car.type === 'crossover_compact' || car.type === 'pickup' || car.type === 'van' || car.type === 'van_camper' ||
                             car.type === 'van_cargo_old' ||
                             car.type === 'bus_minibus';

      const wheelL = isHeavyTruck ? 10.0 : (isOffroadOrVan ? 8.6 : (isSport ? 8.0 : (isMicro ? 6.6 : 7.6)));
      const wheelW = isHeavyTruck ? 3.8 : (isOffroadOrVan ? 3.5 : (isSport ? 3.4 : (isMicro ? 2.5 : 3.0)));
      const frontAxleX = (isThreeAxle || isHeavyTruck) ? halfL * 0.72 : (car.type === 'supercar' ? halfL * 0.68 : halfL * 0.65);
      const trackY = halfW - 0.6; // Tucked slightly inside halfW

      const renderFixedWheel = (wx: number, wy: number) => {
        const cy = wy + wheelW / 2;
        const [dwx, dwy] = deform(wx, cy);
        ctx.fillStyle = '#0f172a'; // Tire
        ctx.fillRect(dwx - wheelL / 2, dwy - wheelW / 2, wheelL, wheelW);
        ctx.fillStyle = isSport ? '#cbd5e1' : '#64748b'; // Rims
        ctx.fillRect(dwx - wheelL / 2 + 1.5, dwy - wheelW / 2 + 0.5, wheelL - 3.0, wheelW - 1.0);
      };

      if (isNewFictionalVehicle(car.type)) {
        const { cabinL: cL, cabinW: cW, cabinX: cX } = getVehicleCabinDimensions(car, halfL, halfW, ld, rd);
        const wheelVCtx = {
          ctx,
          car,
          halfL,
          halfW,
          fc: effFc,
          rc: effRc,
          cabinX: cX,
          cabinL: cL,
          cabinW: cW,
          deform,
          drawDeformedRect,
          drawDeformedLine,
          drawDeformedCircle,
          nightAlpha,
          renderLayer: 'chassis' as const,
          cameraAngle: this.currentParticleCamera.angle,
        };
        renderNewVehicleWheels(wheelVCtx);
      } else if (isRedrawnVanBus(car.type) || isRedrawnHeavyEquipment(car.type) || isRedrawnMotorcycle(car.type)) {
        if (isRedrawnVanBus(car.type) || isRedrawnHeavyEquipment(car.type)) {
          const { cabinL: cL, cabinW: cW, cabinX: cX } = getVehicleCabinDimensions(car, halfL, halfW, ld, rd);
          const wheelVCtx = {
            ctx,
            car,
            halfL,
            halfW,
            fc: effFc,
            rc: effRc,
            cabinX: cX,
            cabinL: cL,
            cabinW: cW,
            deform,
            drawDeformedRect,
            drawDeformedLine,
            drawDeformedCircle,
            nightAlpha,
            renderLayer: 'chassis' as const,
            cameraAngle: this.currentParticleCamera.angle,
          };
          if (isRedrawnVanBus(car.type)) {
            renderVanBusWheels(wheelVCtx, car.steerAngle);
          } else {
            renderHeavyEquipmentWheels(wheelVCtx);
          }
        }
      } else if (isTractor) {
        // TRACTOR AGRICULTURAL WHEELS (PREMIUM DETAILED TIRES & HUBS)
        // Calibrated Rear Agricultural Wheels (15.5R38: ~1.45m diameter, ~0.48m width)
        const rearAxleX = -halfL * 0.48;
        const rearWheelL = 14.5;
        const rearWheelW = 5.2;
        const rearTrackY = halfW - 0.3;

        const renderAgriRearWheel = (side: 1 | -1) => {
          const cy = side * (rearTrackY - rearWheelW / 2);
          const [dwx, dwy] = deform(rearAxleX, cy);
          ctx.save();
          ctx.translate(dwx, dwy);
          // Dark agricultural rubber tire
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(-rearWheelL / 2, -rearWheelW / 2, rearWheelL, rearWheelW);
          // Wheel Rim Flange (Soviet cream/yellow, silver, or weathered grey)
          const rimColor = car.type === 'tractor_mtz80_old' ? '#94a3b8' : '#fef08a';
          ctx.fillStyle = rimColor;
          ctx.beginPath();
          ctx.arc(0, 0, rearWheelW * 0.42, 0, Math.PI * 2);
          ctx.fill();
          // Rim Lug Nuts (8 perimeter bolts)
          ctx.fillStyle = '#1e293b';
          for (let b = 0; b < 8; b++) {
            const bAngle = (b * Math.PI * 2) / 8;
            const bx = Math.cos(bAngle) * (rearWheelW * 0.32);
            const by = Math.sin(bAngle) * (rearWheelW * 0.32);
            ctx.beginPath();
            ctx.arc(bx, by, 0.4, 0, Math.PI * 2);
            ctx.fill();
          }
          // Center Cast-Iron Axle Hub & Shaft End
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.arc(0, 0, 1.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#475569';
          ctx.beginPath();
          ctx.arc(0, 0, 0.6, 0, Math.PI * 2);
          ctx.fill();

          // High-Fidelity Chevron Herringbone V-Cleats (Рельефная «Ёлочка»)
          ctx.strokeStyle = '#334155';
          ctx.lineWidth = 1.1;
          for (let c = -rearWheelL / 2 + 1.6; c <= rearWheelL / 2 - 1.6; c += 2.6) {
            ctx.beginPath();
            ctx.moveTo(c - 1.0, -rearWheelW / 2);
            ctx.lineTo(c + 1.2, 0);
            ctx.lineTo(c - 1.0, rearWheelW / 2);
            ctx.stroke();
          }
          // Highlight edge on cleats
          ctx.strokeStyle = '#64748b';
          ctx.lineWidth = 0.55;
          for (let c = -rearWheelL / 2 + 1.6; c <= rearWheelL / 2 - 1.6; c += 2.6) {
            ctx.beginPath();
            ctx.moveTo(c - 0.8, -rearWheelW / 2);
            ctx.lineTo(c + 1.4, 0);
            ctx.lineTo(c - 0.8, rearWheelW / 2);
            ctx.stroke();
          }
          ctx.restore();
        };
        renderAgriRearWheel(1);
        renderAgriRearWheel(-1);

        // Front Tractor Wheels (Steered)
        const frontAxleX = halfL * 0.70;
        const is82 = car.type === 'tractor_mtz82';
        const frontWheelL = is82 ? 9.4 : 8.2;
        const frontWheelW = is82 ? 3.6 : 2.6;
        const frontTrackY = is82 ? halfW * 0.68 : halfW * 0.64;

        const renderTractorFrontWheel = (side: 1 | -1) => {
          const cy = side * frontTrackY;
          const [dwx, dwy] = deform(frontAxleX, cy);
          ctx.save();
          ctx.translate(dwx, dwy);
          ctx.rotate(car.steerAngle);
          // Tire rubber
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(-frontWheelL / 2, -frontWheelW / 2, frontWheelL, frontWheelW);

          // Front Steel Rim
          const frontRimColor = car.type === 'tractor_mtz80_old' ? '#94a3b8' : (is82 ? '#fef08a' : '#cbd5e1');
          ctx.fillStyle = frontRimColor;
          ctx.fillRect(-frontWheelL / 2 + 1.5, -frontWheelW / 2 + 0.6, frontWheelL - 3.0, frontWheelW - 1.2);

          // Wheel Center Hub
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.arc(0, 0, is82 ? 1.1 : 0.8, 0, Math.PI * 2);
          ctx.fill();

          if (is82) {
            // MTZ-82 4WD Front Herringbone Chevron Cleats (Ёлочка переднего ведущего моста)
            ctx.strokeStyle = '#334155';
            ctx.lineWidth = 0.9;
            for (let c = -frontWheelL / 2 + 1.5; c <= frontWheelL / 2 - 1.5; c += 2.2) {
              ctx.beginPath();
              ctx.moveTo(c - 0.8, -frontWheelW / 2);
              ctx.lineTo(c + 0.9, 0);
              ctx.lineTo(c - 0.8, frontWheelW / 2);
              ctx.stroke();
            }

            // Front Curved Mudguard attached to steering knuckle (turns with the wheel!)
            const mudguardL = frontWheelL * 0.82;
            const mudguardW = frontWheelW + 0.8;
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(-mudguardL / 2 - 0.6, -mudguardW / 2, mudguardL, mudguardW);
            // Stiffener bracket strap
            ctx.fillStyle = '#334155';
            ctx.fillRect(-0.8, -mudguardW / 2, 1.6, mudguardW);
            // Rear rubber mudflap
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(-mudguardL / 2 - 1.2, -mudguardW / 2, 0.6, mudguardW);
          } else {
            // MTZ-80 2WD Longitudinal Steering Guide Ribs (3 Продольных ребра направляющего протектора)
            ctx.strokeStyle = '#1e293b';
            ctx.lineWidth = 0.7;
            ctx.beginPath();
            ctx.moveTo(-frontWheelL / 2 + 1.0, -frontWheelW * 0.30);
            ctx.lineTo(frontWheelL / 2 - 1.0, -frontWheelW * 0.30);
            ctx.moveTo(-frontWheelL / 2 + 1.0, 0);
            ctx.lineTo(frontWheelL / 2 - 1.0, 0);
            ctx.moveTo(-frontWheelL / 2 + 1.0, frontWheelW * 0.30);
            ctx.lineTo(frontWheelL / 2 - 1.0, frontWheelW * 0.30);
            ctx.stroke();
          }
          ctx.restore();
        };
        renderTractorFrontWheel(1);
        renderTractorFrontWheel(-1);

      } else if (isSoloMoto) {
        // SOLO MOTORCYCLE: High-Fidelity Prototype Wheels (Spoke / Racing Alloy Wheels)
        const isSport = car.type === 'moto_sport';
        const isChopper = car.type === 'moto_chopper';
        const isMoped = car.type === 'moped_soviet';

        const frontWheelL = isMoped ? 5.6 : (isChopper ? 7.4 : (isSport ? 6.4 : 6.8));
        const frontWheelW = isMoped ? 1.4 : (isChopper ? 1.8 : (isSport ? 2.2 : 1.8));
        const rearWheelL = isMoped ? 5.6 : (isChopper ? 6.8 : (isSport ? 6.8 : 6.8));
        const rearWheelW = isMoped ? 1.5 : (isChopper ? 3.0 : (isSport ? 3.0 : 2.1));

        // Rear Wheel (Inline centerline)
        const rearWheelX = -halfL * 0.65;
        const [drwx, drwy] = deform(rearWheelX, 0);
        ctx.save();
        ctx.translate(drwx, drwy);
        // Black rubber tire with tread
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-rearWheelL / 2, -rearWheelW / 2, rearWheelL, rearWheelW);
        if (isSport) {
          // Lightweight racing alloy mag rim with gold chain on left & brake disc on right
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(-rearWheelL / 2 + 1.0, -rearWheelW / 2 + 0.5, rearWheelL - 2.0, rearWheelW - 1.0);
          ctx.fillStyle = '#eab308'; // Gold chain sprocket
          ctx.fillRect(-rearWheelL / 2 + 0.8, -rearWheelW / 2 + 0.2, rearWheelL - 1.6, 0.5);
          ctx.fillStyle = '#cbd5e1'; // Drilled steel brake disc
          ctx.fillRect(-rearWheelL / 2 + 1.2, rearWheelW / 2 - 0.7, rearWheelL - 2.4, 0.5);
        } else {
          // Chrome/Silver Spoke Wheel Rim with center hub
          ctx.fillStyle = isChopper ? '#f8fafc' : '#cbd5e1';
          ctx.fillRect(-rearWheelL / 2 + 1.0, -rearWheelW / 2 + 0.35, rearWheelL - 2.0, rearWheelW - 0.7);
          ctx.fillStyle = '#0f172a'; // Center hub
          ctx.fillRect(-1.0, -rearWheelW / 2 + 0.5, 2.0, rearWheelW - 1.0);
          // Spoke cross pattern
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 0.45;
          ctx.beginPath();
          ctx.moveTo(-rearWheelL / 2 + 1.4, 0);
          ctx.lineTo(rearWheelL / 2 - 1.4, 0);
          ctx.stroke();
        }
        ctx.restore();

        // Front Wheel (Steered with Handlebars)
        const frontWheelX = isChopper ? (halfL * 0.82) : (halfL * 0.70);
        const [dfwx, dfwy] = deform(frontWheelX, 0);
        ctx.save();
        ctx.translate(dfwx, dfwy);
        ctx.rotate(car.steerAngle);
        // Rubber tire
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-frontWheelL / 2, -frontWheelW / 2, frontWheelL, frontWheelW);
        if (isSport) {
          // Dark alloy racing rim + twin floating drilled brake discs with gold Brembo calipers
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(-frontWheelL / 2 + 1.0, -frontWheelW / 2 + 0.4, frontWheelL - 2.0, frontWheelW - 0.8);
          ctx.fillStyle = '#cbd5e1'; // Left & right brake discs
          ctx.fillRect(-frontWheelL / 2 + 1.2, -frontWheelW / 2 + 0.2, frontWheelL - 2.4, 0.45);
          ctx.fillRect(-frontWheelL / 2 + 1.2, frontWheelW / 2 - 0.65, frontWheelL - 2.4, 0.45);
          ctx.fillStyle = '#eab308'; // Gold Brembo calipers
          ctx.fillRect(0, -frontWheelW / 2, 1.5, 0.6);
          ctx.fillRect(0, frontWheelW / 2 - 0.6, 1.5, 0.6);
        } else {
          // Classic Chrome Spoke Rim & Hub
          ctx.fillStyle = isChopper ? '#f8fafc' : '#cbd5e1';
          ctx.fillRect(-frontWheelL / 2 + 1.0, -frontWheelW / 2 + 0.35, frontWheelL - 2.0, frontWheelW - 0.7);
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(-0.8, -frontWheelW / 2 + 0.5, 1.6, frontWheelW - 1.0);
          ctx.strokeStyle = '#ffffff';
          ctx.lineWidth = 0.45;
          ctx.beginPath();
          ctx.moveTo(-frontWheelL / 2 + 1.3, 0);
          ctx.lineTo(frontWheelL / 2 - 1.3, 0);
          ctx.stroke();
        }
        ctx.restore();

      } else if (isUralSidecar) {
        // URAL WITH SIDECAR: 3 Authentic Soviet Spoke Wheels
        const bikeY = -halfW * 0.44;
        const motoWheelL = 6.8;
        const motoWheelW = 2.1;

        const renderUralSpokeWheel = (wx: number, wy: number, isSteered: boolean) => {
          const [dwx, dwy] = deform(wx, wy);
          ctx.save();
          ctx.translate(dwx, dwy);
          if (isSteered) ctx.rotate(car.steerAngle);
          // Dark rubber tire
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(-motoWheelL / 2, -motoWheelW / 2, motoWheelL, motoWheelW);
          // Steel/Chrome spoke rim
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(-motoWheelL / 2 + 1.0, -motoWheelW / 2 + 0.35, motoWheelL - 2.0, motoWheelW - 0.7);
          // Black drum brake center hub
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(-1.2, -motoWheelW / 2 + 0.5, 2.4, motoWheelW - 1.0);
          ctx.strokeStyle = '#f8fafc';
          ctx.lineWidth = 0.45;
          ctx.beginPath();
          ctx.moveTo(-motoWheelL / 2 + 1.4, 0);
          ctx.lineTo(motoWheelL / 2 - 1.4, 0);
          ctx.stroke();
          ctx.restore();
        };

        // 1. Bike Rear Wheel
        renderUralSpokeWheel(-halfL * 0.65, bikeY, false);
        // 2. Bike Front Wheel (Steered)
        renderUralSpokeWheel(halfL * 0.70, bikeY, true);
        // 3. Sidecar Wheel
        renderUralSpokeWheel(-halfL * 0.20, halfW * 0.76, false);

      } else if (isRedrawnGazelle(car.type)) {
        const { cabinL: cL, cabinW: cW, cabinX: cX } = getVehicleCabinDimensions(car, halfL, halfW, ld, rd);
        renderGazelleWheels(
          {
            ctx,
            car,
            halfL,
            halfW,
            fc,
            rc,
            cabinX: cX,
            cabinL: cL,
            cabinW: cW,
            deform,
            drawDeformedRect,
            drawDeformedLine,
            drawDeformedCircle,
            nightAlpha
          },
          car.steerAngle || 0
        );

      } else if (resolveVehicleTruckFrameAndBody(car)) {
        // Configurable truck chassis (ГАЗ-53, ЗИЛ-130, ЗИЛ-4331, КАМАЗ): dynamic axle formula, hubs, dual/super-single/offroad tires
        const resolvedTruck = resolveVehicleTruckFrameAndBody(car)!;
        const { cabinL: cL, cabinW: cW, cabinX: cX } = getVehicleCabinDimensions(car, halfL, halfW, ld, rd);
        renderConfigurableTruckWheels(
          {
            ctx,
            car,
            halfL,
            halfW,
            fc,
            rc,
            cabinX: cX,
            cabinL: cL,
            cabinW: cW,
            deform,
            drawDeformedRect,
            drawDeformedLine,
            drawDeformedCircle,
            nightAlpha
          },
          resolvedTruck
        );

      } else if (isThreeAxle) {
        // Dual tandem rear axles (6x4 / 6x6)
        const rearAxle1X = -halfL * 0.36;
        const rearAxle2X = -halfL * 0.74;
        if (car.type === 'truck_semi') {
          // Authentic semi-truck tractor dual drive wheels (8 tires on the rear bogie!)
          renderFixedWheel(rearAxle1X, -trackY);
          renderFixedWheel(rearAxle1X, -trackY + wheelW + 0.4);
          renderFixedWheel(rearAxle1X, trackY - wheelW * 2 - 0.4);
          renderFixedWheel(rearAxle1X, trackY - wheelW);

          renderFixedWheel(rearAxle2X, -trackY);
          renderFixedWheel(rearAxle2X, -trackY + wheelW + 0.4);
          renderFixedWheel(rearAxle2X, trackY - wheelW * 2 - 0.4);
          renderFixedWheel(rearAxle2X, trackY - wheelW);
        } else {
          renderFixedWheel(rearAxle1X, -trackY);
          renderFixedWheel(rearAxle1X, trackY - wheelW);
          renderFixedWheel(rearAxle2X, -trackY);
          renderFixedWheel(rearAxle2X, trackY - wheelW);
        }

        // Front wheels (steered)
        const renderSteeredWheel = (wx: number, wy: number) => {
          const [dwx, dwy] = deform(wx, wy);
          ctx.save();
          ctx.translate(dwx, dwy);
          ctx.rotate(car.steerAngle);
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(-wheelL / 2, -wheelW / 2, wheelL, wheelW);
          ctx.fillStyle = isSport ? '#cbd5e1' : '#64748b';
          ctx.fillRect(-wheelL / 2 + 1.5, -wheelW / 2 + 0.5, wheelL - 3.0, wheelW - 1.0);
          ctx.restore();
        };
        renderSteeredWheel(frontAxleX, -trackY + wheelW / 2);
        renderSteeredWheel(frontAxleX, trackY - wheelW / 2);

      } else if (isDually) {
        // Dually pickup truck (dual rear tires)
        const rearAxleX = -halfL * 0.62;
        renderFixedWheel(rearAxleX, -trackY);
        renderFixedWheel(rearAxleX, -trackY + wheelW + 0.4);
        renderFixedWheel(rearAxleX, trackY - wheelW);
        renderFixedWheel(rearAxleX, trackY - wheelW * 2 - 0.4);

        // Front wheels (steered)
        const renderSteeredWheel = (wx: number, wy: number) => {
          const [dwx, dwy] = deform(wx, wy);
          ctx.save();
          ctx.translate(dwx, dwy);
          ctx.rotate(car.steerAngle);
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(-wheelL / 2, -wheelW / 2, wheelL, wheelW);
          ctx.fillStyle = isSport ? '#cbd5e1' : '#64748b';
          ctx.fillRect(-wheelL / 2 + 1.5, -wheelW / 2 + 0.5, wheelL - 3.0, wheelW - 1.0);
          ctx.restore();
        };
        renderSteeredWheel(frontAxleX, -trackY + wheelW / 2);
        renderSteeredWheel(frontAxleX, trackY - wheelW / 2);

      } else if (car.type === 'trailer_barrel' || car.type === 'trailer_vacuum') {
        // Single central axle with 2 clean trailer wheels (shifted slightly backward for realistic weight distribution onto tractor drawbar)
        const centerAxleX = -halfL * 0.28;
        const barrelWheelL = 9.2;
        const barrelWheelW = 3.4;
        const barrelTrackY = halfW * 0.82 + barrelWheelW / 2;

        // Draw structural axle beam connecting left and right wheels
        const [ax1x, ax1y] = deform(centerAxleX, -barrelTrackY);
        const [ax2x, ax2y] = deform(centerAxleX, barrelTrackY);
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(ax1x, ax1y);
        ctx.lineTo(ax2x, ax2y);
        ctx.stroke();

        const renderBarrelWheel = (wx: number, wy: number) => {
          const [dwx, dwy] = deform(wx, wy);
          ctx.save();
          ctx.translate(dwx, dwy);
          // Dark tire tread
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(-barrelWheelL / 2, -barrelWheelW / 2, barrelWheelL, barrelWheelW);
          // Silver/grey stamped steel rim
          ctx.fillStyle = '#64748b';
          ctx.fillRect(-barrelWheelL / 2 + 1.5, -barrelWheelW / 2 + 0.6, barrelWheelL - 3.0, barrelWheelW - 1.2);
          // Small central metallic hub cap
          ctx.fillStyle = '#cbd5e1';
          ctx.fillRect(-1.1, -barrelWheelW / 2 + 1.0, 2.2, barrelWheelW - 2.0);
          ctx.restore();
        };
        renderBarrelWheel(centerAxleX, -barrelTrackY);
        renderBarrelWheel(centerAxleX, barrelTrackY);

      } else if (car.type === 'trailer_flatbed_2axle') {
        // 2-Axle Farm Trailer with Steerable Front Turntable Dolly (9.00-16 tires: ~0.92m diameter)
        const rearAxleX = -halfL * 0.56;
        const dollyPivotX = halfL * 0.44;
        const trailerWheelL = 9.6;
        const trailerWheelW = 3.5;
        const trailerTrackY = halfW - 0.5;

        // 1. Rear Fixed Wheels (mounted on rear chassis axle)
        const renderTrailerWheel = (wx: number, wy: number) => {
          const [dwx, dwy] = deform(wx, wy);
          ctx.save();
          ctx.translate(dwx, dwy);
          // Dark weathered agricultural tire (9.00-16)
          ctx.fillStyle = '#1c1f24';
          ctx.fillRect(-trailerWheelL / 2, -trailerWheelW / 2, trailerWheelL, trailerWheelW);
          ctx.fillStyle = '#121519';
          ctx.fillRect(-trailerWheelL / 2 + 0.9, -trailerWheelW / 2 + 0.4, trailerWheelL - 1.8, trailerWheelW - 0.8);
          // Stamped steel rim with aged patina
          ctx.fillStyle = '#475569';
          ctx.fillRect(-trailerWheelL / 2 + 2.0, -trailerWheelW / 2 + 0.7, trailerWheelL - 4.0, trailerWheelW - 1.4);
          // Central hub with axle cap
          ctx.fillStyle = '#1e293b';
          ctx.beginPath();
          ctx.arc(0, 0, 1.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#64748b';
          ctx.beginPath();
          ctx.arc(0, 0, 0.55, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        };
        renderTrailerWheel(rearAxleX, -trailerTrackY);
        renderTrailerWheel(rearAxleX, trailerTrackY);

        // Rear mudflaps behind rear wheels (брызговики)
        const renderMudflap = (wy: number) => {
          const mfx = rearAxleX - trailerWheelL / 2 - 1.0;
          const [dmx, dmy] = deform(mfx, wy);
          ctx.save();
          ctx.translate(dmx, dmy);
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(-0.6, -trailerWheelW / 2 - 0.2, 1.0, trailerWheelW + 0.4);
          ctx.restore();
        };
        renderMudflap(-trailerTrackY);
        renderMudflap(trailerTrackY);

        // 2. Front Dolly Wheels (mounted on front turntable dolly, steered by dolly angle!)
        const dollyWorldAngle = car.trailerDollyAngle !== undefined ? car.trailerDollyAngle : car.angle;
        let relDollyAngle = dollyWorldAngle - car.angle;
        relDollyAngle = ((relDollyAngle + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;

        const renderFrontDollyWheel = (relY: number) => {
          const cosD = Math.cos(relDollyAngle);
          const sinD = Math.sin(relDollyAngle);
          const wx = dollyPivotX - sinD * relY;
          const wy = cosD * relY;
          const [dwx, dwy] = deform(wx, wy);

          ctx.save();
          ctx.translate(dwx, dwy);
          ctx.rotate(relDollyAngle);
          // Dark weathered agricultural tire (9.00-16)
          ctx.fillStyle = '#1c1f24';
          ctx.fillRect(-trailerWheelL / 2, -trailerWheelW / 2, trailerWheelL, trailerWheelW);
          ctx.fillStyle = '#121519';
          ctx.fillRect(-trailerWheelL / 2 + 0.9, -trailerWheelW / 2 + 0.4, trailerWheelL - 1.8, trailerWheelW - 0.8);
          // Stamped steel rim with aged patina
          ctx.fillStyle = '#475569';
          ctx.fillRect(-trailerWheelL / 2 + 2.0, -trailerWheelW / 2 + 0.7, trailerWheelL - 4.0, trailerWheelW - 1.4);
          // Central hub with axle cap
          ctx.fillStyle = '#1e293b';
          ctx.beginPath();
          ctx.arc(0, 0, 1.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#64748b';
          ctx.beginPath();
          ctx.arc(0, 0, 0.55, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        };
        renderFrontDollyWheel(-trailerTrackY);
        renderFrontDollyWheel(trailerTrackY);

      } else if (car.type.startsWith('trailer_semi')) {
        // Semi-Trailer (Бортовой полуприцеп ОдАЗ / МАЗ / НЕФАЗ, рефрижератор, цистерна, контейнеровоз, трал)
        // No front wheels - rests on tractor fifth-wheel saddle or landing gear legs!
        // Dual tandem rear axles with dual tires on each side (8 heavy trailer tires)
        const trailerWheelL = 10.0;
        const trailerWheelW = 3.2;
        const tTrackY = halfW - 0.4;
        const tAxle1X = -halfL * 0.44;
        const tAxle2X = -halfL * 0.72;

        const renderTrailerDualWheel = (axleX: number) => {
          // Left dual tires
          renderFixedWheel(axleX, -tTrackY);
          renderFixedWheel(axleX, -tTrackY + trailerWheelW + 0.3);
          // Right dual tires
          renderFixedWheel(axleX, tTrackY - trailerWheelW * 2 - 0.3);
          renderFixedWheel(axleX, tTrackY - trailerWheelW);
        };
        renderTrailerDualWheel(tAxle1X);
        renderTrailerDualWheel(tAxle2X);

      } else if (isRoadMachinery(car.type)) {
        // Road machinery (tandem rollers, sidewalk roller, pneumatic roller, asphalt paver)
        // Steel drums and pneumatic roller tires are rendered dynamically in their articulated sections!
      } else if (isBespokeModel(car.type)) {
        const { cabinL: cL, cabinW: cW, cabinX: cX } = getVehicleCabinDimensions(car, halfL, halfW, ld, rd);
        renderBespokeModelWheels({
          ctx,
          car,
          halfL,
          halfW,
          fc: effFc,
          rc: effRc,
          cabinX: cX,
          cabinL: cL,
          cabinW: cW,
          deform,
          drawDeformedRect,
          drawDeformedLine,
          drawDeformedCircle,
          nightAlpha,
          renderLayer: 'chassis' as const,
          cameraAngle: this.currentParticleCamera.angle,
        });
      } else if (isRedrawnPassengerCar(car.type)) {
        // High-craft tucked vulcanized tires for redrawn passenger cars
        const rearAxleX = -halfL * 0.65;
        const isOffroadTire =
          car.type === 'offroad_hardcore' ||
          car.type === 'suv_classic_box' ||
          car.type === 'pickup' ||
          car.type === 'pickup_heavy' ||
          car.type === 'suv' ||
          car.type === 'suv_luxury' ||
          car.type === 'wagon_allroad';
        const tuckedTrackY = halfW - wheelW * 0.55;
        const [rlx, rly] = deform(rearAxleX, -tuckedTrackY);
        const [rrx, rry] = deform(rearAxleX, tuckedTrackY);
        renderPassengerCarWheel(ctx, rlx, rly, wheelL, wheelW, 0, isOffroadTire);
        renderPassengerCarWheel(ctx, rrx, rry, wheelL, wheelW, 0, isOffroadTire);
        if (car.type === 'pickup_heavy') {
          const [dlx, dly] = deform(rearAxleX, -(halfW + 1.4 - wheelW * 0.45));
          const [drx, dry] = deform(rearAxleX, halfW + 1.4 - wheelW * 0.45);
          renderPassengerCarWheel(ctx, dlx, dly, wheelL, wheelW * 0.92, 0, true);
          renderPassengerCarWheel(ctx, drx, dry, wheelL, wheelW * 0.92, 0, true);
        }
        const [flx, fly] = deform(frontAxleX, -tuckedTrackY);
        const [frx, fry] = deform(frontAxleX, tuckedTrackY);
        renderPassengerCarWheel(ctx, flx, fly, wheelL, wheelW, car.steerAngle, isOffroadTire);
        renderPassengerCarWheel(ctx, frx, fry, wheelL, wheelW, car.steerAngle, isOffroadTire);
      } else {
        // Standard 4-wheel passenger car
        const rearAxleX = -halfL * 0.65;
        renderFixedWheel(rearAxleX, -trackY);
        renderFixedWheel(rearAxleX, trackY - wheelW);

        // Front wheels (steered)
        const renderSteeredWheel = (wx: number, wy: number) => {
          const [dwx, dwy] = deform(wx, wy);
          ctx.save();
          ctx.translate(dwx, dwy);
          ctx.rotate(car.steerAngle);
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(-wheelL / 2, -wheelW / 2, wheelL, wheelW);
          ctx.fillStyle = isSport ? '#cbd5e1' : '#64748b';
          ctx.fillRect(-wheelL / 2 + 2, -wheelW / 2 + 0.8, wheelL - 4, wheelW - 1.6);
          ctx.restore();
        };
        renderSteeredWheel(frontAxleX, -trackY + wheelW / 2);
        renderSteeredWheel(frontAxleX, trackY - wheelW / 2);
      }

      // Now draw body shell with high-fidelity softbody spline contour (skip for road machinery and motorcycles which have dedicated multi-component architecture)
      const resolvedTruckBody = resolveVehicleTruckFrameAndBody(car);
      const isNewFictional = !resolvedTruckBody && isNewFictionalVehicle(car.type);
      const isRedrawnGazelleTruck = isRedrawnGazelle(car.type);
      const isRedrawnPassenger = !resolvedTruckBody && isRedrawnPassengerCar(car.type);
      const isRedrawnVan = !resolvedTruckBody && isRedrawnVanBus(car.type);
      const isRedrawnMoto = !resolvedTruckBody && isRedrawnMotorcycle(car.type);
      const isRedrawnHeavy = !resolvedTruckBody && isRedrawnHeavyEquipment(car.type);
      const isRedrawnCar = isNewFictional || isRedrawnGazelleTruck || isRedrawnPassenger || isRedrawnVan || isRedrawnMoto || isRedrawnHeavy;

      const buildLowerVCtx = () => {
        const { cabinL: cL, cabinW: cW, cabinX: cX } = getVehicleCabinDimensions(car, halfL, halfW, ld, rd);
        return {
          ctx,
          car,
          halfL,
          halfW,
          fc: effFc,
          rc: effRc,
          cabinX: cX,
          cabinL: cL,
          cabinW: cW,
          deform,
          drawDeformedRect,
          drawDeformedLine,
          drawDeformedCircle,
          nightAlpha,
          renderLayer: 'chassis' as const,
          cameraAngle: this.currentParticleCamera.angle,
        };
      };

      if (!isRoadMachinery(car.type) && !isSoloMoto && !isUralSidecar) {
        if (isRedrawnGazelleTruck) {
          renderGazelleChassisLayer(buildLowerVCtx());
        } else if (resolvedTruckBody) {
          const { cabinL: cL, cabinW: cW, cabinX: cX } = getVehicleCabinDimensions(car, halfL, halfW, ld, rd);
          const truckLowerCtx = {
            ctx,
            car,
            halfL,
            halfW,
            fc,
            rc,
            cabinX: cX,
            cabinL: cL,
            cabinW: cW,
            deform,
            drawDeformedRect,
            drawDeformedLine,
            drawDeformedCircle,
            nightAlpha
          };

          // 1. Render full truck chassis frame, drivetrain, axles, tanks, spare wheel & rear crossmember under cab and bodies
          renderTruckBareFrame(truckLowerCtx, resolvedTruckBody);

          // 2. If tractor (fifth wheel), render fifth-wheel coupling & catwalk on the lower chassis layer so coupled semi-trailers sit above it
          if (resolvedTruckBody.body.id === 'body_fifth_wheel') {
            renderTruckFifthWheelCoupling(truckLowerCtx, resolvedTruckBody);
          }

          // 3. Front cabin & hood painted shell ONLY (never fill behind cabRearX over the chassis frame)
          const cabRearX = cX - cL * 0.5 - 0.4;
          const bId = resolvedTruckBody.body.id;
          const isFireBody = bId === 'body_fire_pumper' || bId === 'body_fire_ladder' || bId === 'body_fire_rescue';
          const cabShellColor = isFireBody ? '#dc2626' : car.color;

          ctx.save();
          ctx.beginPath();
          traceSoftbodyPath(ctx, bodyPoly, polyDvs);
          ctx.closePath();
          ctx.clip();

          ctx.fillStyle = cabShellColor;
          ctx.fillRect(cabRearX, -halfW - 2, (halfL - cabRearX) + 4, halfW * 2 + 4);
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
          ctx.lineWidth = 1.1;
          ctx.strokeRect(cabRearX, -halfW + 0.4, (halfL - cabRearX) - fc, halfW * 2 - 0.8);
          ctx.restore();

          // 4. Cutaway cargo bed / box floor under player when inside truck body
          if (car.isPlayerInsideSaloon) {
            renderTruckBodyCutawayFloorLayer(buildLowerVCtx(), resolvedTruckBody);
          }
        } else if (isNewFictional) {
          renderNewVehicleChassis(buildLowerVCtx(), bodyPoly, polyDvs);
        } else if (isRedrawnPassenger) {
          renderPassengerCarChassisLayer(buildLowerVCtx(), bodyPoly, polyDvs);
        } else if (isRedrawnVan) {
          renderVanBusChassisLayer(buildLowerVCtx());
        } else if (isRedrawnHeavy) {
          renderHeavyEquipmentChassisLayer(buildLowerVCtx());
        } else {
          ctx.fillStyle = car.color;
          ctx.beginPath();
          traceSoftbodyPath(ctx, bodyPoly, polyDvs);
          ctx.closePath();
          ctx.fill();
        }

        // Localized thermal paint blistering, oxidized rust-ash & carbon soot charring on chassis
        const fireProg = dmg.fireProgress || (dmg.isFullyBurnt ? 1.0 : (dmg.cabinFire ? 0.65 : ((dmg.engineFire || dmg.fuelTankFire) ? 0.28 : (dmg.underHoodSmolder ? 0.08 : 0))));
        if (fireProg > 0 || dmg.isFullyBurnt) {
          ctx.save();
          ctx.beginPath();
          traceSoftbodyPath(ctx, bodyPoly, polyDvs);
          ctx.closePath();

          if (dmg.isFullyBurnt || fireProg > 0.72) {
            const charAlpha = Math.min(0.94, fireProg * 0.88 + (dmg.isFullyBurnt ? 0.92 : 0));
            ctx.fillStyle = `rgba(14, 18, 26, ${charAlpha})`;
            ctx.fill();
            // Oxidized iron-oxide scale patches on burnt steel panels
            const rustGrad = ctx.createLinearGradient(-halfL, -halfW * 0.5, halfL, halfW * 0.5);
            rustGrad.addColorStop(0.0, `rgba(68, 32, 18, ${charAlpha * 0.34})`);
            rustGrad.addColorStop(0.5, `rgba(28, 25, 23, ${charAlpha * 0.25})`);
            rustGrad.addColorStop(1.0, `rgba(76, 35, 20, ${charAlpha * 0.38})`);
            ctx.fillStyle = rustGrad;
            ctx.fill();
          } else {
            // Localized soot gradient anchored at the active combustion zone(s)
            const isRearOnly = dmg.fuelTankFire && !dmg.cabinFire && !dmg.engineFire;
            const charCenter = dmg.cabinFire ? 0 : (isRearOnly ? -halfL * 0.34 : halfL * 0.28);
            const charRad = dmg.cabinFire ? halfL * 1.15 : halfL * 0.88;
            const charPeak = Math.min(0.90, 0.32 + fireProg * 0.75);
            const charGrad = ctx.createRadialGradient(charCenter, 0, 2, charCenter, 0, charRad);
            charGrad.addColorStop(0.0, `rgba(12, 15, 22, ${charPeak})`);
            charGrad.addColorStop(0.55, `rgba(18, 23, 34, ${charPeak * 0.65})`);
            charGrad.addColorStop(1.0, `rgba(15, 23, 42, ${Math.min(0.35, fireProg * 0.35)})`);
            ctx.fillStyle = charGrad;
            ctx.fill();
          }

          // Sub-hood / chassis seam incandescent thermal glow
          if ((dmg.engineFire || dmg.fuelTankFire || dmg.cabinFire) && !dmg.isFullyBurnt) {
            const nowSec = visualPerfNow() * 0.001;
            const glowPulse = 0.82 + 0.11 * Math.sin(nowSec * 14.5 + car.x * 0.05) + 0.07 * Math.cos(nowSec * 23.3 + car.y * 0.05);
            const isRearOnly = dmg.fuelTankFire && !dmg.cabinFire && !dmg.engineFire;
            const glowCenter = dmg.cabinFire ? 0 : (isRearOnly ? -halfL * 0.34 : halfL * 0.28);
            const glowRadius = dmg.cabinFire ? halfL * 0.82 : halfL * 0.58;
            const fireInt = Math.max(0.35, dmg.fireIntensity || 0.65);
            const fireGlowGrad = ctx.createRadialGradient(glowCenter, 0, 1, glowCenter, 0, glowRadius);
            fireGlowGrad.addColorStop(0.0, `rgba(255, 235, 140, ${0.58 * glowPulse * fireInt})`);
            fireGlowGrad.addColorStop(0.45, `rgba(249, 115, 22, ${0.42 * glowPulse * fireInt})`);
            fireGlowGrad.addColorStop(1.0, 'rgba(185, 28, 28, 0)');
            ctx.fillStyle = fireGlowGrad;
            ctx.fill();
          }
          ctx.restore();
        }

        if (!resolvedTruckBody) {
          if (!isRedrawnCar) {
            ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
            ctx.lineWidth = 1.2;
            ctx.stroke();
          }

          // Softbody metallic stress highlights and ambient crease shadow lines
          renderSoftbodyStressLines(ctx, bodyPoly, polyDvs);
        }
      }

      // Render redrawn motorcycles and road machinery on chassis layer; legacy specialized trailer/excavator attachments only for non-redrawn models (EK-12)
      if (isRedrawnMoto) {
        renderMotorcycleChassisLayer(buildLowerVCtx());
      } else if (isRedrawnHeavy && isRoadMachinery(car.type)) {
        renderHeavyEquipmentChassisLayer(buildLowerVCtx());
      } else if ((isTrailer || isRoadMachinery(car.type)) && !isRedrawnHeavy && !isNewFictional) {
        const { cabinL: cL, cabinW: cW, cabinX: cX } = getVehicleCabinDimensions(car, halfL, halfW, ld, rd);
        renderSpecializedVehicleAttachments({
          ctx,
          car,
          halfL,
          halfW,
          fc,
          rc,
          cabinX: cX,
          cabinL: cL,
          cabinW: cW,
          deform,
          drawDeformedRect,
          drawDeformedLine,
          drawDeformedCircle,
          nightAlpha,
          renderLayer: 'chassis',
          cameraAngle: this.currentParticleCamera.angle,
        });
      }



      // Sagging bumper & torn body lining attachments (hood buckling is handled natively by each vehicle model's own articulated hood)
      if (!isRedrawnCar) {
        renderSaggingBumpers(ctx, car, bodyPoly, halfL, halfW, deform);
      }
      renderTornBodyLining(ctx, car, bodyPoly, polyDvs);

      // 4. Crease Lines & Scratches (now tightly aligned with mesh deformation)
      if ((fc > 2 || fld > 2 || frd > 2 || dmg.hoodBuckled) && !(shouldRenderUnderHoodEngine(car) && isVehicleHoodVisualOpenOrBuckled(car))) {
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.4)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        const p1 = deform(halfL - effFc - 2, -halfW * 0.35);
        const p2 = deform(halfL * 0.3, 0);
        const p3 = deform(halfL - effFc - 2, halfW * 0.35);
        ctx.moveTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.lineTo(p3[0], p3[1]);
        ctx.stroke();
      }
      if (rc > 2 || rld > 2 || rrd > 2) {
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.4)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        const p1 = deform(-halfL + effRc + 2, -halfW * 0.35);
        const p2 = deform(-halfL * 0.4, 0);
        const p3 = deform(-halfL + effRc + 2, halfW * 0.35);
        ctx.moveTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.lineTo(p3[0], p3[1]);
        ctx.stroke();
      }
      if (dmg.scratches && dmg.scratches.length > 0) {
        ctx.save();
        // Create clipping path matching the softbody car body polygon
        ctx.beginPath();
        traceSoftbodyPath(ctx, bodyPoly, polyDvs);
        ctx.closePath();
        ctx.clip();

        for (const sc of dmg.scratches) {
          ctx.save();
          ctx.translate(sc.x, sc.y);
          ctx.rotate(sc.angle);
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(-sc.length / 2, 0);
          ctx.lineTo(sc.length / 2, 0);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      }

      // (Cabin, roof attachments and heavy utility compartments relocated to renderVehicleCabins)

      // 7. Authentic Forward-Facing Automotive Headlights (Skipped for redrawn passenger cars whose optics are integrated directly into each car model)
      if (!isRedrawnCar) {
      const isPlayer = car.isPlayerControlled;
      const isHighBeam = isEffectiveHighBeam(car) && !isFuseBlown(car, 'headHigh');
      const mainFuseOk = !isFuseBlown(car, isHighBeam ? 'headHigh' : 'headLow');
      const hasHeadlightsOn = mainFuseOk && (isPlayer
        ? isVehicleLampLit(car, isMainHeadlightRequested(car))
        : isVehicleLampLit(car, !!(isMainHeadlightRequested(car) || (nightAlpha > getDriverNightThreshold(car) && !car.isParked))));
      const isLowBeam = (car.headlightMode === 'low' || (hasHeadlightsOn && !isHighBeam)) && !isHighBeam;

      // Archetype classification for accurate top-down optical geometry
      const isClassicRoundSingle = 
        car.type === 'classic_compact' || 
        car.type === 'retro_bubble' || 
        car.type === 'offroad_hardcore' || 
        car.type === 'tractor_mtz82' || 
        car.type === 'tractor_mtz80' || 
        car.type === 'tractor_mtz80_old';

      const isClassicRoundTwin = 
        car.type === 'sedan_classic' || 
        car.type === 'muscle_classic';

      const isAeroSwept = 
        car.type === 'supercar' || 
        car.type === 'sports' || 
        car.type === 'coupe_gt' || 
        car.type === 'sedan_luxury' || 
        car.type === 'suv_luxury' || 
        car.type === 'crossover_compact' || 
        car.type === 'hatch_hot' || 
        car.type === 'sedan_polo' || 
        car.type === 'sedan_accent';

      const optics = getVehicleOpticsMounts(car);
      let [leftLampX, leftLampY] = deform(car.length * optics.headlightLeft.xFrac, car.width * optics.headlightLeft.yFrac);
      let [rightLampX, rightLampY] = deform(car.length * optics.headlightRight.xFrac, car.width * optics.headlightRight.yFrac);
      if (!hasSoftbody) {
        leftLampX -= Math.max(fld, fc);
        leftLampY += ld * 0.15;
        rightLampX -= Math.max(frd, fc);
        rightLampY -= rd * 0.15;
      }

      const drawHeadlight = (lx: number, ly: number, broken: boolean, isLeftLamp: boolean) => {
        ctx.save();

        const isSignaling = car.turnSignal === (isLeftLamp ? 'left' : 'right') || car.turnSignal === 'hazard';
        const signalIntensity = isSignaling ? getVehicleTurnSignalDynamicState(car).intensity : 0;
        const amberColor = signalIntensity > 0.05 
          ? `rgba(245, 158, 11, ${0.45 + 0.55 * signalIntensity})` 
          : '#92400e';

        if (isClassicRoundSingle) {
          // --- A. CLASSIC ROUND HEADLIGHT (Top-Down: Forward-facing chrome bucket & convex front glass) ---
          // In top-down view, a forward-facing cylindrical headlight dome projects along +X.
          // Depth along X is ~2.0px, width along Y is ~2.8px. Dimensions are strictly fixed (no ballooning!).
          const diamY = isTractor ? 2.6 : 3.0;
          const depthX = 2.0;
          const noseX = lx;
          const rearX = lx - depthX;

          // Chrome / dark housing bucket behind (-X)
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.moveTo(rearX, ly - diamY * 0.5);
          ctx.quadraticCurveTo(rearX - 0.7, ly, rearX, ly + diamY * 0.5);
          ctx.lineTo(noseX, ly + diamY * 0.5);
          ctx.lineTo(noseX, ly - diamY * 0.5);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = '#cbd5e1';
          ctx.lineWidth = 0.5;
          ctx.stroke();

          if (broken) {
            ctx.fillStyle = '#090d16';
            ctx.fillRect(rearX + 0.3, ly - diamY * 0.4, depthX - 0.3, diamY * 0.8);
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(rearX + 0.6, ly - 0.3, depthX * 0.4, 0.6);
          } else {
            const reflectorColor = hasHeadlightsOn 
              ? (isHighBeam ? '#ffffff' : '#fef08a') 
              : '#475569';

            // Parabolic reflector cup
            ctx.fillStyle = hasHeadlightsOn ? (isHighBeam ? '#f8fafc' : '#fffbeb') : '#334155';
            ctx.beginPath();
            ctx.moveTo(rearX + 0.4, ly - diamY * 0.38);
            ctx.quadraticCurveTo(rearX + 0.1, ly, rearX + 0.4, ly + diamY * 0.38);
            ctx.lineTo(noseX, ly + diamY * 0.38);
            ctx.lineTo(noseX, ly - diamY * 0.38);
            ctx.closePath();
            ctx.fill();

            // Forward-facing glass lens arc protruding slightly forward (+X)
            ctx.fillStyle = reflectorColor;
            ctx.beginPath();
            ctx.moveTo(noseX - 0.4, ly - diamY * 0.42);
            ctx.quadraticCurveTo(noseX + 0.5, ly, noseX - 0.4, ly + diamY * 0.42);
            ctx.lineTo(noseX - 0.7, ly + diamY * 0.42);
            ctx.quadraticCurveTo(noseX + 0.1, ly, noseX - 0.7, ly - diamY * 0.42);
            ctx.closePath();
            ctx.fill();

            if (hasHeadlightsOn) {
              // Internal filament/projector core (crisp focal point, NOT a giant expanding circle!)
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(noseX - 0.7, ly - 0.35, 0.7, 0.7);
            }
          }

        } else if (isClassicRoundTwin) {
          // --- B. CLASSIC TWIN ROUND HEADLIGHTS (ВАЗ-2106 / Жигули "шестёрка" / Classic Muscle) ---
          const rDiam = 2.2;
          const rDepth = 1.6;
          const outboardY = ly;
          const inboardY = isLeftLamp ? (ly + rDiam * 1.25) : (ly - rDiam * 1.25);

          const bezelMinY = Math.min(outboardY, inboardY) - rDiam * 0.6;
          const bezelMaxY = Math.max(outboardY, inboardY) + rDiam * 0.6;
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(lx - rDepth - 0.4, bezelMinY, rDepth + 0.8, bezelMaxY - bezelMinY);

          const drawSingleTwinRound = (cx: number, cy: number, isHighOnly: boolean) => {
            const rx = cx - rDepth;
            ctx.strokeStyle = '#cbd5e1';
            ctx.lineWidth = 0.5;
            ctx.strokeRect(rx, cy - rDiam * 0.5, rDepth, rDiam);

            if (broken) {
              ctx.fillStyle = '#090d16';
              ctx.fillRect(rx + 0.2, cy - rDiam * 0.4, rDepth - 0.2, rDiam * 0.8);
              return;
            }

            const isOn = hasHeadlightsOn && (isHighBeam || !isHighOnly);
            ctx.fillStyle = isOn ? (isHighBeam ? '#ffffff' : '#fef08a') : '#64748b';
            ctx.fillRect(rx + 0.3, cy - rDiam * 0.4, rDepth - 0.3, rDiam * 0.8);

            ctx.fillStyle = isOn ? '#ffffff' : '#cbd5e1';
            ctx.fillRect(cx - 0.3, cy - rDiam * 0.45, 0.5, rDiam * 0.9);

            if (isOn) {
              ctx.fillStyle = '#ffffff';
              ctx.fillRect(cx - 0.6, cy - 0.3, 0.6, 0.6);
            }
          };

          drawSingleTwinRound(lx, outboardY, false);
          drawSingleTwinRound(lx - 0.2, inboardY, true);

        } else if (isAeroSwept) {
          // --- C. AERODYNAMIC SWEPT-BACK PROJECTOR HEADLIGHTS (Modern Sports, Supercars & Luxury) ---
          const lampW = Math.min(5.2, halfW * 0.30);
          const lampD = 2.0;
          const frontX = lx;
          const backX = lx - lampD;

          const inboardY = isLeftLamp ? (ly + lampW * 0.5) : (ly - lampW * 0.5);
          const outboardY = isLeftLamp ? (ly - lampW * 0.5) : (ly + lampW * 0.5);
          const sweepBack = 0.8;

          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.moveTo(frontX, inboardY);
          ctx.lineTo(frontX - sweepBack, outboardY);
          ctx.lineTo(backX - sweepBack, outboardY);
          ctx.lineTo(backX, inboardY);
          ctx.closePath();
          ctx.fill();

          if (broken) {
            ctx.fillStyle = '#020617';
            ctx.beginPath();
            ctx.moveTo(frontX - 0.3, inboardY);
            ctx.lineTo(frontX - sweepBack - 0.3, outboardY);
            ctx.lineTo(backX - sweepBack + 0.4, outboardY);
            ctx.lineTo(backX + 0.4, inboardY);
            ctx.closePath();
            ctx.fill();
          } else {
            // Outboard amber turn signal / DRL edge
            ctx.fillStyle = amberColor;
            const sigX = frontX - sweepBack;
            ctx.fillRect(sigX - 0.5, isLeftLamp ? (outboardY) : (outboardY - 1.2), 0.8, 1.2);

            // Reflector & dual projector optics (strictly contained within housing)
            ctx.fillStyle = hasHeadlightsOn ? (isHighBeam ? '#f8fafc' : '#fffbeb') : '#1e293b';
            ctx.beginPath();
            ctx.moveTo(frontX - 0.2, inboardY + (isLeftLamp ? -0.2 : 0.2));
            ctx.lineTo(frontX - sweepBack - 0.2, outboardY + (isLeftLamp ? 1.2 : -1.2));
            ctx.lineTo(backX - sweepBack + 0.4, outboardY + (isLeftLamp ? 1.2 : -1.2));
            ctx.lineTo(backX + 0.4, inboardY + (isLeftLamp ? -0.2 : 0.2));
            ctx.closePath();
            ctx.fill();

            const proj1Y = ly + (isLeftLamp ? 0.6 : -0.6);
            const proj2Y = ly + (isLeftLamp ? -0.6 : 0.6);
            const projColor = hasHeadlightsOn ? '#ffffff' : '#cbd5e1';

            ctx.fillStyle = projColor;
            ctx.fillRect(frontX - 1.1, proj1Y - 0.5, 0.8, 1.0);
            ctx.fillRect(frontX - 1.3, proj2Y - 0.5, 0.8, 1.0);

            // Forward-facing glass outer lens (+X edge)
            ctx.fillStyle = hasHeadlightsOn 
              ? (isHighBeam ? 'rgba(255, 255, 255, 0.95)' : 'rgba(254, 240, 138, 0.90)')
              : 'rgba(226, 232, 240, 0.80)';
            ctx.beginPath();
            ctx.moveTo(frontX, inboardY);
            ctx.lineTo(frontX - sweepBack, outboardY);
            ctx.lineTo(frontX - sweepBack - 0.4, outboardY);
            ctx.lineTo(frontX - 0.4, inboardY);
            ctx.closePath();
            ctx.fill();
          }

        } else if (car.type === 'moto_ural_sidecar' && !isLeftLamp) {
          // --- D. URAL SIDECAR RUNNING LIGHT (Teardrop bullet pod on sidecar fender) ---
          const pFront = lx + 1.2;
          const pRear = lx - 1.6;
          const pW = 1.4;
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(pRear, ly - pW * 0.5, 2.8, pW);
          ctx.fillStyle = hasHeadlightsOn ? '#fef08a' : '#cbd5e1';
          ctx.fillRect(pFront - 0.6, ly - pW * 0.4, 0.6, pW * 0.8);

        } else {
          // --- E. STANDARD COMPOSITE RECTANGULAR HEADLIGHTS (Cars, Trucks, Vans, Buses) ---
          const isHeavy = car.type.startsWith('truck_') || car.type === 'bus' || car.type.startsWith('fire_');
          const lampW = isHeavy ? 5.8 : Math.min(5.0, Math.max(3.8, halfW * 0.28));
          const lampD = isHeavy ? 2.2 : 1.8;
          const frontX = lx;
          const backX = lx - lampD;

          const inboardY = isLeftLamp ? (ly + lampW * 0.5) : (ly - lampW * 0.5);
          const outboardY = isLeftLamp ? (ly - lampW * 0.5) : (ly + lampW * 0.5);
          const minY = Math.min(inboardY, outboardY);
          const maxY = Math.max(inboardY, outboardY);

          // Matte dark housing bezel
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(backX - 0.3, minY - 0.2, lampD + 0.6, lampW + 0.4);

          if (broken) {
            ctx.fillStyle = '#090d16';
            ctx.fillRect(backX, minY + 0.2, lampD, lampW - 0.4);
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(backX + 0.4, minY + lampW * 0.3, lampD * 0.4, lampW * 0.4);
          } else {
            // Outboard turn signal section
            const sigWidth = 1.3;
            const sigStartY = isLeftLamp ? minY : (maxY - sigWidth);
            ctx.fillStyle = amberColor;
            ctx.fillRect(backX + 0.2, sigStartY, lampD - 0.2, sigWidth);

            // Main reflector cavity (Inboard of turn signal)
            const refStartY = isLeftLamp ? (minY + sigWidth) : minY;
            const refWidth = lampW - sigWidth;

            const isPositionOrDrlOn = isDrlLit(car);
            ctx.fillStyle = hasHeadlightsOn ? (isHighBeam ? '#f8fafc' : '#fffbeb') : (isPositionOrDrlOn ? '#1e293b' : '#334155');
            ctx.fillRect(backX + 0.3, refStartY + 0.2, lampD - 0.4, refWidth - 0.4);

            if (!hasHeadlightsOn && !isPositionOrDrlOn) {
              ctx.fillStyle = '#64748b';
              ctx.fillRect(backX + 0.5, refStartY + 0.4, lampD * 0.5, refWidth - 0.8);
            }

            // Forward-facing glass lens strip (+X edge)
            ctx.fillStyle = hasHeadlightsOn
              ? (isHighBeam ? '#ffffff' : '#fef08a')
              : (isPositionOrDrlOn ? '#f1f5f9' : '#cbd5e1');
            ctx.fillRect(frontX - 0.4, refStartY + 0.2, 0.5, refWidth - 0.4);

            if (hasHeadlightsOn) {
              ctx.fillStyle = '#ffffff';
              const coreY = refStartY + refWidth * 0.5;
              ctx.fillRect(frontX - 0.9, coreY - 0.35, 0.6, 0.7);
            } else if (isPositionOrDrlOn) {
              ctx.fillStyle = '#ffffff';
              const coreY = refStartY + refWidth * 0.5;
              ctx.fillRect(frontX - 0.6, coreY - 0.2, 0.3, 0.4);
            }
          }
        }

        ctx.restore();
      };

      // Trailers, road machinery, and solo motorcycles have their own specialized lighting
      if (!isTrailer && !isRoadMachinery(car.type) && !isSoloMoto) {
        if (isUralSidecar) {
          drawHeadlight(rightLampX, rightLampY, isHeadlampSideOut(car, 'right', isHighBeam), false);
        } else {
          drawHeadlight(leftLampX, leftLampY, isHeadlampSideOut(car, 'left', isHighBeam), true);
          drawHeadlight(rightLampX, rightLampY, isHeadlampSideOut(car, 'right', isHighBeam), false);
        }
      }

      // 7b. Front Fog Lights (ПТФ передние - в нижних нишах переднего бампера)
      if (isAuxLampLit(car, 'frontFog', !!car.frontFogLightsOn) && !isTrailer && !isRoadMachinery(car.type)) {
        const fogW = 2.4;
        const fogD = 1.2;
        const drawFrontFogLamp = (baseFx: number, baseFy: number, broken: boolean) => {
          if (broken) return;
          let [dfx, dfy] = deform(baseFx, baseFy);
          if (!hasSoftbody) {
            dfx -= fc;
          }
          ctx.save();
          // Lower bumper recess bezel
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(dfx - fogD - 0.3, dfy - fogW * 0.5 - 0.2, fogD + 0.5, fogW + 0.4);
          // Selective yellow / halogen reflector & forward lens
          ctx.fillStyle = '#fde047';
          ctx.fillRect(dfx - fogD, dfy - fogW * 0.5, fogD, fogW);
          // Crisp bulb emitter inside lens (strictly contained, no expanding circles!)
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(dfx - 0.5, dfy - 0.3, 0.5, 0.6);
          ctx.restore();
        };

        const fogLeftX = car.length * (optics.fogLightLeft?.xFrac ?? 0.48);
        const fogLeftY = car.width * (optics.fogLightLeft?.yFrac ?? -0.31);
        const fogRightX = car.length * (optics.fogLightRight?.xFrac ?? 0.48);
        const fogRightY = car.width * (optics.fogLightRight?.yFrac ?? 0.31);

        if (isSoloMoto) {
          drawFrontFogLamp(fogLeftX, 0, isBulbOut(car, 'frontFogL'));
        } else {
          drawFrontFogLamp(fogLeftX, fogLeftY, isBulbOut(car, 'frontFogL'));
          drawFrontFogLamp(fogRightX, fogRightY, isBulbOut(car, 'frontFogR'));
        }
      }

      // 8. Authentic Automotive Rear Light Clusters (Габариты, Стоп-сигналы, Задний ход, Задние ПТФ)
      const isReversing = !isFuseBlown(car, 'reverse') && isAuxLampLit(car, 'reverse', isVehicleReverseGearActive(car));
      const isBraking = !isFuseBlown(car, 'brake') && isAuxLampLit(car, 'brake', !!car.brakeLightsOn);
      let hasTaillightsActive = false;
      if (isTrailer) {
        const towedVeh = vehicles.find(v => v.id === car.towedById || v.trailerId === car.id);
        const isPlugConnected = car.type !== 'trailer_barrel' && (car.trailerPlugConnected !== false);
        if (towedVeh && isPlugConnected) {
          const tHeadlights = towedVeh.isPlayerControlled ? isMainHeadlightRequested(towedVeh) : (isMainHeadlightRequested(towedVeh) || (nightAlpha > getDriverNightThreshold(towedVeh) && !towedVeh.isParked));
          hasTaillightsActive = !!(towedVeh.positionLightsOn || tHeadlights);
        }
      } else {
        hasTaillightsActive = !isFuseBlown(car, 'position') && !!(car.positionLightsOn || hasHeadlightsOn) && !car.isParked;
      }
      const isNightRunning = isAuxLampLit(car, 'tail', hasTaillightsActive);
      const isRearFogActive = !isFuseBlown(car, 'rearFog') && isAuxLampLit(car, 'rearFog', !!car.rearFogLightsOn) && (hasHeadlightsOn || isNightRunning);

      let [rearLeftX, rearLeftY] = deform(car.length * optics.taillightLeft.xFrac, car.width * optics.taillightLeft.yFrac);
      let [rearRightX, rearRightY] = deform(car.length * optics.taillightRight.xFrac, car.width * optics.taillightRight.yFrac);
      if (!hasSoftbody) {
        rearLeftX += rc * 0.85 + rld * 0.4;
        rearLeftY += ld * 0.15;
        rearRightX += rc * 0.85 + rrd * 0.4;
        rearRightY -= rd * 0.15;
      }

      const drawTaillight = (rx: number, ry: number, broken: boolean, isLeftCluster: boolean) => {
        if (broken) {
          ctx.fillStyle = '#090d16';
          ctx.fillRect(rx - 0.4, ry - 1.8, 1.4, 3.6);
          return;
        }

        ctx.save();
        const isSignaling = car.turnSignal === (isLeftCluster ? 'left' : 'right') || car.turnSignal === 'hazard';
        const signalIntensity = isSignaling ? getVehicleTurnSignalDynamicState(car).intensity : 0;
        const isTurnLit = signalIntensity > 0.05;

        if (isSoloMoto) {
          // --- Solo Motorcycle Rear Mudguard Light & Stalk Pods ---
          const mW = 2.4;
          const mD = 1.6;
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(rx - 0.3, -mW * 0.5 - 0.2, mD + 0.4, mW + 0.4);
          ctx.fillStyle = isBraking ? '#ef4444' : (isNightRunning ? '#dc2626' : '#7f1d1d');
          ctx.fillRect(rx, -mW * 0.5, mD, mW);
          if (isBraking) {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(rx + 0.4, -0.4, 0.6, 0.8);
          }
          ctx.restore();
          return;
        }

        // --- Standard & Heavy Multi-Chamber Rear Light Cluster (ECE / ГОСТ) ---
        const isHeavy = car.type.startsWith('truck_') || car.type === 'bus' || car.type.startsWith('fire_');
        const lampW = isHeavy ? 5.8 : Math.min(5.2, Math.max(3.6, halfW * 0.28));
        const lampD = isHeavy ? 2.0 : 1.6;

        const inboardY = isLeftCluster ? (ry + lampW * 0.5) : (ry - lampW * 0.5);
        const outboardY = isLeftCluster ? (ry - lampW * 0.5) : (ry + lampW * 0.5);
        const minY = Math.min(inboardY, outboardY);
        const maxY = Math.max(inboardY, outboardY);

        // Dark perimeter housing border
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(rx - 0.3, minY - 0.2, lampD + 0.5, lampW + 0.4);

        // Section 1: Outboard Turn Indicator Chamber (~1.2px)
        const sigW = 1.2;
        const sigStartY = isLeftCluster ? minY : (maxY - sigW);
        ctx.fillStyle = isTurnLit ? '#f59e0b' : '#92400e';
        ctx.fillRect(rx, sigStartY, lampD - 0.2, sigW);
        if (isTurnLit) {
          ctx.fillStyle = '#fef08a';
          ctx.fillRect(rx + 0.3, sigStartY + 0.2, 0.6, sigW - 0.4);
        }

        // Section 2: Main Running Taillight / Brake Light Chamber (Middle ~2.0px)
        const brakeW = Math.max(1.8, lampW * 0.45);
        const brakeStartY = isLeftCluster ? (minY + sigW) : (maxY - sigW - brakeW);

        if (isBraking) {
          // Brilliant high-candela brake light illumination (STRICTLY LOCKED DIMENSIONS, NO SWELLING!)
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(rx, brakeStartY, lampD - 0.2, brakeW);
          // Concentrated high-intensity filament core
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(rx + 0.4, brakeStartY + 0.3, 0.6, brakeW - 0.6);
        } else if (isNightRunning) {
          // Running taillight (glowing ruby red)
          ctx.fillStyle = '#dc2626';
          ctx.fillRect(rx, brakeStartY, lampD - 0.2, brakeW);
          ctx.fillStyle = '#f87171';
          ctx.fillRect(rx + 0.5, brakeStartY + 0.4, 0.4, brakeW - 0.8);
        } else {
          // Off: deep ruby lens with reflector facets
          ctx.fillStyle = '#7f1d1d';
          ctx.fillRect(rx, brakeStartY, lampD - 0.2, brakeW);
        }

        // Section 3: Inboard Chamber (Reverse Light & Rear Fog Light)
        const inbW = lampW - sigW - brakeW;
        const inbStartY = isLeftCluster ? (minY + sigW + brakeW) : minY;

        if (isReversing) {
          // Brilliant crisp white reverse light
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(rx, inbStartY, lampD - 0.2, inbW);
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(rx + 0.3, inbStartY + 0.2, 0.5, inbW - 0.4);
        } else if (isRearFogActive) {
          // ECE R38 saturated crimson rear fog lamp (intense penetrating red)
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(rx, inbStartY, lampD - 0.2, inbW);
          ctx.fillStyle = '#ff8080';
          ctx.fillRect(rx + 0.3, inbStartY + 0.2, 0.6, inbW - 0.4);
        } else {
          // Off: clear reverse / ruby fog lens
          ctx.fillStyle = isLeftCluster ? '#94a3b8' : '#7f1d1d';
          ctx.fillRect(rx, inbStartY, lampD - 0.2, inbW);
        }

        ctx.restore();
      };

      if (isSoloMoto) {
        drawTaillight(rearLeftX, rearLeftY, dmg.leftTaillightBroken, true);
      } else if (car.type !== 'trailer_barrel' && !isRoadMachinery(car.type)) {
        drawTaillight(rearLeftX, rearLeftY, dmg.leftTaillightBroken, true);
        drawTaillight(rearRightX, rearRightY, dmg.rightTaillightBroken, false);
      }

      // Trailers: Authentic red reflective warning triangles (ECE R3 / ГОСТ 8769-75)
      if (isTrailer && car.type !== 'trailer_barrel') {
        const drawRedReflectorTriangle = (tx: number, ty: number) => {
          ctx.fillStyle = '#dc2626';
          ctx.beginPath();
          ctx.moveTo(tx - 1.5, ty);
          ctx.lineTo(tx + 1.0, ty - 1.8);
          ctx.lineTo(tx + 1.0, ty + 1.8);
          ctx.closePath();
          ctx.fill();
          ctx.strokeStyle = '#7f1d1d';
          ctx.lineWidth = 0.5;
          ctx.stroke();
        };
        drawRedReflectorTriangle(-halfL + 2.2, -halfW * 0.74);
        drawRedReflectorTriangle(-halfL + 2.2, halfW * 0.74);
      }

      // 9. Ultra-Realistic Turn Indicators (Amber Lamps, Filament Inertia, Dynamic Sequential LED "Змейка", Side Repeaters)
      let effectiveTurnSignal = car.turnSignal;
      let effectiveTurnSignalTimer = car.turnSignalTimer || 0;

      if (isTrailer) {
        const towedVeh = vehicles.find(v => v.id === car.towedById || v.trailerId === car.id);
        const isPlugConnected = car.type !== 'trailer_barrel' && (car.trailerPlugConnected !== false);
        if (towedVeh && isPlugConnected) {
          effectiveTurnSignal = towedVeh.turnSignal;
          effectiveTurnSignalTimer = towedVeh.turnSignalTimer || 0;
        } else {
          effectiveTurnSignal = 'none';
        }
      }

      if (effectiveTurnSignal !== 'none' && !isNewFictionalVehicle(car.type) && !isExcavatorVehicle(car) && !(isTractor && isRedrawnHeavyEquipment(car.type))) {
        const turnVehicleProxy = isTrailer 
          ? ({ ...car, type: 'sedan_logan', turnSignal: effectiveTurnSignal, turnSignalTimer: effectiveTurnSignalTimer } as Vehicle)
          : car;
        const turnState = getVehicleTurnSignalDynamicState(turnVehicleProxy, effectiveTurnSignalTimer);

        if (turnState.intensity > 0.01 || turnState.sweepProgress > 0) {
          const isLeft = effectiveTurnSignal === 'left' || effectiveTurnSignal === 'hazard';
          const isRight = effectiveTurnSignal === 'right' || effectiveTurnSignal === 'hazard';
          const cfg = turnState.config;

          const frontTurnX = isTractor 
            ? (car.type === 'tractor_mtz80_old' ? 0.6 : (halfL * 0.10 + 0.6)) 
            : (isSoloMoto ? (halfL - fc - 2.5) : leftLampX);
          const frontTurnY = isTractor 
            ? (halfW * 0.76 * 0.48) 
            : (isSoloMoto ? 3.5 : Math.abs(leftLampY));

          const { cabinX, cabinL } = getVehicleCabinDimensions(car, halfL, halfW, ld, rd);
          const mirrorX = cabinX + cabinL * 0.28;
          const mirrorY = halfW + 1.8;
          const fenderX = frontAxleX + 3.2;
          const fenderY = halfW + 0.3;

          // Helper: Render Dynamic Sequential Sweeping LED Strip ("Светодиодная змейка")
          const renderSequentialLedStrip = (
            startX: number, startY: number,
            endX: number, endY: number,
            segments: number,
            progress: number,
            broken: boolean
          ) => {
            if (broken) return;
            const dx = (endX - startX) / Math.max(1, segments - 1);
            const dy = (endY - startY) / Math.max(1, segments - 1);

            for (let s = 0; s < segments; s++) {
              const segThreshold = (s + 0.5) / segments;
              const isSegLit = progress >= segThreshold;
              const px = startX + dx * s;
              const py = startY + dy * s;

              if (isSegLit) {
                // Saturated amber LED crystal
                ctx.fillStyle = '#f59e0b';
                ctx.fillRect(px - 0.7, py - 0.7, 1.4, 1.4);

                // High-intensity white-hot LED emitter core
                ctx.fillStyle = '#fef08a';
                ctx.fillRect(px - 0.35, py - 0.35, 0.7, 0.7);
              } else {
                // Inactive dark LED micro-lens
                ctx.fillStyle = '#1e293b';
                ctx.fillRect(px - 0.5, py - 0.5, 1.0, 1.0);
              }
            }
          };

          // Helper: Render Front Turn Signal Cluster
          const renderFrontTurnSignal = (sideSign: number, broken: boolean) => {
            if (broken) return;
            const tx = frontTurnX;
            const ty = frontTurnY * sideSign;

            if (cfg.type === 'dynamic_sequential_led') {
              // Front dynamic LED sweeping blade: sweeps from inner grille out towards fender
              const innerX = tx - 1.2;
              const innerY = (frontTurnY - 2.8) * sideSign;
              const outerX = tx + 0.6;
              const outerY = (frontTurnY + 1.0) * sideSign;
              renderSequentialLedStrip(innerX, innerY, outerX, outerY, 7, turnState.sweepProgress, broken);

            } else if (cfg.type === 'led_crisp') {
              // Crisp 3-dot LED matrix within amber chamber
              if (turnState.intensity > 0.5) {
                ctx.fillStyle = 'rgba(245, 158, 11, 0.25)';
                ctx.fillRect(tx - 1.2, ty - 1.2, 2.4, 2.4);

                for (let d = -1; d <= 1; d++) {
                  const dx = tx + d * 0.9;
                  const dy = ty + d * 0.9 * sideSign;
                  ctx.fillStyle = '#f59e0b';
                  ctx.fillRect(dx - 0.6, dy - 0.6, 1.2, 1.2);
                  ctx.fillStyle = '#fef08a';
                  ctx.fillRect(dx - 0.25, dy - 0.25, 0.5, 0.5);
                }
              }

            } else {
              // Incandescent / Halogen Bulb with filament thermal inertia glow
              const curIntensity = turnState.intensity;
              if (curIntensity > 0.05) {
                // Physical amber lens chamber (strictly rectangular corner housing, no circular blooming)
                ctx.fillStyle = `rgba(217, 119, 6, ${0.4 + 0.6 * curIntensity})`;
                ctx.fillRect(tx - 1.1, ty - 1.1, 2.2, 2.2);

                // Heated tungsten filament core
                ctx.fillStyle = `rgba(254, 240, 138, ${curIntensity})`;
                ctx.fillRect(tx - 0.5, ty - 0.5, 1.0, 1.0);
              }
            }
          };

          // Helper: Render Rear Turn Signal Cluster
          const renderRearTurnSignal = (sideSign: number, broken: boolean) => {
            if (broken) return;
            const rx = sideSign < 0 ? rearLeftX : rearRightX;
            const ry = sideSign < 0 ? rearLeftY : rearRightY;

            if (cfg.type === 'dynamic_sequential_led') {
              // Rear dynamic LED sweeping arrow: sweeps from inner boot lid out towards quarter panel
              const innerX = rx + 0.6;
              const innerY = (Math.abs(ry) - 2.8) * sideSign;
              const outerX = rx - 1.0;
              const outerY = (Math.abs(ry) + 1.0) * sideSign;
              renderSequentialLedStrip(innerX, innerY, outerX, outerY, 7, turnState.sweepProgress, broken);

            } else if (cfg.type === 'led_crisp') {
              if (turnState.intensity > 0.5) {
                ctx.fillStyle = 'rgba(245, 158, 11, 0.30)';
                ctx.fillRect(rx - 1.0, ry - 1.5, 2.0, 3.0);

                for (let d = -1; d <= 1; d++) {
                  ctx.fillStyle = '#f59e0b';
                  ctx.fillRect(rx - 0.6, ry + d * 1.0 - 0.6, 1.2, 1.2);
                  ctx.fillStyle = '#fef08a';
                  ctx.fillRect(rx - 0.25, ry + d * 1.0 - 0.25, 0.5, 0.5);
                }
              }

            } else {
              // Incandescent / Halogen Rear Cluster (amber outboard chamber, no circular swelling)
              const curIntensity = turnState.intensity;
              if (curIntensity > 0.05) {
                ctx.fillStyle = `rgba(217, 119, 6, ${0.4 + 0.6 * curIntensity})`;
                ctx.fillRect(rx - 1.1, ry - 1.1, 2.2, 2.2);

                ctx.fillStyle = `rgba(254, 240, 138, ${curIntensity})`;
                ctx.fillRect(rx - 0.55, ry - 0.55, 1.1, 1.1);
              }
            }
          };

          // Helper: Render Side Repeaters (Mirror LED or Fender Bulb)
          const renderSideRepeater = (sideSign: number) => {
            if (cfg.hasSideMirrorRepeaters) {
              const mx = mirrorX;
              const my = mirrorY * sideSign;
              if (cfg.repeaterStyle === 'mirror_led_dynamic') {
                const startX = mx - 1.0;
                const startY = (halfW + 0.8) * sideSign;
                const endX = mx + 1.2;
                const endY = (halfW + 2.6) * sideSign;
                renderSequentialLedStrip(startX, startY, endX, endY, 4, turnState.sweepProgress, false);
              } else if (turnState.intensity > 0.5) {
                // Crisp linear LED strip on outer mirror housing
                ctx.fillStyle = '#f59e0b';
                ctx.fillRect(mx - 0.6, my - 1.2, 1.2, 2.4);
                ctx.fillStyle = '#fef08a';
                ctx.fillRect(mx - 0.3, my - 0.6, 0.6, 1.2);
              }
            } else if (cfg.hasFenderRepeaters) {
              const curIntensity = turnState.intensity;
              if (curIntensity > 0.05) {
                const fx = fenderX;
                const fy = fenderY * sideSign;

                if (cfg.repeaterStyle === 'fender_round') {
                  // Authentic small round amber repeater crystal (1px radius, no halo bloom)
                  ctx.fillStyle = '#f59e0b';
                  ctx.beginPath();
                  ctx.arc(fx, fy, 1.0, 0, Math.PI * 2);
                  ctx.fill();
                  ctx.fillStyle = `rgba(254, 240, 138, ${curIntensity})`;
                  ctx.beginPath();
                  ctx.arc(fx, fy, 0.5, 0, Math.PI * 2);
                  ctx.fill();
                } else {
                  // Rectangular side crystal
                  ctx.fillStyle = '#f59e0b';
                  ctx.fillRect(fx - 0.8, fy - 0.5, 1.6, 1.0);
                  ctx.fillStyle = `rgba(254, 240, 138, ${curIntensity})`;
                  ctx.fillRect(fx - 0.4, fy - 0.25, 0.8, 0.5);
                }
              }
            }
          };

          // Draw Left Side
          if (isLeft) {
            if (!isTrailer) {
              renderFrontTurnSignal(-1, isBulbOut(car, 'turnFL'));
              renderSideRepeater(-1);
            }
            if (car.type !== 'trailer_barrel') {
              renderRearTurnSignal(-1, isBulbOut(car, 'turnRL'));
            }
          }

          // Draw Right Side
          if (isRight) {
            if (!isTrailer) {
              renderFrontTurnSignal(1, isBulbOut(car, 'turnFR'));
              renderSideRepeater(1);
            }
            if (car.type !== 'trailer_barrel') {
              renderRearTurnSignal(1, isBulbOut(car, 'turnRR'));
            }
          }
        }
      }
      } // end if (!isRedrawnCar)

      // 10. Heavy-Duty Realistic Tow Hitch (Фаркоп - только для тракторов, грузовиков и тяжелых пикапов)
      if (canVehicleHaveHitch(car)) {
        const defaultHitchOffset = -halfL - 2;
        const hitchOffset = car.hitchOffset !== undefined ? car.hitchOffset : defaultHitchOffset;
        const carType = car.type || 'sedan';
        const isTractor = carType.startsWith('tractor_');

        if (isTractor) {
          // Agricultural Clevis Jaw / Hook Assembly (ТСУ со шкворнем МТЗ)
          // Rear steel mounting plate attached to transmission casing
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(hitchOffset + 1.0, -2.5, 2.5, 5.0);

          // Clevis jaw brackets (верхняя и нижняя вилка)
          ctx.fillStyle = '#334155';
          ctx.fillRect(hitchOffset - 1.5, -2.0, 3.0, 4.0);
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(hitchOffset - 1.0, -1.0, 2.0, 2.0); // Jaw gap cutout

          // Heavy vertical steel locking pin (шкворень)
          ctx.fillStyle = '#e2e8f0';
          ctx.beginPath();
          ctx.arc(hitchOffset - 0.2, 0, 1.2, 0, Math.PI * 2);
          ctx.fill();

          // Red & Blue hydraulic quick-coupler ports (гидровыходы)
          ctx.fillStyle = '#ef4444'; // Red hydraulic outlet
          ctx.beginPath();
          ctx.arc(hitchOffset + 2.0, -2.0, 0.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#3b82f6'; // Blue hydraulic outlet
          ctx.beginPath();
          ctx.arc(hitchOffset + 2.0, 2.0, 0.8, 0, Math.PI * 2);
          ctx.fill();

          // Black electrical socket (розетка электрооборудования)
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(hitchOffset + 1.2, -0.6, 1.0, 1.2);

          // Red single-line pneumatic coupling head (соединительная головка пневмотормозов)
          ctx.fillStyle = '#991b1b'; // Dark red/burgundy coupling head
          ctx.fillRect(hitchOffset + 1.8, -3.8, 1.2, 1.0);

          // When hitched, draw A-frame drawbar ring inside jaw with hydraulic/brake/electrical lines connected
          if (car.trailerId) {
            // Drawbar ring loop inside clevis jaw
            ctx.strokeStyle = '#0f172a';
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.arc(hitchOffset - 0.2, 0, 1.8, 0, Math.PI * 2);
            ctx.stroke();

            const trailer = vehicles.find(v => v.id === car.trailerId);
            const isPlugConnected = trailer && trailer.trailerPlugConnected;
            const isBrakesConnected = trailer && trailer.trailerBrakesConnected;
            const hasBrakes = trailer && trailer.type === 'trailer_flatbed_2axle';

            // 1. ELECTRICAL WIRE (вилка светотехники)
            if (isPlugConnected) {
              // Coiled black electrical wire running to trailer frame
              ctx.strokeStyle = '#020617';
              ctx.lineWidth = 1.3;
              ctx.beginPath();
              ctx.moveTo(hitchOffset + 1.5, 0);
              ctx.quadraticCurveTo(hitchOffset - 1.0, -2.5, hitchOffset - 3.5, -0.5);
              ctx.stroke();
            } else {
              // Loose dangling electrical wire from trailer
              ctx.strokeStyle = '#020617';
              ctx.lineWidth = 1.3;
              ctx.beginPath();
              ctx.moveTo(hitchOffset - 3.5, -0.5);
              ctx.quadraticCurveTo(hitchOffset - 5.5, 1.5, hitchOffset - 4.5, 3.5);
              ctx.stroke();
            }

            // 2. PNEUMATIC BRAKE HOSE (тормозной пневморукав)
            if (hasBrakes) {
              if (isBrakesConnected) {
                // Red single-line brake hose from coupler head
                ctx.strokeStyle = '#ef4444';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.moveTo(hitchOffset + 2.4, -3.3);
                ctx.quadraticCurveTo(hitchOffset + 0.5, -5.0, hitchOffset - 3.5, -1.5);
                ctx.stroke();
              } else {
                // Loose dangling pneumatic hose hanging from the trailer
                ctx.strokeStyle = '#ef4444';
                ctx.lineWidth = 1.2;
                ctx.beginPath();
                ctx.moveTo(hitchOffset - 3.5, -1.5);
                ctx.quadraticCurveTo(hitchOffset - 5.5, -3.5, hitchOffset - 4.0, -5.0);
                ctx.stroke();
              }
            }

            // 3. HYDRAULIC LINES (гидросистема - красный и синий шланги опрокидывания)
            if (isPlugConnected) {
              ctx.strokeStyle = '#dc2626'; // Red high-pressure hydraulic hose
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.moveTo(hitchOffset + 2.0, -2.0);
              ctx.quadraticCurveTo(hitchOffset, -3.5, hitchOffset - 3.0, -1.0);
              ctx.stroke();

              ctx.strokeStyle = '#2563eb'; // Blue return/lift hydraulic hose
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.moveTo(hitchOffset + 2.0, 2.0);
              ctx.quadraticCurveTo(hitchOffset, 3.5, hitchOffset - 3.0, 1.0);
              ctx.stroke();
            } else {
              // Dangling hydraulic hoses from trailer
              ctx.strokeStyle = '#dc2626';
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.moveTo(hitchOffset - 3.0, -1.0);
              ctx.quadraticCurveTo(hitchOffset - 5.0, -2.5, hitchOffset - 4.5, -4.0);
              ctx.stroke();

              ctx.strokeStyle = '#2563eb';
              ctx.lineWidth = 1.1;
              ctx.beginPath();
              ctx.moveTo(hitchOffset - 3.0, 1.0);
              ctx.quadraticCurveTo(hitchOffset - 5.0, 2.5, hitchOffset - 4.5, 4.0);
              ctx.stroke();
            }
          }
        } else if (carType === 'truck_semi') {
          // --- SEMI-TRUCK TRACTOR: FIFTH WHEEL & SPIRAL PIGTAIL COILS ("КОСИЧКИ") ---
          // No rear pintle hook! Coupling is performed via the fifth-wheel saddle.
          // Behind the sleeper cab is the headache rack / pylon with spring-supported spiral hoses.
          const cabRackX = halfL * 0.16; // Just behind sleeper cab
          const trailer = car.trailerId ? vehicles.find(v => v.id === car.trailerId) : null;
          const isBrakesConnected = trailer ? !!trailer.trailerBrakesConnected : false;
          const isPlugConnected = trailer ? !!trailer.trailerPlugConnected : false;

          // Helper to draw a spring-coiled spiral hose ("косичка")
          const drawCoiledHose = (x1: number, y1: number, x2: number, y2: number, color: string, coils: number, radius: number, lineW: number) => {
            ctx.strokeStyle = color;
            ctx.lineWidth = lineW;
            ctx.lineCap = 'round';
            ctx.lineJoin = 'round';
            ctx.beginPath();
            const segs = 32;
            const dx = x2 - x1;
            const dy = y2 - y1;
            const len = Math.hypot(dx, dy) || 1;
            const nx = -dy / len;
            const ny = dx / len;

            ctx.moveTo(x1, y1);
            for (let i = 1; i <= segs; i++) {
              const t = i / segs;
              const angle = t * coils * Math.PI * 2;
              const wave = Math.sin(angle) * radius;
              const sag = Math.sin(t * Math.PI) * 0.4;
              const px = x1 + dx * t + nx * wave + (dx / len) * sag;
              const py = y1 + dy * t + ny * wave + (dy / len) * sag;
              ctx.lineTo(px, py);
            }
            ctx.stroke();
          };

          // Draw Pylon / Headache Rack Hose Hangers ("Гитара" со стойкой и пружинами)
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(cabRackX - 0.8, -4.5, 1.6, 9.0); // Transverse support bar
          ctx.fillStyle = '#334155';
          ctx.fillRect(cabRackX - 0.5, -3.5, 1.0, 7.0);

          // Spring tension hanger brackets (пружинные подвесы)
          ctx.strokeStyle = '#94a3b8';
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(cabRackX, -2.6);
          ctx.lineTo(cabRackX - 1.2, -2.6);
          ctx.moveTo(cabRackX, 0);
          ctx.lineTo(cabRackX - 1.2, 0);
          ctx.moveTo(cabRackX, 2.6);
          ctx.lineTo(cabRackX - 1.2, 2.6);
          ctx.stroke();

          if (trailer && car.trailerId) {
            // Trailer front bulkhead connection manifold in tractor's local coordinates
            const trCouplerOffset = trailer.couplerOffset !== undefined ? trailer.couplerOffset : 50;
            // The front headboard with gladhands is ahead of the kingpin
            const trHeadDist = trCouplerOffset + 4;
            const trHeadWorldX = trailer.x + Math.cos(trailer.angle) * trHeadDist;
            const trHeadWorldY = trailer.y + Math.sin(trailer.angle) * trHeadDist;

            const tdx = trHeadWorldX - car.x;
            const tdy = trHeadWorldY - car.y;
            const cosA = Math.cos(car.angle);
            const sinA = Math.sin(car.angle);
            const trLocalX = tdx * cosA + tdy * sinA;
            const trLocalY = -tdx * sinA + tdy * cosA;

            // 1. RED PNEUMATIC EMERGENCY BRAKE LINE (Красная питающая магистраль)
            if (isBrakesConnected) {
              drawCoiledHose(cabRackX - 1.2, -2.6, trLocalX, trLocalY - 2.8, '#ef4444', 16, 1.2, 1.3);
            } else {
              // Hanging coiled loop parked on cab rack
              drawCoiledHose(cabRackX - 1.2, -2.6, cabRackX - 3.8, -4.2, '#ef4444', 8, 1.0, 1.2);
            }

            // 2. BLUE/YELLOW PNEUMATIC SERVICE BRAKE LINE (Синяя управляющая магистраль)
            if (isBrakesConnected) {
              drawCoiledHose(cabRackX - 1.2, 2.6, trLocalX, trLocalY + 2.8, '#2563eb', 16, 1.2, 1.3);
            } else {
              // Hanging coiled loop parked on cab rack
              drawCoiledHose(cabRackX - 1.2, 2.6, cabRackX - 3.8, 4.2, '#2563eb', 8, 1.0, 1.2);
            }

            // 3. BLACK 24V ELECTRICAL PIGTAIL (Черная витая электрокосичка светотехники)
            if (isPlugConnected) {
              drawCoiledHose(cabRackX - 1.2, 0, trLocalX, trLocalY, '#020617', 20, 1.4, 1.4);
            } else {
              // Hanging coiled loop parked on cab rack
              drawCoiledHose(cabRackX - 1.2, 0, cabRackX - 4.2, 0, '#020617', 10, 1.1, 1.3);
            }
          } else {
            // Unhitched tractor: all three pigtails hang neatly coiled on the parking dock of the headache rack
            drawCoiledHose(cabRackX - 1.2, -2.6, cabRackX - 3.8, -4.2, '#ef4444', 8, 1.0, 1.2);
            drawCoiledHose(cabRackX - 1.2, 2.6, cabRackX - 3.8, 4.2, '#2563eb', 8, 1.0, 1.2);
            drawCoiledHose(cabRackX - 1.2, 0, cabRackX - 4.2, 0, '#020617', 10, 1.1, 1.3);
          }
        } else {
          // Trucks / Heavy Pickups: Forged Pintle Hook (Буксирный прибор типа "зев") or Receiver Hitch
          const isPickup = carType === 'pickup' || carType === 'pickup_heavy';

          if (isPickup) {
            // Pickup 2-inch square tube receiver + drop ball drawbar
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(hitchOffset + 1.2, -1.5, 2.5, 3.0); // Receiver box
            ctx.fillStyle = '#1e293b';
            ctx.fillRect(hitchOffset - 1.2, -1.0, 2.8, 2.0); // Square drawbar mount
            ctx.fillStyle = '#cbd5e1';
            ctx.beginPath();
            ctx.arc(hitchOffset - 1.2, 0, 1.3, 0, Math.PI * 2); // Tow ball
            ctx.fill();

            // Dual safety chain loops
            ctx.strokeStyle = '#64748b';
            ctx.lineWidth = 0.8;
            ctx.strokeRect(hitchOffset, -2.2, 1.2, 0.8);
            ctx.strokeRect(hitchOffset, 1.4, 1.2, 0.8);
          } else {
            // Heavy Truck Forged Pintle Jaw & Hook (Буксирный прибор ГАЗ/КАМАЗ)
            ctx.fillStyle = '#0f172a';
            ctx.fillRect(hitchOffset + 0.8, -3.0, 2.2, 6.0); // Frame crossmember base plate

            // Forged steel pintle hook jaw
            ctx.fillStyle = '#1e293b';
            ctx.beginPath();
            ctx.arc(hitchOffset - 0.8, 0, 2.2, -Math.PI * 0.75, Math.PI * 0.75);
            ctx.fill();
            ctx.fillStyle = '#334155';
            ctx.fillRect(hitchOffset - 1.8, -1.2, 2.2, 2.4);

            // Chrome safety latch pin (собачка затвора)
            ctx.fillStyle = '#cbd5e1';
            ctx.fillRect(hitchOffset - 1.2, -1.8, 1.4, 0.8);

            // Red and blue pneumatic gladhand air brake connectors (пневмовыводы тормозов)
            ctx.fillStyle = '#ef4444'; // Red emergency air line
            ctx.fillRect(hitchOffset + 1.5, -2.8, 1.2, 1.2);
            ctx.fillStyle = '#2563eb'; // Blue service air line
            ctx.fillRect(hitchOffset + 1.5, 1.6, 1.2, 1.2);
          }

          // When hitched to trailer:
          if (car.trailerId) {
            // Heavy drawbar ring eye coupled into jaw
            ctx.fillStyle = '#020617';
            ctx.beginPath();
            ctx.arc(hitchOffset - 1.2, 0, 2.0, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = '#f59e0b'; // Yellow safety pin lock lever
            ctx.fillRect(hitchOffset - 1.8, -0.6, 2.2, 1.2);

            const trailer = vehicles.find(v => v.id === car.trailerId);
            const isBrakesConnected = trailer && trailer.trailerBrakesConnected;
            const isPlugConnected = trailer && trailer.trailerPlugConnected;

            if (isBrakesConnected) {
              // Coiled red & blue pneumatic air brake lines (connected!)
              ctx.strokeStyle = '#ef4444';
              ctx.lineWidth = 1.0;
              ctx.beginPath();
              ctx.moveTo(hitchOffset + 1.5, -2.2);
              ctx.quadraticCurveTo(hitchOffset - 0.5, -4.0, hitchOffset - 2.5, -1.2);
              ctx.stroke();

              ctx.strokeStyle = '#2563eb';
              ctx.lineWidth = 1.0;
              ctx.beginPath();
              ctx.moveTo(hitchOffset + 1.5, 2.2);
              ctx.quadraticCurveTo(hitchOffset - 0.5, 4.0, hitchOffset - 2.5, 1.2);
              ctx.stroke();
            } else {
              // Disconnected air hoses hanging down from trailer
              ctx.strokeStyle = '#ef4444';
              ctx.lineWidth = 1.0;
              ctx.beginPath();
              ctx.moveTo(hitchOffset - 2.5, -1.2);
              ctx.quadraticCurveTo(hitchOffset - 4.5, -3.5, hitchOffset - 3.5, -5.0);
              ctx.stroke();

              ctx.strokeStyle = '#2563eb';
              ctx.lineWidth = 1.0;
              ctx.beginPath();
              ctx.moveTo(hitchOffset - 2.5, 1.2);
              ctx.quadraticCurveTo(hitchOffset - 4.5, 3.5, hitchOffset - 3.5, 5.0);
              ctx.stroke();
            }

            if (isPlugConnected) {
              // Coiled black electrical plug connected (7-pin cord)
              ctx.strokeStyle = '#020617';
              ctx.lineWidth = 1.3;
              ctx.beginPath();
              ctx.moveTo(hitchOffset + 1.5, 0);
              ctx.quadraticCurveTo(hitchOffset - 0.5, -1.5, hitchOffset - 2.5, 0);
              ctx.stroke();
            } else {
              // Disconnected coiled black electrical wire hanging
              ctx.strokeStyle = '#020617';
              ctx.lineWidth = 1.3;
              ctx.beginPath();
              ctx.moveTo(hitchOffset - 2.5, 0);
              ctx.quadraticCurveTo(hitchOffset - 5.0, 2.0, hitchOffset - 4.0, 3.5);
              ctx.stroke();
            }
          }
        }
      }

      // --- DYNAMIC REARVIEW CAMERA GUIDELINES ---
      const isModernCar = ['sports', 'sedan_luxury', 'suv_luxury', 'supercar', 'coupe_gt', 'wagon_modern', 'wagon_allroad'].includes(car.type);
      const hasCamera = !!(car.hasRearviewCamera || isModernCar);
      // Camera guidelines belong to the driver's screen: draw only while the local player sits in this car
      const isLocalDriverSeated = !!(player && player.isInVehicle && player.currentVehicleId === car.id);
      if (hasCamera && isLocalDriverSeated && isVehicleReverseGearActive(car)) {
        ctx.save();

        // Compact, realistic backup camera distance (~3.6m to 4.5m, ~1.2 car lengths)
        const maxDist = 48;
        const step = 3;
        const steer = car.steerAngle || 0;
        const baseWB = car.wheelBase || 30;
        const trackW = halfW - 0.8; // Car width tracking (outer tires)
        
        const rearAxleX = -halfL + (car.wheelBase ? Math.max(6, (car.length - car.wheelBase) * 0.5) : 8);
        const rearOverhang = rearAxleX - (-halfL); // Distance from rear axle to rear bumper
        
        const pointsLeft: { x: number; y: number; alpha: number }[] = [];
        const pointsRight: { x: number; y: number; alpha: number }[] = [];
        
        // Exact kinematic Ackerman circle calculation:
        // Preserves constant track width perpendicular to curve without distortion
        const isTurning = Math.abs(steer) > 0.015;
        const R = isTurning ? (baseWB / Math.tan(steer)) : 0;
        
        for (let s = 0; s <= maxDist; s += step) {
          if (!isTurning) {
            const px = -halfL - s;
            pointsLeft.push({ x: px, y: -trackW, alpha: 0 });
            pointsRight.push({ x: px, y: trackW, alpha: 0 });
          } else {
            const alpha = s / R;
            // Centerline along the circular arc
            const cx = rearAxleX - (R * Math.sin(alpha) + rearOverhang * Math.cos(alpha));
            const cy = R - (R * Math.cos(alpha) - rearOverhang * Math.sin(alpha));
            
            // Unit normal vector perpendicular to curve (pointing across car width towards +Y)
            const nx = Math.sin(alpha);
            const ny = Math.cos(alpha);
            
            // Left and right guide points strictly maintain vehicle track width (2 * trackW)
            pointsLeft.push({ x: cx - trackW * nx, y: cy - trackW * ny, alpha });
            pointsRight.push({ x: cx + trackW * nx, y: cy + trackW * ny, alpha });
          }
        }
        
        // High-contrast automotive zone color palette
        const getColorForDist = (t: number) => {
          if (t <= 14) return 'rgba(239, 68, 68, 0.9)';   // Red Stop Zone (< 1.2m)
          if (t <= 30) return 'rgba(245, 158, 11, 0.9)';  // Amber Caution Zone (1.2m - 2.5m)
          return 'rgba(16, 185, 129, 0.9)';              // Emerald Safe Zone (2.5m - 4.0m)
        };

        // Draw left and right dynamic guide rails
        ctx.lineWidth = 2.0;
        for (let i = 0; i < pointsLeft.length - 1; i++) {
          const t = i * step;
          const strokeColor = getColorForDist(t);
          ctx.strokeStyle = strokeColor;
          
          // Left rail segment
          ctx.beginPath();
          ctx.moveTo(pointsLeft[i].x, pointsLeft[i].y);
          ctx.lineTo(pointsLeft[i + 1].x, pointsLeft[i + 1].y);
          ctx.stroke();
          
          // Right rail segment
          ctx.beginPath();
          ctx.moveTo(pointsRight[i].x, pointsRight[i].y);
          ctx.lineTo(pointsRight[i + 1].x, pointsRight[i + 1].y);
          ctx.stroke();
        }

        // Draw colored distance crossbars / rungs with OEM tick marks
        const drawRung = (distIndex: number) => {
          const ptL = pointsLeft[distIndex];
          const ptR = pointsRight[distIndex];
          if (!ptL || !ptR) return;
          const t = distIndex * step;
          const color = getColorForDist(t);
          
          ctx.strokeStyle = color;
          ctx.lineWidth = 2.2;
          ctx.beginPath();
          ctx.moveTo(ptL.x, ptL.y);
          ctx.lineTo(ptR.x, ptR.y);
          ctx.stroke();

          // Tick marks at the edges aligned with trajectory tangent
          const tx = -Math.cos(ptL.alpha);
          const ty = Math.sin(ptL.alpha);
          const tickLen = 3.5;
          ctx.beginPath();
          ctx.moveTo(ptL.x, ptL.y);
          ctx.lineTo(ptL.x + tx * tickLen, ptL.y + ty * tickLen);
          ctx.moveTo(ptR.x, ptR.y);
          ctx.lineTo(ptR.x + tx * tickLen, ptR.y + ty * tickLen);
          ctx.stroke();
        };

        // Rungs: 14px (Red stop line), 30px (Amber warning line), 48px (Green limit line)
        drawRung(Math.floor(14 / step));
        drawRung(Math.floor(30 / step));
        drawRung(Math.floor(48 / step));

        ctx.restore();
      }

      // --- WET BODYWORK CLEARCOAT SPECULAR SHEEN (after wading / rain / river splash) ---
      const wetCoat = Math.max(car.wetCoatTimer ? Math.min(1, car.wetCoatTimer / 12) : 0, (car.waterDepth || 0) > 0.04 ? 0.9 : 0);
      if (wetCoat > 0.04 && !isExcavatorVehicle(car)) {
        ctx.save();
        traceSoftbodyPath(ctx, basePoly, polyDvs);
        ctx.clip();
        const sheenGrad = ctx.createLinearGradient(-halfL * 0.7, -halfW, halfL * 0.7, halfW);
        sheenGrad.addColorStop(0, `rgba(186, 230, 253, ${(wetCoat * 0.14).toFixed(3)})`);
        sheenGrad.addColorStop(0.48, `rgba(255, 255, 255, ${(wetCoat * 0.20).toFixed(3)})`);
        sheenGrad.addColorStop(1, `rgba(15, 23, 42, ${(wetCoat * 0.18).toFixed(3)})`);
        ctx.fillStyle = sheenGrad;
        ctx.fillRect(-halfL - 2, -halfW - 2, car.length + 4, car.width + 4);
        ctx.restore();
      }

      // --- ACCUMULATED SNOW COAT ON PARKED / SLOW VEHICLE BODYWORK (warm hood melts faster) ---
      const snowCoat = car.snowCoat ?? 0;
      if (snowCoat > 0.05 && !isExcavatorVehicle(car)) {
        ctx.save();
        traceSoftbodyPath(ctx, basePoly, polyDvs);
        ctx.clip();
        const warmHoodFactor = Math.max(0, Math.min(1, ((car.engineTemp ?? 20) - 48) / 42));
        const rearAlpha = Math.min(0.84, snowCoat * 0.82);
        const midAlpha = Math.min(0.80, snowCoat * 0.76);
        const hoodAlpha = Math.max(0, rearAlpha * (1 - warmHoodFactor * 0.92));
        // Local +X is front (hood), -X is rear (trunk/roof)
        const snowGrad = ctx.createLinearGradient(-halfL, 0, halfL, 0);
        snowGrad.addColorStop(0, `rgba(241, 245, 249, ${rearAlpha.toFixed(3)})`);
        snowGrad.addColorStop(0.52, `rgba(248, 250, 252, ${midAlpha.toFixed(3)})`);
        snowGrad.addColorStop(0.74, `rgba(241, 245, 249, ${((midAlpha + hoodAlpha) * 0.5).toFixed(3)})`);
        snowGrad.addColorStop(1, `rgba(236, 244, 252, ${hoodAlpha.toFixed(3)})`);
        ctx.fillStyle = snowGrad;
        ctx.fillRect(-halfL - 2, -halfW - 2, car.length + 4, car.width + 4);
        ctx.restore();
      }

      ctx.restore();
    }
  }

  // --- VEHICLE CABINS, ROOFS & ROOF ATTACHMENTS (Drawn on top of lightmap) ---
  private renderVehicleCabins(vehicles: Vehicle[], nightAlpha: number, gridMode?: boolean, player?: Player) {
    const ctx = this.ctx;

    for (const car of vehicles) {
      if (player) {
        car.isPlayerInsideSaloon = !!(player.insideBusId === car.id || (player.sittingState?.type === 'bus_seat' && player.sittingState?.targetId === car.id));
      }
      ctx.save();
      if (car.ghostingAlpha !== undefined) {
        ctx.globalAlpha = car.ghostingAlpha;
      }
      ctx.translate(car.x, car.y);
      ctx.rotate(car.angle);

      const halfL = car.length / 2;
      const halfW = car.width / 2;

      const dmg: VehicleDamage = car.damage || ({
        health: 100, frontCrumple: 0, rearCrumple: 0, leftDent: 0, rightDent: 0,
        frontLeftDent: 0, frontRightDent: 0, rearLeftDent: 0, rearRightDent: 0,
        hoodBuckled: false, windshieldCracked: false, rearGlassCracked: false,
        leftHeadlightBroken: false, rightHeadlightBroken: false,
        leftTaillightBroken: false, rightTaillightBroken: false,
        engineSmoking: false, underHoodSmolder: false, engineFire: false, cabinFire: false,
        fireProgress: 0, fireIntensity: 0, isFullyBurnt: false, scratches: [], deformedVertices: []
      } as unknown as VehicleDamage);

      const fc = Math.min(halfL * 0.68, dmg.frontCrumple || 0);
      const rc = Math.min(halfL * 0.55, dmg.rearCrumple || 0);
      const ld = Math.min(halfW * 0.65, dmg.leftDent || 0);
      const rd = Math.min(halfW * 0.65, dmg.rightDent || 0);
      const fld = Math.min(halfL * 0.50, dmg.frontLeftDent || 0);
      const frd = Math.min(halfL * 0.50, dmg.frontRightDent || 0);
      const rld = Math.min(halfL * 0.45, dmg.rearLeftDent || 0);
      const rrd = Math.min(halfL * 0.45, dmg.rearRightDent || 0);

      const hasSoftbody = !!(dmg.deformedVertices && dmg.deformedVertices.length >= 16);
      const effFc = hasSoftbody ? 0 : fc;
      const effRc = hasSoftbody ? 0 : rc;
      const effLd = hasSoftbody ? 0 : ld;
      const effRd = hasSoftbody ? 0 : rd;
      const effFld = hasSoftbody ? 0 : fld;
      const effFrd = hasSoftbody ? 0 : frd;
      const effRld = hasSoftbody ? 0 : rld;
      const effRrd = hasSoftbody ? 0 : rrd;

      const rawBasePoly = getVehicleBasePolygon(car, halfL, halfW, effFc, effRc, effLd, effRd, effFld, effFrd, effRld, effRrd);
      const perimCount = dmg.nodeBeam?.perimeterCount ?? 0;
      const basePoly = hasSoftbody
        ? densifyBasePolyForSoftbody(rawBasePoly, dmg.deformedVertices!, perimCount)
        : rawBasePoly;

      // Вершины контура (углы + середины рёбер) сопоставляются с узлами по геометрии, а не по индексу
      const polyDvs = hasSoftbody
        ? mapPolyToDeformVerts(basePoly, dmg.deformedVertices!, perimCount)
        : dmg.deformedVertices;

      let bodyPoly = basePoly;
      if (hasSoftbody) {
        bodyPoly = basePoly.map((bv, idx) => {
          const dv = polyDvs![idx];
          if (!dv) return bv;
          const ox = isFinite(dv.offsetX) ? dv.offsetX : 0;
          const oy = isFinite(dv.offsetY) ? dv.offsetY : 0;
          const ex = isFinite(dv.elasticX) ? Math.max(-10.0, Math.min(10.0, dv.elasticX)) : 0;
          const ey = isFinite(dv.elasticY) ? Math.max(-10.0, Math.min(10.0, dv.elasticY)) : 0;

          return {
            x: bv.x + ox + ex,
            y: bv.y + oy + ey
          };
        });
      }

      const deform = (px: number, py: number): [number, number] => {
        const nbNodes = dmg.nodeBeam?.nodes;
        if (nbNodes && nbNodes.length > 0) {
          let totalWeight = 0;
          let dx = 0;
          let dy = 0;
          for (let i = 0; i < nbNodes.length; i++) {
            const n = nbNodes[i];
            const ndx = isFinite(n.offsetX) ? n.offsetX : 0;
            const ndy = isFinite(n.offsetY) ? n.offsetY : 0;
            const distSq = (px - n.origX) * (px - n.origX) + (py - n.origY) * (py - n.origY);
            if (distSq < 0.25) {
              return [px + ndx, py + ndy];
            }
            const denom = distSq + 4;
            const weight = 1 / (denom * denom);
            totalWeight += weight;
            dx += ndx * weight;
            dy += ndy * weight;
          }
          if (totalWeight > 0) {
            return [px + dx / totalWeight, py + dy / totalWeight];
          }
          return [px, py];
        }

        let totalWeight = 0;
        let dx = 0;
        let dy = 0;
        const polyLen = Math.min(basePoly.length, bodyPoly.length);
        for (let i = 0; i < polyLen; i++) {
          const bp = basePoly[i];
          const bvp = bodyPoly[i];
          if (!bp || !bvp) continue;
          const distSq = (px - bp.x) * (px - bp.x) + (py - bp.y) * (py - bp.y);
          if (distSq < 0.25) {
            return [bvp.x, bvp.y];
          }
          const denom = distSq + 4;
          const weight = 1 / (denom * denom);
          totalWeight += weight;
          dx += (bvp.x - bp.x) * weight;
          dy += (bvp.y - bp.y) * weight;
        }
        if (totalWeight > 0) {
          return [px + dx / totalWeight, py + dy / totalWeight];
        }
        return [px, py];
      };

      const drawDeformedRect = (rx: number, ry: number, rw: number, rh: number, fillStyle: string | CanvasGradient) => {
        const p1 = deform(rx, ry);
        const p2 = deform(rx + rw, ry);
        const p3 = deform(rx + rw, ry + rh);
        const p4 = deform(rx, ry + rh);
        ctx.fillStyle = fillStyle;
        ctx.beginPath();
        ctx.moveTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.lineTo(p3[0], p3[1]);
        ctx.lineTo(p4[0], p4[1]);
        ctx.closePath();
        ctx.fill();
      };

      const drawDeformedLine = (x1: number, y1: number, x2: number, y2: number, strokeStyle: string, lineWidth: number, isDashed = false) => {
        const p1 = deform(x1, y1);
        const p2 = deform(x2, y2);
        ctx.strokeStyle = strokeStyle;
        ctx.lineWidth = lineWidth;
        ctx.save();
        if (isDashed) ctx.setLineDash([2, 2]);
        ctx.beginPath();
        ctx.moveTo(p1[0], p1[1]);
        ctx.lineTo(p2[0], p2[1]);
        ctx.stroke();
        ctx.restore();
      };

      const drawDeformedCircle = (cx: number, cy: number, r: number, color: string, strokeColor?: string, lineWidth?: number) => {
        ctx.fillStyle = color;
        ctx.beginPath();
        const steps = 12;
        for (let i = 0; i <= steps; i++) {
          const angle = (i / steps) * Math.PI * 2;
          const px = cx + Math.cos(angle) * r;
          const py = cy + Math.sin(angle) * r;
          const [dpx, dpy] = deform(px, py);
          if (i === 0) ctx.moveTo(dpx, dpy);
          else ctx.lineTo(dpx, dpy);
        }
        ctx.fill();
        if (strokeColor) {
          ctx.strokeStyle = strokeColor;
          ctx.lineWidth = lineWidth || 1.0;
          ctx.stroke();
        }
      };

      // Cabin dimensions setup
      const { cabinL, cabinW, cabinX } = getVehicleCabinDimensions(car, halfL, halfW, ld, rd);

      const vCtx = {
        ctx,
        car,
        halfL,
        halfW,
        fc: effFc,
        rc: effRc,
        cabinX,
        cabinL,
        cabinW,
        deform,
        drawDeformedRect,
        drawDeformedLine,
        drawDeformedCircle,
        nightAlpha,
        renderLayer: 'upper' as const,
        cameraAngle: this.currentParticleCamera.angle,
      };

      const isTrailer = car.type.startsWith('trailer_') || car.isTrailer || car.type === 'trailer_barrel' || car.type === 'trailer_flatbed_2axle';
      const isMachinery = isRoadMachinery(car.type);

      if (isTrailer || isMachinery) {
        if (isRedrawnHeavyEquipment(car.type)) {
          renderHeavyEquipmentUpperLayer(vCtx);
        } else {
          // Render specialized attachments and excavator superstructure (EK-12)
          renderSpecializedVehicleAttachments(vCtx);
        }
        ctx.restore();

        // Ground digging / dumping reticle for player-controlled EK-12 excavator
        if (isExcavatorVehicle(car) && car.isPlayerControlled && (car.exOperatorMode || (car.exBucketLoad ?? 0) > 0.04)) {
          const exGeom = getExcavatorGeometry(car);
          const gx = exGeom.worldBucketX;
          const gy = exGeom.worldBucketY;
          const onGrade = exGeom.isBucketGroundLevel;
          ctx.save();
          ctx.strokeStyle = onGrade ? 'rgba(245, 158, 11, 0.85)' : 'rgba(148, 163, 184, 0.55)';
          ctx.lineWidth = onGrade ? 1.4 : 1.0;
          if (!onGrade) ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.arc(gx, gy, onGrade ? 5.8 : 4.6, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.moveTo(gx - 8, gy);
          ctx.lineTo(gx - 3.5, gy);
          ctx.moveTo(gx + 3.5, gy);
          ctx.lineTo(gx + 8, gy);
          ctx.moveTo(gx, gy - 8);
          ctx.lineTo(gx, gy - 3.5);
          ctx.moveTo(gx, gy + 3.5);
          ctx.lineTo(gx, gy + 8);
          ctx.stroke();
          ctx.restore();
        }
        continue;
      }

      // Accurate greenhouse (bespoke integrated upper layers for all redrawn models; legacy archetypes for unified configurable trucks)
      const isNewUpper = isNewFictionalVehicle(car.type);
      const isRedrawnUpper =
        isNewUpper ||
        isRedrawnGazelle(car.type) ||
        isRedrawnPassengerCar(car.type) ||
        isRedrawnVanBus(car.type) ||
        isRedrawnMotorcycle(car.type) ||
        isRedrawnHeavyEquipment(car.type);
      if (isNewUpper) {
        renderNewVehicleUpper(vCtx);
      } else if (isRedrawnGazelle(car.type)) {
        renderGazelleUpperLayer(vCtx);
      } else if (isRedrawnPassengerCar(car.type)) {
        renderPassengerCarUpperLayer(vCtx);
      } else if (isRedrawnVanBus(car.type)) {
        renderVanBusUpperLayer(vCtx);
      } else if (isRedrawnMotorcycle(car.type)) {
        renderMotorcycleUpperLayer(vCtx);
      } else if (isRedrawnHeavyEquipment(car.type)) {
        renderHeavyEquipmentUpperLayer(vCtx);
      } else {
        renderVehicleGreenhouseAndBodyPanels(vCtx);
      }

      // Hand-crafted under-hood engine bay (driven by real selected engine modifier & soft-body bindings) + vehicle's own native articulated hood
      if (!isNewUpper || hasNewVehicleEngineBay(car.type)) {
        renderUnderHoodEngineBay(vCtx);
        renderVehicleNativeHoodLayer(vCtx);
      }

      // Greenhouse & roof thermal charring + interior cabin furnace glow when burning or burnt out
      const cabFireProg = dmg.fireProgress || (dmg.isFullyBurnt ? 1.0 : (dmg.cabinFire ? 0.68 : ((dmg.engineFire || dmg.fuelTankFire) ? 0.24 : 0)));
      if (cabFireProg > 0.08 || dmg.isFullyBurnt || dmg.cabinFire) {
        ctx.save();
        ctx.beginPath();
        traceSoftbodyPath(ctx, bodyPoly, polyDvs);
        ctx.closePath();
        ctx.clip();

        if (dmg.isFullyBurnt || cabFireProg > 0.35 || dmg.cabinFire) {
          const roofCharAlpha = dmg.isFullyBurnt
            ? 0.88
            : Math.min(0.84, (dmg.cabinFire ? 0.48 : 0.12) + cabFireProg * 0.58);
          ctx.fillStyle = `rgba(14, 18, 25, ${roofCharAlpha.toFixed(3)})`;
          ctx.fillRect(cabinX - cabinL * 0.56, -cabinW * 0.56, cabinL * 1.12, cabinW * 1.12);
        }

        // Interior furnace glow visible through cabin glass and roof seams during active cabin fire
        if (dmg.cabinFire && !dmg.isFullyBurnt) {
          const nowSec = visualPerfNow() * 0.001;
          const fPulse = 0.84 + 0.10 * Math.sin(nowSec * 15.7 + car.x * 0.07) + 0.06 * Math.cos(nowSec * 24.3 + car.y * 0.07);
          const fInt = Math.max(0.45, dmg.fireIntensity || 0.8);
          const cabGlowR = Math.max(cabinL, cabinW) * 0.62;
          const cabGrad = ctx.createRadialGradient(cabinX, 0, 1.5, cabinX, 0, cabGlowR);
          cabGrad.addColorStop(0.0, `rgba(255, 240, 160, ${(0.72 * fPulse * fInt).toFixed(3)})`);
          cabGrad.addColorStop(0.45, `rgba(255, 130, 20, ${(0.55 * fPulse * fInt).toFixed(3)})`);
          cabGrad.addColorStop(0.82, `rgba(200, 35, 10, ${(0.28 * fPulse * fInt).toFixed(3)})`);
          cabGrad.addColorStop(1.0, 'rgba(120, 15, 5, 0)');
          ctx.fillStyle = cabGrad;
          ctx.fillRect(cabinX - cabinL * 0.62, -cabinW * 0.62, cabinL * 1.24, cabinW * 1.24);
        }
        ctx.restore();
      }

      // Glass crack damage effect if windshield is broken
      if (car.type !== 'bus') {
        const roofL = cabinL * 0.66;
        const fWsX1 = cabinX + roofL / 2;
        const fWsX2 = cabinX + cabinL / 2;

        if (dmg.windshieldCracked) {
          const wsMinX = fWsX1 + 1;
          const wsMaxX = fWsX2 - 1;
          const wsCenterX = wsMinX + (wsMaxX - wsMinX) * 0.5;
          const wsCenterY = 0;
          const wsHalfW = (wsMaxX - wsMinX) * 0.45;
          const wsHalfH = (cabinW - 4) * 0.45;

          ctx.save();
          const clipP1 = deform(wsMinX, -cabinW / 2 + 2);
          const clipP2 = deform(wsMaxX, -cabinW / 2 + 2);
          const clipP3 = deform(wsMaxX, cabinW / 2 - 2);
          const clipP4 = deform(wsMinX, cabinW / 2 - 2);
          ctx.beginPath();
          ctx.moveTo(clipP1[0], clipP1[1]);
          ctx.lineTo(clipP2[0], clipP2[1]);
          ctx.lineTo(clipP3[0], clipP3[1]);
          ctx.lineTo(clipP4[0], clipP4[1]);
          ctx.closePath();
          ctx.clip();

          const [dcx, dcy] = deform(wsCenterX, wsCenterY);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
          ctx.beginPath();
          ctx.arc(dcx, dcy, 1.8, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = 'rgba(224, 242, 254, 0.95)';
          ctx.lineWidth = 0.5;
          ctx.beginPath();

          const arms = 6;
          for (let i = 0; i < arms; i++) {
            const angle = (i / arms) * Math.PI * 2 + (i * 0.3);
            const len = Math.min(wsHalfW, wsHalfH) * (0.5 + (i % 2) * 0.25);
            const endX = wsCenterX + Math.cos(angle) * len;
            const endY = wsCenterY + Math.sin(angle) * len;
            const pStart = deform(wsCenterX, wsCenterY);
            const pEnd = deform(endX, endY);
            ctx.moveTo(pStart[0], pStart[1]);
            ctx.lineTo(pEnd[0], pEnd[1]);
          }
          ctx.stroke();
          ctx.restore();
        }

        // Spiderweb crack damage effect if rear glass is broken
        if (dmg.rearGlassCracked) {
          const rWsX1 = cabinX - roofL / 2;
          const rWsX2 = cabinX - cabinL / 2;
          const wsMinX = rWsX2 + 1;
          const wsMaxX = rWsX1 - 1;
          const wsCenterX = wsMinX + (wsMaxX - wsMinX) * 0.5;
          const wsCenterY = 0;
          const wsHalfW = (wsMaxX - wsMinX) * 0.45;
          const wsHalfH = (cabinW - 4) * 0.45;

          ctx.save();
          const clipP1 = deform(wsMinX, -cabinW / 2 + 2);
          const clipP2 = deform(wsMaxX, -cabinW / 2 + 2);
          const clipP3 = deform(wsMaxX, cabinW / 2 - 2);
          const clipP4 = deform(wsMinX, cabinW / 2 - 2);
          ctx.beginPath();
          ctx.moveTo(clipP1[0], clipP1[1]);
          ctx.lineTo(clipP2[0], clipP2[1]);
          ctx.lineTo(clipP3[0], clipP3[1]);
          ctx.lineTo(clipP4[0], clipP4[1]);
          ctx.closePath();
          ctx.clip();

          const [dcx, dcy] = deform(wsCenterX, wsCenterY);
          ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
          ctx.beginPath();
          ctx.arc(dcx, dcy, 1.8, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = 'rgba(224, 242, 254, 0.95)';
          ctx.lineWidth = 0.5;
          ctx.beginPath();

          const arms = 6;
          for (let i = 0; i < arms; i++) {
            const angle = (i / arms) * Math.PI * 2 + (i * 0.3);
            const len = Math.min(wsHalfW, wsHalfH) * (0.5 + (i % 2) * 0.25);
            const endX = wsCenterX + Math.cos(angle) * len;
            const endY = wsCenterY + Math.sin(angle) * len;
            const pStart = deform(wsCenterX, wsCenterY);
            const pEnd = deform(endX, endY);
            ctx.moveTo(pStart[0], pStart[1]);
            ctx.lineTo(pEnd[0], pEnd[1]);
          }
          ctx.stroke();
          ctx.restore();
        }

        if (!isRedrawnUpper && car.wiperAngle !== undefined) {
          const wx2 = fWsX1 + cabinL * 0.12 * Math.cos(car.wiperAngle);
          const wy2 = cabinL * 0.12 * Math.sin(car.wiperAngle);
          drawDeformedLine(fWsX1, 0, wx2, wy2, '#0f172a', 0.8);
        }
      }

      // Specialized vehicle attachments, cargo superstructures, emergency sirens & equipment
      // (bare frame & fifth-wheel saddle were already drawn on the lower chassis layer under trailers & cab)
      (vCtx as unknown as { bareFrameAlreadyDrawn?: boolean; fifthWheelAlreadyDrawn?: boolean }).bareFrameAlreadyDrawn = true;
      (vCtx as unknown as { bareFrameAlreadyDrawn?: boolean; fifthWheelAlreadyDrawn?: boolean }).fifthWheelAlreadyDrawn = true;
      if (!isRedrawnUpper && !car.type.startsWith('trailer_') && !car.isTrailer) {
        renderSpecializedVehicleAttachments(vCtx);
      }

      // Independent body decal livery & roof lightbar/beacon modifiers (works on any vehicle)
      if (!car.type.startsWith('trailer_') && !car.isTrailer) {
        renderVehicleLiveryOverlay(vCtx);
        if (!isExcavatorVehicle(car)) {
          renderVehicleRoofLightbar(vCtx);
        }
      }

      // Deep Water Greenhouse & Roof Submersion (when water rises past beltline > 0.72m)
      const cDepth = car.waterDepth || 0;
      const fDepth = car.frontWaterDepth ?? cDepth;
      const rDepth = car.rearWaterDepth ?? cDepth;
      const maxCabinWater = Math.max(cDepth, fDepth, rDepth);
      if (maxCabinWater > 0.72) {
        ctx.save();
        traceSoftbodyPath(ctx, basePoly, polyDvs);
        ctx.clip();

        const roofSub = Math.min(1, (maxCabinWater - 0.72) / 0.85);
        const fSub = Math.max(0, Math.min(1, (fDepth - 0.65) / 0.90));
        const rSub = Math.max(0, Math.min(1, (rDepth - 0.65) / 0.90));
        const cabWaterGrad = ctx.createLinearGradient(-halfL, 0, halfL, 0);
        cabWaterGrad.addColorStop(0, `rgba(9, 54, 70, ${(rSub * 0.86).toFixed(3)})`);
        cabWaterGrad.addColorStop(0.5, `rgba(11, 66, 84, ${(roofSub * 0.82).toFixed(3)})`);
        cabWaterGrad.addColorStop(1, `rgba(9, 54, 70, ${(fSub * 0.86).toFixed(3)})`);
        ctx.fillStyle = cabWaterGrad;
        ctx.fillRect(-halfL - 4, -halfW - 4, car.length + 8, car.width + 8);

        // Cabin flood interior darkening visible through windows when cabinWaterLevel > 0.2
        if ((car.cabinWaterLevel || 0) > 0.2 && roofSub < 0.85) {
          const floodAlpha = Math.min(0.55, (car.cabinWaterLevel || 0) * 0.55);
          ctx.fillStyle = `rgba(8, 47, 62, ${floodAlpha.toFixed(3)})`;
          ctx.fillRect(cabinX - cabinL * 0.45, -cabinW * 0.45, cabinL * 0.9, cabinW * 0.9);
        }
        ctx.restore();
      }

      ctx.restore();
    }

    // World-space pass for KS-3577 boom crane hook target reticle and 4-leg wire rope sling (строп 4СК)
    for (const car of vehicles) {
      if (!isVehicleCraneTruck(car)) continue;
      const geom = getVehicleCraneGeometry(car);
      const hookX = geom.worldBoomTipX;
      const hookY = geom.worldBoomTipY;
      const showReticle = car.isPlayerControlled && (
        car.craneControlMode ||
        car.craneOutriggersDeployed ||
        Math.abs(car.craneTurretAngle ?? 0) > 0.02 ||
        (car.craneBoomExtension ?? 0) > 0.02 ||
        !!car.craneHookedVehicleId
      );

      if (showReticle && !gridMode) {
        let hasTargetUnderHook = false;
        if (!car.craneHookedVehicleId) {
          for (const cand of vehicles) {
            if (cand.id === car.id) continue;
            if (Math.hypot(cand.x - hookX, cand.y - hookY) < 38) {
              hasTargetUnderHook = true;
              break;
            }
          }
        }
        ctx.save();
        const reticleColor = car.craneHookedVehicleId
          ? 'rgba(245, 158, 11, 0.78)'
          : hasTargetUnderHook
          ? 'rgba(16, 185, 129, 0.88)'
          : 'rgba(250, 204, 21, 0.52)';
        ctx.strokeStyle = reticleColor;
        ctx.lineWidth = hasTargetUnderHook ? 1.5 : 1.1;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(hookX, hookY, 15, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        // 4 crosshair ticks
        for (let a = 0; a < 4; a++) {
          const ang = (a * Math.PI) / 2;
          ctx.beginPath();
          ctx.moveTo(hookX + Math.cos(ang) * 11, hookY + Math.sin(ang) * 11);
          ctx.lineTo(hookX + Math.cos(ang) * 18, hookY + Math.sin(ang) * 18);
          ctx.stroke();
        }
        ctx.restore();
      }

      if (car.craneHookedVehicleId) {
        const hooked = vehicles.find(v => v.id === car.craneHookedVehicleId);
        if (hooked) {
          const hCos = Math.cos(hooked.angle);
          const hSin = Math.sin(hooked.angle);
          const sLx = hooked.length * 0.28;
          const sLy = hooked.width * 0.36;
          const corners = [
            { lx: sLx, ly: -sLy },
            { lx: sLx, ly: sLy },
            { lx: -sLx, ly: -sLy },
            { lx: -sLx, ly: sLy },
          ];
          const masterX = hookX;
          const masterY = hookY - (geom.hookHeight ?? 0.3) * 2.2;

          ctx.save();
          // Shadow of 4-leg wire rope sling
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
          ctx.lineWidth = 1.8;
          for (const c of corners) {
            const wx = hooked.x + c.lx * hCos - c.ly * hSin;
            const wy = hooked.y + c.lx * hSin + c.ly * hCos;
            ctx.beginPath();
            ctx.moveTo(masterX + 1.5, masterY + 1.5);
            ctx.lineTo(wx + 1.0, wy + 1.0);
            ctx.stroke();
          }

          // Steel cable legs & red forged shackles
          for (const c of corners) {
            const wx = hooked.x + c.lx * hCos - c.ly * hSin;
            const wy = hooked.y + c.lx * hSin + c.ly * hCos;
            ctx.strokeStyle = '#cbd5e1';
            ctx.lineWidth = 1.25;
            ctx.beginPath();
            ctx.moveTo(masterX, masterY);
            ctx.lineTo(wx, wy);
            ctx.stroke();

            ctx.fillStyle = '#dc2626';
            ctx.beginPath();
            ctx.arc(wx, wy, 1.4, 0, Math.PI * 2);
            ctx.fill();
          }

          // Central master ring (звено Рт) on crane hook
          ctx.fillStyle = '#f59e0b';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = 0.9;
          ctx.beginPath();
          ctx.arc(masterX, masterY, 2.3, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
    }
  }

  // --- PARTICLES & VOLUMETRIC FLUID / MATERIAL ENGINE ---

  // Offscreen cached multi-lobed volumetric gas / exhaust / steam cloud sprites.
  // Composites 9 asymmetric turbulent eddies, cellular curl wisps, sunlit top-left crest, and self-shadowed bottom-right curl.
  private static gasPuffCache = new Map<string, HTMLCanvasElement>();
  private static dustPuffCache = new Map<string, HTMLCanvasElement>();
  private static flameSpriteCache = new Map<number, HTMLCanvasElement>();
  private static snowCrystalCache: HTMLCanvasElement[] = [];
  private static waterMistCache: HTMLCanvasElement[] = [];

  /**
   * Returns exact local longitudinal offset, lateral emitter half-spacing, and color profile
   * for a vehicle's roof lightbar/beacon modifier, or null if none is fitted or active.
   */
  private static getSirenLightbarMount(car: Vehicle, ld = 0, rd = 0) {
    const halfL = car.length * 0.5;
    const halfW = car.width * 0.5;
    const { cabinL, cabinW, cabinX } = getVehicleCabinDimensions(car, halfL, halfW, ld, rd);
    return getRoofLightbarGlowProfile(car, halfL, halfW, cabinX, cabinL, cabinW);
  }

  private static parseRgbColor(color: string): [number, number, number] {
    let r = 71, g = 85, b = 105;
    if (color.startsWith('#')) {
      let hex = color.slice(1);
      if (hex.length === 3) {
        hex = hex[0] + hex[0] + hex[1] + hex[1] + hex[2] + hex[2];
      }
      const val = parseInt(hex, 16);
      if (!isNaN(val)) {
        r = (val >> 16) & 255;
        g = (val >> 8) & 255;
        b = val & 255;
      }
    } else if (color.startsWith('rgb')) {
      const parts = color.match(/\d+/g);
      if (parts && parts.length >= 3) {
        r = parseInt(parts[0], 10);
        g = parseInt(parts[1], 10);
        b = parseInt(parts[2], 10);
      }
    }
    return [r, g, b];
  }

  private static getGasPuffSprite(color: string, variant: number = 0): HTMLCanvasElement {
    const v = variant & 3;
    const key = `${color}|${v}`;
    let cached = GameRenderer.gasPuffCache.get(key);
    if (!cached) {
      if (GameRenderer.gasPuffCache.size >= 64) {
        const firstKey = GameRenderer.gasPuffCache.keys().next().value;
        if (firstKey !== undefined) {
          const old = GameRenderer.gasPuffCache.get(firstKey);
          if (old) {
            old.width = 0;
            old.height = 0;
          }
          GameRenderer.gasPuffCache.delete(firstKey);
        }
      }
      cached = document.createElement('canvas');
      const size = 72;
      cached.width = size;
      cached.height = size;
      const cctx = cached.getContext('2d');
      if (cctx) {
        const half = size * 0.5;
        const [r, g, b] = GameRenderer.parseRgbColor(color);
        const isDarkSoot = (r + g + b) < 110;
        const lightR = Math.min(255, Math.round(r * (isDarkSoot ? 1.55 : 1.18) + (isDarkSoot ? 38 : 20)));
        const lightG = Math.min(255, Math.round(g * (isDarkSoot ? 1.55 : 1.18) + (isDarkSoot ? 40 : 20)));
        const lightB = Math.min(255, Math.round(b * (isDarkSoot ? 1.55 : 1.18) + (isDarkSoot ? 44 : 22)));
        const darkR = Math.max(0, Math.round(r * (isDarkSoot ? 0.45 : 0.68)));
        const darkG = Math.max(0, Math.round(g * (isDarkSoot ? 0.45 : 0.68)));
        const darkB = Math.max(0, Math.round(b * (isDarkSoot ? 0.48 : 0.72)));

        // 1. Multi-lobed billowy turbulent eddy geometry (4 distinct organic variants)
        const lobeCount = 9;
        for (let i = 0; i < lobeCount; i++) {
          const hash = ((v * 19 + i * 37 + 11) * 1103515245 + 12345) >>> 16;
          const baseAng = (i / lobeCount) * Math.PI * 2 + ((hash & 15) - 7) * 0.04;
          const dist = (i === 0 ? 0 : 0.16 + ((hash >> 4) & 15) / 15 * 0.25) * size;
          const lx = half + Math.cos(baseAng) * dist;
          const ly = half + Math.sin(baseAng) * dist * (0.82 + (v & 1) * 0.14);
          const lobeR = (i === 0 ? 0.36 : 0.21 + ((hash >> 8) & 15) / 15 * 0.15) * size;

          // Directional lighting within the turbulent cloud: NW lobes brighter, SE lobes self-shadowed
          const isLit = (lx - half) + (ly - half) < 0;
          const cr = i === 0 ? r : (isLit ? lightR : darkR);
          const cg = i === 0 ? g : (isLit ? lightG : darkG);
          const cb = i === 0 ? b : (isLit ? lightB : darkB);

          const grad = cctx.createRadialGradient(
            lx - lobeR * 0.16,
            ly - lobeR * 0.16,
            lobeR * 0.05,
            lx,
            ly,
            lobeR
          );
          const coreAlpha = isDarkSoot ? (i === 0 ? 0.86 : 0.62) : (i === 0 ? 0.68 : 0.42);
          grad.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, ${coreAlpha})`);
          grad.addColorStop(0.52, `rgba(${cr}, ${cg}, ${cb}, ${coreAlpha * 0.74})`);
          grad.addColorStop(0.82, `rgba(${darkR}, ${darkG}, ${darkB}, ${coreAlpha * 0.34})`);
          grad.addColorStop(1.0, `rgba(${darkR}, ${darkG}, ${darkB}, 0.0)`);

          cctx.fillStyle = grad;
          cctx.beginPath();
          // Organic uneven polygon lobe instead of a perfect circle
          const verts = 10;
          for (let k = 0; k < verts; k++) {
            const a = (k / verts) * Math.PI * 2;
            const jag = 0.86 + (((hash + k * 13) & 7) / 7) * 0.26;
            const px = lx + Math.cos(a) * lobeR * jag;
            const py = ly + Math.sin(a) * lobeR * jag;
            if (k === 0) cctx.moveTo(px, py);
            else cctx.lineTo(px, py);
          }
          cctx.closePath();
          cctx.fill();
        }

        // 2. Internal turbulent curl veins & wisps for realistic fibrous smoke/steam texture
        cctx.lineCap = 'round';
        for (let w = 0; w < 4; w++) {
          const wAng = v * 0.8 + w * 1.57;
          const rIn = size * 0.12;
          const rOut = size * 0.34;
          cctx.strokeStyle = w % 2 === 0
            ? `rgba(${lightR}, ${lightG}, ${lightB}, 0.22)`
            : `rgba(${darkR}, ${darkG}, ${darkB}, 0.20)`;
          cctx.lineWidth = 2.6;
          cctx.beginPath();
          cctx.moveTo(half + Math.cos(wAng) * rIn, half + Math.sin(wAng) * rIn);
          cctx.quadraticCurveTo(
            half + Math.cos(wAng + 0.65) * ((rIn + rOut) * 0.62),
            half + Math.sin(wAng + 0.65) * ((rIn + rOut) * 0.62),
            half + Math.cos(wAng + 1.25) * rOut,
            half + Math.sin(wAng + 1.25) * rOut
          );
          cctx.stroke();
        }
      }
      GameRenderer.gasPuffCache.set(key, cached);
    }
    return cached;
  }

  private static getDustPuffSprite(color: string, variant: number = 0): HTMLCanvasElement {
    const v = variant & 3;
    const key = `${color}|${v}`;
    let cached = GameRenderer.dustPuffCache.get(key);
    if (!cached) {
      if (GameRenderer.dustPuffCache.size >= 32) {
        const firstKey = GameRenderer.dustPuffCache.keys().next().value;
        if (firstKey !== undefined) {
          const old = GameRenderer.dustPuffCache.get(firstKey);
          if (old) {
            old.width = 0;
            old.height = 0;
          }
          GameRenderer.dustPuffCache.delete(firstKey);
        }
      }
      cached = document.createElement('canvas');
      const size = 64;
      cached.width = size;
      cached.height = size;
      const cctx = cached.getContext('2d');
      if (cctx) {
        const half = size * 0.5;
        const [r, g, b] = GameRenderer.parseRgbColor(color);
        const lightR = Math.min(255, r + 26);
        const lightG = Math.min(255, g + 22);
        const lightB = Math.min(255, b + 16);
        const darkR = Math.max(0, r - 28);
        const darkG = Math.max(0, g - 26);
        const darkB = Math.max(0, b - 22);

        // Wind-sheared asymmetric soil/sand cloud lobes
        for (let i = 0; i < 7; i++) {
          const hash = ((v * 29 + i * 43 + 7) * 1103515245 + 12345) >>> 16;
          const ang = (i / 7) * Math.PI * 2 + v * 0.45;
          const dist = (i === 0 ? 0 : 0.14 + ((hash & 15) / 15) * 0.22) * size;
          const lx = half + Math.cos(ang) * dist * 1.08;
          const ly = half + Math.sin(ang) * dist * 0.86;
          const lobeR = (i === 0 ? 0.33 : 0.18 + (((hash >> 4) & 15) / 15) * 0.14) * size;

          const cr = (lx < half && ly < half) ? lightR : (lx > half && ly > half ? darkR : r);
          const cg = (lx < half && ly < half) ? lightG : (lx > half && ly > half ? darkG : g);
          const cb = (lx < half && ly < half) ? lightB : (lx > half && ly > half ? darkB : b);

          const grad = cctx.createRadialGradient(lx, ly, lobeR * 0.08, lx, ly, lobeR);
          grad.addColorStop(0, `rgba(${cr}, ${cg}, ${cb}, 0.58)`);
          grad.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, 0.34)`);
          grad.addColorStop(1.0, `rgba(${darkR}, ${darkG}, ${darkB}, 0.0)`);

          cctx.fillStyle = grad;
          cctx.beginPath();
          const verts = 8;
          for (let k = 0; k < verts; k++) {
            const ka = (k / verts) * Math.PI * 2;
            const jag = 0.80 + (((hash + k * 17) & 7) / 7) * 0.34;
            const px = lx + Math.cos(ka) * lobeR * jag;
            const py = ly + Math.sin(ka) * lobeR * jag;
            if (k === 0) cctx.moveTo(px, py);
            else cctx.lineTo(px, py);
          }
          cctx.closePath();
          cctx.fill();
        }

        // Embedded particulate sand/soil grains inside the dust plume
        for (let s = 0; s < 16; s++) {
          const sh = ((v * 53 + s * 97 + 19) * 1103515245 + 12345) >>> 16;
          const sAng = (s / 16) * Math.PI * 2 + (sh & 7) * 0.12;
          const sDist = (0.08 + ((sh >> 4) & 31) / 31 * 0.32) * size;
          const sx = half + Math.cos(sAng) * sDist;
          const sy = half + Math.sin(sAng) * sDist;
          const gw = 1.2 + ((sh >> 9) & 3) * 0.45;
          const gh = 0.9 + ((sh >> 11) & 3) * 0.35;
          cctx.fillStyle = (s & 1) === 0
            ? `rgba(${darkR}, ${darkG}, ${darkB}, 0.52)`
            : `rgba(${lightR}, ${lightG}, ${lightB}, 0.48)`;
          cctx.fillRect(sx - gw * 0.5, sy - gh * 0.5, gw, gh);
        }
      }
      GameRenderer.dustPuffCache.set(key, cached);
    }
    return cached;
  }

  private static getFlameTongueSprite(variant: number = 0): HTMLCanvasElement {
    const v = variant & 3;
    let cached = GameRenderer.flameSpriteCache.get(v);
    if (!cached) {
      cached = document.createElement('canvas');
      const size = 64;
      cached.width = size;
      cached.height = size;
      const cctx = cached.getContext('2d');
      if (cctx) {
        const cx = size * 0.5;
        const cy = size * 0.58;
        const sway = (v - 1.5) * 3.2;

        // 1. Soft crimson-orange outer thermal aura (irregular teardrop polygon)
        const outerGrad = cctx.createLinearGradient(cx, cy + 16, cx + sway, 6);
        outerGrad.addColorStop(0.0, 'rgba(185, 28, 28, 0.55)');
        outerGrad.addColorStop(0.45, 'rgba(234, 88, 12, 0.72)');
        outerGrad.addColorStop(0.85, 'rgba(249, 115, 22, 0.35)');
        outerGrad.addColorStop(1.0, 'rgba(220, 38, 38, 0.0)');
        cctx.fillStyle = outerGrad;
        cctx.beginPath();
        cctx.moveTo(cx, cy + 15);
        cctx.bezierCurveTo(cx - 20, cy + 12, cx - 22, cy - 6, cx - 10 + sway * 0.5, 14);
        cctx.lineTo(cx - 4 + sway, 22);
        cctx.lineTo(cx + sway * 1.1, 5);
        cctx.lineTo(cx + 5 + sway * 0.7, 20);
        cctx.lineTo(cx + 12 - sway * 0.4, 12);
        cctx.bezierCurveTo(cx + 22, cy - 4, cx + 19, cy + 12, cx, cy + 15);
        cctx.closePath();
        cctx.fill();

        // 2. Jagged middle orange-amber licking flame tongues
        const midGrad = cctx.createLinearGradient(cx, cy + 11, cx + sway * 0.8, 12);
        midGrad.addColorStop(0.0, 'rgba(245, 158, 11, 0.92)');
        midGrad.addColorStop(0.55, 'rgba(251, 191, 36, 0.88)');
        midGrad.addColorStop(1.0, 'rgba(249, 115, 22, 0.0)');
        cctx.fillStyle = midGrad;
        cctx.beginPath();
        cctx.moveTo(cx, cy + 11);
        cctx.bezierCurveTo(cx - 13, cy + 8, cx - 14, cy - 5, cx - 6 + sway * 0.4, 19);
        cctx.lineTo(cx - 2 + sway * 0.6, 26);
        cctx.lineTo(cx + sway * 0.9, 11);
        cctx.lineTo(cx + 4 + sway * 0.5, 24);
        cctx.lineTo(cx + 8 - sway * 0.3, 18);
        cctx.bezierCurveTo(cx + 14, cy - 4, cx + 13, cy + 8, cx, cy + 11);
        cctx.closePath();
        cctx.fill();

        // 3. Incandescent white-yellow combustion core
        const coreGrad = cctx.createLinearGradient(cx, cy + 8, cx + sway * 0.4, cy - 12);
        coreGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.98)');
        coreGrad.addColorStop(0.55, 'rgba(254, 240, 138, 0.92)');
        coreGrad.addColorStop(1.0, 'rgba(251, 191, 36, 0.0)');
        cctx.fillStyle = coreGrad;
        cctx.beginPath();
        cctx.moveTo(cx, cy + 8);
        cctx.bezierCurveTo(cx - 7, cy + 5, cx - 7, cy - 3, cx + sway * 0.35, cy - 13);
        cctx.bezierCurveTo(cx + 7, cy - 3, cx + 7, cy + 5, cx, cy + 8);
        cctx.closePath();
        cctx.fill();
      }
      GameRenderer.flameSpriteCache.set(v, cached);
    }
    return cached;
  }

  private static getSnowCrystalSprite(variant: number = 0): HTMLCanvasElement {
    const v = variant & 1;
    let cached = GameRenderer.snowCrystalCache[v];
    if (!cached) {
      cached = document.createElement('canvas');
      const size = 20;
      cached.width = size;
      cached.height = size;
      const cctx = cached.getContext('2d');
      if (cctx) {
        const half = size * 0.5;
        cctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
        cctx.lineWidth = 1.35;
        cctx.lineCap = 'round';
        // 6-pointed dendritic ice crystal
        for (let i = 0; i < 3; i++) {
          const ang = (i * Math.PI) / 3 + v * 0.26;
          const dx = Math.cos(ang) * 7.5;
          const dy = Math.sin(ang) * 7.5;
          cctx.beginPath();
          cctx.moveTo(half - dx, half - dy);
          cctx.lineTo(half + dx, half + dy);
          cctx.stroke();

          // Micro-dendrite branches near crystal tips
          for (const dir of [-1, 1]) {
            const bx = half + dx * 0.58 * dir;
            const by = half + dy * 0.58 * dir;
            const bAng1 = ang + 0.55;
            const bAng2 = ang - 0.55;
            cctx.beginPath();
            cctx.moveTo(bx + Math.cos(bAng1) * 2.6 * dir, by + Math.sin(bAng1) * 2.6 * dir);
            cctx.lineTo(bx, by);
            cctx.lineTo(bx + Math.cos(bAng2) * 2.6 * dir, by + Math.sin(bAng2) * 2.6 * dir);
            cctx.stroke();
          }
        }
      }
      GameRenderer.snowCrystalCache[v] = cached;
    }
    return cached;
  }

  private drawGasSmokeParticle(p: Particle) {
    const seed = p.shapeSeed ?? 0;
    const sprite = GameRenderer.getGasPuffSprite(p.color, seed & 3);
    const ctx = this.ctx;
    const a = Math.max(0, Math.min(1.0, p.alpha));
    if (a < 0.01) return;

    // Top-down altitude scale: as hot smoke rises along +Z toward the camera, its apparent footprint expands
    const zScale = 1.0 + Math.min(0.32, Math.max(0, (p.z ?? 0) * 0.0055));
    const r = p.radius * zScale;
    const rot = p.angle ?? ((seed & 31) * 0.2 + p.life * 0.8);
    const aspect = p.aspect ?? (1.06 + (seed & 3) * 0.06);
    const spdSq = p.vx * p.vx + p.vy * p.vy;
    const stretch = spdSq > 160 ? Math.min(1.38, 1.0 + Math.sqrt(spdSq) * 0.0025) : aspect;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(rot);
    const rx = r * stretch;
    const ry = r * (1.92 - stretch * 0.45);

    // Subsurface warm orange firelight glow on young pyrolysis smoke billows rising directly above flames
    if (p.secondaryColor && p.life < 0.85) {
      const fireGlowFactor = (1.0 - p.life / 0.85) * 0.42 * a;
      if (fireGlowFactor > 0.02) {
        const glowSprite = GameRenderer.getGasPuffSprite(p.secondaryColor, (seed + 1) & 3);
        ctx.globalAlpha = fireGlowFactor;
        ctx.drawImage(glowSprite, -rx * 0.82, -ry * 0.82, rx * 1.64, ry * 1.64);
      }
    }

    ctx.globalAlpha = a;
    ctx.drawImage(sprite, -rx, -ry, rx * 2, ry * 2);
    ctx.restore();
  }

  private updateParticleShaderFrameContext(
    world: GameWorld,
    player: Player,
    visibleVehicles: Vehicle[],
    visiblePedestrians: Pedestrian[],
    camera: { x: number; y: number; zoom: number; angle: number },
    nightAlpha: number
  ) {
    this.currentParticleCamera.x = camera.x;
    this.currentParticleCamera.y = camera.y;
    this.currentParticleCamera.zoom = camera.zoom;
    this.currentParticleCamera.angle = camera.angle;
    this.currentWorldWind.vx = world.wind ? world.wind.vx * (world.wind.gust ?? 1.0) : 14;
    this.currentWorldWind.vy = world.wind ? world.wind.vy * (world.wind.gust ?? 1.0) : 4;
    this.currentNightAlpha = nightAlpha;

    const cols = this.activeParticleColliders;
    cols.length = 0;

    // 1. Moving / idling vehicles in viewport create aerodynamic bow waves & Kármán slipstream vortices in smoke/steam/dust
    for (let i = 0; i < visibleVehicles.length && cols.length < 18; i++) {
      const v = visibleVehicles[i];
      const spd = v.speed || 0;
      const cosA = Math.cos(v.angle);
      const sinA = Math.sin(v.angle);
      cols.push({
        x: v.x,
        y: v.y,
        vx: cosA * spd,
        vy: sinA * spd,
        radius: Math.max(18, (v.length || 48) * 0.48)
      });
    }

    // 2. Player on foot parts smoke, steam, mist, and dust clouds
    if (!player.isInVehicle && !player.insideCarId && !player.insideBusId && cols.length < 24) {
      cols.push({
        x: player.x,
        y: player.y,
        vx: player.vx || 0,
        vy: player.vy || 0,
        radius: 16
      });
    }

    // 3. Nearby pedestrians walking through smoke/steam
    for (let i = 0; i < visiblePedestrians.length && cols.length < 24; i++) {
      const ped = visiblePedestrians[i];
      const dx = ped.x - camera.x;
      const dy = ped.y - camera.y;
      if (dx * dx + dy * dy > 360000) continue; // within 600px of camera
      const pedSpd = (ped as any).speed || 26;
      cols.push({
        x: ped.x,
        y: ped.y,
        vx: Math.cos(ped.angle) * pedSpd,
        vy: Math.sin(ped.angle) * pedSpd,
        radius: 14
      });
    }
  }

  private renderVolumetricShaderBatch(batch: Particle[]) {
    if (batch.length === 0) return;
    const sunState = getCurrentSunShadowState();
    const renderedByGpu = this.particleShaderRenderer.renderParticles(
      this.ctx,
      batch,
      this.currentParticleCamera,
      this.width,
      this.height,
      this.backingScale,
      visualPerfNow() * 0.001,
      { x: sunState.sunDirX ?? 0.42, y: sunState.sunDirY ?? 0.91 },
      Math.max(0.0, Math.min(1.0, 1.0 - this.currentNightAlpha * 1.15)),
      this.currentWorldWind,
      this.activeParticleColliders,
      performanceConfig.enableGpuPostFx !== false
    );
    if (!renderedByGpu) {
      for (let i = 0; i < batch.length; i++) {
        const p = batch[i];
        if (p.type === 'dust') {
          this.drawDustParticle(p);
        } else if (p.type === 'snow_spray') {
          this.drawSnowSprayParticle(p);
        } else if (p.type === 'water_spray' || p.type === 'water_splash' || p.type === 'water_fountain') {
          this.drawWaterParticle(p);
        } else {
          this.drawGasSmokeParticle(p);
        }
      }
    }
  }

  // 13c. Under-Vehicle Ground Particles: Under-car exhaust gas, flat splatted mud stains, and grounded glass & debris
  // Rendered on the asphalt BEFORE vehicles, roofs, and trees are drawn
  private renderUnderVehicleParticles(particles: GameWorld['particles'], cleanMode?: boolean) {
    if (cleanMode || !particles || particles.length === 0) return;
    const len = particles.length;
    const shaderBatch = this.particleShaderScratch;
    shaderBatch.length = 0;

    for (let i = 0; i < len; i++) {
      const p = particles[i];
      if (p.type === 'exhaust' && p.underVehicle !== false) {
        shaderBatch.push(p);
      } else if (p.type === 'mud_clod' && p.splatted) {
        this.drawMudClodParticle(p);
      } else if (p.type === 'glass_shard' && (p.splatted || (p.z !== undefined && p.z <= 0.05))) {
        this.drawGlassShardParticle(p);
      } else if (p.type === 'debris' && (p.splatted || (p.z !== undefined && p.z <= 0.05))) {
        this.drawDebrisParticle(p);
      }
    }
    if (shaderBatch.length > 0) {
      this.renderVolumetricShaderBatch(shaderBatch);
    }
    this.ctx.globalAlpha = 1.0;
  }

  // 14e. Mid-Layer Wheel Ground Particles: Flying mud clods, Atmospheric dust clouds, Tire smoke, Tire & Hull water spray/splash
  // Rendered immediately AFTER vehicle chassis, but BEFORE vehicle cabins, building roofs, and trees!
  private renderWheelGroundParticles(particles: GameWorld['particles'], cleanMode?: boolean) {
    if (cleanMode || !particles || particles.length === 0) return;
    const len = particles.length;
    const shaderBatch = this.particleShaderScratch;
    shaderBatch.length = 0;

    for (let i = 0; i < len; i++) {
      const p = particles[i];
      if (p.type === 'dust') {
        shaderBatch.push(p);
      } else if (p.type === 'mud_clod' && !p.splatted) {
        this.drawMudClodParticle(p);
      } else if (p.type === 'tire_smoke' && !p.underVehicle) {
        shaderBatch.push(p);
      } else if (p.type === 'snow_spray' || p.type === 'water_spray' || (p.type === 'water_splash' && (p.z === undefined || p.z <= 4))) {
        shaderBatch.push(p);
      }
    }
    if (shaderBatch.length > 0) {
      this.renderVolumetricShaderBatch(shaderBatch);
    }
    this.ctx.globalAlpha = 1.0;
  }

  // Volumetric multi-lobed ground dust cloud with embedded soil grains
  private drawDustParticle(p: Particle) {
    const ctx = this.ctx;
    const a = Math.max(0, Math.min(1.0, p.alpha));
    if (a < 0.01) return;
    const seed = p.shapeSeed ?? 0;
    const sprite = GameRenderer.getDustPuffSprite(p.color, seed & 3);
    const rad = p.radius;
    const rot = p.angle ?? ((seed & 15) * 0.35 + p.life * 0.7);
    const rx = rad * (p.aspect ?? 1.16);
    const ry = rad * 0.90;

    ctx.globalAlpha = a;
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(rot);
    ctx.drawImage(sprite, -rx, -ry, rx * 2, ry * 2);
    ctx.restore();
  }

  private static getWaterMistSprite(variant: number = 0): HTMLCanvasElement {
    const v = variant & 3;
    let cached = GameRenderer.waterMistCache[v];
    if (!cached) {
      cached = document.createElement('canvas');
      const size = 64;
      cached.width = size;
      cached.height = size;
      const cctx = cached.getContext('2d');
      if (cctx) {
        const half = size * 0.5;
        // 1. Multi-lobed translucent aerodynamic water mist fan (denser forward core, feathered trailing vapor)
        const lobeCount = 7;
        for (let i = 0; i < lobeCount; i++) {
          const hash = ((v * 31 + i * 53 + 13) * 1103515245 + 12345) >>> 16;
          const ang = (i === 0) ? 0 : ((i / (lobeCount - 1)) * Math.PI * 2 + v * 0.6);
          const dist = (i === 0 ? 0.04 : 0.12 + ((hash & 15) / 15) * 0.18) * size;
          const lx = half + Math.cos(ang) * dist * 1.15;
          const ly = half + Math.sin(ang) * dist * 0.78;
          const lobeR = (i === 0 ? 0.34 : 0.18 + (((hash >> 4) & 15) / 15) * 0.14) * size;

          const grad = cctx.createRadialGradient(lx + lobeR * 0.12, ly, lobeR * 0.05, lx, ly, lobeR);
          const coreA = i === 0 ? 0.52 : 0.32;
          grad.addColorStop(0.0, `rgba(244, 251, 255, ${coreA})`);
          grad.addColorStop(0.45, `rgba(214, 238, 252, ${coreA * 0.65})`);
          grad.addColorStop(0.80, `rgba(176, 218, 244, ${coreA * 0.25})`);
          grad.addColorStop(1.0, 'rgba(176, 218, 244, 0.0)');

          cctx.fillStyle = grad;
          cctx.beginPath();
          cctx.ellipse(lx, ly, lobeR * 1.12, lobeR * 0.82, (hash & 7) * 0.15, 0, Math.PI * 2);
          cctx.fill();
        }

        // 2. Atomized high-speed liquid droplets & sheared filament streaks embedded in the mist
        for (let d = 0; d < 18; d++) {
          const dh = ((v * 67 + d * 89 + 23) * 1103515245 + 12345) >>> 16;
          const dAng = (d / 18) * Math.PI * 2 + (dh & 7) * 0.14;
          const dDist = (0.06 + ((dh >> 4) & 31) / 31 * 0.34) * size;
          const dx = half + Math.cos(dAng) * dDist * 1.18;
          const dy = half + Math.sin(dAng) * dDist * 0.80;
          const rw = 1.3 + ((dh >> 9) & 3) * 0.65;
          const rh = 0.55 + ((dh >> 11) & 3) * 0.22;
          cctx.fillStyle = (d % 3 === 0)
            ? 'rgba(255, 255, 255, 0.72)'
            : 'rgba(224, 244, 254, 0.48)';
          cctx.beginPath();
          cctx.ellipse(dx, dy, rw, rh, (dh & 3) * 0.18 - 0.25, 0, Math.PI * 2);
          cctx.fill();
        }
      }
      GameRenderer.waterMistCache[v] = cached;
    }
    return cached;
  }

  // Physically grounded atomized aerosol mist fan & sheared hydrodynamic liquid filaments
  private drawWaterParticle(p: Particle) {
    const ctx = this.ctx;
    const a = Math.max(0, Math.min(1.0, p.alpha));
    if (a < 0.01) return;

    const vSq = p.vx * p.vx + p.vy * p.vy;
    const vLen = vSq > 1 ? Math.sqrt(vSq) : 0;
    const seed = p.shapeSeed ?? ((Math.abs(p.x * 13 + p.y * 31) | 0) & 1023);
    const sprite = GameRenderer.getWaterMistSprite(seed & 3);

    const prog = p.maxLife > 0.01 ? Math.min(1.0, Math.max(0.0, p.life / p.maxLife)) : 0.5;
    // As liquid spray shears through the air, it atomizes and expands into a fine aerosol mist plume
    const r = Math.max(1.4, p.radius) * (0.95 + prog * 0.85);
    const rot = vLen > 4 ? Math.atan2(p.vy, p.vx) : (p.angle ?? ((seed & 31) * 0.2));
    const stretch = Math.min(2.35, (p.aspect ?? 1.25) + vLen * 0.0065 * (1.0 - prog * 0.4));

    const rx = r * stretch * 1.45;
    const ry = r * (0.95 + prog * 0.35);

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(rot);

    ctx.globalAlpha = a * (1.0 - prog * 0.25);
    ctx.drawImage(sprite, -rx * 1.15, -ry, rx * 2.1, ry * 2.0);

    // Leading-edge sheared liquid ligament on fast newly-ejected spray sheets
    if (vLen > 24 && prog < 0.65) {
      const streakAlpha = a * (1.0 - prog / 0.65) * 0.58;
      if (streakAlpha > 0.02) {
        ctx.globalAlpha = streakAlpha;
        ctx.fillStyle = 'rgba(248, 253, 255, 0.92)';
        const sLen = Math.min(10.0, r * stretch * 0.72);
        const sWid = Math.max(0.55, r * 0.22);
        ctx.beginPath();
        ctx.ellipse(rx * 0.18, 0, sLen, sWid, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  // Matte frosty snow powder plume + granular crystalline flakes (2D fallback for WebGL2 SnowPowder)
  private drawSnowSprayParticle(p: Particle) {
    const ctx = this.ctx;
    const a = Math.max(0, Math.min(1.0, p.alpha));
    if (a < 0.01) return;

    const seed = p.shapeSeed ?? ((Math.abs(p.x * 19 + p.y * 37) | 0) & 1023);
    const prog = p.maxLife > 0.01 ? Math.min(1.0, Math.max(0.0, p.life / p.maxLife)) : 0.5;
    const zOff = (p.z ?? 0) * 0.45;
    const r = Math.max(1.2, p.radius);
    const rot = p.angle ?? ((seed & 31) * 0.2 + p.life * 1.4);

    ctx.save();
    ctx.translate(p.x, p.y - zOff);
    ctx.rotate(rot);

    // Soft powdery snow billow core
    ctx.globalAlpha = a * 0.48 * (1.0 - prog * 0.3);
    ctx.fillStyle = p.color || '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 1.25, r * 0.92, 0, 0, Math.PI * 2);
    ctx.fill();

    // Faceted snow crumbs/flakes
    ctx.globalAlpha = a * 0.85;
    ctx.fillStyle = p.color || '#f8fafc';
    for (let k = 0; k < 4; k++) {
      const ang = (k / 4) * Math.PI * 2 + (seed & 7) * 0.35;
      const dist = r * (0.28 + ((seed >> (k * 2)) & 3) * 0.16);
      const fr = Math.max(0.55, r * 0.34);
      ctx.fillRect(Math.cos(ang) * dist - fr * 0.5, Math.sin(ang) * dist - fr * 0.5, fr, fr);
    }

    ctx.restore();
  }

  // Realistic 3D irregular mud/soil clod with faceted polygon relief, wet specular glint, and angular soil crumbs
  private drawMudClodParticle(p: Particle) {
    const ctx = this.ctx;
    const a = Math.max(0, Math.min(1.0, p.alpha));
    if (a < 0.01) return;
    const seed = p.shapeSeed || 1;
    const r = Math.max(1.0, Math.min(4.6, p.radius));
    const isWet = !!p.isWet;
    const darkCore = p.secondaryColor || (isWet ? '#120904' : '#26180d');

    const traceClodPolygon = (cx: number, cy: number, radX: number, radY: number, rotAngle: number) => {
      const cosR = Math.cos(rotAngle);
      const sinR = Math.sin(rotAngle);
      ctx.beginPath();
      for (let v = 0; v < 6; v++) {
        const baseAng = (v * Math.PI) / 3;
        const vHash = ((seed * (v + 3) * 1103515245 + 12345) >>> 16) & 31;
        const jag = 0.72 + (vHash / 31) * 0.52;
        const lx = Math.cos(baseAng) * radX * jag;
        const ly = Math.sin(baseAng) * radY * jag;
        const wx = cx + lx * cosR - ly * sinR;
        const wy = cy + lx * sinR + ly * cosR;
        if (v === 0) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      }
      ctx.closePath();
    };

    if (p.z !== undefined && p.z > 0 && !p.splatted) {
      const heightFade = Math.max(0.18, 1.0 - p.z * 0.035);
      const rot = p.angle ?? ((seed % 31) * 0.2 + p.life * 6.5);
      const rx = r * (0.95 + ((seed % 5) - 2) * 0.07);
      const ry = r * (0.76 + ((seed % 7) - 3) * 0.06);

      // 1. Ground contact shadow polygon
      ctx.globalAlpha = a * 0.42 * heightFade;
      ctx.fillStyle = '#080401';
      traceClodPolygon(
        p.x + p.z * 0.22,
        p.y + p.z * 0.18,
        Math.max(0.7, rx * 0.78 * heightFade),
        Math.max(0.45, ry * 0.55 * heightFade),
        rot
      );
      ctx.fill();

      // 2. Airborne 3D tumbling jagged mud clod elevated along Z axis
      const drawY = p.y - p.z;
      ctx.globalAlpha = a;
      ctx.fillStyle = darkCore;
      traceClodPolygon(p.x + 0.45, drawY + 0.55, rx, ry, rot);
      ctx.fill();

      ctx.fillStyle = p.color;
      traceClodPolygon(p.x, drawY, rx * 0.90, ry * 0.88, rot);
      ctx.fill();

      // Top-left (NW) angular sunlit facet or wet specular ridge
      ctx.fillStyle = isWet ? 'rgba(205, 230, 250, 0.55)' : 'rgba(156, 120, 90, 0.45)';
      traceClodPolygon(p.x - rx * 0.22, drawY - ry * 0.22, Math.max(0.45, rx * 0.36), Math.max(0.32, ry * 0.26), rot + 0.4);
      ctx.fill();

      // Trailing angular soil crumb behind fast-flying clods
      const vSq = p.vx * p.vx + p.vy * p.vy;
      if (vSq > 260) {
        const vLen = Math.sqrt(vSq);
        const nx = p.vx / vLen;
        const ny = p.vy / vLen;
        const cr = Math.max(0.5, r * 0.30);
        ctx.fillStyle = darkCore;
        traceClodPolygon(p.x - nx * (r * 1.45), drawY - ny * (r * 1.45), cr, cr * 0.8, rot + 0.8);
        ctx.fill();
      }
    } else {
      // Landed 3D soil/mud lump on the ground
      const rot = (seed % 31) * 0.2;
      const rx = r * 1.05;
      const ry = r * 0.82;

      if (isWet) {
        ctx.globalAlpha = a * 0.36;
        ctx.fillStyle = '#0c0703';
        traceClodPolygon(p.x, p.y, rx * 1.36, ry * 1.30, rot);
        ctx.fill();
      }

      ctx.globalAlpha = a * 0.65;
      ctx.fillStyle = '#070301';
      traceClodPolygon(p.x + 0.75, p.y + 0.75, rx * 1.04, ry * 1.04, rot);
      ctx.fill();

      ctx.globalAlpha = a;
      ctx.fillStyle = darkCore;
      traceClodPolygon(p.x, p.y, rx, ry, rot);
      ctx.fill();

      ctx.fillStyle = p.color;
      traceClodPolygon(p.x - 0.25, p.y - 0.25, rx * 0.80, ry * 0.78, rot + 0.25);
      ctx.fill();

      ctx.fillStyle = isWet ? 'rgba(198, 226, 248, 0.48)' : 'rgba(148, 112, 82, 0.40)';
      traceClodPolygon(p.x - rx * 0.24, p.y - ry * 0.24, Math.max(0.45, rx * 0.34), Math.max(0.32, ry * 0.24), rot + 0.5);
      ctx.fill();

      // Angular satellite soil crumbs
      const ang1 = (seed % 62) * 0.1;
      const dist1 = r * 1.35 + 0.6;
      const sx1 = p.x + Math.cos(ang1) * dist1;
      const sy1 = p.y + Math.sin(ang1) * dist1;
      const sr1 = Math.max(0.5, r * 0.28);
      ctx.fillStyle = darkCore;
      traceClodPolygon(sx1, sy1, sr1, sr1 * 0.78, rot + 1.1);
      ctx.fill();
    }
  }

  // Crystalline safety-glass shard / lens splinter with internal refraction facet and bevel glint
  private drawGlassShardParticle(p: Particle) {
    const ctx = this.ctx;
    const a = Math.max(0, Math.min(1.0, p.alpha));
    if (a < 0.01) return;

    const r = Math.min(1.4, Math.max(0.3, p.radius));
    const rot = p.angle ?? 0;
    const seed = p.shapeSeed ?? 0;
    const flying = !p.splatted && (p.z ?? 0) > 0.05;
    // Кувыркаясь, осколок показывает то грань, то ребро и вспыхивает бликом
    const face = flying ? Math.max(0.35, Math.abs(Math.cos(rot * 1.6))) : 1;
    const glint = flying ? Math.sin(rot * 2.2 + seed) > 0.8 : seed % 23 === 0;
    const rx = r * Math.min(1.85, p.aspect ?? 1.2);
    const ry = r * face;
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const k = 0.5 + (seed % 7) * 0.08;

    ctx.globalAlpha = glint ? a : a * (p.glassSubtype === 'safety_pebble' || !p.glassSubtype ? 0.62 : 0.85);
    ctx.fillStyle = glint ? '#ffffff' : p.color;
    ctx.beginPath();
    ctx.moveTo(p.x + c * rx, p.y + s * rx);
    ctx.lineTo(p.x - s * ry, p.y + c * ry);
    ctx.lineTo(p.x - c * rx * k, p.y - s * rx * k);
    ctx.lineTo(p.x + s * ry * k, p.y - c * ry * k);
    ctx.closePath();
    ctx.fill();
  }

  // Physical material debris (sheet metal shard, ABS plastic trim, concrete aggregate, wood splinter, silica sand, fluid drop)
  private drawDebrisParticle(p: Particle) {
    const ctx = this.ctx;
    const a = Math.max(0, Math.min(1.0, p.alpha));
    if (a < 0.01) return;
    ctx.globalAlpha = a;

    const subtype = p.debrisSubtype ?? (p.secondaryColor ? 'metal_flake' : 'plastic_chunk');
    const seed = p.shapeSeed ?? 0;
    const rot = p.angle ?? ((p.x * 0.07 + p.y * 0.13));

    // Special fast path for silica sand grains (clustered angular mineral crystals)
    if (subtype === 'sand_grain') {
      const sr = Math.max(0.85, Math.min(2.1, p.radius));
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(rot);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(-sr * 0.9, -sr * 0.4);
      ctx.lineTo(sr * 0.3, -sr * 0.95);
      ctx.lineTo(sr * 0.95, sr * 0.25);
      ctx.lineTo(-sr * 0.2, sr * 0.85);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = p.secondaryColor || '#b45309';
      ctx.fillRect(sr * 0.55, -sr * 0.65, sr * 0.7, sr * 0.6);
      ctx.restore();
      return;
    }

    // Special fast path for viscous liquid drops (oil, fuel, coolant, chemical spills)
    if (subtype === 'liquid_drop') {
      const lr = Math.max(0.95, Math.min(2.8, p.radius));
      const vSq = p.vx * p.vx + p.vy * p.vy;
      const dropAng = vSq > 25 ? Math.atan2(p.vy, p.vx) : rot;
      const stretch = vSq > 25 ? Math.min(2.2, 1.15 + Math.sqrt(vSq) * 0.012) : 1.15;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(dropAng);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(lr * stretch, 0);
      ctx.quadraticCurveTo(lr * 0.2, lr * 0.85, -lr * stretch, 0);
      ctx.quadraticCurveTo(lr * 0.2, -lr * 0.85, lr * stretch, 0);
      ctx.closePath();
      ctx.fill();
      // Wet specular highlight streak
      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.fillRect(-lr * 0.2, -lr * 0.42, lr * 0.75, lr * 0.28);
      ctx.restore();
      return;
    }

    const r = Math.min(3.4, Math.max(0.35, p.radius));
    const aspect = Math.min(2.2, p.aspect ?? (subtype === 'wood_splinter' ? 2.1 : 1.4));
    const rx = r * aspect;
    const flip = Math.sin(rot * 2.2);
    const scaleY = Math.max(0.32, Math.abs(flip));
    const ry = r * (subtype === 'wood_splinter' ? 0.52 : scaleY);

    const isAirborne = (!p.splatted && p.z !== undefined && p.z > 0.15);
    if (isAirborne) {
      const shadowAlpha = a * Math.max(0, 0.42 - p.z * 0.035);
      if (shadowAlpha > 0.02) {
        ctx.fillStyle = `rgba(15, 23, 42, ${shadowAlpha * 0.5})`;
        ctx.fillRect(p.x - rx * 0.55, p.y + p.z * 1.4 - ry * 0.45, rx * 1.1, ry * 0.9);
      }
    }

    ctx.save();
    ctx.translate(p.x, p.y - (isAirborne ? (p.z ?? 0) * 0.35 : 0));
    ctx.rotate(rot);

    if (subtype === 'wood_splinter') {
      // Jagged timber splinter with fibrous ends and grain line
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(-rx * 1.15, -ry * 0.25);
      ctx.lineTo(-rx * 0.45, -ry * 0.85);
      ctx.lineTo(rx * 0.85, -ry * 0.65);
      ctx.lineTo(rx * 1.20, 0);
      ctx.lineTo(rx * 0.55, ry * 0.85);
      ctx.lineTo(-rx * 0.85, ry * 0.65);
      ctx.lineTo(-rx * 0.60, ry * 0.10);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = p.secondaryColor || '#78350f';
      ctx.lineWidth = 0.55;
      ctx.beginPath();
      ctx.moveTo(-rx * 0.75, 0);
      ctx.lineTo(rx * 0.75, -ry * 0.15);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (subtype === 'concrete_chip') {
      // Multi-faceted broken masonry / asphalt chunk with light & shadow cleavage faces
      ctx.fillStyle = p.secondaryColor || '#475569';
      ctx.beginPath();
      ctx.moveTo(-rx * 0.88, -ry * 0.45);
      ctx.lineTo(-rx * 0.12, -ry * 0.95);
      ctx.lineTo(rx * 0.85, -ry * 0.52);
      ctx.lineTo(rx * 0.92, ry * 0.48);
      ctx.lineTo(rx * 0.10, ry * 0.95);
      ctx.lineTo(-rx * 0.82, ry * 0.55);
      ctx.closePath();
      ctx.fill();

      // Sunlit upper-left fractured face
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.moveTo(-rx * 0.88, -ry * 0.45);
      ctx.lineTo(-rx * 0.12, -ry * 0.95);
      ctx.lineTo(rx * 0.55, -ry * 0.25);
      ctx.lineTo(-rx * 0.15, ry * 0.20);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return;
    }

    // Metal flake (painted outer coat + primer underside + bare steel edge) or ABS plastic bumper clip
    const fillColor = subtype === 'metal_flake'
      ? (flip >= 0 ? p.color : (p.secondaryColor || '#475569'))
      : p.color;

    const polyType = seed % 3;
    ctx.beginPath();
    if (polyType === 0) {
      ctx.moveTo(-rx * 0.92, -ry * 0.35);
      ctx.lineTo(rx * 0.78, -ry * 0.85);
      ctx.lineTo(rx * 0.96, ry * 0.52);
      ctx.lineTo(-rx * 0.42, ry * 0.88);
    } else if (polyType === 1) {
      ctx.moveTo(-rx * 0.96, -ry * 0.62);
      ctx.lineTo(rx * 0.88, -ry * 0.18);
      ctx.lineTo(rx * 0.52, ry * 0.82);
      ctx.lineTo(-rx * 0.72, ry * 0.90);
      ctx.lineTo(-rx * 0.32, 0);
    } else {
      ctx.moveTo(-rx * 0.78, -ry * 0.86);
      ctx.lineTo(rx * 0.92, -ry * 0.45);
      ctx.lineTo(rx * 0.72, ry * 0.82);
      ctx.lineTo(-rx * 0.88, ry * 0.42);
    }
    ctx.closePath();

    ctx.fillStyle = fillColor;
    ctx.fill();

    // Bare sheared steel edge on metal flakes or dark molded rib on plastic chunks
    ctx.strokeStyle = subtype === 'metal_flake' ? 'rgba(226, 232, 240, 0.78)' : 'rgba(15, 23, 42, 0.55)';
    ctx.lineWidth = 0.55;
    ctx.stroke();

    // Internal crease / stamped panel ridge line
    ctx.strokeStyle = subtype === 'metal_flake' ? 'rgba(255, 255, 255, 0.45)' : (p.secondaryColor || 'rgba(148, 163, 184, 0.45)');
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    ctx.moveTo(-rx * 0.55, -ry * 0.18);
    ctx.lineTo(rx * 0.55, ry * 0.22);
    ctx.stroke();

    ctx.restore();
  }

  /**
   * Collects all visible world-space fire sources (burning fuel/oil puddles, vehicle engine/cabin/tank fires,
   * and transient deflagration fireballs) and renders them in a single instanced WebGL2 shader pass.
   * Also populates `this.activePostFxFires` for thermal heat shimmer and normal-mapped surface relief lighting.
   */
  private renderActiveWorldFires(
    world: GameWorld,
    visibleVehicles: Vehicle[],
    camera: { x: number; y: number; zoom: number; angle: number },
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ) {
    const emitters = this.fireEmittersScratch;
    emitters.length = 0;

    const windVx = world.wind ? world.wind.vx * (world.wind.gust ?? 1.0) : 14;
    const windVy = world.wind ? world.wind.vy * (world.wind.gust ?? 1.0) : 4;
    const nowSec = visualPerfNow() * 0.001;

    // 1. Burning Ground Fluid Stains (Fuel & Heavy Oil Pools)
    const stains = world.stains;
    if (stains && stains.length > 0) {
      const stainStart = Math.max(0, stains.length - performanceConfig.stainsLimit);
      for (let si = stainStart; si < stains.length; si++) {
        const st = stains[si];
        if (!st.onFire || st.radius <= 0.2) continue;
        const margin = st.radius * 2.5 + 40;
        if (st.x + margin < minX || st.x - margin > maxX || st.y + margin < minY || st.y - margin > maxY) {
          continue;
        }

        let idSum = 0;
        for (let c = 0; c < st.id.length; c++) {
          idSum = ((idSum << 5) - idSum + st.id.charCodeAt(c)) | 0;
        }
        const seedInt = Math.abs(idSum) + Math.floor(st.x * 13 + st.y * 31);
        const aspect = 0.72 + (seedInt % 50) * 0.01;
        const filmAngle = ((seedInt % 360) * Math.PI) / 180;
        const rx = st.radius * (1.0 / Math.sqrt(aspect));
        const ry = st.radius * Math.sqrt(aspect);
        const fireInt = Math.max(0.15, st.fireIntensity || 0.5) * Math.min(1.0, (st.alpha ?? 0.6) * 2.1);
        const burnRatio = Math.min(1.0, st.life / Math.max(1.0, st.maxLife));

        emitters.push({
          x: st.x,
          y: st.y,
          radiusX: rx * 1.12,
          radiusY: ry * 1.12,
          angle: filmAngle,
          intensity: fireInt,
          kind: (st.type === 'oil' || st.type === 'culinary_oil' || st.type === 'diesel') ? FireEmitterKind.OilPool : FireEmitterKind.FuelPool,
          seed: (seedInt % 997) * 0.013,
          windVx,
          windVy,
          burnRatio,
        });

        // Merge nearby stain fires into compact PostFX heat/light clusters (max 16)
        this.pushOrMergePostFxFire(st.x, st.y, st.radius * 1.25, fireInt * 0.85, windVx, windVy);
      }
    }

    // 2. Burning Vehicles (Engine Bay, Cabin Greenhouse & Rear Fuel Tank)
    for (let vi = 0; vi < visibleVehicles.length; vi++) {
      const car = visibleVehicles[vi];
      const dmg = car.damage;
      if (!dmg || dmg.isFullyBurnt) continue;
      if (!dmg.engineFire && !dmg.cabinFire && !dmg.fuelTankFire) continue;

      const cosA = Math.cos(car.angle);
      const sinA = Math.sin(car.angle);
      const halfL = car.length * 0.5;
      const halfW = car.width * 0.5;

      // Relative aerodynamic slipstream combines ambient wind with opposite of vehicle velocity vector
      const carVx = cosA * (car.speed || 0);
      const carVy = sinA * (car.speed || 0);
      const slipVx = windVx - carVx * 0.85;
      const slipVy = windVy - carVy * 0.85;

      let idHash = 0;
      const cid = car.id || 'veh';
      for (let c = 0; c < cid.length; c++) {
        idHash = ((idHash << 5) - idHash + cid.charCodeAt(c)) | 0;
      }
      const baseSeed = (Math.abs(idHash) % 991) * 0.017;
      const fireProg = Math.min(1.0, Math.max(0.1, dmg.fireProgress || 0.25));
      const baseInt = Math.max(0.45, dmg.fireIntensity || 0.78);

      if (dmg.engineFire) {
        const hoodOffset = halfL * 0.30;
        const ex = car.x + cosA * hoodOffset;
        const ey = car.y + sinA * hoodOffset;
        const engInt = baseInt * (0.78 + 0.22 * Math.min(1.0, fireProg * 1.8));
        emitters.push({
          x: ex,
          y: ey,
          radiusX: halfL * 0.44,
          radiusY: halfW * 0.86,
          angle: car.angle,
          intensity: engInt,
          kind: FireEmitterKind.VehicleEngine,
          seed: baseSeed + 1.13,
          windVx: slipVx,
          windVy: slipVy,
          burnRatio: fireProg,
        });
        this.pushOrMergePostFxFire(ex, ey, Math.max(halfW, halfL * 0.45), engInt, slipVx, slipVy);
      }

      if (dmg.cabinFire) {
        const ld = Math.min(halfW * 0.65, dmg.leftDent || 0);
        const rd = Math.min(halfW * 0.65, dmg.rightDent || 0);
        const { cabinL, cabinW, cabinX } = getVehicleCabinDimensions(car, halfL, halfW, ld, rd);
        const cx = car.x + cosA * cabinX;
        const cy = car.y + sinA * cabinX;
        const cabInt = Math.max(0.65, baseInt * 1.08);
        emitters.push({
          x: cx,
          y: cy,
          radiusX: cabinL * 0.54,
          radiusY: cabinW * 0.68,
          angle: car.angle,
          intensity: cabInt,
          kind: FireEmitterKind.VehicleCabin,
          seed: baseSeed + 3.47,
          windVx: slipVx,
          windVy: slipVy,
          burnRatio: fireProg,
        });
        this.pushOrMergePostFxFire(cx, cy, Math.max(cabinW * 0.7, cabinL * 0.5), cabInt * 1.1, slipVx, slipVy);
      }

      if (dmg.fuelTankFire) {
        const tankOffset = -halfL * 0.34;
        const tx = car.x + cosA * tankOffset;
        const ty = car.y + sinA * tankOffset;
        const tankInt = baseInt * 0.95;
        emitters.push({
          x: tx,
          y: ty,
          radiusX: halfL * 0.42,
          radiusY: halfW * 0.84,
          angle: car.angle,
          intensity: tankInt,
          kind: FireEmitterKind.VehicleTank,
          seed: baseSeed + 6.89,
          windVx: slipVx,
          windVy: slipVy,
          burnRatio: fireProg,
        });
        this.pushOrMergePostFxFire(tx, ty, Math.max(halfW, halfL * 0.42), tankInt, slipVx, slipVy);
      }
    }

    // 3. Transient Deflagration / Ignition Flash Lobes (from explosions or lighter/match strikes)
    const particles = world.particles;
    if (particles && particles.length > 0 && !world.cleanMode) {
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        if (p.type !== 'flame' || p.alpha <= 0.01) continue;
        if (p.x + p.radius * 2 < minX || p.x - p.radius * 2 > maxX || p.y + p.radius * 2 < minY || p.y - p.radius * 2 > maxY) {
          continue;
        }
        const prog = Math.min(1.0, Math.max(0.0, p.life / Math.max(0.01, p.maxLife)));
        const r = p.radius * (0.85 + 0.45 * prog);
        const fInt = Math.max(0.05, (1.0 - prog) * p.alpha * 1.25);
        emitters.push({
          x: p.x,
          y: p.y,
          radiusX: r,
          radiusY: r,
          angle: p.angle ?? 0,
          intensity: fInt,
          kind: FireEmitterKind.TransientFlash,
          seed: ((p.shapeSeed ?? i) % 997) * 0.019,
          windVx: p.vx * 0.5 + windVx,
          windVy: p.vy * 0.5 + windVy,
          burnRatio: prog,
        });
        this.pushOrMergePostFxFire(p.x, p.y, r * 1.2, fInt, windVx, windVy);
      }
    }

    if (emitters.length > 0) {
      this.fireRenderer.renderEmitters(
        this.ctx,
        emitters,
        camera,
        this.width,
        this.height,
        this.backingScale,
        nowSec,
        performanceConfig.enableGpuFireShader !== false,
        performanceConfig.gpuFireScale ?? 0.75,
        (performanceConfig.gpuFireSmoke ?? 90) / 100
      );
    }
  }

  private pushOrMergePostFxFire(
    x: number,
    y: number,
    radius: number,
    intensity: number,
    windVx: number,
    windVy: number
  ) {
    const list = this.activePostFxFires;
    for (let i = 0; i < list.length; i++) {
      const existing = list[i];
      const dx = existing.x - x;
      const dy = existing.y - y;
      const mergeDist = Math.max(38, (existing.radius + radius) * 0.85);
      if (dx * dx + dy * dy < mergeDist * mergeDist) {
        const w1 = existing.intensity;
        const w2 = intensity;
        const wSum = Math.max(0.01, w1 + w2);
        existing.x = (existing.x * w1 + x * w2) / wSum;
        existing.y = (existing.y * w1 + y * w2) / wSum;
        existing.radius = Math.min(95, Math.max(existing.radius, radius) + Math.min(existing.radius, radius) * 0.22);
        existing.intensity = Math.min(1.45, Math.max(existing.intensity, intensity) + Math.min(existing.intensity, intensity) * 0.25);
        existing.windVx = (existing.windVx * w1 + windVx * w2) / wSum;
        existing.windVy = (existing.windVy * w1 + windVy * w2) / wSum;
        return;
      }
    }
    if (list.length < 16) {
      list.push({ x, y, radius, intensity, windVx, windVy });
    }
  }

  // Overhead Particles: Tractor hood stack exhaust, Engine bay steam/smoke, Sparks, Debris, Water Splash/Fountain, Leaves/Feathers
  private renderOverheadParticles(particles: GameWorld['particles'], cleanMode?: boolean) {
    const len = particles.length;
    if (len === 0) return;

    const overheadSmoke: typeof particles = [];
    const neutral: typeof particles = [];
    const sparks: typeof particles = [];

    for (let i = 0; i < len; i++) {
      const p = particles[i];
      if (
        p.underVehicle ||
        p.type === 'dust' ||
        p.type === 'mud_clod' ||
        p.type === 'snow_spray' ||
        p.type === 'water_spray' ||
        (p.type === 'water_splash' && (p.z === undefined || p.z <= 4)) ||
        p.type === 'flame'
      ) {
        continue;
      }

      const t = p.type;
      if (t === 'exhaust') {
        if (p.underVehicle === false) {
          overheadSmoke.push(p);
        }
      } else if (t === 'engine_smoke' || t === 'tire_smoke') {
        overheadSmoke.push(p);
      } else if (t === 'spark') {
        sparks.push(p);
      } else {
        neutral.push(p);
      }
    }

    const ctx = this.ctx;

    // Pass 1: Render volumetric multi-lobed overhead smoke, steam & high water plumes via WebGL2 instanced shader
    if (!cleanMode && overheadSmoke.length > 0) {
      this.renderVolumetricShaderBatch(overheadSmoke);
    }

    // Pass 2: Render neutral physical elements (glass shards, debris, water splash/fountain, leaves, feathers)
    const waterShaderBatch = this.particleShaderScratch;
    waterShaderBatch.length = 0;
    for (let i = 0; i < neutral.length; i++) {
      const p = neutral[i];
      ctx.globalAlpha = Math.max(0, Math.min(1.0, p.alpha));
      if (p.type === 'glass_shard') {
        const isAirborne = (!p.splatted && p.z !== undefined && p.z > 0.05);
        if (isAirborne) {
          this.drawGlassShardParticle(p);
        }
      } else if (p.type === 'debris') {
        const isAirborne = (!p.splatted && p.z !== undefined && p.z > 0.05);
        if (isAirborne) {
          this.drawDebrisParticle(p);
        }
      } else if (p.type === 'water_splash' || p.type === 'water_fountain') {
        waterShaderBatch.push(p);
      } else if (p.type === 'leaf') {
        const lr = Math.max(2.2, p.radius * 1.45);
        const rot = p.angle ?? (p.life * 3.2);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(rot);
        LitterSystem.drawBotanicalFoliageModel(
          ctx,
          (p.shapeSeed ?? 0) % 2 === 0 ? 'leaf_birch' : 'leaf_maple',
          lr,
          p.color,
          p.secondaryColor || '#3f6212',
          0.4,
          -0.8,
          0
        );
        ctx.restore();
      } else if (p.type === 'feather') {
        // Curved avian feather vane with central rachis quill
        const fr = Math.max(1.6, p.radius);
        const rot = p.angle ?? (p.life * 2.4);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(rot);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(-fr * 1.3, 0);
        ctx.quadraticCurveTo(0, -fr * 0.55, fr * 1.4, -fr * 0.1);
        ctx.quadraticCurveTo(0, fr * 0.45, -fr * 1.3, 0);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 0.5;
        ctx.beginPath();
        ctx.moveTo(-fr * 1.45, 0.1);
        ctx.lineTo(fr * 1.25, -0.1);
        ctx.stroke();
        ctx.restore();
      } else {
        this.drawWaterParticle(p);
      }
    }
    if (!cleanMode && waterShaderBatch.length > 0) {
      this.renderVolumetricShaderBatch(waterShaderBatch);
    }

    // Pass 3: искры — тонкие светящиеся штрихи, длина равна пути за время выдержки глаза
    if (sparks.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineCap = 'round';
      for (let i = 0; i < sparks.length; i++) {
        const p = sparks[i];
        const alpha = Math.max(0, Math.min(1.0, p.alpha));
        if (alpha < 0.01) continue;

        // Остывание: бело-жёлтая, оранжевая, тускло-красная
        const heat = 1 - p.life / p.maxLife;
        const core = heat > 0.7 ? '#fff7d6' : heat > 0.4 ? '#ffc04d' : heat > 0.18 ? '#ff7a1f' : '#b8320c';
        const speed = Math.hypot(p.vx, p.vy);
        const len = Math.min(13, Math.max(0.7, speed * 0.028));
        const nx = speed > 1 ? p.vx / speed : 1;
        const ny = speed > 1 ? p.vy / speed : 0;
        const width = Math.max(0.3, Math.min(0.9, p.radius));

        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - nx * len, p.y - ny * len);
        ctx.globalAlpha = alpha * 0.22;
        ctx.strokeStyle = '#ff7a1f';
        ctx.lineWidth = width * 3.5;
        ctx.stroke();
        ctx.globalAlpha = alpha;
        ctx.strokeStyle = core;
        ctx.lineWidth = width;
        ctx.stroke();

        // Редкая крупная частица в конце полёта лопается звёздочкой
        const seed = p.shapeSeed ?? i;
        if (p.radius > 0.55 && seed % 5 === 0 && heat < 0.3 && heat > 0.12) {
          ctx.lineWidth = width * 0.6;
          ctx.beginPath();
          for (let k = 0; k < 3; k++) {
            const a = seed + k * 2.1;
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x + Math.cos(a) * 2.2, p.y + Math.sin(a) * 2.2);
          }
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    ctx.globalAlpha = 1.0;
  }

  // Backward-compatible particle rendering alias
  public renderParticles(particles: GameWorld['particles'], cleanMode?: boolean) {
    this.renderOverheadParticles(particles, cleanMode);
  }

  // --- PROFESSIONAL TWO-PASS LIGHTMAP & UNIFIED SHADOW SHROUD SYSTEM ---
  private renderLightmap(
    world: GameWorld,
    timeHour: number,
    weatherTransition: number,
    nearbyVehicles: Vehicle[],
    props: StreetProp[],
    minX: number, minY: number, maxX: number, maxY: number,
    player?: Player | null,
    visibleBuildings: Building[] = [],
    visiblePedestrians: Pedestrian[] = [],
    visibleTrees: Tree[] = [],
    remotePlayers: RemotePlayerState[] = []
  ) {
    const atmo = calculateAstronomicalAtmosphere(timeHour, world.calendar);
    const nightAlpha = atmo.nightAlpha;
    const baseColor = atmo.ambientColorStyle;

    const weights = getEffectiveWeatherWeights(world);
    const isRaining = weights.rain > 0.15;
    const isFog = weights.fog > 0.15;
    const isSnowing = weights.snow > 0.15;
    const isOvercast = weights.overcast > 0.30;
    const effectiveAlpha = Math.max(
      nightAlpha,
      (0.28 + weights.storm * 0.12) * weights.rain,
      (0.18 + weights.blizzard * 0.17) * weights.snow,
      0.45 * weights.fog,
      0.20 * weights.overcast
    );

    const fogFactor = 1.0 - 0.55 * weights.fog;

    const ctx = this.ctx;
    const lCtx = this.lightmapCtx;

    const p = player;
    const isPlayerFlashlightOn = !!(
      p &&
      !p.isInVehicle &&
      (p.phoneFlashlightOn ||
        p.flashlightOn ||
        p.leftHandItem?.phoneState?.flashlightOn ||
        p.leftHandItem?.phoneSpecs?.flashlightOn ||
        p.rightHandItem?.phoneState?.flashlightOn ||
        p.rightHandItem?.phoneSpecs?.flashlightOn ||
        (p.leftHandItem?.itemId === 'flashlight' && (p.leftHandItem as any).isOn) ||
        (p.rightHandItem?.itemId === 'flashlight' && (p.rightHandItem as any).isOn) ||
        p.inventory?.some(it => it && (it.phoneState?.flashlightOn || it.phoneSpecs?.flashlightOn || (it.itemId === 'flashlight' && (it as any).isOn))))
    );

    const calSeason = world.calendar?.season ?? world.season;
    const calSunrise =
      world.calendar?.sunriseHour ??
      (calSeason === 'winter' ? 8.8 : calSeason === 'summer' ? 3.9 : calSeason === 'autumn' ? 6.8 : 6.0);
    const calSunset =
      world.calendar?.sunsetHour ??
      (calSeason === 'winter' ? 16.2 : calSeason === 'summer' ? 21.1 : calSeason === 'autumn' ? 18.2 : 19.0);

    const nowMsForLamps = visualDateNow();
    const lampClockMs = visualPerfNow();
    const getStreetLampEmission = (prop: StreetProp) =>
      getStreetLampEmissionInfo(prop, timeHour, effectiveAlpha, calSunrise, calSunset, fogFactor, nowMsForLamps);

    const wantsVehicleHeadlights = (car: Vehicle) => {
      if (car.type.startsWith('trailer_') || car.isTrailer || car.type === 'trailer_barrel' || car.type === 'trailer_flatbed_2axle') return false;
      const highReq = isEffectiveHighBeam(car);
      if (isFuseBlown(car, highReq ? 'headHigh' : 'headLow')) return false;
      if (car.isPlayerControlled) return isMainHeadlightRequested(car);
      if (isMainHeadlightRequested(car)) return true;
      if (car.isParked) return false;
      if (isRaining || isFog || isSnowing || weights.overcast > 0.45 || nightAlpha > getDriverNightThreshold(car)) return true;

      // Dynamic seasonal sunset/sunrise headlights (cache per-vehicle random hash)
      let randVal = (car as any)._headlightRand as number | undefined;
      if (randVal === undefined) {
        const stringId = car.id || 'car';
        let sum = 0;
        for (let i = 0; i < stringId.length; i++) sum += stringId.charCodeAt(i);
        const carHash = Math.sin(sum * 12.9898) * 43758.5453;
        randVal = carHash - Math.floor(carHash);
        (car as any)._headlightRand = randVal;
      }

      // European/Russian DRL standard: ~35% of daytime traffic runs with DRL / dipped headlights
      if (randVal < 0.35) return true;

      const sunsetHour = (calSunset - 0.65) + randVal * 0.90;
      const sunriseHour = (calSunrise - 0.15) + randVal * 0.85;

      return (timeHour >= sunsetHour || timeHour < sunriseHour);
    };

    const getAuxLampLevels = (car: Vehicle, reversing: boolean, tail: boolean) => ({
      brake: isFuseBlown(car, 'brake') ? 0 : updateAuxLamp(car, 'brake', !!car.brakeLightsOn, lampClockMs),
      reverse: isFuseBlown(car, 'reverse') ? 0 : updateAuxLamp(car, 'reverse', reversing, lampClockMs),
      tail: isFuseBlown(car, 'position') ? 0 : updateAuxLamp(car, 'tail', tail, lampClockMs),
      rearFog: isFuseBlown(car, 'rearFog') ? 0 : updateAuxLamp(car, 'rearFog', !!car.rearFogLightsOn, lampClockMs),
      frontFog: isFuseBlown(car, 'frontFog') ? 0 : updateAuxLamp(car, 'frontFog', !!car.frontFogLightsOn, lampClockMs)
    });
    const getVehicleLamps = (car: Vehicle) => updateVehicleLamps(car, !!wantsVehicleHeadlights(car), lampClockMs);
    const getVehicleHeadlightOn = (car: Vehicle) => {
      if (car.type.startsWith('trailer_') || car.isTrailer) return false;
      const highReq = isEffectiveHighBeam(car);
      if (isFuseBlown(car, highReq ? 'headHigh' : 'headLow')) return false;
      const lamps = getVehicleLamps(car);
      // Excavator cones and side markers follow this flag, so a dead supply must clear it
      return lamps.switchOn && getVehicleSupplyVoltage(car, lampClockMs) > 6;
    };

    const getRatedHeadlightColors = (car: Vehicle): { core: readonly [number, number, number]; outer: readonly [number, number, number] } => {
      const t = car.type;
      if (
        t === 'supercar' || t === 'coupe_gt' || t === 'sports' ||
        t === 'sedan_luxury' || t === 'suv_luxury' || t === 'hatch_hot' ||
        t === 'wagon_modern' || t === 'wagon_allroad' || t === 'crossover_compact' ||
        t === 'sedan_polo' || t === 'sedan_accent' ||
        t === 'moto_sport'
      ) {
        return { core: [226, 240, 255], outer: [195, 224, 255] };
      }
      if (
        t === 'sedan_classic' || t === 'wagon_classic' || t === 'sedan_samara' ||
        t === 'hatch_samara' || t === 'liftback_tavria' || t === 'classic_compact' ||
        t === 'retro_bubble' || t === 'micro_car' || t === 'muscle_classic' ||
        t === 'suv_classic_box' || t === 'van_cargo_old' || t === 'truck_zil_dump' ||
        t === 'truck_water' || t === 'truck_flatbed' || t === 'gazelle_old' ||
        t === 'tractor_mtz82' || t === 'tractor_mtz80' || t === 'tractor_mtz80_old' ||
        t === 'moto_izh_jupiter' || t === 'moto_ural_sidecar' || t === 'moto_jawa350' ||
        t === 'moped_soviet' || t === 'moto_chopper'
      ) {
        return { core: [255, 236, 178], outer: [255, 212, 132] };
      }
      return { core: [255, 244, 210], outer: [255, 226, 166] };
    };
    // An under-fed filament runs colder, so its light drifts from warm white towards orange
    const getVehicleHeadlightColors = (car: Vehicle): { core: readonly [number, number, number]; outer: readonly [number, number, number] } => {
      const rated = getRatedHeadlightColors(car);
      const bulb = getVehicleHeadlightConfig(car.type).bulbType;
      const sag = bulb === 'led_matrix' || bulb === 'hid_xenon' ? 0 : Math.max(0, Math.min(1, (12.8 - getVehicleSupplyVoltage(car, lampClockMs)) / 3.5));
      if (sag === 0) return rated;
      const warm = ([r, g, b]: readonly [number, number, number]): [number, number, number] =>
        [r, Math.round(g - (g - g * 0.72) * sag), Math.round(b - (b - b * 0.4) * sag)];
      return { core: warm(rated.core), outer: warm(rated.outer) };
    };

    const getTrafficLightRgb = (prop: StreetProp): readonly [number, number, number] | null => {
      const inter = world.intersections.find((i) => i.id === prop.intersectionId);
      const phase = inter?.phases?.[inter.currentPhaseIndex] || inter?.phases?.[0];
      if (!phase) return null;
      const state = (prop.direction === 'north' || prop.direction === 'south') ? phase.nsState : phase.ewState;
      if (state === 'green') return [34, 215, 118];
      if (state === 'green_flashing') {
        return Math.floor(visualDateNow() / 250) % 2 === 0 ? [34, 215, 118] : null;
      }
      if (state === 'yellow') return [245, 185, 36];
      return [255, 58, 52];
    };

    const getPlayerFlashlightRgb = (pl: Player): readonly [number, number, number] => {
      const isHandheldOn = !!(
        pl.flashlightOn ||
        (pl.leftHandItem?.itemId === 'flashlight' && (pl.leftHandItem as any).isOn) ||
        (pl.rightHandItem?.itemId === 'flashlight' && (pl.rightHandItem as any).isOn) ||
        pl.inventory?.some(it => it && it.itemId === 'flashlight' && (it as any).isOn)
      );
      return isHandheldOn ? [255, 240, 200] : [226, 240, 255];
    };

    const sunState = getCurrentSunShadowState();
    const hasActiveShadows = performanceConfig.enableShadows && sunState.shadowOpacity > 0.005;
    const hasDarknessShroud = effectiveAlpha > 0.003 || weights.rain > 0.02 || weights.snow > 0.02 || weights.fog > 0.02 || weights.overcast > 0.02 || (world.lightningFlashTimer ?? 0) > 0;

    // Fast-path only when dynamic lighting is explicitly disabled in settings; otherwise always run
    // the unified lightmap pass so headlights, fires, flashlights, beacons and lamps physically pierce
    // and illuminate shadows both during the day and at night.
    const shadowsOnlyFastPath =
      performanceConfig.enableDynamicLighting === false &&
      !hasDarknessShroud &&
      hasActiveShadows &&
      effectiveAlpha <= 0.003;
    const useLightmap = !shadowsOnlyFastPath && (hasDarknessShroud || hasActiveShadows);

    if (shadowsOnlyFastPath) {
      this.lightmapUsedThisFrame = false;
      this.lightColorUsedThisFrame = false;
      const shadowScale = Math.max(0.5, Math.min(1.0, performanceConfig.shadowResolutionScale ?? 0.75));
      const targetSW = Math.max(1, Math.ceil(this.width * shadowScale));
      const targetSH = Math.max(1, Math.ceil(this.height * shadowScale));
      if (this.shadowCanvas.width !== targetSW || this.shadowCanvas.height !== targetSH) {
        this.shadowCanvas.width = targetSW;
        this.shadowCanvas.height = targetSH;
      }
      renderUnifiedWorldShadows(
        this.shadowCtx,
        ctx,
        this.width,
        this.height,
        this.backingScale,
        world,
        sunState,
        visibleBuildings,
        nearbyVehicles,
        visiblePedestrians,
        visibleTrees,
        props,
        minX, minY, maxX, maxY,
        player,
        remotePlayers,
        this.cloudShadows,
        this.renderCameraX,
        this.renderCameraY,
        this.renderCameraAngle
      );
      const shadowCompositeAlpha = Math.max(0.03, Math.min(0.92, sunState.shadowOpacity));
      ctx.save();
      ctx.setTransform(this.backingScale, 0, 0, this.backingScale, 0, 0);
      ctx.imageSmoothingEnabled = true;
      const softness = performanceConfig.shadowSoftness ?? 60;
      if (softness > 0 && sunState.penumbraFactor > 0.05) {
        // Fast 2-tap directional penumbra instead of 5 full-screen blits
        const penPx = Math.min(3.0, 0.9 + sunState.penumbraFactor * 1.1);
        const sdx = sunState.shadowDirX * penPx;
        const sdy = sunState.shadowDirY * penPx;
        ctx.globalAlpha = shadowCompositeAlpha * 0.24;
        ctx.drawImage(this.shadowCanvas, 0, 0, this.shadowCanvas.width, this.shadowCanvas.height, sdx, sdy, this.width, this.height);
        ctx.globalAlpha = shadowCompositeAlpha * 0.82;
      } else {
        ctx.globalAlpha = shadowCompositeAlpha;
      }
      ctx.drawImage(
        this.shadowCanvas,
        0, 0, this.shadowCanvas.width, this.shadowCanvas.height,
        0, 0, this.width, this.height
      );
      ctx.restore();
    } else {
      this.lightmapUsedThisFrame = useLightmap;
      this.lightColorUsedThisFrame = !!(useLightmap && performanceConfig.enableDynamicLighting !== false);
    }

    // --- PASS 1: Generate Unified Darkness Shroud & 3D World Shadows Offscreen ---
    if (useLightmap) {
      const lmScale = this.getLightmapScale();
      const targetLmW = Math.max(1, Math.ceil(this.width * lmScale));
      const targetLmH = Math.max(1, Math.ceil(this.height * lmScale));
      if (this.lightmapCanvas.width !== targetLmW || this.lightmapCanvas.height !== targetLmH) {
        this.lightmapCanvas.width = targetLmW;
        this.lightmapCanvas.height = targetLmH;
        this.lightEnvCanvas.width = targetLmW;
        this.lightEnvCanvas.height = targetLmH;
        this.lightColorCanvas.width = targetLmW;
        this.lightColorCanvas.height = targetLmH;
        this.lightTintCanvas.width = targetLmW;
        this.lightTintCanvas.height = targetLmH;
      }
      const lmW = this.lightmapCanvas.width;
      const lmH = this.lightmapCanvas.height;
      const lmScaleX = lmW / Math.max(1, this.width);
      const lmScaleY = lmH / Math.max(1, this.height);

      lCtx.setTransform(1, 0, 0, 1, 0, 0);
      lCtx.clearRect(0, 0, lmW, lmH);
      if (effectiveAlpha > 0.003) {
        // Ambient darkness veil (true seasonal night depth, dusk, rain, fog, overcast)
        lCtx.fillStyle = `${baseColor}${Math.min(0.96, effectiveAlpha).toFixed(3)})`;
        lCtx.fillRect(0, 0, lmW, lmH);
      }

      // Render Unified 3D World Shadows into shadowCanvas and composite onto lightmapCanvas
      // BEFORE destination-out light cutouts so every light source (headlights, flashlights,
      // streetlamps, fires, signals) physically illuminates and pierces through shadows!
      if (hasActiveShadows) {
        const shadowScale = Math.max(0.5, Math.min(1.0, performanceConfig.shadowResolutionScale ?? 0.75));
        const targetSW = Math.max(1, Math.ceil(this.width * shadowScale));
        const targetSH = Math.max(1, Math.ceil(this.height * shadowScale));
        if (this.shadowCanvas.width !== targetSW || this.shadowCanvas.height !== targetSH) {
          this.shadowCanvas.width = targetSW;
          this.shadowCanvas.height = targetSH;
        }
        renderUnifiedWorldShadows(
          this.shadowCtx,
          ctx,
          this.width,
          this.height,
          this.backingScale,
          world,
          sunState,
          visibleBuildings,
          nearbyVehicles,
          visiblePedestrians,
          visibleTrees,
          props,
          minX, minY, maxX, maxY,
          player,
          remotePlayers,
          this.cloudShadows,
          this.renderCameraX,
          this.renderCameraY,
          this.renderCameraAngle
        );

        lCtx.save();
        lCtx.setTransform(1, 0, 0, 1, 0, 0);
        lCtx.imageSmoothingEnabled = true;
        // Scale shadow opacity inversely with existing ambient night shroud so shadows merge seamlessly into night
        const shadowCompositeAlpha = Math.max(0.03, Math.min(0.92, sunState.shadowOpacity * (1.0 - effectiveAlpha * 0.80)));
        const softness = performanceConfig.shadowSoftness ?? 60;
        if (softness >= 40 && sunState.penumbraFactor > 0.05) {
          // Fast 2-tap directional solar penumbra (replaces 5 full-screen blits)
          const penLm = Math.min(2.6, (0.85 + sunState.penumbraFactor * 1.05) * lmScale);
          const sdx = sunState.shadowDirX * penLm;
          const sdy = sunState.shadowDirY * penLm;
          lCtx.globalAlpha = shadowCompositeAlpha * 0.24;
          lCtx.drawImage(this.shadowCanvas, 0, 0, this.shadowCanvas.width, this.shadowCanvas.height, sdx, sdy, lmW, lmH);
          lCtx.globalAlpha = shadowCompositeAlpha * 0.82;
        } else {
          lCtx.globalAlpha = shadowCompositeAlpha;
        }
        lCtx.drawImage(
          this.shadowCanvas,
          0, 0, this.shadowCanvas.width, this.shadowCanvas.height,
          0, 0, lmW, lmH
        );
        lCtx.restore();
      }

      if (performanceConfig.enableDynamicLighting !== false) {
      const eCtx = this.lightEnvCtx;
      const cCtx = this.lightColorCtx;
      const cloudAtten = Math.min(
        1.0,
        weights.rain * 0.75 + weights.fog * 0.85 + weights.snow * 0.65 + weights.overcast * 0.55
      );
      // Weber-Fechner / Naka-Rushton continuous daytime photoreceptor baseline:
      const dayPhotometricFloor = sunState.isNight
        ? 0.44
        : Math.min(
            0.58,
            0.31 + (1.0 - Math.min(1.0, sunState.sunElevation)) * 0.18 + cloudAtten * 0.14
          );

      eCtx.save();
      eCtx.setTransform(1, 0, 0, 1, 0, 0);
      eCtx.clearRect(0, 0, lmW, lmH);
      eCtx.fillStyle = `rgba(0, 0, 0, ${dayPhotometricFloor.toFixed(3)})`;
      eCtx.fillRect(0, 0, lmW, lmH);

      // Feathered photoreceptor adaptation via tiny quarter-res downsample + bilinear upscale
      // (replaces 9 full-res drawImage blits with 1 tiny + 2 smooth blits!)
      const envShadowWeight = Math.min(1.0, 0.64 + effectiveAlpha * 0.36 + cloudAtten * 0.12);
      const blurW = Math.max(1, lmW >> 2);
      const blurH = Math.max(1, lmH >> 2);
      if (this.lightEnvBlurCanvas.width !== blurW || this.lightEnvBlurCanvas.height !== blurH) {
        this.lightEnvBlurCanvas.width = blurW;
        this.lightEnvBlurCanvas.height = blurH;
      }
      const bCtx = this.lightEnvBlurCtx;
      bCtx.setTransform(1, 0, 0, 1, 0, 0);
      bCtx.clearRect(0, 0, blurW, blurH);
      bCtx.imageSmoothingEnabled = true;
      bCtx.drawImage(this.lightmapCanvas, 0, 0, lmW, lmH, 0, 0, blurW, blurH);

      eCtx.imageSmoothingEnabled = true;
      eCtx.globalAlpha = envShadowWeight * 0.56;
      eCtx.drawImage(this.lightEnvBlurCanvas, 0, 0, blurW, blurH, 0, 0, lmW, lmH);
      eCtx.globalAlpha = envShadowWeight * 0.44;
      eCtx.drawImage(this.lightmapCanvas, 0, 0);
      eCtx.restore();

      cCtx.save();
      cCtx.setTransform(1, 0, 0, 1, 0, 0);
      cCtx.clearRect(0, 0, lmW, lmH);

      lCtx.save();
      // Synchronize half-res offscreen lightmap & colored light buffers with main camera
      {
        const t = ctx.getTransform();
        const ikX = lmScaleX / this.backingScale;
        const ikY = lmScaleY / this.backingScale;
        lCtx.setTransform(t.a * ikX, t.b * ikY, t.c * ikX, t.d * ikY, t.e * ikX, t.f * ikY);
        cCtx.setTransform(t.a * ikX, t.b * ikY, t.c * ikX, t.d * ikY, t.e * ikX, t.f * ikY);
      }
      // Physical daytime shadow-fill calibration: in midday sun, artificial lamps add ΔE_lamp to E_sky inside shadows
      // (strongly piercing near the inverse-square hotspot, and partially lightening the mid/far shadow without
      // ever making shaded ground artificially brighter than direct 100,000-lux sunlight outside the shadow).
      const dayCutoutScale = sunState.isNight
        ? 1.0
        : Math.min(
            1.0,
            0.56 + effectiveAlpha * 0.44 + cloudAtten * 0.18 + (1.0 - Math.min(1.0, sunState.sunElevation)) * 0.16
          );
      lCtx.globalAlpha = dayCutoutScale;
      lCtx.globalCompositeOperation = 'destination-out';
      cCtx.globalCompositeOperation = 'lighter';

    // A. Automotive Headlight, Trailer & Vehicle Light Cutouts (Pass 1 - Organic illumination footprints)
    for (const car of nearbyVehicles) {
      const cosA = Math.cos(car.angle);
      const sinA = Math.sin(car.angle);
      const halfL = car.length / 2;
      const halfW = car.width / 2;

      const isTrailer = car.type.startsWith('trailer_') || car.isTrailer || car.type === 'trailer_barrel' || car.type === 'trailer_flatbed_2axle';

      if (isTrailer) {
        // Synchronize electrical lighting state from towing tractor if connected
        const towedVeh = world.vehicles.find(v => v.id === car.towedById || v.trailerId === car.id);
        const isPlugConnected = car.type !== 'trailer_barrel' && (car.trailerPlugConnected !== false);
        if (towedVeh && isPlugConnected) {
          const tractorHeadlights = getVehicleHeadlightOn(towedVeh);
          car.headlightsOn = tractorHeadlights;
          car.lampSupplyVolts = getVehicleSupplyVoltage(towedVeh, lampClockMs);
          car.positionLightsOn = !!(towedVeh.positionLightsOn || tractorHeadlights);
          car.brakeLightsOn = !!towedVeh.brakeLightsOn;
          car.isReversing = isVehicleReverseGearActive(towedVeh);
          car.turnSignal = towedVeh.turnSignal;
          car.turnSignalTimer = towedVeh.turnSignalTimer;
        } else {
          car.headlightsOn = false;
          car.positionLightsOn = false;
          car.brakeLightsOn = false;
          car.isReversing = false;
          car.turnSignal = 'none';
        }

        const aux = getAuxLampLevels(car, !!car.isReversing, !!((car.positionLightsOn || car.headlightsOn) && car.type !== 'trailer_barrel'));
        const trailerLightsActive = car.headlightsOn || car.positionLightsOn || car.brakeLightsOn || car.isReversing || (car.turnSignal && car.turnSignal !== 'none') || Math.max(aux.brake, aux.reverse, aux.tail) > 0.01;
        if (!trailerLightsActive) continue;

        const cutTrailerLight = (
          rxOffset: number,
          ryOffset: number,
          radius: number,
          peakAlpha: number = 0.8,
          rgb: readonly [number, number, number] = [255, 240, 210],
          colorPeak: number = 0.52
        ) => {
          const rx = car.x + cosA * rxOffset - sinA * ryOffset;
          const ry = car.y + sinA * rxOffset + cosA * ryOffset;
          const targetRadius = radius * fogFactor;
          this.drawRadialCutout(lCtx, rx, ry, targetRadius, peakAlpha, 'std');
          const ca = peakAlpha * colorPeak;
          if (ca > 0.005) {
            this.drawRadialColorGlow(cCtx, rx, ry, targetRadius, rgb, ca, 'std');
          }
        };

        let rLeftLX = -halfL * 0.94;
        let rLeftLY = -halfW + 3.0;
        let rRightLX = -halfL * 0.94;
        let rRightLY = halfW - 3.0;
        let sideMarkerXs: number[] = [];
        let hasRev = true;

        if (car.type === 'trailer_flatbed_2axle') {
          const boxRear = -halfL * 0.88;
          const boxW = halfW * 0.96 * 2;
          rLeftLX = boxRear - 0.6; rLeftLY = -boxW * 0.42;
          rRightLX = boxRear - 0.6; rRightLY = boxW * 0.42;
          sideMarkerXs = [halfL * 0.35, -halfL * 0.25];
          hasRev = false;
        } else if (car.type === 'trailer_vacuum') {
          const wheelAxleX = -halfL * 0.28;
          const fenderX = wheelAxleX - 17.5 / 2;
          const barrelTrackY = halfW * 0.82 + 2.3;
          rLeftLX = fenderX + 0.7; rLeftLY = -barrelTrackY;
          rRightLX = fenderX + 0.7; rRightLY = barrelTrackY;
          sideMarkerXs = [];
          hasRev = true;
        } else if (car.type === 'trailer_barrel') {
          rLeftLX = -halfL * 0.85; rLeftLY = -halfW * 0.75;
          rRightLX = -halfL * 0.85; rRightLY = halfW * 0.75;
          sideMarkerXs = [];
          hasRev = false;
        } else {
          sideMarkerXs = [-halfL * 0.72, -halfL * 0.35, 0, halfL * 0.35];
          hasRev = true;
        }

        const hasTrailerRunningLights = (car.positionLightsOn || car.headlightsOn) && (car.type !== 'trailer_barrel');

        // Reversing lights cutout & white wash
        this.withLampLevel(aux.reverse, [lCtx, cCtx], () => {
          if (hasRev) {
            cutTrailerLight(rLeftLX, rLeftLY, 28, 0.82, [236, 246, 255], 0.56);
            cutTrailerLight(rRightLX, rRightLY, 28, 0.82, [236, 246, 255], 0.56);
          }
        });
        this.withLampLevel(aux.brake, [lCtx, cCtx], () => {
          // Brake lights cutout & crimson wash
          cutTrailerLight(rLeftLX, rLeftLY, 30, 0.85, [255, 36, 32], 0.62);
          cutTrailerLight(rRightLX, rRightLY, 30, 0.85, [255, 36, 32], 0.62);
        });
        this.withLampLevel(aux.tail * (1 - aux.brake) * (1 - aux.reverse), [lCtx, cCtx], () => {
          // Running tail lights
          cutTrailerLight(rLeftLX, rLeftLY, 12, 0.50, [228, 28, 28], 0.45);
          cutTrailerLight(rRightLX, rRightLY, 12, 0.50, [228, 28, 28], 0.45);
          // Side clearance marker lights along trailer flanks
          for (const smx of sideMarkerXs) {
            cutTrailerLight(smx, -halfW - 1.2, 7, 0.35, [255, 168, 24], 0.48);
            cutTrailerLight(smx, halfW + 1.2, 7, 0.35, [255, 168, 24], 0.48);
          }
        });

        // Turn signal cutouts & amber wash
        if (car.turnSignal && car.turnSignal !== 'none') {
          const signalState = getVehicleTurnSignalDynamicState(car);
          if (signalState.intensity > 0.05) {
            const isLeft = car.turnSignal === 'left' || car.turnSignal === 'hazard';
            const isRight = car.turnSignal === 'right' || car.turnSignal === 'hazard';
            if (isLeft) cutTrailerLight(rLeftLX, rLeftLY - 1.5, 16 * signalState.intensity, 0.65 * signalState.intensity, [255, 165, 22], 0.58);
            if (isRight) cutTrailerLight(rRightLX, rRightLY + 1.5, 16 * signalState.intensity, 0.65 * signalState.intensity, [255, 165, 22], 0.58);
          }
        }

        continue;
      }

      // Suspension Pitch Calculation (First-principles vehicle weight transfer)
      let pitchFactor = 1.0;
      if (car.speed !== undefined) {
        if (car.brakeLightsOn && Math.abs(car.speed) > 3) {
          const brakeStrength = Math.min(1.0, Math.abs(car.speed) / 50);
          pitchFactor = 1.0 - 0.16 * brakeStrength;
        } else if (car.engineState?.engineRunning && car.speed > 15) {
          pitchFactor = 1.0 + Math.min(0.12, (car.speed / 160) * 0.10);
        }
      }

      const isHighBeam = isEffectiveHighBeam(car) && !isFuseBlown(car, 'headHigh');
      const fogSpreadMult = 1.0 + 0.45 * weights.fog;
      const baseBeamReach = (isHighBeam 
        ? 500 * Math.max(0.24, 1.0 - 0.74 * weights.fog)
        : 340 * (1.0 - 0.42 * weights.fog)) * pitchFactor;
      const baseSpreadWidth = (isHighBeam ? 120 : 80) * fogSpreadMult;
      const dmg = car.damage || { leftHeadlightBroken: false, rightHeadlightBroken: false, frontCrumple: 0, rearCrumple: 0, leftDent: 0, rightDent: 0, frontLeftDent: 0, frontRightDent: 0, rearLeftDent: 0, rearRightDent: 0 };
      
      const fc = Math.min(14, dmg.frontCrumple || 0);
      const ld = Math.min(7, dmg.leftDent || 0);
      const rd = Math.min(7, dmg.rightDent || 0);
      const fld = Math.min(9, dmg.frontLeftDent || 0);
      const frd = Math.min(9, dmg.frontRightDent || 0);

      const optics = getVehicleOpticsMounts(car);
      const isSoloMoto = optics.headlightLeft.yFrac === 0 && optics.headlightRight.yFrac === 0;
      const isTractor = car.type.startsWith('tractor_');
      const { core: headCoreRgb, outer: headOuterRgb } = getVehicleHeadlightColors(car);

      const tAnchors = isTractor ? getTractorLightAnchors(car) : null;
      const leftLampLX = tAnchors
        ? tAnchors.headlightLeft.x - Math.max(fld, fc)
        : car.length * optics.headlightLeft.xFrac - Math.max(fld, fc);
      const leftLampLY = tAnchors
        ? tAnchors.headlightLeft.y + ld * 0.15
        : car.width * optics.headlightLeft.yFrac + ld * 0.15;
      const rightLampLX = tAnchors
        ? tAnchors.headlightRight.x - Math.max(frd, fc)
        : car.length * optics.headlightRight.xFrac - Math.max(frd, fc);
      const rightLampLY = tAnchors
        ? tAnchors.headlightRight.y - rd * 0.15
        : car.width * optics.headlightRight.yFrac - rd * 0.15;

      const hasHeadlightsOn = getVehicleHeadlightOn(car);
      const lamps = getVehicleLamps(car);
      const lampsGlow = Math.max(lamps.left, lamps.right) > 0.01;
      const posFuseOk = !isFuseBlown(car, 'position');
      const hasPositionLightsOn = !!(posFuseOk && (car.positionLightsOn || hasHeadlightsOn)) && getVehicleSupplyVoltage(car, lampClockMs) > 6;
      const isIgnitionOn = !!(car.engineState?.engineRunning || car.engineState?.ignition || car.positionLightsOn || hasHeadlightsOn);

      const aux = getAuxLampLevels(car, isVehicleReverseGearActive(car), hasPositionLightsOn);

      // Independent Dual-Beam Optical System with Physical 2D IES Angular Falloff (Hotspot + Corona + Wide Spill)
      // EK-12 has no chassis headlamps: its road/work lights sit on the revolving cab roof (see the
      // turret-mounted cones further below), so the chassis-aligned beam is skipped for it.
      if (lampsGlow && !isExcavatorVehicle(car)) {
        const leftActive = !isHeadlampSideOut(car, 'left', isHighBeam);
        const rightActive = !isSoloMoto && !isHeadlampSideOut(car, 'right', isHighBeam);

        if (leftActive || rightActive) {
          const bulbType = getVehicleHeadlightConfig(car.type).bulbType;
          const beamProfile: OpticalBeamProfile = isHighBeam
            ? 'high_beam'
            : bulbType === 'vintage_sealed_beam'
            ? 'low_beam_vintage'
            : (bulbType === 'hid_xenon' || bulbType === 'led_matrix')
            ? 'low_beam_projector'
            : 'low_beam';
          const isHighQuality = (performanceConfig.headlightQuality ?? 2) >= 2;
          const isArticulatedHead = car.type === 'roller_heavy_tandem' || car.type === 'roller_compact_sidewalk';
          const headAngle = isArticulatedHead ? (car.angle + (car.steerAngle || 0)) : car.angle;
          const cosH = Math.cos(headAngle);
          const sinH = Math.sin(headAngle);

          const renderHeadlampBeam = (lampLX: number, lampLY: number, isLeftHeadlamp: boolean) => {
            const output = isLeftHeadlamp ? lamps.left : lamps.right;
            if (output <= 0.01) return;
            const lx = car.x + cosH * lampLX - sinH * lampLY;
            const ly = car.y + sinH * lampLX + cosH * lampLY;

            // Extra outer envelope accommodates the wide, dim peripheral spill smoothly fading to exact 0
            const optReach = isHighBeam
              ? baseBeamReach * 1.14
              : baseBeamReach * 1.18;
            const optHalfW = isHighBeam
              ? Math.max(baseSpreadWidth * 1.55, optReach * 0.56) * fogSpreadMult
              : Math.max(baseSpreadWidth * 2.15, optReach * 0.72) * fogSpreadMult;

            const cutAlpha = isHighBeam ? (isHighQuality ? 1.0 : 0.94) : (isHighQuality ? 0.98 : 0.90);
            const colAlpha = isHighBeam ? (isHighQuality ? 0.84 : 0.72) : (isHighQuality ? 0.78 : 0.66);

            drawOpticalBeamCutout(lCtx, beamProfile, lx, ly, headAngle, optReach, optHalfW, cutAlpha * output);
            drawOpticalBeamColor(cCtx, beamProfile, lx, ly, headAngle, optReach, optHalfW, colAlpha * output, headCoreRgb, headOuterRgb);

            // Crisp physical bulb emission cut & tint on the glass
            this.drawRadialCutout(lCtx, lx, ly, 4.5, output, 'tight');
            this.drawRadialColorGlow(cCtx, lx, ly, 5.5, headCoreRgb, 0.55 * output, 'tight');
          };

          if (leftActive) renderHeadlampBeam(leftLampLX, leftLampLY, true);
          if (rightActive) renderHeadlampBeam(rightLampLX, rightLampLY, false);

          // Upper cab-roof halogen work floodlamps on MTZ UK panoramic cab
          if (tAnchors && car.type !== 'tractor_mtz80_old') {
            const drawCabRoofFlood = (pt: { x: number; y: number }) => {
              const fx = car.x + cosA * pt.x - sinA * pt.y;
              const fy = car.y + sinA * pt.x + cosA * pt.y;
              const reach = 84 * fogFactor;
              const spread = 46 * fogFactor * fogSpreadMult;
              drawOpticalBeamCutout(lCtx, 'low_beam_vintage', fx, fy, car.angle, reach, spread, 0.52);
              drawOpticalBeamColor(cCtx, 'low_beam_vintage', fx, fy, car.angle, reach, spread, 0.36, [255, 234, 178], [255, 204, 114]);
              this.drawRadialCutout(lCtx, fx, fy, 4.0, 0.85, 'tight');
            };
            drawCabRoofFlood(tAnchors.cabFrontFloodLeft);
            drawCabRoofFlood(tAnchors.cabFrontFloodRight);
          }

          // Smooth near-field directional bumper spill (optical wide fan ahead of grille, no round circle bubble)
          if (leftActive || rightActive) {
            const spillOriginX = car.x + cosA * (halfL - fc - 4);
            const spillOriginY = car.y + sinA * (halfL - fc - 4);
            const spillReach = Math.max(36, halfW * 1.9) * fogFactor;
            const spillHalfW = Math.max(28, halfW * 1.55) * fogFactor;
            drawOpticalBeamCutout(lCtx, 'fog_lamp', spillOriginX, spillOriginY, car.angle, spillReach, spillHalfW, 0.42);
            drawOpticalBeamColor(cCtx, 'fog_lamp', spillOriginX, spillOriginY, car.angle, spillReach, spillHalfW, 0.24, headCoreRgb, headOuterRgb);
          }
        }
      } else if ((hasPositionLightsOn || isDaytimeRunningLightOn(car)) && !isExcavatorVehicle(car)) {
        // Front side lights (габариты) are much dimmer than daytime running lights (ДХО)
        const isDrl = !hasPositionLightsOn;
        const cutPositionLight = (lxOffset: number, lyOffset: number) => {
          const px = car.x + cosA * lxOffset - sinA * lyOffset;
          const py = car.y + sinA * lxOffset + cosA * lyOffset;
          const rPos = (isDrl ? 9 : 6) * fogFactor;
          this.drawRadialCutout(lCtx, px, py, rPos, isDrl ? 0.85 : 0.5, 'soft');
          this.drawRadialColorGlow(cCtx, px, py, rPos, headCoreRgb, isDrl ? 0.48 : 0.26, 'soft', headOuterRgb);
        };
        if (!isBulbOut(car, 'posFL')) cutPositionLight(leftLampLX, leftLampLY);
        if (!isSoloMoto && !isBulbOut(car, 'posFR')) cutPositionLight(rightLampLX, rightLampLY);
      }

      // Front Fog Lights (ПТФ передние - selective yellow contrast)
      this.withLampLevel(aux.frontFog, [lCtx, cCtx], () => {
        if (!isExcavatorVehicle(car)) {
          const fogLeftLX = car.length * (optics.fogLightLeft?.xFrac ?? 0.48) - fc;
          const fogLeftLY = car.width * (optics.fogLightLeft?.yFrac ?? -0.31);
          const fogRightLX = car.length * (optics.fogLightRight?.xFrac ?? 0.48) - fc;
          const fogRightLY = car.width * (optics.fogLightRight?.yFrac ?? 0.31);
  
          const cutFogBeam = (lxOffset: number, lyOffset: number, broken: boolean) => {
            if (broken) return;
            const lx = car.x + cosA * lxOffset - sinA * lyOffset;
            const ly = car.y + sinA * lxOffset + cosA * lyOffset;
            const fogSpreadMult = 1.0 + 0.20 * weights.fog;
            const fogBeamLen = 165 * (1.0 - 0.25 * weights.fog);
            const fogHalfW = 148 * fogSpreadMult;
  
            drawOpticalBeamCutout(lCtx, 'fog_lamp', lx, ly, car.angle, fogBeamLen, fogHalfW, 0.84);
            drawOpticalBeamColor(cCtx, 'fog_lamp', lx, ly, car.angle, fogBeamLen, fogHalfW, 0.52, [255, 224, 118], [255, 196, 58]);
          };
  
          if (isSoloMoto) {
            cutFogBeam(fogLeftLX, 0, isBulbOut(car, 'frontFogL'));
          } else {
            cutFogBeam(fogLeftLX, fogLeftLY, isBulbOut(car, 'frontFogL'));
            cutFogBeam(fogRightLX, fogRightLY, isBulbOut(car, 'frontFogR'));
          }
        }
      });

      // Rear Vehicle Lighting Cutouts & True Spectral Radiance
      const rc = Math.min(12, dmg.rearCrumple || 0);
      const rld = Math.min(8, dmg.rearLeftDent || 0);
      const rrd = Math.min(8, dmg.rearRightDent || 0);

      const rearLeftLX = car.length * optics.taillightLeft.xFrac + rc * 0.85 + rld * 0.4;
      const rearLeftLY = car.width * optics.taillightLeft.yFrac + ld * 0.15;
      const rearRightLX = car.length * optics.taillightRight.xFrac + rc * 0.85 + rrd * 0.4;
      const rearRightLY = car.width * optics.taillightRight.yFrac - rd * 0.15;

      const cutSmoothRearLight = (
        rxOffset: number,
        ryOffset: number,
        radius: number,
        peakAlpha: number = 0.8,
        rgb: readonly [number, number, number] = [255, 40, 35],
        colorPeak: number = 0.56
      ) => {
        const rx = car.x + cosA * rxOffset - sinA * ryOffset;
        const ry = car.y + sinA * rxOffset + cosA * ryOffset;
        const targetRadius = radius * fogFactor;
        this.drawRadialCutout(lCtx, rx, ry, targetRadius, peakAlpha, 'std');
        const ca = peakAlpha * colorPeak;
        if (ca > 0.005) {
          this.drawRadialColorGlow(cCtx, rx, ry, targetRadius, rgb, ca, 'std');
        }
      };

      const cutRearBeamCone = (
        rxOffset: number,
        ryOffset: number,
        beamLen: number,
        beamSpread: number,
        peakAlpha: number = 0.8,
        rgb: readonly [number, number, number] = [255, 36, 32],
        colorPeak: number = 0.62
      ) => {
        const rx = car.x + cosA * rxOffset - sinA * ryOffset;
        const ry = car.y + sinA * rxOffset + cosA * ryOffset;
        const rearAngle = car.angle + Math.PI;
        const effLen = beamLen * 1.24 * fogFactor;
        const effHalfW = Math.max(beamSpread * 1.45, effLen * 0.88) * fogFactor;

        drawOpticalBeamCutout(lCtx, 'rear_beam', rx, ry, rearAngle, effLen, effHalfW, peakAlpha);

        const ca = peakAlpha * colorPeak;
        if (ca > 0.005) {
          drawOpticalBeamColor(cCtx, 'rear_beam', rx, ry, rearAngle, effLen, effHalfW, ca, rgb);
        }
      };

      const isReversing = isVehicleReverseGearActive(car);
      const isBraking = !!car.brakeLightsOn;

      if (isExcavatorVehicle(car)) {
        // EK-12 rotating upper platform lighting (position markers, front fog, counterweight rear cluster, turn signals)
        const exA = getExcavatorLightAnchors(car, this.currentParticleCamera.angle);

        const cutExRadial = (
          wx: number,
          wy: number,
          radius: number,
          peakAlpha: number,
          rgb: readonly [number, number, number],
          colorPeak: number
        ) => {
          const targetRadius = radius * fogFactor;
          this.drawRadialCutout(lCtx, wx, wy, targetRadius, peakAlpha, 'std');
          const ca = peakAlpha * colorPeak;
          if (ca > 0.005) {
            this.drawRadialColorGlow(cCtx, wx, wy, targetRadius, rgb, ca, 'std');
          }
        };

        const cutExCone = (
          wx: number,
          wy: number,
          dirAngle: number,
          beamLen: number,
          beamSpread: number,
          peakAlpha: number,
          rgb: readonly [number, number, number],
          colorPeak: number
        ) => {
          const effLen = beamLen * 1.24 * fogFactor;
          const effHalfW = Math.max(beamSpread * 1.45, effLen * 0.88) * fogFactor;
          const profile: OpticalBeamProfile = beamLen > 90 ? 'fog_lamp' : 'rear_beam';

          drawOpticalBeamCutout(lCtx, profile, wx, wy, dirAngle, effLen, effHalfW, peakAlpha);

          const ca = peakAlpha * colorPeak;
          if (ca > 0.005) {
            drawOpticalBeamColor(cCtx, profile, wx, wy, dirAngle, effLen, effHalfW, ca, rgb);
          }
        };

        // Front turret-corner position markers (only when headlights/work lights are off)
        if (hasPositionLightsOn && !hasHeadlightsOn && !car.exWorkLightOn) {
          if (!isBulbOut(car, 'posFL')) cutExRadial(exA.frontLeftTurn.x, exA.frontLeftTurn.y, 9, 0.72, headCoreRgb, 0.44);
          if (!isBulbOut(car, 'posFR')) cutExRadial(exA.frontRightTurn.x, exA.frontRightTurn.y, 9, 0.72, headCoreRgb, 0.44);
        }

        // Front turret-mounted fog lamps (directed along rotating upper platform)
        this.withLampLevel(aux.frontFog, [lCtx, cCtx], () => {
          const fogBeamLen = 135 * (1.0 - 0.25 * weights.fog);
          const fogSpread = 84 * (1.0 + 0.20 * weights.fog);
          if (!isBulbOut(car, 'frontFogL')) {
            cutExCone(exA.frontLeftTurn.x, exA.frontLeftTurn.y, exA.angle, fogBeamLen, fogSpread, 0.80, [255, 214, 96], 0.52);
          }
          if (!isBulbOut(car, 'frontFogR')) {
            cutExCone(exA.frontRightTurn.x, exA.frontRightTurn.y, exA.angle, fogBeamLen, fogSpread, 0.80, [255, 214, 96], 0.52);
          }
        });

        // Rear counterweight fog, reverse, brake & tail lights
        this.withLampLevel(aux.rearFog, [lCtx, cCtx], () => {
          if (!isBulbOut(car, 'rearFogL')) cutExRadial(exA.rearLeftLamp.x, exA.rearLeftLamp.y, 22, 0.85, [255, 28, 28], 0.65);
          if (!isBulbOut(car, 'rearFogR')) cutExRadial(exA.rearRightLamp.x, exA.rearRightLamp.y, 22, 0.85, [255, 28, 28], 0.65);
        });
        this.withLampLevel(aux.reverse, [lCtx, cCtx], () => {
          if (!isBulbOut(car, 'reverseL')) cutExCone(exA.rearLeftLamp.x, exA.rearLeftLamp.y, exA.rearAngle, 52, 36, 0.75, [236, 246, 255], 0.55);
          if (!isBulbOut(car, 'reverseR')) cutExCone(exA.rearRightLamp.x, exA.rearRightLamp.y, exA.rearAngle, 52, 36, 0.75, [236, 246, 255], 0.55);
        });
        this.withLampLevel(aux.brake, [lCtx, cCtx], () => {
          if (!isBulbOut(car, 'brakeL')) cutExCone(exA.rearLeftLamp.x, exA.rearLeftLamp.y, exA.rearAngle, 44, 32, 0.80, [255, 34, 30], 0.66);
          if (!isBulbOut(car, 'brakeR')) cutExCone(exA.rearRightLamp.x, exA.rearRightLamp.y, exA.rearAngle, 44, 32, 0.80, [255, 34, 30], 0.66);
        });
        this.withLampLevel(aux.tail * (1 - aux.brake) * (1 - aux.reverse), [lCtx, cCtx], () => {
          if (!isBulbOut(car, 'posRL')) cutExRadial(exA.rearLeftLamp.x, exA.rearLeftLamp.y, 10, 0.45, [228, 28, 28], 0.48);
          if (!isBulbOut(car, 'posRR')) cutExRadial(exA.rearRightLamp.x, exA.rearRightLamp.y, 10, 0.45, [228, 28, 28], 0.48);
        });

        // Turret-mounted front & counterweight turn signal amber glow
        if (car.turnSignal !== 'none' && !isFuseBlown(car, 'turnHazard')) {
          const signalState = getVehicleTurnSignalDynamicState(car);
          if (signalState.intensity > 0.05) {
            const isLeft = car.turnSignal === 'left' || car.turnSignal === 'hazard';
            const isRight = car.turnSignal === 'right' || car.turnSignal === 'hazard';
            if (isLeft) {
              if (!isBulbOut(car, 'turnFL')) cutExRadial(exA.frontLeftTurn.x, exA.frontLeftTurn.y, 16 * signalState.intensity, 0.65 * signalState.intensity, [255, 162, 22], 0.60);
              if (!isBulbOut(car, 'turnRL')) cutExRadial(exA.rearLeftLamp.x, exA.rearLeftLamp.y, 16 * signalState.intensity, 0.65 * signalState.intensity, [255, 162, 22], 0.60);
            }
            if (isRight) {
              if (!isBulbOut(car, 'turnFR')) cutExRadial(exA.frontRightTurn.x, exA.frontRightTurn.y, 16 * signalState.intensity, 0.65 * signalState.intensity, [255, 162, 22], 0.60);
              if (!isBulbOut(car, 'turnRR')) cutExRadial(exA.rearRightLamp.x, exA.rearRightLamp.y, 16 * signalState.intensity, 0.65 * signalState.intensity, [255, 162, 22], 0.60);
            }
          }
        }
      } else {
        // Rear Fog Lights (ECE R38 crimson warning lamp)
        this.withLampLevel(aux.rearFog, [lCtx, cCtx], () => {
          if (!isBulbOut(car, 'rearFogL')) cutSmoothRearLight(rearLeftLX, rearLeftLY, 22, 0.85, [255, 28, 28], 0.65);
          if (!isSoloMoto && !isBulbOut(car, 'rearFogR')) cutSmoothRearLight(rearRightLX, rearRightLY, 22, 0.85, [255, 28, 28], 0.65);
        });

        this.withLampLevel(aux.reverse, [lCtx, cCtx], () => {
          if (!isBulbOut(car, 'reverseL')) cutRearBeamCone(rearLeftLX, rearLeftLY, 52, 36, 0.75, [236, 246, 255], 0.55);
          if (!isBulbOut(car, 'reverseR')) cutRearBeamCone(rearRightLX, rearRightLY, 52, 36, 0.75, [236, 246, 255], 0.55);
          if (tAnchors) {
            cutRearBeamCone(tAnchors.cabRearFloodLeft.x, tAnchors.cabRearFloodLeft.y, 58, 42, 0.75, [255, 238, 175], 0.56);
            if (car.type !== 'tractor_mtz80_old') {
              cutRearBeamCone(tAnchors.cabRearFloodRight.x, tAnchors.cabRearFloodRight.y, 58, 42, 0.75, [255, 238, 175], 0.56);
            }
          }
        });
        this.withLampLevel(aux.brake, [lCtx, cCtx], () => {
          if (!isBulbOut(car, 'brakeL')) cutRearBeamCone(rearLeftLX, rearLeftLY, 44, 32, 0.80, [255, 34, 30], 0.66);
          if (!isSoloMoto && !isBulbOut(car, 'brakeR')) cutRearBeamCone(rearRightLX, rearRightLY, 44, 32, 0.80, [255, 34, 30], 0.66);
          if (optics.thirdBrakeLight?.enabled && !isBulbOut(car, 'brakeCenter')) {
            const tblLX = car.length * optics.thirdBrakeLight.xFrac + rc * 0.7;
            const tblLY = car.width * optics.thirdBrakeLight.yFrac;
            cutSmoothRearLight(tblLX, tblLY, 16, 0.65, [255, 34, 30], 0.58);
          }
        });
        this.withLampLevel(aux.tail * (1 - aux.brake) * (1 - aux.reverse), [lCtx, cCtx], () => {
          if (!isBulbOut(car, 'posRL')) cutSmoothRearLight(rearLeftLX, rearLeftLY, 10, 0.45, [228, 28, 28], 0.48);
          if (!isBulbOut(car, 'posRR')) cutSmoothRearLight(rearRightLX, rearRightLY, 10, 0.45, [228, 28, 28], 0.48);
        });

        // Turn signal cutouts & amber glow
        if (car.turnSignal !== 'none' && !isFuseBlown(car, 'turnHazard')) {
          const signalState = getVehicleTurnSignalDynamicState(car);
          if (signalState.intensity > 0.05) {
            const isLeft = car.turnSignal === 'left' || car.turnSignal === 'hazard';
            const isRight = car.turnSignal === 'right' || car.turnSignal === 'hazard';
            const frontTurnLX = tAnchors ? tAnchors.frontTurnLeft.x : leftLampLX;
            const frontTurnLY = tAnchors ? Math.abs(tAnchors.frontTurnLeft.y) : Math.abs(leftLampLY);
            if (isLeft) {
              if (!isBulbOut(car, 'turnFL')) cutSmoothRearLight(frontTurnLX, -frontTurnLY - (tAnchors ? 0.4 : 1.5), 16 * signalState.intensity, 0.65 * signalState.intensity, [255, 162, 22], 0.60);
              if (!isBulbOut(car, 'turnRL')) cutSmoothRearLight(rearLeftLX, rearLeftLY - 1.5, 16 * signalState.intensity, 0.65 * signalState.intensity, [255, 162, 22], 0.60);
            }
            if (isRight) {
              if (!isBulbOut(car, 'turnFR')) cutSmoothRearLight(frontTurnLX, frontTurnLY + (tAnchors ? 0.4 : 1.5), 16 * signalState.intensity, 0.65 * signalState.intensity, [255, 162, 22], 0.60);
              if (!isBulbOut(car, 'turnRR')) cutSmoothRearLight(rearRightLX, rearRightLY + 1.5, 16 * signalState.intensity, 0.65 * signalState.intensity, [255, 162, 22], 0.60);
            }
          }
        }
      }

      // Road Train Marker Lights Lightmap Cutout & Amber Roof Tint
      if (hasRoadTrainLights(car)) {
        const marker = updateAuxLamp(car, 'marker', Boolean(car.roadTrainLightsOn) && (isIgnitionOn || hasPositionLightsOn) && !isFuseBlown(car, 'aux') && !isBulbOut(car, 'markerRoof'), lampClockMs);
        const rtCabin = getVehicleCabinDimensions(car, halfL, halfW, ld, rd);
        const rtAnchors = getRoadTrainLightAnchors(car, rtCabin.cabinX, rtCabin.cabinL);
        const mRoofX = rtAnchors ? rtAnchors.x : (tAnchors ? tAnchors.roadTrainX : null);
        if (mRoofX !== null) {
          this.withLampLevel(marker, [lCtx, cCtx], () => {
            const mWorldX = car.x + cosA * mRoofX;
            const mWorldY = car.y + sinA * mRoofX;
            const trainCutRadius = 24 * fogFactor;
            this.drawRadialCutout(lCtx, mWorldX, mWorldY, trainCutRadius, 0.65, 'std');
            this.drawRadialColorGlow(cCtx, mWorldX, mWorldY, trainCutRadius, [255, 174, 42], 0.38, 'soft', [255, 152, 18]);
          });
        }
      }
    }

    // C. Street Lamp Cutouts & True Spectral Radiance (ДНаТ / LED / ДРЛ / Tungsten + Dual Arms)
    for (const prop of props) {
      if (prop.x < minX - 180 || prop.x > maxX + 180 || prop.y < minY - 180 || prop.y > maxY + 180) continue;

      const emission = getStreetLampEmission(prop);
      if (emission) {
        const lampRadius = emission.radius;
        const peakCut = emission.peakCut;
        const lampRgb = emission.rgb;
        const colorPeak = emission.colorPeak;

        for (let ei = 0; ei < emission.emitters.length; ei++) {
          const lx = emission.emitters[ei].x;
          const ly = emission.emitters[ei].y;
          this.drawRadialCutout(lCtx, lx, ly, lampRadius, peakCut, 'lamp');
          this.drawRadialColorGlow(cCtx, lx, ly, lampRadius, lampRgb, colorPeak, 'lamp');
        }
      }

      // C2. Surveillance Camera Motion-Activated Night LED Floodlight (holds 60s after object disappears)
      if (hasPoleCamera(prop) && prop.hasCameraFloodlight !== false && !prop.isBroken) {
        const floodInt = prop.cameraLightIntensity ?? 0;
        if (floodInt > 0.01) {
          const mount = getCameraMountLocalOffset(prop);
          const fx = prop.x + mount.x;
          const fy = prop.y + mount.y;
          const camType = prop.cameraType ?? (prop.type === 'cctv_pole' ? 'bullet_ir' : 'dome_ptz');
          const range = (prop.cameraRange ?? 205) * fogFactor;
          const beamHalfAngle =
            camType === 'dual_security'
              ? 0.92
              : camType === 'traffic_enforcement'
              ? 0.44
              : 0.58;

          const drawFloodBeam = (beamAngle: number, beamRange: number, halfSpread: number) => {
            const cutPeak = Math.min(0.98, 0.96 * floodInt);
            const colPeak = 0.68 * floodInt;
            const optReach = beamRange * 1.15;
            const optHalfW = Math.max(optReach * 0.68, optReach * Math.tan(Math.min(1.05, halfSpread)) * 1.18);

            // Soft prismatic architectural LED floodlight cone (zero razor pie-wedge boundaries)
            drawOpticalBeamCutout(lCtx, 'camera_flood', fx, fy, beamAngle, optReach, optHalfW, cutPeak);
            drawOpticalBeamColor(cCtx, 'camera_flood', fx, fy, beamAngle, optReach, optHalfW, colPeak, [232, 246, 255], [192, 224, 255]);
          };

          if (camType === 'dual_security') {
            drawFloodBeam(mount.aimAngle - 0.44, range * 0.96, 0.56);
            drawFloodBeam(mount.aimAngle + 0.44, range * 0.96, 0.56);
          } else {
            drawFloodBeam(mount.aimAngle, range, beamHalfAngle);
          }

          // Near-field downward apron spill slightly ahead of the floodlight front glass
          const apronX = fx + Math.cos(mount.aimAngle) * 14;
          const apronY = fy + Math.sin(mount.aimAngle) * 14;
          const spillR = 38 * fogFactor;
          this.drawRadialCutout(lCtx, apronX, apronY, spillR, 0.84 * floodInt, 'soft');
          this.drawRadialColorGlow(cCtx, apronX, apronY, spillR, [232, 246, 255], 0.48 * floodInt, 'soft', [205, 232, 255]);
        }
      }
    }

    // D. Traffic Light Cutouts & Colored Ground Spill
    for (const prop of props) {
      if (prop.type === 'traffic_light' && !prop.isBroken && prop.x >= minX - 40 && prop.x <= maxX + 40 && prop.y >= minY - 40 && prop.y <= maxY + 40) {
        const tfRgb = getTrafficLightRgb(prop);
        if (!tfRgb) continue;
        const tfRadius = 24 * fogFactor;
        this.drawRadialCutout(lCtx, prop.x, prop.y, tfRadius, 0.70, 'soft');
        this.drawRadialColorGlow(cCtx, prop.x, prop.y, tfRadius, tfRgb, 0.42, 'soft');
      }
    }

    // F. Gas Station Nighttime Light Cutouts (real canopy lighting)
    if (hasFlatbodyStatics(world) && maxX >= 4800 && minX <= 5520 && maxY >= 4800 && minY <= 5520) {
      GasStationRenderer.renderLightmapCutouts(lCtx, nightAlpha, fogFactor, cCtx);
    }

    const drawSmoothFlashlightCone = (
      ox: number,
      oy: number,
      aimAngle: number,
      fRange: number,
      fSpread: number,
      rgb: readonly [number, number, number],
      profile: OpticalBeamProfile = 'flashlight',
      outerRgb?: readonly [number, number, number]
    ) => {
      const optReach = fRange * 1.16;
      const spreadScale = Math.max(0.58, Math.sin(Math.min(1.15, fSpread)) * 1.48);
      const optHalfW = profile === 'phone_flash' ? optReach * 0.96 : optReach * spreadScale;
      const cutAlpha = profile === 'phone_flash' ? 0.92 : 0.97;
      const colAlpha = profile === 'phone_flash' ? 0.68 : 0.78;

      drawOpticalBeamCutout(lCtx, profile, ox, oy, aimAngle, optReach, optHalfW, cutAlpha);
      drawOpticalBeamColor(cCtx, profile, ox, oy, aimAngle, optReach, optHalfW, colAlpha, rgb, outerRgb ?? rgb);
    };

    // G. Player Handheld Reflector Flashlight vs Smartphone Bare-LED Flood Cutout (Pass 1)
    if (p && isPlayerFlashlightOn && p.x >= minX - 300 && p.x <= maxX + 300 && p.y >= minY - 300 && p.y <= maxY + 300) {
      const aimAngle = p.aimAngle !== undefined ? p.aimAngle : p.angle;
      const isHandheld = !!(
        p.flashlightOn ||
        (p.leftHandItem?.itemId === 'flashlight' && (p.leftHandItem as any).isOn) ||
        (p.rightHandItem?.itemId === 'flashlight' && (p.rightHandItem as any).isOn) ||
        p.inventory?.some(it => it && it.itemId === 'flashlight' && (it as any).isOn)
      );
      const fRange = (isHandheld ? 290 : 185) * fogFactor;
      const fSpread = isHandheld ? 0.48 : 0.85;
      const fRgb = getPlayerFlashlightRgb(p);
      const fOuterRgb: readonly [number, number, number] = isHandheld ? [255, 222, 162] : [192, 224, 255];

      // 1. Ambient soft circle around player's hands/body
      const bodyHaloRad = (isHandheld ? 24 : 30) * fogFactor;
      this.drawRadialCutout(lCtx, p.x, p.y, bodyHaloRad, 0.90, 'soft');
      this.drawRadialColorGlow(cCtx, p.x, p.y, bodyHaloRad, fRgb, 0.34, 'soft');

      // 2. Physically feathered forward optical beam (hotspot+corona+spill for flashlight, wide cosine flood for phone)
      drawSmoothFlashlightCone(p.x, p.y, aimAngle, fRange, fSpread, fRgb, isHandheld ? 'flashlight' : 'phone_flash', fOuterRgb);
    }

    // G2. Railway Signal Lights (ISI focused directional cones and optic glow cutouts)
    RailwaySignalingSystem.renderLightmap(lCtx, world, minX, minY, maxX, maxY, Math.max(nightAlpha, sunState.shadowOpacity * 0.6), cCtx);

    // H. Rolling Stock Dynamic Light Cutouts (Projector searchlights, buffer lights, and passenger windows)
    RollingStockRenderer.renderLightmapCutouts(lCtx, world, minX, minY, maxX, maxY, Math.max(effectiveAlpha, sunState.shadowOpacity * 0.8), fogFactor, cCtx);

    // I. Garage Cooperative Gate & Guardhouse Light Cutouts
    GarageCooperativeRenderer.renderLightmapCutouts(lCtx, world, nightAlpha, fogFactor, cCtx);

    // I2. New Year Central Park Tree & Street Festoon Radiance Pools
    NewYearSystem.renderLightmapCutouts(
      lCtx,
      cCtx,
      world,
      minX,
      minY,
      maxX,
      maxY,
      nightAlpha,
      fogFactor,
      (target, x, y, r, peak) => this.drawRadialCutout(target, x, y, r, peak, 'soft'),
      (target, x, y, r, rgb, peak) => this.drawRadialColorGlow(target, x, y, r, rgb, peak, 'soft')
    );

    // J. Remote Players' Handheld & Smartphone Flashlight Cutouts
    if (remotePlayers && remotePlayers.length > 0) {
      for (const rp of remotePlayers) {
        const rpPhoneOn = !rp.isInVehicle && !!(rp as any).phoneFlashlightOn;
        const rpHandOn = !rp.isInVehicle && !!(rp as any).flashlightOn;
        if ((rpPhoneOn || rpHandOn) && rp.x >= minX - 300 && rp.x <= maxX + 300 && rp.y >= minY - 300 && rp.y <= maxY + 300) {
          const aimAngle = (rp as any).aimAngle !== undefined ? (rp as any).aimAngle : rp.angle;
          const fRange = (rpHandOn ? 270 : 175) * fogFactor;
          const fSpread = rpHandOn ? 0.46 : 0.82;
          const rpRgb: readonly [number, number, number] = rpHandOn ? [255, 240, 200] : [226, 240, 255];
          const rpOuterRgb: readonly [number, number, number] = rpHandOn ? [255, 220, 158] : [192, 224, 255];
          drawSmoothFlashlightCone(rp.x, rp.y, aimAngle, fRange, fSpread, rpRgb, rpHandOn ? 'flashlight' : 'phone_flash', rpOuterRgb);
        }
      }
    }

    // K. Active Fires (Burning ground stains & burning vehicles) illuminate darkness and shadows with blackbody amber-orange flicker!
    const nowFireSec = visualPerfNow() * 0.001;
    if (world.stains) {
      const stainStart = Math.max(0, world.stains.length - performanceConfig.stainsLimit);
      for (let si = stainStart; si < world.stains.length; si++) {
        const st = world.stains[si];
        if (!st.onFire) continue;
        if (st.x < minX - 180 || st.x > maxX + 180 || st.y < minY - 180 || st.y > maxY + 180) continue;
        const stPhase = (st.x * 0.13 + st.y * 0.31) % 62.8;
        const stFlicker = 0.91 + 0.055 * Math.sin(nowFireSec * 13.7 + stPhase) + 0.035 * Math.cos(nowFireSec * 23.3 - stPhase * 1.7);
        const jx = Math.sin(nowFireSec * 16.5 + stPhase) * 1.6;
        const jy = Math.cos(nowFireSec * 19.1 - stPhase) * 1.6;
        const fInt = Math.max(0.25, st.fireIntensity || 0.65);
        const fireRad = Math.max(52, st.radius * 5.2) * (0.55 + 0.45 * fInt) * stFlicker * fogFactor;
        const fx = st.x + jx;
        const fy = st.y + jy;

        this.drawRadialCutout(lCtx, fx, fy, fireRad, 0.98, 'fire');
        this.drawRadialColorGlow(cCtx, fx, fy, fireRad, [255, 210, 108], 0.66, 'fire');
      }
    }
    for (const car of nearbyVehicles) {
      const cosA = Math.cos(car.angle);
      const sinA = Math.sin(car.angle);
      const halfL = car.length * 0.5;
      const halfW = car.width * 0.5;
      const dmg = car.damage;
      const hasFire = dmg && !dmg.isFullyBurnt && (dmg.engineFire || dmg.cabinFire || dmg.fuelTankFire);
      if (hasFire && dmg) {
        const cPhase = (car.x * 0.09 + car.y * 0.17) % 62.8;
        const cFlicker = 0.90 + 0.06 * Math.sin(nowFireSec * 14.9 + cPhase) + 0.04 * Math.cos(nowFireSec * 24.7 - cPhase * 1.4);
        const jx = Math.sin(nowFireSec * 17.8 + cPhase) * 2.2;
        const jy = Math.cos(nowFireSec * 21.2 - cPhase) * 2.2;

        let offsetL = 0;
        if (dmg.cabinFire) {
          offsetL = 0;
        } else if (dmg.engineFire && !dmg.fuelTankFire) {
          offsetL = halfL * 0.28;
        } else if (dmg.fuelTankFire && !dmg.engineFire) {
          offsetL = -halfL * 0.34;
        }
        const fx = car.x + cosA * offsetL + jx;
        const fy = car.y + sinA * offsetL + jy;
        const fireIntensity = Math.max(0.45, dmg.fireIntensity || 0.78);
        const fireRad = (95 + fireIntensity * 75 + (dmg.cabinFire ? 25 : 0)) * cFlicker * fogFactor;
        this.drawRadialCutout(lCtx, fx, fy, fireRad, 0.99, 'fire');
        this.drawRadialColorGlow(cCtx, fx, fy, fireRad, [255, 212, 112], 0.70, 'fire');
      }

      // Roof Lightbar / Beacon Dynamic Lighting (supports any roofLightbarId on any vehicle)
      const lbLd = Math.min(7, dmg?.leftDent || 0);
      const lbRd = Math.min(7, dmg?.rightDent || 0);
      const lightbar = GameRenderer.getSirenLightbarMount(car, lbLd, lbRd);
      if (lightbar && lightbar.isActive) {
        const barOffsetX = lightbar.x;
        const barLat = lightbar.halfBarW;
        const leftRgb = GameRenderer.parseRgbColor(lightbar.leftColor);
        const rightRgb = GameRenderer.parseRgbColor(lightbar.rightColor);
        const isExBar = isExcavatorVehicle(car);
        const exBarAnchors = isExBar ? getExcavatorLightAnchors(car, this.currentParticleCamera.angle) : null;
        const baseAngle = exBarAnchors ? exBarAnchors.angle : car.angle;
        const cosE = exBarAnchors ? Math.cos(exBarAnchors.angle) : cosA;
        const sinE = exBarAnchors ? Math.sin(exBarAnchors.angle) : sinA;
        const centerX = exBarAnchors ? exBarAnchors.lightbarCenter.x : car.x + cosA * barOffsetX;
        const centerY = exBarAnchors ? exBarAnchors.lightbarCenter.y : car.y + sinA * barOffsetX;

        if (lightbar.mode === 'steady_warm') {
          const taxiRad = 44 * fogFactor;
          this.drawRadialCutout(lCtx, centerX, centerY, taxiRad, 0.55, 'soft');
          this.drawRadialColorGlow(cCtx, centerX, centerY, taxiRad, leftRgb, 0.36, 'soft');
        } else if (lightbar.mode === 'single_pulse') {
          const strobe = car.sirenStrobe || (nowFireSec * 12);
          const pulse = 0.45 + 0.55 * Math.abs(Math.sin(strobe));
          const rad = (54 + pulse * 42) * fogFactor;
          this.drawRadialCutout(lCtx, centerX, centerY, rad, 0.82 * pulse, 'soft');
          this.drawRadialColorGlow(cCtx, centerX, centerY, rad, leftRgb, 0.55 * pulse, 'soft');
        } else {
          const strobe = (car.sirenStrobe || 0);
          const leftAngle = baseAngle + Math.sin(strobe) * 1.25;
          const rightAngle = baseAngle - Math.sin(strobe) * 1.25;
          const sirenReach = 122 * fogFactor;

          const drawSirenLobe = (originX: number, originY: number, lobeAngle: number, rgb: readonly [number, number, number]) => {
            const optReach = sirenReach * 1.28;
            const optHalfW = optReach * 0.88;
            drawOpticalBeamCutout(lCtx, 'siren_lobe', originX, originY, lobeAngle, optReach, optHalfW, 0.88);
            drawOpticalBeamColor(cCtx, 'siren_lobe', originX, originY, lobeAngle, optReach, optHalfW, 0.62, rgb);
          };

          const barLX = centerX - sinE * -barLat;
          const barLY = centerY + cosE * -barLat;
          const barRX = centerX - sinE * barLat;
          const barRY = centerY + cosE * barLat;
          drawSirenLobe(barLX, barLY, leftAngle, leftRgb);
          drawSirenLobe(barRX, barRY, rightAngle, rightRgb);

          // Ambient roof halo around lightbar
          const strobePhase = Math.sin(nowFireSec * 18 + car.x);
          const strobeRad = (48 + Math.abs(strobePhase) * 28) * fogFactor;
          this.drawRadialCutout(lCtx, centerX, centerY, strobeRad, 0.85, 'soft');
        }
      }

      // Excavator EK-12 Cab-Roof Headlights & Work Floodlights (strictly turret & boom mounted)
      if (isExcavatorVehicle(car) && (car.exWorkLightOn || getVehicleHeadlightOn(car))) {
        const exAnchors = getExcavatorLightAnchors(car, this.currentParticleCamera.angle);
        const exWorkOn = !!car.exWorkLightOn && !isFuseBlown(car, 'aux');
        const exHighBeam = getVehicleHeadlightOn(car) && isEffectiveHighBeam(car) && !isFuseBlown(car, 'headHigh');
        const exRange = (exHighBeam ? 285 : (exWorkOn ? 225 : 195)) * fogFactor;
        const exSpread = exWorkOn ? 0.52 : (exHighBeam ? 0.36 : 0.40);
        const exRgb: readonly [number, number, number] = exHighBeam ? [255, 246, 214] : [255, 238, 192];
        const exOuterRgb: readonly [number, number, number] = [255, 212, 138];
        const exProfile: OpticalBeamProfile = exHighBeam ? 'high_beam' : (exWorkOn ? 'camera_flood' : 'flashlight');

        if (!isHeadlampSideOut(car, 'left', exHighBeam) || exWorkOn) {
          drawSmoothFlashlightCone(exAnchors.frontLeftLamp.x, exAnchors.frontLeftLamp.y, exAnchors.angle, exRange, exSpread, exRgb, exProfile, exOuterRgb);
        }
        if (!isHeadlampSideOut(car, 'right', exHighBeam) || exWorkOn) {
          drawSmoothFlashlightCone(exAnchors.frontRightLamp.x, exAnchors.frontRightLamp.y, exAnchors.angle, exRange, exSpread, exRgb, exProfile, exOuterRgb);
        }

        // Near-field directional optical spill ahead of cab roof lamps (no round circle bubble)
        const cosArm = Math.cos(exAnchors.angle);
        const sinArm = Math.sin(exAnchors.angle);
        const spillX = exAnchors.cabLampCenter.x + cosArm * 2;
        const spillY = exAnchors.cabLampCenter.y + sinArm * 2;
        const spillReach = (exWorkOn ? 62 : 48) * fogFactor;
        const spillHalfW = (exWorkOn ? 52 : 40) * fogFactor;
        drawOpticalBeamCutout(lCtx, 'fog_lamp', spillX, spillY, exAnchors.angle, spillReach, spillHalfW, 0.42);
        drawOpticalBeamColor(cCtx, 'fog_lamp', spillX, spillY, exAnchors.angle, spillReach, spillHalfW, 0.24, exRgb, exOuterRgb);

        if (exWorkOn) {
          drawSmoothFlashlightCone(exAnchors.boomLamp.x, exAnchors.boomLamp.y, exAnchors.angle, 155 * fogFactor, 0.44, [255, 244, 212], 'flashlight', exOuterRgb);
        }
      }

    }

    // L. Pedestrians' Glowing Smartphone Screens (subtle cool OLED glow in shadows & night)
    for (const ped of visiblePedestrians) {
      if (ped.isInsideBuilding) continue;
      if (ped.state === 'idle_phone' || ped.handheldProp === 'phone') {
        const px = ped.x + Math.cos(ped.angle) * 4.4;
        const py = ped.y + Math.sin(ped.angle) * 4.4;
        const pRad = 10 * fogFactor;
        this.drawRadialCutout(lCtx, px, py, pRad, 0.65, 'soft');
        this.drawRadialColorGlow(cCtx, px, py, pRad, [165, 208, 255], 0.42, 'soft', [140, 190, 255]);
      }
    }

    // Mask accumulated colored illumination strictly by pre-cutout environment darkness & 3D shadows
    cCtx.save();
    cCtx.setTransform(1, 0, 0, 1, 0, 0);
    cCtx.globalCompositeOperation = 'destination-in';
    cCtx.drawImage(this.lightEnvCanvas, 0, 0);
    cCtx.restore();

    cCtx.restore();
    lCtx.restore();
    } // end enableDynamicLighting

    // --- Apply Half-Res Lightmap + Environment-Masked Colored Light to Main Canvas ---
    const lmWOut = this.lightmapCanvas.width;
    const lmHOut = this.lightmapCanvas.height;
    ctx.save();
    ctx.setTransform(this.backingScale, 0, 0, this.backingScale, 0, 0); // Screen space (CSS px) mapped to backing store
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.lightmapCanvas, 0, 0, lmWOut, lmHOut, 0, 0, this.width, this.height);

    if (this.lightColorUsedThisFrame) {
      // 1. Spectral tint pass via multiply: neutral #ffffff everywhere unlit, true Kelvin hue on bright snow/concrete/markings
      const tCtx = this.lightTintCtx;
      tCtx.save();
      tCtx.setTransform(1, 0, 0, 1, 0, 0);
      tCtx.globalCompositeOperation = 'source-over';
      tCtx.globalAlpha = 1.0;
      tCtx.fillStyle = '#ffffff';
      tCtx.fillRect(0, 0, lmWOut, lmHOut);
      tCtx.globalAlpha = 0.54;
      tCtx.drawImage(this.lightColorCanvas, 0, 0);
      tCtx.restore();

      ctx.globalCompositeOperation = 'multiply';
      ctx.globalAlpha = 1.0;
      ctx.drawImage(this.lightTintCanvas, 0, 0, lmWOut, lmHOut, 0, 0, this.width, this.height);

      // 2. Colored radiance pass via soft-light: brightens in proportion to the surface colour.
      // Do not use screen/lighter here: they add light to black asphalt too and read as fog on a clear night.
      ctx.globalCompositeOperation = 'soft-light';
      ctx.globalAlpha = 1.0;
      ctx.drawImage(this.lightColorCanvas, 0, 0, lmWOut, lmHOut, 0, 0, this.width, this.height);

      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1.0;
    }

    ctx.restore();
    }

    if (performanceConfig.enableAdditiveGlow === false) {
      return;
    }

    // --- PASS 2: Additive Glow / Optics (lighter) ---
    // Pure optical bulb/lens emitters, glare starbursts, and genuine fog/rain Mie scatter (ZERO unmasked ground triangles!)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // A. Street Lamp Atmospheric Fog Scatter (Downward-Shining Opaque Roofs) & Camera Optics
    for (const prop of props) {
      if (prop.x < minX - 100 || prop.x > maxX + 100 || prop.y < minY - 100 || prop.y > maxY + 100) continue;

      const emission = getStreetLampEmission(prop);
      if (emission) {
        const [r, g, b] = emission.rgb;
        const int = emission.intensity;
        const isTranslucentGlobe = prop.type === 'lamp' && prop.lampStyle === 'retro_globe';

        for (let ei = 0; ei < emission.emitters.length; ei++) {
          const lx = emission.emitters[ei].x;
          const ly = emission.emitters[ei].y;

          // Atmospheric Mie scatter illuminated below the luminaire ONLY in genuine fog
          if (isFog && weights.fog > 0.08) {
            const haloRad = (prop.type === 'lamp_highway' ? 42 : 30) * fogFactor;
            const haloA = Math.min(0.14, (0.035 + 0.105 * weights.fog) * weatherTransition) * int;
            this.drawRadialColorGlow(ctx, lx, ly, haloRad, emission.rgb, haloA, 'soft');
          }

          // Only frosted opal glass globes diffuse soft light upward; hooded streetlamps have opaque metal roofs!
          if (isTranslucentGlobe) {
            this.drawRadialColorGlow(ctx, lx, ly, 5.2, emission.rgb, 0.40 * int, 'soft');
          }
        }
      }

      // A2. Surveillance Camera IR / REC LED & Motion-Activated Night Floodlight Forward Scatter
      if (hasPoleCamera(prop) && !prop.isBroken) {
        const mount = getCameraMountLocalOffset(prop);
        const cx = prop.x + mount.x;
        const cy = prop.y + mount.y;
        const motion = Boolean(prop.cameraMotionDetected);
        const floodInt = prop.cameraLightIntensity ?? 0;

        // Subtle red IR / recording LED visible at dusk/night
        if (effectiveAlpha > 0.08 || motion) {
          const blinkPeriod = motion ? 260 : 1200;
          const ledOn = motion || Math.floor(nowMsForLamps / blinkPeriod) % 2 === 0;
          if (ledOn) {
            const ledRad = motion ? 3.4 : 2.3;
            this.drawRadialColorGlow(ctx, cx, cy, ledRad, motion ? [255, 70, 70] : [255, 45, 45], motion ? 0.85 : 0.65, 'soft', [220, 38, 38]);
          }
        }

        // Directional forward glass-edge shimmer & atmospheric cone scatter (never a giant dot on the metal heatsink)
        if (prop.hasCameraFloodlight !== false && floodInt > 0.01) {
          const fwdX = cx + Math.cos(mount.aimAngle) * 3.6;
          const fwdY = cy + Math.sin(mount.aimAngle) * 3.6;
          const glareRad = 4.2 * (0.75 + 0.25 * floodInt);
          this.drawRadialColorGlow(ctx, fwdX, fwdY, glareRad, [236, 248, 255], 0.52 * floodInt, 'soft', [190, 228, 255]);

          // Subtle atmospheric Mie cone scatter in fog / rain / humid night air (smooth feathered optical profile)
          if (isFog || isRaining || nightAlpha > 0.35) {
            const scatterA = Math.min(0.13, (0.030 + weights.fog * 0.085 + weights.rain * 0.038) * floodInt);
            const scatterLen = (prop.cameraRange ?? 205) * 0.62 * fogFactor;
            drawOpticalBeamColor(
              ctx,
              'camera_flood',
              cx + Math.cos(mount.aimAngle) * 2.2,
              cy + Math.sin(mount.aimAngle) * 2.2,
              mount.aimAngle,
              scatterLen,
              scatterLen * 0.78,
              scatterA,
              [224, 242, 255],
              [190, 225, 255]
            );
          }
        }
      }
    }

    // B. Vehicle Headlights, Trailers & Signal Optics (Additive Lens Emitters + Fog Scatter)
    for (const car of nearbyVehicles) {
      const cosA = Math.cos(car.angle);
      const sinA = Math.sin(car.angle);
      const halfL = car.length / 2;
      const halfW = car.width / 2;

      const isTrailer = car.type.startsWith('trailer_') || car.isTrailer || car.type === 'trailer_barrel' || car.type === 'trailer_flatbed_2axle';

      if (isTrailer) {
        const aux = getAuxLampLevels(car, !!car.isReversing, !!((car.positionLightsOn || car.headlightsOn) && car.type !== 'trailer_barrel'));
        const trailerLightsActive = car.headlightsOn || car.positionLightsOn || car.brakeLightsOn || car.isReversing || (car.turnSignal && car.turnSignal !== 'none') || Math.max(aux.brake, aux.reverse, aux.tail) > 0.01;
        if (!trailerLightsActive && nightAlpha <= 0.05) continue;

        const drawTrailerRearEmitter = (lxOffset: number, lyOffset: number, lensRadius: number, color: string) => {
          const lx = car.x + cosA * lxOffset - sinA * lyOffset;
          const ly = car.y + sinA * lxOffset + cosA * lyOffset;
          const m = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d\.]+))?\)/);
          const rgb: [number, number, number] = m ? [+m[1], +m[2], +m[3]] : [255, 255, 255];
          const baseA = m ? parseFloat(m[4] ?? '1') : 0.8;

          // Physical lens face bloom (zero save/restore/gradient allocation)
          this.drawRadialColorGlow(ctx, lx - cosA * 0.4, ly - sinA * 0.4, lensRadius, rgb, baseA * 0.85, 'soft');

          // Atmospheric scattering in genuine dense particulate fog ONLY
          if (isFog && weights.fog > 0.05) {
            const mistAlpha = Math.min(0.20, (0.03 + 0.07 * weights.fog) * weatherTransition);
            if (mistAlpha > 0.005) {
              const haloRadius = 10 + 14 * weights.fog;
              this.drawRadialColorGlow(ctx, lx - cosA * 0.4, ly - sinA * 0.4, haloRadius, rgb, mistAlpha * 0.9, 'soft');
            }
          }
        };

        const drawTrailerSideMarker = (lxOffset: number, sideY: number) => {
          const mx = car.x + cosA * lxOffset - sinA * sideY;
          const my = car.y + sinA * lxOffset + cosA * sideY;
          ctx.fillStyle = 'rgba(255, 170, 20, 0.65)';
          ctx.fillRect(mx - 0.7, my - 0.7, 1.4, 1.4);
        };

        let rLeftLX = -halfL * 0.94;
        let rLeftLY = -halfW + 3.0;
        let rRightLX = -halfL * 0.94;
        let rRightLY = halfW - 3.0;
        let sideMarkerXs: number[] = [];
        let hasRev = true;

        if (car.type === 'trailer_flatbed_2axle') {
          const boxRear = -halfL * 0.88;
          const boxW = halfW * 0.96 * 2;
          rLeftLX = boxRear - 0.6; rLeftLY = -boxW * 0.42;
          rRightLX = boxRear - 0.6; rRightLY = boxW * 0.42;
          sideMarkerXs = [halfL * 0.35, -halfL * 0.25];
          hasRev = false;
        } else if (car.type === 'trailer_vacuum') {
          const wheelAxleX = -halfL * 0.28;
          const fenderX = wheelAxleX - 17.5 / 2;
          const barrelTrackY = halfW * 0.82 + 2.3;
          rLeftLX = fenderX + 0.7; rLeftLY = -barrelTrackY;
          rRightLX = fenderX + 0.7; rRightLY = barrelTrackY;
          sideMarkerXs = [];
          hasRev = true;
        } else if (car.type === 'trailer_barrel') {
          rLeftLX = -halfL * 0.85; rLeftLY = -halfW * 0.75;
          rRightLX = -halfL * 0.85; rRightLY = halfW * 0.75;
          sideMarkerXs = [];
          hasRev = false;
        } else {
          sideMarkerXs = [-halfL * 0.72, -halfL * 0.35, 0, halfL * 0.35];
          hasRev = true;
        }

        const hasTrailerRunningLights = (car.positionLightsOn || car.headlightsOn) && (car.type !== 'trailer_barrel');

        this.withLampLevel(aux.reverse, [ctx], () => {
          if (hasRev) {
            drawTrailerRearEmitter(rLeftLX, rLeftLY, 3.2, 'rgba(240, 248, 255, 0.70)');
            drawTrailerRearEmitter(rRightLX, rRightLY, 3.2, 'rgba(240, 248, 255, 0.70)');
          }
        });
        this.withLampLevel(aux.brake, [ctx], () => {
          drawTrailerRearEmitter(rLeftLX, rLeftLY, 3.8, 'rgba(255, 36, 32, 0.80)');
          drawTrailerRearEmitter(rRightLX, rRightLY, 3.8, 'rgba(255, 36, 32, 0.80)');
        });
        this.withLampLevel(aux.tail * (1 - aux.brake) * (1 - aux.reverse), [ctx], () => {
          drawTrailerRearEmitter(rLeftLX, rLeftLY, 2.6, 'rgba(225, 25, 25, 0.50)');
          drawTrailerRearEmitter(rRightLX, rRightLY, 2.6, 'rgba(225, 25, 25, 0.50)');
          for (const smx of sideMarkerXs) {
            drawTrailerSideMarker(smx, -halfW - 0.2);
            drawTrailerSideMarker(smx, halfW + 0.2);
          }
        });

        if (car.turnSignal && car.turnSignal !== 'none') {
          const signalState = getVehicleTurnSignalDynamicState(car);
          if (signalState.intensity > 0.05) {
            const isLeft = car.turnSignal === 'left' || car.turnSignal === 'hazard';
            const isRight = car.turnSignal === 'right' || car.turnSignal === 'hazard';
            const amberColor = `rgba(255, 165, 20, ${(0.75 * signalState.intensity).toFixed(3)})`;
            if (isLeft) drawTrailerRearEmitter(rLeftLX, rLeftLY - 1.5, 3.2, amberColor);
            if (isRight) drawTrailerRearEmitter(rRightLX, rRightLY + 1.5, 3.2, amberColor);
          }
        }

        continue;
      }

      const isHighBeam = isEffectiveHighBeam(car) && !isFuseBlown(car, 'headHigh');
      const fogSpreadMult = 1.0 + 0.45 * weights.fog;
      const beamLen = isHighBeam 
        ? 360 * Math.max(0.28, 1.0 - 0.70 * weights.fog)
        : 230 * (1.0 - 0.42 * weights.fog);
      const beamSpread = (isHighBeam ? 85 : 56) * fogSpreadMult;
      const dmg = car.damage || { leftHeadlightBroken: false, rightHeadlightBroken: false, frontCrumple: 0, rearCrumple: 0, leftDent: 0, rightDent: 0, frontLeftDent: 0, frontRightDent: 0, rearLeftDent: 0, rearRightDent: 0 };
      
      const fc = Math.min(14, dmg.frontCrumple || 0);
      const ld = Math.min(7, dmg.leftDent || 0);
      const rd = Math.min(7, dmg.rightDent || 0);
      const fld = Math.min(9, dmg.frontLeftDent || 0);
      const frd = Math.min(9, dmg.frontRightDent || 0);

      const optics = getVehicleOpticsMounts(car);
      const isSoloMoto = optics.headlightLeft.yFrac === 0 && optics.headlightRight.yFrac === 0;
      const isTractor = car.type.startsWith('tractor_');
      const { core: headCoreRgb, outer: headOuterRgb } = getVehicleHeadlightColors(car);

      const isArticulated = car.type === 'roller_heavy_tandem' || car.type === 'roller_compact_sidewalk';
      const frontAngle = isArticulated ? (car.angle + (car.steerAngle || 0)) : car.angle;
      const cosFA = Math.cos(frontAngle);
      const sinFA = Math.sin(frontAngle);

      const leftLampLX = car.length * optics.headlightLeft.xFrac - Math.max(fld, fc);
      const leftLampLY = car.width * optics.headlightLeft.yFrac + ld * 0.15;
      const rightLampLX = car.length * optics.headlightRight.xFrac - Math.max(frd, fc);
      const rightLampLY = car.width * optics.headlightRight.yFrac - rd * 0.15;

      const hasHeadlightsOn = getVehicleHeadlightOn(car);
      const lamps = getVehicleLamps(car);
      const lampsGlow = Math.max(lamps.left, lamps.right) > 0.01;
      const posFuseOk = !isFuseBlown(car, 'position');
      const hasPositionLightsOn = !!(posFuseOk && (car.positionLightsOn || hasHeadlightsOn)) && getVehicleSupplyVoltage(car, lampClockMs) > 6;
      const isIgnitionOn = !!(car.engineState?.engineRunning || car.engineState?.ignition || car.positionLightsOn || hasHeadlightsOn);

      const drawRearLightAdditive = (
        rxOffset: number,
        ryOffset: number,
        lensRadius: number,
        color: string,
        isFogWarningLamp: boolean = false
      ) => {
        const rx = car.x + cosA * rxOffset - sinA * ryOffset;
        const ry = car.y + sinA * rxOffset + cosA * ryOffset;
        const m = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d\.]+))?\)/);
        const rgb: [number, number, number] = m ? [+m[1], +m[2], +m[3]] : [255, 255, 255];
        const baseA = m ? parseFloat(m[4] ?? '1') : 0.8;

        // Crisp physical tail/brake/reverse lens emitter bloom
        this.drawRadialColorGlow(ctx, rx - cosA * 0.4, ry - sinA * 0.4, lensRadius, rgb, baseA * 0.85, 'soft');

        // Near-field grazing Fresnel road surface reflex (visible even on sunlit pavement right behind bumper)
        if (lensRadius >= 3.0) {
          const fresnelReach = (isFogWarningLamp ? 18 : lensRadius * 3.8) * fogFactor;
          const fresnelSpread = lensRadius * 1.95 * fogFactor;
          const fresnelPeak = Math.min(0.22, baseA * (0.11 + 0.08 * nightAlpha + (isRaining ? 0.06 : 0)));
          const spr = this.getRadialColorSprite('soft', rgb);
          ctx.save();
          ctx.translate(rx - cosA * (fresnelReach * 0.42), ry - sinA * (fresnelReach * 0.42));
          ctx.rotate(car.angle + Math.PI);
          const prevA = ctx.globalAlpha;
          ctx.globalAlpha = prevA * fresnelPeak;
          ctx.drawImage(spr, -fresnelReach * 0.52, -fresnelSpread, fresnelReach * 1.04, fresnelSpread * 2);
          ctx.globalAlpha = prevA;
          ctx.restore();
        }

        // Atmospheric Mie scattering in air ONLY during genuine dense particulate fog
        if (isFog && weights.fog > 0.05) {
          const fogMistAlpha = Math.min(0.25, (0.04 + 0.12 * weights.fog) * weatherTransition);
          if (fogMistAlpha > 0.005) {
            const haloRadius = isFogWarningLamp ? (14 + 18 * weights.fog) : (8 + 12 * weights.fog);
            this.drawRadialColorGlow(ctx, rx - cosA * 0.4, ry - sinA * 0.4, haloRadius, rgb, fogMistAlpha * 0.9, 'soft');
          }
        }
      };

      const drawTurnSignalAdditive = (xOffset: number, yOffset: number, isFront: boolean, sideSign: number, intensity: number) => {
        const wx = car.x + cosA * xOffset - sinA * yOffset;
        const wy = car.y + sinA * xOffset + cosA * yOffset;
        const baseAngle = isFront ? car.angle : (car.angle + Math.PI);
        const emitAngle = baseAngle + sideSign * 0.28;
        const ex = wx + Math.cos(emitAngle) * 0.4;
        const ey = wy + Math.sin(emitAngle) * 0.4;

        // Tight micro-bloom at the amber glass face
        this.drawRadialColorGlow(ctx, ex, ey, 3.2, [255, 185, 40], 0.72 * intensity, 'soft', [255, 150, 0]);

        if (isFog && weights.fog > 0.08 && intensity > 0.15) {
          const haloRad = 8 + 10 * weights.fog;
          const fogA = Math.min(0.14, 0.10 * weights.fog * intensity * weatherTransition);
          this.drawRadialColorGlow(ctx, ex, ey, haloRad, [255, 170, 20], fogA, 'tight', [255, 150, 0]);
        }
      };

      const drawHeadlightAdd = (lxOffset: number, lyOffset: number, broken: boolean, isLeftHeadlamp: boolean) => {
        const output = isLeftHeadlamp ? lamps.left : lamps.right;
        if (broken || output <= 0.01) return;
        const baseAlpha = ctx.globalAlpha;
        ctx.globalAlpha = baseAlpha * output;
        const lx = car.x + cosFA * lxOffset - sinFA * lyOffset;
        const ly = car.y + sinFA * lxOffset + cosFA * lyOffset;

        // Forward-Facing Optical Lens Bloom matching bulb Kelvin color
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(frontAngle);

        const forwardReach = isHighBeam ? 3.8 : 2.8;
        const lensBloom = ctx.createRadialGradient(0.4, 0, 0.2, 0.4, 0, forwardReach);
        lensBloom.addColorStop(0.0, `rgba(${headCoreRgb[0]}, ${headCoreRgb[1]}, ${headCoreRgb[2]}, ${isHighBeam ? 0.88 : 0.78})`);
        lensBloom.addColorStop(0.4, `rgba(${headOuterRgb[0]}, ${headOuterRgb[1]}, ${headOuterRgb[2]}, ${isHighBeam ? 0.36 : 0.26})`);
        lensBloom.addColorStop(1.0, `rgba(${headOuterRgb[0]}, ${headOuterRgb[1]}, ${headOuterRgb[2]}, 0)`);
        ctx.fillStyle = lensBloom;
        ctx.beginPath();
        ctx.arc(0.4, 0, forwardReach, -Math.PI * 0.5, Math.PI * 0.5);
        ctx.fill();

        ctx.restore();

        // Physical Grazing-Angle Fresnel Road Reflection: rendered with a unit-circle scaled ellipse
        // so the gradient decays cleanly to 0 at every boundary (zero sharp oval/capsule rim).
        {
          const nearFresnelLen = (isHighBeam ? 48 : 34) * fogFactor;
          const nearFresnelW = (isHighBeam ? 10.5 : 8.2) * fogFactor;
          const nearFresnelA = (isHighBeam ? 0.095 : 0.068) * (0.65 + 0.35 * nightAlpha);
          this.drawEllipticalRadialGlow(
            ctx,
            lx + cosFA * (nearFresnelLen * 0.44),
            ly + sinFA * (nearFresnelLen * 0.44),
            frontAngle,
            nearFresnelLen * 0.52,
            nearFresnelW,
            headCoreRgb,
            headOuterRgb,
            nearFresnelA,
            nearFresnelA * 0.30,
            0.36
          );
        }

        // Wet Road Extended Specular Reflection (Glistening water-film sheen on rain / wet asphalt)
        const wetDarkScale = Math.max(nightAlpha, sunState.shadowOpacity * 0.45, weights.rain * 0.35);
        if (isRaining && wetDarkScale > 0.08) {
          const wetLen = (isHighBeam ? 210 : 140) * fogFactor;
          const wetA = Math.min(0.13, 0.11 * wetDarkScale);
          this.drawEllipticalRadialGlow(
            ctx,
            lx + cosFA * (wetLen * 0.45),
            ly + sinFA * (wetLen * 0.45),
            frontAngle,
            wetLen * 0.48,
            13 * fogFactor,
            headCoreRgb,
            headOuterRgb,
            wetA,
            wetA * 0.34,
            0.44
          );
        }

        // Atmospheric Volumetric Mist & Mie Scattering (Strictly gated to real atmospheric fog)
        if (isFog && weights.fog > 0.04) {
          if (isHighBeam) {
            const mistAlpha = Math.min(0.32, (0.12 + 0.18 * weights.fog) * weatherTransition);
            this.drawEllipticalRadialGlow(
              ctx,
              lx + cosFA * (beamLen * 0.45),
              ly + sinFA * (beamLen * 0.45),
              frontAngle,
              beamLen * 0.55,
              beamSpread * 0.65,
              headCoreRgb,
              headOuterRgb,
              mistAlpha,
              mistAlpha * 0.42,
              0.40
            );

            if (weights.fog > 0.08) {
              const wallDist = 115 * (1.0 - 0.25 * weights.fog);
              const wallSpread = beamSpread * 1.15;
              const wallPeakAlpha = (0.28 + 0.28 * weights.fog) * weatherTransition;
              this.drawEllipticalRadialGlow(
                ctx,
                lx + cosFA * (wallDist * 0.5),
                ly + sinFA * (wallDist * 0.5),
                frontAngle,
                wallDist * 0.55,
                wallSpread * 0.65,
                [255, 255, 255],
                [224, 242, 254],
                wallPeakAlpha,
                wallPeakAlpha * 0.50,
                0.38
              );
            }
          } else {
            const mistAlpha = (0.036 + 0.032 * weights.fog) * weatherTransition;
            if (mistAlpha > 0.005) {
              this.drawEllipticalRadialGlow(
                ctx,
                lx + cosFA * (beamLen * 0.4),
                ly + sinFA * (beamLen * 0.4),
                frontAngle,
                beamLen * 0.45,
                beamSpread * 0.55,
                headCoreRgb,
                headOuterRgb,
                mistAlpha,
                mistAlpha * 0.36,
                0.40
              );
            }
          }
        }
        ctx.globalAlpha = baseAlpha;
      };

      if (lampsGlow && !isExcavatorVehicle(car)) {
        const leftOut = isHeadlampSideOut(car, 'left', isHighBeam);
        const rightOut = isHeadlampSideOut(car, 'right', isHighBeam);
        const leftActive = !leftOut;
        const rightActive = !isSoloMoto && !rightOut;

        if (isSoloMoto || car.type === 'roller_compact_sidewalk') {
          drawHeadlightAdd(leftLampLX, leftLampLY, leftOut, true);
        } else {
          drawHeadlightAdd(leftLampLX, leftLampLY, leftOut, true);
          drawHeadlightAdd(rightLampLX, rightLampLY, rightOut, false);
        }

        // Diegetic Glare / Blinding Effect on Player
        if (performanceConfig.enableHeadlightGlare !== false && player && (leftActive || rightActive)) {
          const toPlayerX = player.x - car.x;
          const toPlayerY = player.y - car.y;
          const distToPlayer = Math.hypot(toPlayerX, toPlayerY);
          const maxGlareDist = (isHighBeam ? 460 : 250) * fogFactor;

          if (distToPlayer > 18 && distToPlayer < maxGlareDist) {
            const angToPlayer = Math.atan2(toPlayerY, toPlayerX);
            let beamAngDiff = Math.abs(angToPlayer - car.angle);
            while (beamAngDiff > Math.PI) beamAngDiff -= Math.PI * 2;
            while (beamAngDiff < -Math.PI) beamAngDiff += Math.PI * 2;
            beamAngDiff = Math.abs(beamAngDiff);

            const maxGlareBeamAngle = isHighBeam ? 0.32 : 0.20;
            if (beamAngDiff < maxGlareBeamAngle) {
              let playerFaceAngle = player.angle;
              if (player.isInVehicle) {
                const pVeh = world.vehicles.find(v => v.id === player.currentVehicleId);
                if (pVeh) playerFaceAngle = pVeh.angle;
              } else if (player.aimAngle !== undefined) {
                playerFaceAngle = player.aimAngle;
              }

              const angPlayerToCar = Math.atan2(-toPlayerY, -toPlayerX);
              let lookDiff = Math.abs(angPlayerToCar - playerFaceAngle);
              while (lookDiff > Math.PI) lookDiff -= Math.PI * 2;
              while (lookDiff < -Math.PI) lookDiff += Math.PI * 2;
              lookDiff = Math.abs(lookDiff);

              if (lookDiff < Math.PI * 0.52) {
                const proximity = 1.0 - (distToPlayer / maxGlareDist);
                const lookFactor = Math.cos(lookDiff);
                const glareIntensity = Math.min(1.0, proximity * lookFactor * (isHighBeam ? 1.0 : 0.40)) * Math.max(lamps.left, lamps.right);

                if (glareIntensity > 0.04) {
                  const glareRadius = (isHighBeam ? 32 : 18) * (0.8 + glareIntensity * 0.8);
                  const lampOffsets: { lx: number; ly: number }[] = [];
                  if (leftActive) lampOffsets.push({ lx: leftLampLX, ly: leftLampLY });
                  if (rightActive) lampOffsets.push({ lx: rightLampLX, ly: rightLampLY });

                  for (const pt of lampOffsets) {
                    const wx = car.x + cosFA * pt.lx - sinFA * pt.ly;
                    const wy = car.y + sinFA * pt.lx + cosFA * pt.ly;

                    const gGrad = ctx.createRadialGradient(wx, wy, 0, wx, wy, glareRadius);
                    gGrad.addColorStop(0.0, `rgba(255, 255, 255, ${0.92 * glareIntensity})`);
                    gGrad.addColorStop(0.2, `rgba(${headCoreRgb[0]}, ${headCoreRgb[1]}, ${headCoreRgb[2]}, ${0.55 * glareIntensity})`);
                    gGrad.addColorStop(0.6, `rgba(${headOuterRgb[0]}, ${headOuterRgb[1]}, ${headOuterRgb[2]}, ${0.15 * glareIntensity})`);
                    gGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
                    ctx.fillStyle = gGrad;
                    ctx.beginPath();
                    ctx.arc(wx, wy, glareRadius, 0, Math.PI * 2);
                    ctx.fill();

                    const streakW = glareRadius * 2.8;
                    const streakH = 1.6;
                    ctx.fillStyle = `rgba(${headCoreRgb[0]}, ${headCoreRgb[1]}, ${headCoreRgb[2]}, ${0.35 * glareIntensity})`;
                    ctx.fillRect(wx - streakW * 0.5, wy - streakH * 0.5, streakW, streakH);
                  }
                }
              }
            }
          }
        }
      } else if (isExcavatorVehicle(car) && (hasHeadlightsOn || car.exWorkLightOn)) {
        // EK-12 turret-mounted halogen lens blooms, near-field Fresnel reflection, wet sheen & fog scatter
        const exA = getExcavatorLightAnchors(car, this.currentParticleCamera.angle);
        const cosArm = Math.cos(exA.angle);
        const sinArm = Math.sin(exA.angle);
        const exHigh = hasHeadlightsOn && isHighBeam;
        const exWork = !!car.exWorkLightOn;

        const drawExLampAdd = (roofPt: { x: number; y: number }, groundPt: { x: number; y: number }, broken: boolean) => {
          if (broken) return;
          // Crisp forward-facing halogen lens bloom on the 2.5D cab roof
          ctx.save();
          ctx.translate(roofPt.x, roofPt.y);
          ctx.rotate(exA.angle);
          const forwardReach = (exHigh || exWork) ? 3.8 : 2.9;
          const lensBloom = ctx.createRadialGradient(0.4, 0, 0.2, 0.4, 0, forwardReach);
          lensBloom.addColorStop(0.0, `rgba(${headCoreRgb[0]}, ${headCoreRgb[1]}, ${headCoreRgb[2]}, ${(exHigh || exWork) ? 0.88 : 0.78})`);
          lensBloom.addColorStop(0.4, `rgba(${headOuterRgb[0]}, ${headOuterRgb[1]}, ${headOuterRgb[2]}, ${(exHigh || exWork) ? 0.36 : 0.26})`);
          lensBloom.addColorStop(1.0, `rgba(${headOuterRgb[0]}, ${headOuterRgb[1]}, ${headOuterRgb[2]}, 0)`);
          ctx.fillStyle = lensBloom;
          ctx.beginPath();
          ctx.arc(0.4, 0, forwardReach, -Math.PI * 0.5, Math.PI * 0.5);
          ctx.fill();
          ctx.restore();

          // Near-field grazing Fresnel road reflection aligned to turret angle (seamless unit-scaled ellipse)
          const nearLen = ((exHigh || exWork) ? 46 : 32) * fogFactor;
          const nearW = ((exHigh || exWork) ? 10.0 : 7.8) * fogFactor;
          const nearA = ((exHigh || exWork) ? 0.095 : 0.068) * (0.65 + 0.35 * nightAlpha);
          this.drawEllipticalRadialGlow(
            ctx,
            groundPt.x + cosArm * (nearLen * 0.44),
            groundPt.y + sinArm * (nearLen * 0.44),
            exA.angle,
            nearLen * 0.52,
            nearW,
            headCoreRgb,
            headOuterRgb,
            nearA,
            nearA * 0.30,
            0.36
          );

          // Wet road specular reflection streak along turret heading
          const wetDarkScale = Math.max(nightAlpha, sunState.shadowOpacity * 0.45, weights.rain * 0.35);
          if (isRaining && wetDarkScale > 0.08) {
            const wetLen = ((exHigh || exWork) ? 165 : 120) * fogFactor;
            const wetA = Math.min(0.12, 0.10 * wetDarkScale);
            this.drawEllipticalRadialGlow(
              ctx,
              groundPt.x + cosArm * (wetLen * 0.45),
              groundPt.y + sinArm * (wetLen * 0.45),
              exA.angle,
              wetLen * 0.48,
              12 * fogFactor,
              headCoreRgb,
              headOuterRgb,
              wetA,
              wetA * 0.34,
              0.44
            );
          }

          // Fog Mie scatter cone along turret heading
          if (isFog && weights.fog > 0.04) {
            const exBeamLen = (exHigh ? 240 : 185) * (1.0 - 0.35 * weights.fog);
            const exBeamSpread = 72 * (1.0 + 0.25 * weights.fog);
            const mistAlpha = Math.min(0.26, (exHigh ? (0.11 + 0.15 * weights.fog) : (0.040 + 0.036 * weights.fog)) * weatherTransition);
            this.drawEllipticalRadialGlow(
              ctx,
              groundPt.x + cosArm * (exBeamLen * 0.42),
              groundPt.y + sinArm * (exBeamLen * 0.42),
              exA.angle,
              exBeamLen * 0.48,
              exBeamSpread * 0.55,
              headCoreRgb,
              headOuterRgb,
              mistAlpha,
              mistAlpha * 0.38,
              0.42
            );
          }
        };

        drawExLampAdd(exA.frontLeftLampRoof, exA.frontLeftLamp, isHeadlampSideOut(car, 'left', exHigh));
        drawExLampAdd(exA.frontRightLampRoof, exA.frontRightLamp, isHeadlampSideOut(car, 'right', exHigh));

        if (exWork) {
          const boomPip = ctx.createRadialGradient(exA.boomLamp.x, exA.boomLamp.y, 0.2, exA.boomLamp.x, exA.boomLamp.y, 3.2);
          boomPip.addColorStop(0.0, 'rgba(255, 248, 210, 0.85)');
          boomPip.addColorStop(0.5, 'rgba(254, 240, 138, 0.32)');
          boomPip.addColorStop(1.0, 'rgba(254, 240, 138, 0)');
          ctx.fillStyle = boomPip;
          ctx.beginPath();
          ctx.arc(exA.boomLamp.x, exA.boomLamp.y, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
      }


      const isReversing = isVehicleReverseGearActive(car);
      const isBraking = !!car.brakeLightsOn;
      const aux = getAuxLampLevels(car, isReversing, hasPositionLightsOn);

      if (isExcavatorVehicle(car)) {
        // EK-12 additive lens emitters strictly on rotating upper platform & counterweight
        const exA = getExcavatorLightAnchors(car, this.currentParticleCamera.angle);
        const cosArm = Math.cos(exA.angle);
        const sinArm = Math.sin(exA.angle);

        const drawExRearAdd = (
          pt: { x: number; y: number },
          lensRadius: number,
          r: number,
          g: number,
          b: number,
          baseA: number,
          isFogWarningLamp: boolean = false
        ) => {
          ctx.save();
          ctx.translate(pt.x, pt.y);
          ctx.rotate(exA.rearAngle);
          const lensGrad = ctx.createRadialGradient(0.4, 0, 0.2, 0.4, 0, lensRadius);
          lensGrad.addColorStop(0.0, `rgba(${r}, ${g}, ${b}, ${(baseA * 0.85).toFixed(3)})`);
          lensGrad.addColorStop(0.5, `rgba(${r}, ${g}, ${b}, ${(baseA * 0.28).toFixed(3)})`);
          lensGrad.addColorStop(1.0, `rgba(${r}, ${g}, ${b}, 0)`);
          ctx.fillStyle = lensGrad;
          ctx.beginPath();
          ctx.arc(0.4, 0, lensRadius, 0, Math.PI * 2);
          ctx.fill();

          if (lensRadius >= 3.0) {
            const fresnelReach = (isFogWarningLamp ? 18 : lensRadius * 3.8) * fogFactor;
            const fresnelSpread = lensRadius * 1.95 * fogFactor;
            const fresnelPeak = Math.min(0.22, baseA * (0.11 + 0.08 * nightAlpha + (isRaining ? 0.06 : 0)));
            const fGrad = ctx.createRadialGradient(1.2, 0, 0.3, fresnelReach * 0.42, 0, fresnelReach);
            fGrad.addColorStop(0.0, `rgba(${r}, ${g}, ${b}, ${fresnelPeak.toFixed(3)})`);
            fGrad.addColorStop(0.45, `rgba(${r}, ${g}, ${b}, ${(fresnelPeak * 0.36).toFixed(3)})`);
            fGrad.addColorStop(1.0, `rgba(${r}, ${g}, ${b}, 0)`);
            ctx.fillStyle = fGrad;
            ctx.beginPath();
            ctx.ellipse(fresnelReach * 0.42, 0, fresnelReach * 0.52, fresnelSpread, 0, 0, Math.PI * 2);
            ctx.fill();
          }

          if (isFog && weights.fog > 0.05) {
            const fogMistAlpha = Math.min(0.25, (0.04 + 0.12 * weights.fog) * weatherTransition);
            if (fogMistAlpha > 0.005) {
              const haloRadius = isFogWarningLamp ? (14 + 18 * weights.fog) : (8 + 12 * weights.fog);
              const haloGrad = ctx.createRadialGradient(0.4, 0, 0.5, 0.4, 0, haloRadius);
              haloGrad.addColorStop(0.0, `rgba(${r}, ${g}, ${b}, ${(fogMistAlpha * 0.9).toFixed(3)})`);
              haloGrad.addColorStop(0.4, `rgba(${r}, ${g}, ${b}, ${(fogMistAlpha * 0.3).toFixed(3)})`);
              haloGrad.addColorStop(1.0, `rgba(${r}, ${g}, ${b}, 0)`);
              ctx.fillStyle = haloGrad;
              ctx.beginPath();
              ctx.arc(0.4, 0, haloRadius, 0, Math.PI * 2);
              ctx.fill();
            }
          }
          ctx.restore();
        };

        const drawExTurnAdd = (pt: { x: number; y: number }, isFront: boolean, sideSign: number, intensity: number) => {
          const emitAngle = (isFront ? exA.angle : exA.rearAngle) + sideSign * 0.28;
          ctx.save();
          ctx.translate(pt.x, pt.y);
          ctx.rotate(emitAngle);
          const lensBloom = ctx.createRadialGradient(0.4, 0, 0.2, 0.4, 0, 3.2);
          lensBloom.addColorStop(0.0, `rgba(255, 185, 40, ${(0.72 * intensity).toFixed(3)})`);
          lensBloom.addColorStop(0.5, `rgba(255, 150, 0, ${(0.25 * intensity).toFixed(3)})`);
          lensBloom.addColorStop(1.0, 'rgba(255, 150, 0, 0)');
          ctx.fillStyle = lensBloom;
          ctx.beginPath();
          ctx.arc(0.4, 0, 3.2, 0, Math.PI * 2);
          ctx.fill();

          if (isFog && weights.fog > 0.08 && intensity > 0.15) {
            const haloRad = 8 + 10 * weights.fog;
            const fogA = Math.min(0.14, 0.10 * weights.fog * intensity * weatherTransition);
            const fogHalo = ctx.createRadialGradient(0.4, 0, 0.4, 0.4, 0, haloRad);
            fogHalo.addColorStop(0.0, `rgba(255, 170, 20, ${fogA.toFixed(3)})`);
            fogHalo.addColorStop(1.0, 'rgba(255, 150, 0, 0)');
            ctx.fillStyle = fogHalo;
            ctx.beginPath();
            ctx.arc(0.4, 0, haloRad, 0, Math.PI * 2);
            ctx.fill();
          }
          ctx.restore();
        };

        this.withLampLevel(aux.frontFog, [ctx], () => {
          const drawExFogAdd = (pt: { x: number; y: number }, broken: boolean) => {
            if (broken) return;
            const lensPip = ctx.createRadialGradient(pt.x, pt.y, 0.2, pt.x, pt.y, 2.6);
            lensPip.addColorStop(0, 'rgba(255, 240, 160, 0.80)');
            lensPip.addColorStop(1, 'rgba(255, 210, 80, 0)');
            ctx.fillStyle = lensPip;
            ctx.beginPath(); ctx.arc(pt.x, pt.y, 2.6, 0, Math.PI * 2); ctx.fill();

            if (isFog && weights.fog > 0.05) {
              const fogBeamLen = 125 * (1.0 - 0.25 * weights.fog);
              const fogBeamSpread = 72 * (1.0 + 0.20 * weights.fog);
              const fogMistAlpha = (0.045 * weights.fog) * weatherTransition;
              const fogGrad = ctx.createRadialGradient(
                pt.x + cosArm * (fogBeamLen * 0.3), pt.y + sinArm * (fogBeamLen * 0.3), 2,
                pt.x + cosArm * (fogBeamLen * 0.45), pt.y + sinArm * (fogBeamLen * 0.45), fogBeamLen * 0.55
              );
              fogGrad.addColorStop(0.00, `rgba(255, 235, 140, ${fogMistAlpha.toFixed(3)})`);
              fogGrad.addColorStop(0.45, `rgba(255, 225, 100, ${(fogMistAlpha * 0.35).toFixed(3)})`);
              fogGrad.addColorStop(1.00, 'rgba(0, 0, 0, 0)');
              ctx.fillStyle = fogGrad;
              ctx.beginPath();
              ctx.ellipse(pt.x + cosArm * (fogBeamLen * 0.4), pt.y + sinArm * (fogBeamLen * 0.4), fogBeamLen * 0.45, fogBeamSpread * 0.55, exA.angle, 0, Math.PI * 2);
              ctx.fill();
            }
          };
          drawExFogAdd(exA.frontLeftTurn, isBulbOut(car, 'frontFogL'));
          drawExFogAdd(exA.frontRightTurn, isBulbOut(car, 'frontFogR'));
        });

        this.withLampLevel(aux.rearFog, [ctx], () => {
          if (!isBulbOut(car, 'rearFogL')) drawExRearAdd(exA.rearLeftLamp, 4.0, 255, 20, 20, 0.90, true);
          if (!isBulbOut(car, 'rearFogR')) drawExRearAdd(exA.rearRightLamp, 4.0, 255, 20, 20, 0.90, true);
        });
        this.withLampLevel(aux.reverse, [ctx], () => {
          if (!isBulbOut(car, 'reverseL')) drawExRearAdd(exA.rearLeftLamp, 3.2, 240, 248, 255, 0.72);
          if (!isBulbOut(car, 'reverseR')) drawExRearAdd(exA.rearRightLamp, 3.2, 240, 248, 255, 0.72);
        });
        this.withLampLevel(aux.brake, [ctx], () => {
          if (!isBulbOut(car, 'brakeL')) drawExRearAdd(exA.rearLeftLamp, 3.8, 255, 34, 30, 0.82);
          if (!isBulbOut(car, 'brakeR')) drawExRearAdd(exA.rearRightLamp, 3.8, 255, 34, 30, 0.82);
        });
        this.withLampLevel(aux.tail * (1 - aux.brake) * (1 - aux.reverse), [ctx], () => {
          if (!isBulbOut(car, 'posRL')) drawExRearAdd(exA.rearLeftLamp, 2.8, 220, 20, 20, 0.45);
          if (!isBulbOut(car, 'posRR')) drawExRearAdd(exA.rearRightLamp, 2.8, 220, 20, 20, 0.45);
        });

        if (car.turnSignal !== 'none' && !isFuseBlown(car, 'turnHazard')) {
          const signalState = getVehicleTurnSignalDynamicState(car);
          if (signalState.intensity > 0.05) {
            const isLeft = car.turnSignal === 'left' || car.turnSignal === 'hazard';
            const isRight = car.turnSignal === 'right' || car.turnSignal === 'hazard';
            if (isLeft) {
              if (!isBulbOut(car, 'turnFL')) drawExTurnAdd(exA.frontLeftTurn, true, -1, signalState.intensity);
              if (!isBulbOut(car, 'turnRL')) drawExTurnAdd(exA.rearLeftLamp, false, -1, signalState.intensity);
            }
            if (isRight) {
              if (!isBulbOut(car, 'turnFR')) drawExTurnAdd(exA.frontRightTurn, true, 1, signalState.intensity);
              if (!isBulbOut(car, 'turnRR')) drawExTurnAdd(exA.rearRightLamp, false, 1, signalState.intensity);
            }
          }
        }
      } else {
        // Front Fog Lights (ПТФ передние) Fog Scattering Only
        this.withLampLevel(aux.frontFog, [ctx], () => {
          const fogLeftLX = car.length * (optics.fogLightLeft?.xFrac ?? 0.48) - fc;
          const fogLeftLY = car.width * (optics.fogLightLeft?.yFrac ?? -0.31);
          const fogRightLX = car.length * (optics.fogLightRight?.xFrac ?? 0.48) - fc;
          const fogRightLY = car.width * (optics.fogLightRight?.yFrac ?? 0.31);

          const drawFogAdd = (lxOffset: number, lyOffset: number, broken: boolean) => {
            if (broken) return;
            const lx = car.x + cosA * lxOffset - sinA * lyOffset;
            const ly = car.y + sinA * lxOffset + cosA * lyOffset;

            // Lens emitter pip
            const lensPip = ctx.createRadialGradient(lx, ly, 0.2, lx, ly, 2.6);
            lensPip.addColorStop(0, 'rgba(255, 240, 160, 0.80)');
            lensPip.addColorStop(1, 'rgba(255, 210, 80, 0)');
            ctx.fillStyle = lensPip;
            ctx.beginPath(); ctx.arc(lx, ly, 2.6, 0, Math.PI * 2); ctx.fill();

            if (isFog && weights.fog > 0.05) {
              const fogSpreadMult = 1.0 + 0.20 * weights.fog;
              const fogBeamLen = 130 * (1.0 - 0.25 * weights.fog);
              const fogBeamSpread = 75 * fogSpreadMult;
              const fogMistAlpha = (0.045 * weights.fog) * weatherTransition;

              const fogGrad = ctx.createRadialGradient(
                lx + cosA * (fogBeamLen * 0.3), ly + sinA * (fogBeamLen * 0.3), 2,
                lx + cosA * (fogBeamLen * 0.45), ly + sinA * (fogBeamLen * 0.45), fogBeamLen * 0.55
              );
              fogGrad.addColorStop(0.00, `rgba(255, 235, 140, ${fogMistAlpha.toFixed(3)})`);
              fogGrad.addColorStop(0.45, `rgba(255, 225, 100, ${(fogMistAlpha * 0.35).toFixed(3)})`);
              fogGrad.addColorStop(0.85, `rgba(255, 215, 80, ${(fogMistAlpha * 0.06).toFixed(3)})`);
              fogGrad.addColorStop(1.00, 'rgba(0, 0, 0, 0)');

              ctx.fillStyle = fogGrad;
              ctx.beginPath();
              ctx.ellipse(
                lx + cosA * (fogBeamLen * 0.4),
                ly + sinA * (fogBeamLen * 0.4),
                fogBeamLen * 0.45,
                fogBeamSpread * 0.55,
                car.angle,
                0,
                Math.PI * 2
              );
              ctx.fill();
            }
          };

          if (isSoloMoto) {
            drawFogAdd(fogLeftLX, 0, isBulbOut(car, 'frontFogL'));
          } else {
            drawFogAdd(fogLeftLX, fogLeftLY, isBulbOut(car, 'frontFogL'));
            drawFogAdd(fogRightLX, fogRightLY, isBulbOut(car, 'frontFogR'));
          }
        });

        const rc = Math.min(12, dmg.rearCrumple || 0);
        const rld = Math.min(8, dmg.rearLeftDent || 0);
        const rrd = Math.min(8, dmg.rearRightDent || 0);

        const rearLeftLX = car.length * optics.taillightLeft.xFrac + rc * 0.85 + rld * 0.4;
        const rearLeftLY = car.width * optics.taillightLeft.yFrac + ld * 0.15;
        const rearRightLX = car.length * optics.taillightRight.xFrac + rc * 0.85 + rrd * 0.4;
        const rearRightLY = car.width * optics.taillightRight.yFrac - rd * 0.15;

        this.withLampLevel(aux.rearFog, [ctx], () => {
          if (!isBulbOut(car, 'rearFogL')) drawRearLightAdditive(rearLeftLX, rearLeftLY, 4.0, 'rgba(255, 20, 20, 0.90)', true);
          if (!isSoloMoto && !isBulbOut(car, 'rearFogR')) drawRearLightAdditive(rearRightLX, rearRightLY, 4.0, 'rgba(255, 20, 20, 0.90)', true);
        });

        const tAnchors2 = isTractor ? getTractorLightAnchors(car) : null;

        if (hasHeadlightsOn && tAnchors2 && car.type !== 'tractor_mtz80_old' && !isHeadlampSideOut(car, 'left', isHighBeam)) {
          for (const fPt of [tAnchors2.cabFrontFloodLeft, tAnchors2.cabFrontFloodRight]) {
            const fx = car.x + cosA * fPt.x - sinA * fPt.y;
            const fy = car.y + sinA * fPt.x + cosA * fPt.y;
            const floodPip = ctx.createRadialGradient(fx, fy, 0.2, fx, fy, 3.4);
            floodPip.addColorStop(0, 'rgba(255, 245, 208, 0.85)');
            floodPip.addColorStop(0.5, 'rgba(255, 224, 150, 0.30)');
            floodPip.addColorStop(1, 'rgba(255, 210, 120, 0)');
            ctx.fillStyle = floodPip;
            ctx.beginPath();
            ctx.arc(fx, fy, 3.4, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        this.withLampLevel(aux.reverse, [ctx], () => {
          if (!isBulbOut(car, 'reverseL')) drawRearLightAdditive(rearLeftLX, rearLeftLY, 3.2, 'rgba(240, 248, 255, 0.72)');
          if (!isBulbOut(car, 'reverseR')) drawRearLightAdditive(rearRightLX, rearRightLY, 3.2, 'rgba(240, 248, 255, 0.72)');
          if (tAnchors2) {
            drawRearLightAdditive(tAnchors2.cabRearFloodLeft.x, tAnchors2.cabRearFloodLeft.y, 4.0, 'rgba(255, 244, 205, 0.75)');
            if (car.type !== 'tractor_mtz80_old') {
              drawRearLightAdditive(tAnchors2.cabRearFloodRight.x, tAnchors2.cabRearFloodRight.y, 4.0, 'rgba(255, 244, 205, 0.75)');
            }
          }
        });

        this.withLampLevel(aux.brake, [ctx], () => {
          if (!isBulbOut(car, 'brakeL')) drawRearLightAdditive(rearLeftLX, rearLeftLY, 3.8, 'rgba(255, 34, 30, 0.82)');
          if (!isBulbOut(car, 'brakeR')) drawRearLightAdditive(rearRightLX, rearRightLY, 3.8, 'rgba(255, 34, 30, 0.82)');
          if (optics.thirdBrakeLight?.enabled && !isBulbOut(car, 'brakeCenter')) {
            const tblLX = car.length * optics.thirdBrakeLight.xFrac + rc * 0.7;
            const tblLY = car.width * optics.thirdBrakeLight.yFrac;
            drawRearLightAdditive(tblLX, tblLY, 3.6, 'rgba(255, 36, 36, 0.78)');
          }
        });
        this.withLampLevel(aux.tail * (1 - aux.brake) * (1 - aux.reverse), [ctx], () => {
          if (!isBulbOut(car, 'posRL')) drawRearLightAdditive(rearLeftLX, rearLeftLY, 2.8, 'rgba(220, 20, 20, 0.45)');
          if (!isBulbOut(car, 'posRR')) drawRearLightAdditive(rearRightLX, rearRightLY, 2.8, 'rgba(220, 20, 20, 0.45)');
        });

        if (car.turnSignal !== 'none' && !isFuseBlown(car, 'turnHazard')) {
          const signalState = getVehicleTurnSignalDynamicState(car);
          if (signalState.intensity > 0.05) {
            const isLeft = car.turnSignal === 'left' || car.turnSignal === 'hazard';
            const isRight = car.turnSignal === 'right' || car.turnSignal === 'hazard';
            const intensity = signalState.intensity;

            const frontTurnLX = tAnchors2 ? tAnchors2.frontTurnLeft.x : leftLampLX;
            const frontTurnLY = tAnchors2 ? Math.abs(tAnchors2.frontTurnLeft.y) : Math.abs(leftLampLY);

            if (isLeft) {
              if (!isBulbOut(car, 'turnFL')) drawTurnSignalAdditive(frontTurnLX, -frontTurnLY, true, -1, intensity);
              if (!isBulbOut(car, 'turnRL')) drawTurnSignalAdditive(rearLeftLX, rearLeftLY, false, -1, intensity);
            }
            if (isRight) {
              if (!isBulbOut(car, 'turnFR')) drawTurnSignalAdditive(frontTurnLX, frontTurnLY, true, 1, intensity);
              if (!isBulbOut(car, 'turnRR')) drawTurnSignalAdditive(rearRightLX, rearRightLY, false, 1, intensity);
            }
          }
        }
      }

      // Road Train Marker Lights (Огни автопоезда - 3 мягких оптических янтарных огонька на крыше кабины)
      if (hasRoadTrainLights(car) && Boolean(car.roadTrainLightsOn) && (isIgnitionOn || hasPositionLightsOn) && !isFuseBlown(car, 'aux') && !isBulbOut(car, 'markerRoof')) {
        const tAnchorsRT = isTractor ? getTractorLightAnchors(car) : null;
        const rtCabin = getVehicleCabinDimensions(car, halfL, halfW, ld, rd);
        const rtAnchors = getRoadTrainLightAnchors(car, rtCabin.cabinX, rtCabin.cabinL);
        const mRoofX = rtAnchors ? rtAnchors.x : (tAnchorsRT ? tAnchorsRT.roadTrainX : null);
        const mOffsetsY = rtAnchors ? rtAnchors.offsetsY : (tAnchorsRT ? tAnchorsRT.roadTrainOffsetsY : null);

        if (mRoofX !== null && mOffsetsY) {
          for (const my of mOffsetsY) {
            const mx = car.x + cosA * mRoofX - sinA * my;
            const myPos = car.y + sinA * mRoofX + cosA * my;
            const flare = ctx.createRadialGradient(mx, myPos, 0.2, mx, myPos, 3.0);
            flare.addColorStop(0, 'rgba(255, 245, 170, 0.85)');
            flare.addColorStop(0.4, 'rgba(245, 158, 11, 0.35)');
            flare.addColorStop(1, 'rgba(245, 158, 11, 0)');
            ctx.fillStyle = flare;
            ctx.beginPath();
            ctx.arc(mx, myPos, 3.0, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }

    // C. Traffic Lights Glowing Lenses (Additive - Focused 8px lens aura)
    for (const prop of props) {
      if (prop.type !== 'traffic_light' || prop.isBroken) continue;
      if (prop.x < minX - 100 || prop.x > maxX + 100 || prop.y < minY - 100 || prop.y > maxY + 100) continue;

      const tfRgb = getTrafficLightRgb(prop);
      if (!tfRgb) continue;

      const cosFA = Math.cos(prop.angle);
      const sinFA = Math.sin(prop.angle);
      const signalX = prop.x + cosFA * 8.5;
      const signalY = prop.y + sinFA * 8.5;

      const sigGlow = ctx.createRadialGradient(signalX, signalY, 0.5, signalX, signalY, 8);
      sigGlow.addColorStop(0, `rgba(${tfRgb[0]}, ${tfRgb[1]}, ${tfRgb[2]}, 0.92)`);
      sigGlow.addColorStop(0.5, `rgba(${tfRgb[0]}, ${tfRgb[1]}, ${tfRgb[2]}, 0.28)`);
      sigGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = sigGlow;
      ctx.beginPath();
      ctx.arc(signalX, signalY, 8, 0, Math.PI * 2);
      ctx.fill();
    }

    // D. Roof Lightbar & Beacon Pinpoints & Weather Halo (works for any roofLightbarId)
    for (const car of nearbyVehicles) {
      const lbLd = Math.min(7, car.damage?.leftDent || 0);
      const lbRd = Math.min(7, car.damage?.rightDent || 0);
      const lightbar = GameRenderer.getSirenLightbarMount(car, lbLd, lbRd);
      if (!lightbar || !lightbar.isActive) continue;
      const cosA = Math.cos(car.angle);
      const sinA = Math.sin(car.angle);
      const isExBar = isExcavatorVehicle(car);
      const exBarAnchors = isExBar ? getExcavatorLightAnchors(car, this.currentParticleCamera.angle) : null;
      const cosE = exBarAnchors ? Math.cos(exBarAnchors.angle) : cosA;
      const sinE = exBarAnchors ? Math.sin(exBarAnchors.angle) : sinA;
      const strobe = (car.sirenStrobe || 0);
      const barOffsetX = lightbar.x;
      const barLat = lightbar.halfBarW;
      const centerX = exBarAnchors ? exBarAnchors.lightbarCenter.x : car.x + cosA * barOffsetX;
      const centerY = exBarAnchors ? exBarAnchors.lightbarCenter.y : car.y + sinA * barOffsetX;
      const [lr, lg, lb] = GameRenderer.parseRgbColor(lightbar.leftColor);
      const [rr, rg, rb] = GameRenderer.parseRgbColor(lightbar.rightColor);

      if (lightbar.mode === 'steady_warm') {
        const tPin = ctx.createRadialGradient(centerX, centerY, 0.6, centerX, centerY, 9.0);
        tPin.addColorStop(0.0, 'rgba(254, 249, 195, 0.72)');
        tPin.addColorStop(0.45, `rgba(${lr}, ${lg}, ${lb}, 0.38)`);
        tPin.addColorStop(1.0, `rgba(${lr}, ${lg}, ${lb}, 0)`);
        ctx.fillStyle = tPin;
        ctx.beginPath(); ctx.arc(centerX, centerY, 9.0, 0, Math.PI * 2); ctx.fill();
        continue;
      }

      if (lightbar.mode === 'single_pulse') {
        const pulse = Math.max(0.28, 0.5 + 0.5 * Math.sin(strobe));
        const sPin = ctx.createRadialGradient(centerX, centerY, 0.4, centerX, centerY, 8.2);
        sPin.addColorStop(0.0, `rgba(255, 245, 220, ${(0.90 * pulse).toFixed(3)})`);
        sPin.addColorStop(0.35, `rgba(${lr}, ${lg}, ${lb}, ${(0.62 * pulse).toFixed(3)})`);
        sPin.addColorStop(1.0, `rgba(${lr}, ${lg}, ${lb}, 0)`);
        ctx.fillStyle = sPin;
        ctx.beginPath(); ctx.arc(centerX, centerY, 8.2, 0, Math.PI * 2); ctx.fill();
        continue;
      }

      const pulseLeft = Math.max(0.25, 0.5 + 0.5 * Math.sin(strobe));
      const pulseRight = Math.max(0.25, 0.5 - 0.5 * Math.sin(strobe));
      const barLX = centerX - sinE * -barLat;
      const barLY = centerY + cosE * -barLat;
      const barRX = centerX - sinE * barLat;
      const barRY = centerY + cosE * barLat;

      const lPin = ctx.createRadialGradient(barLX, barLY, 0.4, barLX, barLY, 7.5);
      lPin.addColorStop(0.0, `rgba(235, 245, 255, ${(0.90 * pulseLeft).toFixed(3)})`);
      lPin.addColorStop(0.35, `rgba(${lr}, ${lg}, ${lb}, ${(0.60 * pulseLeft).toFixed(3)})`);
      lPin.addColorStop(1.0, `rgba(${lr}, ${lg}, ${lb}, 0)`);
      ctx.fillStyle = lPin;
      ctx.beginPath(); ctx.arc(barLX, barLY, 7.5, 0, Math.PI * 2); ctx.fill();

      const rPin = ctx.createRadialGradient(barRX, barRY, 0.4, barRX, barRY, 7.5);
      rPin.addColorStop(0.0, `rgba(255, 235, 235, ${(0.90 * pulseRight).toFixed(3)})`);
      rPin.addColorStop(0.35, `rgba(${rr}, ${rg}, ${rb}, ${(0.60 * pulseRight).toFixed(3)})`);
      rPin.addColorStop(1.0, `rgba(${rr}, ${rg}, ${rb}, 0)`);
      ctx.fillStyle = rPin;
      ctx.beginPath(); ctx.arc(barRX, barRY, 7.5, 0, Math.PI * 2); ctx.fill();

      if (isFog || isRaining) {
        const mistScale = Math.min(0.24, (isFog ? 0.18 * weights.fog : 0.08 * weights.rain) * weatherTransition);
        const mistRad = 30 * fogFactor;
        const lMist = ctx.createRadialGradient(barLX, barLY, 2, barLX, barLY, mistRad);
        lMist.addColorStop(0, `rgba(${lr}, ${lg}, ${lb}, ${(mistScale * pulseLeft).toFixed(3)})`);
        lMist.addColorStop(1, `rgba(${lr}, ${lg}, ${lb}, 0)`);
        ctx.fillStyle = lMist;
        ctx.beginPath(); ctx.arc(barLX, barLY, mistRad, 0, Math.PI * 2); ctx.fill();

        const rMist = ctx.createRadialGradient(barRX, barRY, 2, barRX, barRY, mistRad);
        rMist.addColorStop(0, `rgba(${rr}, ${rg}, ${rb}, ${(mistScale * pulseRight).toFixed(3)})`);
        rMist.addColorStop(1, `rgba(${rr}, ${rg}, ${rb}, 0)`);
        ctx.fillStyle = rMist;
        ctx.beginPath(); ctx.arc(barRX, barRY, mistRad, 0, Math.PI * 2); ctx.fill();
      }
    }

    // F. Gas Station Additive Glow & Optics
    if (hasFlatbodyStatics(world) && maxX >= 4800 && minX <= 5520 && maxY >= 4800 && minY <= 5520) {
      const canopyBld = visibleBuildings.find((b) => b.type === 'gas_station_canopy');
      const canopyProj = canopyBld
        ? computeBuilding3DProjection(canopyBld, this.renderCameraX, this.renderCameraY, this.renderCameraAngle)
        : undefined;
      GasStationRenderer.renderAdditiveGlow(ctx, nightAlpha, fogFactor, canopyProj);
    }

    // F2. Railway Signal Lens Flares & Garage Sconce Bulb Pinpoints
    RailwaySignalingSystem.renderAdditiveOptics(ctx, world, minX, minY, maxX, maxY);
    GarageCooperativeRenderer.renderAdditiveGlow(ctx, world, nightAlpha, fogFactor);

    // G. Player & Remote Handheld Flashlight Lens Flare + Smooth Feathered Weather Haze (Pass 2)
    const drawFlashlightAdd = (
      ox: number,
      oy: number,
      aimAngle: number,
      fRange: number,
      fSpread: number,
      rgb: readonly [number, number, number],
      profile: OpticalBeamProfile = 'flashlight'
    ) => {
      if (isFog || isRaining) {
        const mistAlpha = (isFog ? 0.085 : 0.036) * weatherTransition;
        const optReach = fRange * 1.12;
        const optHalfW = profile === 'phone_flash' ? optReach * 0.96 : optReach * Math.max(0.58, Math.sin(Math.min(1.15, fSpread)) * 1.48);
        drawOpticalBeamColor(ctx, profile, ox, oy, aimAngle, optReach, optHalfW, mistAlpha, rgb);
      }

      ctx.save();
      ctx.translate(ox, oy);
      ctx.rotate(aimAngle);
      const emitterGlow = ctx.createRadialGradient(0, 0, 0.5, 0, 0, 5.5);
      emitterGlow.addColorStop(0, 'rgba(255, 255, 255, 0.88)');
      emitterGlow.addColorStop(0.5, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0.34)`);
      emitterGlow.addColorStop(1, `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, 0)`);
      ctx.fillStyle = emitterGlow;
      ctx.beginPath();
      ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    };

    if (p && isPlayerFlashlightOn && p.x >= minX - 300 && p.x <= maxX + 300 && p.y >= minY - 300 && p.y <= maxY + 300) {
      const aimAngle = p.aimAngle !== undefined ? p.aimAngle : p.angle;
      const isHandheld = !!(
        p.flashlightOn ||
        (p.leftHandItem?.itemId === 'flashlight' && (p.leftHandItem as any).isOn) ||
        (p.rightHandItem?.itemId === 'flashlight' && (p.rightHandItem as any).isOn) ||
        p.inventory?.some(it => it && it.itemId === 'flashlight' && (it as any).isOn)
      );
      drawFlashlightAdd(
        p.x,
        p.y,
        aimAngle,
        (isHandheld ? 290 : 185) * fogFactor,
        isHandheld ? 0.48 : 0.85,
        getPlayerFlashlightRgb(p),
        isHandheld ? 'flashlight' : 'phone_flash'
      );
    }

    if (remotePlayers && remotePlayers.length > 0) {
      for (const rp of remotePlayers) {
        const rpPhoneOn = !rp.isInVehicle && !!(rp as any).phoneFlashlightOn;
        const rpHandOn = !rp.isInVehicle && !!(rp as any).flashlightOn;
        if ((rpPhoneOn || rpHandOn) && rp.x >= minX - 300 && rp.x <= maxX + 300 && rp.y >= minY - 300 && rp.y <= maxY + 300) {
          const aimAngle = (rp as any).aimAngle !== undefined ? (rp as any).aimAngle : rp.angle;
          const rpRgb: readonly [number, number, number] = rpHandOn ? [255, 240, 200] : [226, 240, 255];
          drawFlashlightAdd(
            rp.x,
            rp.y,
            aimAngle,
            (rpHandOn ? 270 : 175) * fogFactor,
            rpHandOn ? 0.46 : 0.82,
            rpRgb,
            rpHandOn ? 'flashlight' : 'phone_flash'
          );
        }
      }
    }

    // G2. Rolling Stock Dynamic Light Optics & 3D Building Night Window Glow
    RollingStockRenderer.renderLightmapOptics(ctx, world, minX, minY, maxX, maxY, nightAlpha, fogFactor);
    renderBuildingNightWindowGlow(
      ctx,
      visibleBuildings,
      this.renderCameraX,
      this.renderCameraY,
      this.renderCameraAngle,
      nightAlpha,
      minX,
      minY,
      maxX,
      maxY,
      player,
      this.buildingFadeAlpha
    );
    NewYearSystem.renderAdditiveGlow(
      ctx,
      world,
      visibleBuildings,
      this.renderCameraX,
      this.renderCameraY,
      this.renderCameraAngle,
      minX,
      minY,
      maxX,
      maxY,
      nightAlpha,
      fogFactor,
      player,
      this.buildingFadeAlpha
    );

    // H. Active Fires Photometric Blackbody Radiance (Warm flickering firelight pool on asphalt, cars & walls)
    {
      const nowAddSec = visualPerfNow() * 0.001;
      const ambientBoost = 0.28 + 0.72 * Math.max(effectiveAlpha, sunState.shadowOpacity * 0.65);

      const drawWarmFirePool = (fx: number, fy: number, coreR: number, outerR: number, peakAlpha: number) => {
        if (peakAlpha <= 0.004 || outerR <= 2) return;
        const poolGrad = ctx.createRadialGradient(fx, fy, coreR, fx, fy, outerR);
        poolGrad.addColorStop(0.00, `rgba(255, 225, 130, ${(peakAlpha * 0.95).toFixed(3)})`);
        poolGrad.addColorStop(0.28, `rgba(255, 140, 32, ${(peakAlpha * 0.62).toFixed(3)})`);
        poolGrad.addColorStop(0.64, `rgba(235, 58, 12, ${(peakAlpha * 0.24).toFixed(3)})`);
        poolGrad.addColorStop(1.00, 'rgba(180, 28, 6, 0)');
        ctx.fillStyle = poolGrad;
        ctx.beginPath();
        ctx.arc(fx, fy, outerR, 0, Math.PI * 2);
        ctx.fill();
      };

      if (world.stains) {
        const stainStart = Math.max(0, world.stains.length - performanceConfig.stainsLimit);
        for (let si = stainStart; si < world.stains.length; si++) {
          const st = world.stains[si];
          if (!st.onFire) continue;
          if (st.x < minX - 180 || st.x > maxX + 180 || st.y < minY - 180 || st.y > maxY + 180) continue;
          const stPhase = (st.x * 0.13 + st.y * 0.31) % 62.8;
          const flick = 0.88 + 0.07 * Math.sin(nowAddSec * 14.1 + stPhase) + 0.05 * Math.cos(nowAddSec * 23.9 - stPhase * 1.6);
          const jx = Math.sin(nowAddSec * 16.5 + stPhase) * 1.5;
          const jy = Math.cos(nowAddSec * 19.1 - stPhase) * 1.5;
          const fInt = Math.max(0.2, st.fireIntensity || 0.6) * Math.min(1.0, (st.alpha ?? 0.6) * 2.0);
          const rad = Math.max(46, st.radius * 4.8) * flick * fogFactor;
          const peakA = Math.min(0.28, 0.20 * fInt * ambientBoost * flick);
          drawWarmFirePool(st.x + jx, st.y + jy, Math.max(1.5, st.radius * 0.35), rad, peakA);
        }
      }

      for (const car of nearbyVehicles) {
        const dmg = car.damage;
        if (!dmg || dmg.isFullyBurnt || (!dmg.engineFire && !dmg.cabinFire && !dmg.fuelTankFire)) continue;
        const cosA = Math.cos(car.angle);
        const sinA = Math.sin(car.angle);
        const halfL = car.length * 0.5;
        const cPhase = (car.x * 0.09 + car.y * 0.17) % 62.8;
        const flick = 0.88 + 0.07 * Math.sin(nowAddSec * 15.3 + cPhase) + 0.05 * Math.cos(nowAddSec * 25.1 - cPhase * 1.3);
        const jx = Math.sin(nowAddSec * 17.8 + cPhase) * 2.0;
        const jy = Math.cos(nowAddSec * 21.2 - cPhase) * 2.0;
        const fInt = Math.max(0.45, dmg.fireIntensity || 0.78);

        if (dmg.engineFire) {
          const ex = car.x + cosA * (halfL * 0.30) + jx;
          const ey = car.y + sinA * (halfL * 0.30) + jy;
          drawWarmFirePool(ex, ey, 3.0, (82 + fInt * 55) * flick * fogFactor, Math.min(0.30, 0.22 * fInt * ambientBoost * flick));
        }
        if (dmg.cabinFire) {
          const cx = car.x + jx;
          const cy = car.y + jy;
          drawWarmFirePool(cx, cy, 4.0, (105 + fInt * 68) * flick * fogFactor, Math.min(0.34, 0.25 * fInt * ambientBoost * flick));
        }
        if (dmg.fuelTankFire) {
          const tx = car.x - cosA * (halfL * 0.34) + jx;
          const ty = car.y - sinA * (halfL * 0.34) + jy;
          drawWarmFirePool(tx, ty, 3.0, (78 + fInt * 52) * flick * fogFactor, Math.min(0.29, 0.21 * fInt * ambientBoost * flick));
        }
      }
    }

    ctx.restore();
  }

  private renderWeatherOverlay(
    world: GameWorld,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    camera: Camera,
    timeHour: number,
    nightAlpha: number,
    visibleVehicles: Vehicle[],
    isFreezing: boolean
  ) {
    const ctx = this.ctx;
    const weights = getEffectiveWeatherWeights(world, isFreezing);
    const hasLightning = (world.lightningFlashTimer ?? 0) > 0 && weights.storm > 0.35;

    if (weights.rain <= 0.01 && weights.snow <= 0.01 && weights.fog <= 0.01 && weights.overcast <= 0.01 && !hasLightning) {
      return;
    }

    const now = visualPerfNow();
    const timeSec = now * 0.001;

    // =========================================================================
    // 0. SCREEN-SPACE AMBIENT SKY VEIL & LIGHTNING STROBE
    // =========================================================================
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';

    if (weights.overcast > 0.02) {
      const overcastAlpha = (isFreezing ? 0.16 : 0.12) * weights.overcast;
      ctx.fillStyle = isFreezing ? `rgba(30, 41, 59, ${overcastAlpha.toFixed(3)})` : `rgba(15, 23, 42, ${overcastAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    if (weights.rain > 0.02) {
      const rainBaseAlpha = isFreezing
        ? (0.14 + weights.storm * 0.16)
        : (0.10 + weights.storm * 0.16);
      const rainAlpha = rainBaseAlpha * weights.rain;
      ctx.fillStyle = isFreezing ? `rgba(20, 30, 48, ${rainAlpha.toFixed(3)})` : `rgba(10, 15, 30, ${rainAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    const snowDayFactor = Math.max(0, Math.min(1, 1.0 - nightAlpha));
    if (weights.snow > 0.02) {
      const veilAtten = 0.22 + 0.78 * snowDayFactor;
      const veilR = Math.round(28 + (219 - 28) * snowDayFactor);
      const veilG = Math.round(41 + (234 - 41) * snowDayFactor);
      const veilB = Math.round(62 + (254 - 62) * snowDayFactor);
      const snowAlpha = (0.10 + weights.blizzard * 0.14) * weights.snow * veilAtten;
      ctx.fillStyle = `rgba(${veilR}, ${veilG}, ${veilB}, ${snowAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, this.width, this.height);
      if (weights.blizzard > 0.1) {
        const gale = Math.sin(timeSec * 1.5) * 0.5 + 0.5;
        const galeR = Math.round(34 + (255 - 34) * snowDayFactor);
        const galeG = Math.round(48 + (255 - 48) * snowDayFactor);
        const galeB = Math.round(72 + (255 - 72) * snowDayFactor);
        const galeAlpha = (0.06 + gale * 0.08) * weights.blizzard * veilAtten;
        ctx.fillStyle = `rgba(${galeR}, ${galeG}, ${galeB}, ${galeAlpha.toFixed(3)})`;
        ctx.fillRect(0, 0, this.width, this.height);
      }
    }

    if (weights.fog > 0.02) {
      const fogAlpha = (isFreezing ? 0.26 : 0.24) * weights.fog;
      ctx.fillStyle = isFreezing ? `rgba(219, 234, 254, ${fogAlpha.toFixed(3)})` : `rgba(203, 213, 225, ${fogAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, this.width, this.height);
    }

    // Sky illumination flash from lightning
    let lightningFlashAlpha = 0;
    if (hasLightning) {
      const strikeTimer = world.lightningFlashTimer ?? 0;
      const progress = Math.max(0, Math.min(1.0, 1.0 - (strikeTimer / 0.38)));
      if (progress < 0.12) {
        lightningFlashAlpha = (progress / 0.12) * 0.85;
      } else if (progress < 0.24) {
        lightningFlashAlpha = 0.25;
      } else if (progress < 0.45) {
        lightningFlashAlpha = 0.95 - (progress - 0.24) * 1.2;
      } else {
        lightningFlashAlpha = Math.max(0, 0.45 * (1.0 - (progress - 0.45) / 0.55));
      }
      if (lightningFlashAlpha > 0.02) {
        ctx.fillStyle = `rgba(224, 242, 254, ${(lightningFlashAlpha * 0.70 * weights.storm).toFixed(3)})`;
        ctx.fillRect(0, 0, this.width, this.height);
      }
    }

    ctx.restore();

    // =========================================================================
    // 1. WORLD-SPACE PRECIPITATION, GROUND RIPPLES, ICE GLAZE, AND FOG
    // =========================================================================
    ctx.save();
    // Apply camera transform to match world coordinates exactly:
    ctx.translate(this.width / 2, this.height / 2);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.rotate(-camera.angle - Math.PI / 2);
    ctx.translate(-camera.x, -camera.y);

    const windBaseVx = 25 + weights.storm * 85 + weights.blizzard * 95;
    const windVx = world.wind ? world.wind.vx : windBaseVx;
    const windVy = world.wind ? world.wind.vy : (weights.storm > 0.3 ? 28 : (weights.blizzard > 0.3 ? 32 : 5));
    const windSpeed = Math.hypot(windVx, windVy) || 1;
    const normWx = windVx / windSpeed;
    const normWy = windVy / windSpeed;
    // Perpendicular cross-stream vector for turbulent vortex shedding
    const perpWx = -normWy;
    const perpWy = normWx;

    // --- A. GROUND IMPACT SPLASHES & PUDDLE RIPPLES (Anchored to fixed geographic world cells) ---
    if (weights.rain > 0.02 && performanceConfig.enableRainDroplets) {
      const cellS = 75;
      const cMinX = Math.floor((minX - 60) / cellS);
      const cMaxX = Math.floor((maxX + 60) / cellS);
      const cMinY = Math.floor((minY - 60) / cellS);
      const cMaxY = Math.floor((maxY + 60) / cellS);

      const countX = cMaxX - cMinX + 1;
      const countY = cMaxY - cMinY + 1;
      const totalCells = countX * countY;
      const maxSampled = Math.max(12, Math.round((75 + weights.storm * 145) * weights.rain * (performanceConfig.rainDensity / 100)));
      const stride = Math.max(1, Math.floor(Math.sqrt(totalCells / maxSampled)));

      const speed = 1.1 + weights.storm * 0.5;
      const maxR = 6 + weights.storm * 8;
      const baseRippleAlpha = (0.16 + weights.storm * 0.22) * Math.min(1.0, weights.rain * 1.5);
      const windShearR = Math.min(0.35, (windSpeed / 180) * 0.35);
      const rxScale = 1.15 + windShearR;
      const ryScale = 0.85 - windShearR * 0.5;
      const rippleAngle = Math.atan2(normWy, normWx);
      const cosRip = Math.cos(rippleAngle);
      const sinRip = Math.sin(rippleAngle);

      // Quantize rain impact ripples into 4 alpha buckets so hundreds of ripples draw in 4 strokes
      const ripBuckets: number[][] = [[], [], [], []];
      const splashCoords: number[] = [];

      for (let cy = cMinY; cy <= cMaxY; cy += stride) {
        for (let cx = cMinX; cx <= cMaxX; cx += stride) {
          const seed = Math.abs(((cx * 73856093) ^ (cy * 19349663) ^ 83492791) | 0);
          const hx = ((seed * 48271) % 10000) / 10000;
          const hy = (((seed ^ 0x5bf03635) * 16807) % 10000) / 10000;
          const phase = (timeSec * speed + hy) % 1.0;

          const wx = cx * cellS + hx * cellS;
          const wy = cy * cellS + hy * cellS;
          const r = 1.5 + phase * maxR;
          const bIdx = Math.min(3, Math.floor((1.0 - phase) * 4));
          ripBuckets[bIdx].push(wx, wy, r);

          if (isFreezing) {
            if (phase < 0.25) splashCoords.push(wx, wy, 0);
          } else if (phase < 0.22 && weights.drizzle < 0.6) {
            splashCoords.push(wx, wy, phase * 6.5);
          }
        }
      }

      ctx.lineWidth = isFreezing ? 0.8 : 1.0;
      const ripRgb = isFreezing ? '203, 226, 245' : '224, 242, 254';
      const ripMult = isFreezing ? 0.75 : 1.0;
      for (let bi = 0; bi < 4; bi++) {
        const arr = ripBuckets[bi];
        if (arr.length === 0) continue;
        const alpha = ((bi + 0.5) / 4) * baseRippleAlpha * ripMult;
        ctx.strokeStyle = `rgba(${ripRgb}, ${alpha.toFixed(3)})`;
        ctx.beginPath();
        for (let i = 0; i < arr.length; i += 3) {
          const wx = arr[i], wy = arr[i + 1], r = arr[i + 2];
          const rx = r * rxScale;
          const ry = r * ryScale;
          ctx.moveTo(wx + rx * cosRip, wy + rx * sinRip);
          ctx.ellipse(wx, wy, rx, ry, rippleAngle, 0, Math.PI * 2);
        }
        ctx.stroke();
      }

      if (splashCoords.length > 0) {
        if (isFreezing) {
          ctx.fillStyle = `rgba(224, 242, 254, ${(0.12 * weights.rain).toFixed(3)})`;
          ctx.beginPath();
          for (let i = 0; i < splashCoords.length; i += 3) {
            const wx = splashCoords[i], wy = splashCoords[i + 1];
            ctx.moveTo(wx + 2.5, wy);
            ctx.ellipse(wx, wy, 2.5, 1.5, 0, 0, Math.PI * 2);
          }
          ctx.fill();
        } else {
          ctx.fillStyle = `rgba(240, 249, 255, ${(0.34 * weights.rain).toFixed(3)})`;
          for (let i = 0; i < splashCoords.length; i += 3) {
            const wx = splashCoords[i], wy = splashCoords[i + 1], sparkDist = splashCoords[i + 2];
            ctx.fillRect(wx - sparkDist, wy - sparkDist * 0.6, 1.2, 1.2);
            ctx.fillRect(wx + sparkDist, wy - sparkDist * 0.4, 1.2, 1.2);
          }
        }
      }
    }

    // --- B. FALLING PRECIPITATION (Multi-layer 3D depth volume anchored in world space) ---
    if ((weights.rain > 0.02 || weights.snow > 0.02) && performanceConfig.enableRainDroplets) {
      // Spatial periodicity cell anchored strictly to global world coordinate grid
      const WORLD_CELL = 2400;
      const baseTileX = Math.floor((minX - 250) / WORLD_CELL) * WORLD_CELL;
      const baseTileY = Math.floor((minY - 250) / WORLD_CELL) * WORLD_CELL;

      // Player vehicle velocity for relative aerodynamic streaking (check visibleVehicles first)
      let playerVeh: Vehicle | null = null;
      if (world.player && world.player.isInVehicle && world.player.currentVehicleId) {
        const pid = world.player.currentVehicleId;
        if (visibleVehicles) {
          for (let i = 0; i < visibleVehicles.length; i++) {
            if (visibleVehicles[i].id === pid) { playerVeh = visibleVehicles[i]; break; }
          }
        }
        if (!playerVeh) {
          for (let i = 0; i < world.vehicles.length; i++) {
            if (world.vehicles[i].id === pid) { playerVeh = world.vehicles[i]; break; }
          }
        }
      }
      const pVx = playerVeh ? (playerVeh.vx || 0) : ((world.player && world.player.vx) || 0);
      const pVy = playerVeh ? (playerVeh.vy || 0) : ((world.player && world.player.vy) || 0);

      // Pre-calculate active vehicle headlights with cos/sin & AABB bounds (eliminates per-drop Math.atan2)
      const activeHeadlights: { x: number; y: number; cos: number; sin: number; reach: number; reachSq: number }[] = [];
      const pushHeadlight = (hx: number, hy: number, angle: number, reach: number) => {
        activeHeadlights.push({ x: hx, y: hy, cos: Math.cos(angle), sin: Math.sin(angle), reach, reachSq: reach * reach });
      };
      if (visibleVehicles && visibleVehicles.length > 0) {
        for (const veh of visibleVehicles) {
          if (isExcavatorVehicle(veh)) {
            const exA = getExcavatorLightAnchors(veh, camera.angle);
            if (veh.headlightsOn || veh.exWorkLightOn) {
              const isHigh = veh.headlightsOn && veh.headlightMode === 'high';
              const reach = isHigh
                ? (weights.fog > 0.1 ? 150 : 320)
                : (weights.fog > 0.1 ? 165 : 230);
              pushHeadlight(exA.cabLampCenter.x, exA.cabLampCenter.y, exA.angle, reach);
            }
            if (isVehicleReverseGearActive(veh)) {
              pushHeadlight(exA.rearCenter.x, exA.rearCenter.y, exA.rearAngle, 180);
            }
            continue;
          }
          if (veh.headlightsOn) {
            const isHigh = veh.headlightMode === 'high';
            const reach = isHigh
              ? (weights.fog > 0.1 ? 160 : 420)
              : (weights.fog > 0.1 ? 190 : 280);
            pushHeadlight(veh.x, veh.y, veh.angle, reach);
          }
          if (isVehicleReverseGearActive(veh)) {
            pushHeadlight(veh.x, veh.y, veh.angle + Math.PI, 180);
          }
        }
      }
      // cos(0.65)^2 ~= 0.6337: dot-product cone test with zero atan2 and zero sqrt
      const HL_COS_SQ = 0.6337;
      const numHl = activeHeadlights.length;
      const isPointInHeadlight = (px: number, py: number): boolean => {
        for (let h = 0; h < numHl; h++) {
          const hl = activeHeadlights[h];
          const hdx = px - hl.x;
          if (hdx > hl.reach || hdx < -hl.reach) continue;
          const hdy = py - hl.y;
          if (hdy > hl.reach || hdy < -hl.reach) continue;
          const distSq = hdx * hdx + hdy * hdy;
          if (distSq < hl.reachSq) {
            const dot = hdx * hl.cos + hdy * hl.sin;
            if (dot > 0 && dot * dot > distSq * HL_COS_SQ) {
              return true;
            }
          }
        }
        return false;
      };

      if (weights.rain > 0.02) {
        const rainLayers = [
          { count: Math.max(1, Math.round(performanceConfig.rainDensity / 100 * (70 + weights.storm * 190) * weights.rain)), perspectiveFall: 340, len: 7, lw: 0.8, alpha: 0.20 * Math.min(1.0, weights.rain * 1.5), windMult: 0.70 },
          { count: Math.max(1, Math.round(performanceConfig.rainDensity / 100 * (55 + weights.storm * 145) * weights.rain)), perspectiveFall: 520, len: 12, lw: 1.2, alpha: 0.35 * Math.min(1.0, weights.rain * 1.5), windMult: 0.88 },
          { count: Math.max(1, Math.round(performanceConfig.rainDensity / 100 * (22 + weights.storm * 58) * weights.rain)), perspectiveFall: 750, len: 18, lw: 1.6, alpha: 0.50 * Math.min(1.0, weights.rain * 1.5), windMult: 1.00 }
        ];

        const litDropsX: number[] = [];
        const litDropsY: number[] = [];

        for (let l = 0; l < rainLayers.length; l++) {
          const layer = rainLayers[l];
          const streakVx = (windVx * layer.windMult) - (pVx * 0.45);
          const streakVy = (windVy * layer.windMult + layer.perspectiveFall) - (pVy * 0.45);
          const streakMag = Math.hypot(streakVx, streakVy) || 1;
          const speedRatio = Math.min(2.4, streakMag / 480);
          const dynamicStreakLen = layer.len * (0.65 + speedRatio * 0.65);
          const dx = dynamicStreakLen * (streakVx / streakMag);
          const dy = dynamicStreakLen * (streakVy / streakMag);

          litDropsX.length = 0;
          litDropsY.length = 0;

          // Batch all unlit raindrops in this depth layer into ONE single stroke() call
          ctx.lineWidth = layer.lw;
          ctx.strokeStyle = isFreezing
            ? `rgba(214, 230, 248, ${(layer.alpha * 0.9).toFixed(3)})`
            : `rgba(219, 234, 254, ${layer.alpha.toFixed(3)})`;
          ctx.beginPath();
          let unlitCount = 0;
          const wOffX = windVx * layer.windMult * timeSec;
          const wOffY = (windVy * layer.windMult + layer.perspectiveFall) * timeSec;

          for (let i = 0; i < layer.count; i++) {
            const seed = (i * 157.61 + l * 73.19);
            const sX = (seed % 1) * WORLD_CELL;
            const sY = ((seed * 1.618) % 1) * WORLD_CELL;

            const localX = (((sX + wOffX) % WORLD_CELL) + WORLD_CELL) % WORLD_CELL;
            const localY = (((sY + wOffY) % WORLD_CELL) + WORLD_CELL) % WORLD_CELL;

            let dropX = baseTileX + localX;
            if (dropX < minX - 100) dropX += WORLD_CELL;
            let dropY = baseTileY + localY;
            if (dropY < minY - 100) dropY += WORLD_CELL;

            if (dropX < minX - 28 || dropX > maxX + 28 || dropY < minY - 28 || dropY > maxY + 28) {
              continue;
            }

            if (numHl > 0 && isPointInHeadlight(dropX, dropY)) {
              litDropsX.push(dropX);
              litDropsY.push(dropY);
            } else {
              ctx.moveTo(dropX, dropY);
              ctx.lineTo(dropX - dx, dropY - dy);
              unlitCount++;
            }
          }
          if (unlitCount > 0) ctx.stroke();

          // Batch all headlight-illuminated drops in this layer into ONE single stroke() call
          if (litDropsX.length > 0) {
            ctx.lineWidth = layer.lw * 1.4;
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.95)';
            ctx.beginPath();
            for (let k = 0; k < litDropsX.length; k++) {
              const lx = litDropsX[k];
              const ly = litDropsY[k];
              ctx.moveTo(lx, ly);
              ctx.lineTo(lx - dx, ly - dy);
            }
            ctx.stroke();
          }
        }

        // Wind-blown mist sheets rolling across the terrain in 2D world coordinates
        const mistAlpha = (0.025 + weights.storm * 0.025) * weights.rain;
        ctx.fillStyle = `rgba(224, 242, 254, ${mistAlpha.toFixed(3)})`;
        const mistAngle = Math.atan2(normWy, normWx);
        for (let m = 0; m < 3; m++) {
          const mistW = 1200;
          const mistLocalX = (((timeSec * (windVx * 0.65) + m * 800) % 3600) + 3600) % 3600;
          const mistLocalY = (((timeSec * (windVy * 0.65) + m * 600) % 2400) + 2400) % 2400;
          const mistX = Math.floor(minX / 3600) * 3600 + mistLocalX;
          const mistY = Math.floor(minY / 2400) * 2400 + mistLocalY + Math.sin(timeSec * 0.7 + m) * 45;
          ctx.beginPath();
          safeEllipse(ctx, mistX, mistY, mistW * 0.5, 75, mistAngle, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      if (weights.snow > 0.02) {
        // Multi-depth crystalline snowflake layers (batched alpha + single-stroke blizzard wind streaks)
        const snowLayers = [
          { count: Math.max(1, Math.round(performanceConfig.rainDensity / 100 * (105 + weights.blizzard * 95) * weights.snow)), fallSpeed: 45 + weights.blizzard * 40, r: 1.5, swayAmp: 8, swayFreq: 1.8, alpha: 0.42 * weights.snow, windMult: 0.85 },
          { count: Math.max(1, Math.round(performanceConfig.rainDensity / 100 * (72 + weights.blizzard * 68) * weights.snow)), fallSpeed: 65 + weights.blizzard * 55, r: 2.2, swayAmp: 16, swayFreq: 2.3, alpha: 0.58 * weights.snow, windMult: 0.95 },
          { count: Math.max(1, Math.round(performanceConfig.rainDensity / 100 * (28 + weights.blizzard * 26) * weights.snow)), fallSpeed: 90 + weights.blizzard * 75, r: 3.1, swayAmp: 24, swayFreq: 3.1, alpha: 0.76 * weights.snow, windMult: 1.00 }
        ];

        const crystal0 = GameRenderer.getSnowCrystalSprite(0);
        const crystal1 = GameRenderer.getSnowCrystalSprite(1);
        const doBlizzardStreaks = weights.blizzard > 0.15;
        const blizzardStreakLen = doBlizzardStreaks ? (12 + Math.min(38, windSpeed * 0.22)) * weights.blizzard : 0;
        const streakDx = normWx * blizzardStreakLen;
        const streakDy = normWy * blizzardStreakLen;
        const litFlakesX: number[] = [];
        const litFlakesY: number[] = [];
        const litFlakesSprite: number[] = [];
        const streakX: number[] = [];
        const streakY: number[] = [];

        const unlitSnowNightMult = Math.max(0.08, 1.0 - nightAlpha * 0.90);
        for (let l = 0; l < snowLayers.length; l++) {
          const layer = snowLayers[l];
          const baseFlakeR = layer.r * 1.45;
          const baseFlakeD = baseFlakeR * 2;
          const litFlakeR = layer.r * 1.3 * 1.45;
          const litFlakeD = litFlakeR * 2;
          const wOffX = (windVx * layer.windMult) * timeSec;
          const wOffY = (windVy * layer.windMult + layer.fallSpeed) * timeSec;

          litFlakesX.length = 0;
          litFlakesY.length = 0;
          litFlakesSprite.length = 0;
          streakX.length = 0;
          streakY.length = 0;

          // Draw all unlit flakes in this layer with a single globalAlpha state (attenuated by nightAlpha)
          ctx.globalAlpha = layer.alpha * unlitSnowNightMult;
          for (let s = 0; s < layer.count; s++) {
            const seed = (s * 137.49 + l * 83.71);
            const sX = (seed % 1) * WORLD_CELL;
            const sY = ((seed * 1.618) % 1) * WORLD_CELL;
            const sway = Math.sin(timeSec * layer.swayFreq + s) * layer.swayAmp;
            const swayX = perpWx * sway;
            const swayY = perpWy * sway;

            const localX = (((sX + wOffX + swayX) % WORLD_CELL) + WORLD_CELL) % WORLD_CELL;
            const localY = (((sY + wOffY + swayY) % WORLD_CELL) + WORLD_CELL) % WORLD_CELL;

            let flakeX = baseTileX + localX;
            if (flakeX < minX - 100) flakeX += WORLD_CELL;
            let flakeY = baseTileY + localY;
            if (flakeY < minY - 100) flakeY += WORLD_CELL;

            if (flakeX < minX - 24 || flakeX > maxX + 24 || flakeY < minY - 24 || flakeY > maxY + 24) {
              continue;
            }

            if (doBlizzardStreaks && (s % 3 === 0)) {
              streakX.push(flakeX);
              streakY.push(flakeY);
            }

            if (numHl > 0 && isPointInHeadlight(flakeX, flakeY)) {
              litFlakesX.push(flakeX);
              litFlakesY.push(flakeY);
              litFlakesSprite.push(s & 1);
            } else {
              const sprite = (s & 1) === 0 ? crystal0 : crystal1;
              ctx.drawImage(sprite, flakeX - baseFlakeR, flakeY - baseFlakeR, baseFlakeD, baseFlakeD);
            }
          }

          // Draw headlight-illuminated flakes in one globalAlpha batch
          if (litFlakesX.length > 0) {
            ctx.globalAlpha = 0.96;
            for (let k = 0; k < litFlakesX.length; k++) {
              const sprite = litFlakesSprite[k] === 0 ? crystal0 : crystal1;
              ctx.drawImage(sprite, litFlakesX[k] - litFlakeR, litFlakesY[k] - litFlakeR, litFlakeD, litFlakeD);
            }
          }

          // Batch all blizzard horizontal wind streaks for this layer into ONE stroke() call
          if (streakX.length > 0) {
            ctx.strokeStyle = 'rgba(240, 249, 255, 0.65)';
            ctx.globalAlpha = layer.alpha * 0.55 * weights.blizzard * unlitSnowNightMult;
            ctx.lineWidth = 0.9;
            ctx.beginPath();
            for (let k = 0; k < streakX.length; k++) {
              const sx = streakX[k];
              const sy = streakY[k];
              ctx.moveTo(sx, sy);
              ctx.lineTo(sx - streakDx, sy - streakDy);
            }
            ctx.stroke();
          }
        }
        ctx.globalAlpha = 1.0;
      }
    }

    // --- C. VOLUMETRIC LAYERED FOG (Anchored to world coordinates) ---
    if (weights.fog > 0.02) {
      const fogClusters = 8;
      const driftVx = world.wind ? (world.wind.vx * 0.35) : 16;
      const driftVy = world.wind ? (world.wind.vy * 0.35) : 5;
      const FOG_CELL = 2800;
      const baseFogX = Math.floor((minX - 300) / FOG_CELL) * FOG_CELL;
      const baseFogY = Math.floor((minY - 300) / FOG_CELL) * FOG_CELL;

      for (let f = 0; f < fogClusters; f++) {
        const seedX = ((f * 37.19) % 1);
        const seedY = ((f * 73.82) % 1);
        const clusterSpeed = 1.0 + (f % 3) * 0.15;

        const localX = (((seedX * FOG_CELL + timeSec * driftVx * clusterSpeed) % FOG_CELL) + FOG_CELL) % FOG_CELL;
        const localY = (((seedY * FOG_CELL + timeSec * driftVy * clusterSpeed + Math.sin(timeSec * 0.35 + f) * 45) % FOG_CELL) + FOG_CELL) % FOG_CELL;

        let fcx = baseFogX + localX;
        if (fcx < minX - 200) fcx += FOG_CELL;
        let fcy = baseFogY + localY;
        if (fcy < minY - 200) fcy += FOG_CELL;

        const radius = (180 + (f % 4) * 45) * (0.8 + weights.fog * 0.2);

        const fogGrad = ctx.createRadialGradient(fcx, fcy, 0, fcx, fcy, radius);
        const centerAlpha = (isFreezing ? 0.22 : 0.18) * weights.fog;
        const midAlpha = (isFreezing ? 0.10 : 0.08) * weights.fog;
        fogGrad.addColorStop(0, isFreezing ? `rgba(219, 234, 254, ${centerAlpha.toFixed(3)})` : `rgba(241, 245, 249, ${centerAlpha.toFixed(3)})`);
        fogGrad.addColorStop(0.55, isFreezing ? `rgba(226, 232, 240, ${midAlpha.toFixed(3)})` : `rgba(226, 232, 240, ${midAlpha.toFixed(3)})`);
        fogGrad.addColorStop(1, 'rgba(226, 232, 240, 0)');

        ctx.fillStyle = fogGrad;
        ctx.beginPath();
        ctx.arc(fcx, fcy, radius, 0, Math.PI * 2);
        ctx.fill();
      }

      // Headlight volumetric directional scatter cones through fog (no 70px circles over bumper)
      for (const veh of visibleVehicles) {
        if (isExcavatorVehicle(veh)) {
          if (!veh.headlightsOn && !veh.exWorkLightOn) continue;
          const exA = getExcavatorLightAnchors(veh, camera.angle);
          const cosH = Math.cos(exA.angle);
          const sinH = Math.sin(exA.angle);
          const peakA = 0.20 * weights.fog;
          this.drawEllipticalRadialGlow(
            ctx,
            exA.cabLampCenter.x + cosH * 65,
            exA.cabLampCenter.y + sinH * 65,
            exA.angle,
            82,
            34,
            [254, 243, 199],
            [253, 230, 138],
            peakA,
            peakA * 0.34,
            0.42
          );
          continue;
        }
        if (!veh.headlightsOn) continue;
        const cosH = Math.cos(veh.angle);
        const sinH = Math.sin(veh.angle);
        const fwdOffset = veh.length * 0.5 + 58;
        const peakA = 0.20 * weights.fog;
        this.drawEllipticalRadialGlow(
          ctx,
          veh.x + cosH * fwdOffset,
          veh.y + sinH * fwdOffset,
          veh.angle,
          82,
          36,
          [254, 243, 199],
          [253, 230, 138],
          peakA,
          peakA * 0.34,
          0.42
        );
      }
    }

    // --- D. PROCEDURAL LIGHTNING BOLT (In world space) ---
    if (hasLightning && world.lightningStrike && lightningFlashAlpha > 0.1) {
      this.renderLightningBolt(
        ctx,
        world.lightningStrike.startX,
        world.lightningStrike.startY,
        world.lightningStrike.endX,
        world.lightningStrike.endY,
        world.lightningStrike.seed,
        lightningFlashAlpha
      );
    }

    ctx.restore();
  }

  // --- PROCEDURAL BRANCHING LIGHTNING BOLT ---
  private renderLightningBolt(
    ctx: CanvasRenderingContext2D,
    startX: number,
    startY: number,
    endX: number,
    endY: number,
    seed: number,
    alpha: number
  ) {
    const safeAlpha = Number.isFinite(alpha) ? Math.max(0, Math.min(1, alpha)) : 0;
    const segments = 12;
    const points: { x: number; y: number }[] = [{ x: startX, y: startY }];

    let s = (seed * 1000 + 123) % 233280;
    const rnd = () => {
      s = (s * 9301 + 49297) % 233280;
      return s / 233280;
    };

    const branches: { start: { x: number; y: number }; pts: { x: number; y: number }[] }[] = [];

    for (let i = 1; i <= segments; i++) {
      const t = i / segments;
      const baseX = startX + (endX - startX) * t;
      const baseY = startY + (endY - startY) * t;
      const jitterAmount = (1 - Math.abs(t - 0.5) * 0.7) * 55;
      const jx = (rnd() - 0.5) * jitterAmount * 2;
      const jy = (rnd() - 0.5) * 20;
      const pt = { x: baseX + jx, y: baseY + jy };
      points.push(pt);

      // Branching fork chances
      if (i === 4 || i === 7) {
        const bPts: { x: number; y: number }[] = [pt];
        const bAngle = (rnd() - 0.5) * 1.3 + (endX > startX ? 0.35 : -0.35);
        let curBx = pt.x;
        let curBy = pt.y;
        for (let b = 0; b < 4; b++) {
          curBx += Math.sin(bAngle) * (26 + rnd() * 22) + (rnd() - 0.5) * 16;
          curBy += Math.cos(bAngle) * (22 + rnd() * 18);
          bPts.push({ x: curBx, y: curBy });
        }
        branches.push({ start: pt, pts: bPts });
      }
    }

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    // 1. Broad outer electric cyan halo
    ctx.strokeStyle = `rgba(147, 197, 253, ${safeAlpha * 0.35})`;
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.stroke();

    // 2. Mid ionized cyan glow
    ctx.strokeStyle = `rgba(186, 230, 253, ${safeAlpha * 0.75})`;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.stroke();

    // 3. Core hot white lightning arc
    ctx.strokeStyle = `rgba(255, 255, 255, ${safeAlpha * 0.98})`;
    ctx.lineWidth = 2.0;
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y);
    ctx.stroke();

    // Render branch forks
    for (const br of branches) {
      ctx.strokeStyle = `rgba(186, 230, 253, ${safeAlpha * 0.5})`;
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      ctx.moveTo(br.start.x, br.start.y);
      for (const p of br.pts) ctx.lineTo(p.x, p.y);
      ctx.stroke();

      ctx.strokeStyle = `rgba(255, 255, 255, ${safeAlpha * 0.85})`;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(br.start.x, br.start.y);
      for (const p of br.pts) ctx.lineTo(p.x, p.y);
      ctx.stroke();
    }

    // Ground strike impact flash
    const endPt = points[points.length - 1];
    const burstGrad = ctx.createRadialGradient(endPt.x, endPt.y, 2, endPt.x, endPt.y, 50);
    burstGrad.addColorStop(0, `rgba(255, 255, 255, ${safeAlpha * 0.95})`);
    burstGrad.addColorStop(0.3, `rgba(186, 230, 253, ${safeAlpha * 0.6})`);
    burstGrad.addColorStop(1, 'rgba(186, 230, 253, 0)');
    ctx.fillStyle = burstGrad;
    ctx.beginPath();
    ctx.arc(endPt.x, endPt.y, 50, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  // --- AI TELEMETRY & DEBUG VISUALIZER ---
  private renderAIDebugOverlay(world: GameWorld, visibleVehicles: Vehicle[]) {
    const ctx = this.ctx;

    // 1. Draw all road lanes & waypoint connection curves
    ctx.lineWidth = 1.5;
    for (const road of world.roads) {
      if (!road.lanePaths) continue;
      for (const lane of road.lanePaths) {
        if (lane.waypoints && lane.waypoints.length >= 2) {
          ctx.strokeStyle = 'rgba(59, 130, 246, 0.4)';
          ctx.beginPath();
          ctx.moveTo(lane.waypoints[0].x, lane.waypoints[0].y);
          for (let i = 1; i < lane.waypoints.length; i++) {
            ctx.lineTo(lane.waypoints[i].x, lane.waypoints[i].y);
          }
          ctx.stroke();
        }

        // Connections
        if (lane.connections) {
          for (const conn of lane.connections) {
            ctx.strokeStyle = conn.turnType === 'turnaround' ? 'rgba(236, 72, 153, 0.5)' : 'rgba(34, 197, 94, 0.4)';
            ctx.beginPath();
            ctx.moveTo(conn.pathWaypoints[0].x, conn.pathWaypoints[0].y);
            for (let i = 1; i < conn.pathWaypoints.length; i++) {
              ctx.lineTo(conn.pathWaypoints[i].x, conn.pathWaypoints[i].y);
            }
            ctx.stroke();
          }
        }
      }
    }

    // 2. Draw vehicle AI states, target vectors, and collision bubbles
    for (const v of visibleVehicles) {
      if (v.isPlayerControlled) continue;

      // Draw route waypoints
      if (v.routeWaypoints && v.routeWaypoints.length > 0) {
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(v.x, v.y);
        for (let wi = v.targetWaypointIndex; wi < v.routeWaypoints.length; wi++) {
          ctx.lineTo(v.routeWaypoints[wi].x, v.routeWaypoints[wi].y);
        }
        ctx.stroke();

        // Target waypoint point
        const twp = v.routeWaypoints[v.targetWaypointIndex];
        if (twp) {
          ctx.fillStyle = '#ef4444';
          ctx.beginPath();
          ctx.arc(twp.x, twp.y, 4, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Safety bubble
      ctx.strokeStyle = v.aiState === 'stopping_obstacle' ? 'rgba(239, 68, 68, 0.7)' : 'rgba(16, 185, 129, 0.4)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(v.x, v.y, (v.length + 20) * 0.5, 0, Math.PI * 2);
      ctx.stroke();

      // State label pill
      ctx.save();
      ctx.translate(v.x, v.y - v.length * 0.6 - 12);
      const stateColors: Record<string, string> = {
        driving: '#10b981',
        stopping_light: '#ef4444',
        yielding: '#f59e0b',
        in_intersection: '#8b5cf6',
        stopping_obstacle: '#f97316',
        reversing: '#ec4899',
        waiting: '#64748b',
        lane_changing: '#06b6d4',
        overtaking: '#a855f7',
        avoiding_obstacle: '#3b82f6',
        evading: '#e11d48'
      };
      const pillColor = stateColors[v.aiState] || '#64748b';
      const labelText = `#${v.id.slice(-3)} ${v.aiState.toUpperCase()} (${Math.round(v.speed * PX_S_TO_SPEED_KMH)}km/h)`;
      ctx.font = 'bold 9px monospace';
      const textW = ctx.measureText(labelText).width;

      ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
      ctx.fillRect(-textW / 2 - 4, -7, textW + 8, 14);
      ctx.strokeStyle = pillColor;
      ctx.lineWidth = 1;
      ctx.strokeRect(-textW / 2 - 4, -7, textW + 8, 14);

      ctx.fillStyle = pillColor;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(labelText, 0, 0);
      ctx.restore();
    }
  }

  private renderGpsRoute(world: GameWorld, player: Player) {
    if (!world.gpsPath || world.gpsPath.length < 2 || !world.gpsDestination) return;
    const ctx = this.ctx;
    const path = world.gpsPath;

    ctx.save();

    // 1. Draw glowing neon cyan route path on road surface
    ctx.strokeStyle = '#06b6d4'; // Cyan
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = '#22d3ee';
    ctx.shadowBlur = performanceConfig.enableSoftShadowBlur ? 15 : 0;
    ctx.globalAlpha = 0.65;

    ctx.beginPath();
    ctx.moveTo(path[0].x, path[0].y);
    for (let i = 1; i < path.length; i++) {
      ctx.lineTo(path[i].x, path[i].y);
    }
    ctx.stroke();

    // Inner animated white dashed centerline
    const dashOffset = (visualDateNow() / 20) % 30;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.setLineDash([16, 14]);
    ctx.lineDashOffset = -dashOffset;
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.shadowBlur = 0;
    ctx.globalAlpha = 1.0;

    // 2. Render Destination Flag Pin at target
    const dest = world.gpsDestination;
    const pulse = (visualDateNow() % 1200) / 1200;

    ctx.save();
    ctx.translate(dest.x, dest.y);

    // Target ground ring
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, 25 + pulse * 20, 0, Math.PI * 2);
    ctx.stroke();

    // Floating pin
    ctx.fillStyle = '#0284c7';
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    ctx.restore();
  }

  private renderCloudShadows(
    world: GameWorld,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    nightAlpha: number
  ) {
    if (!performanceConfig.enableCloudShadows) return;
    // Fades during night: sunlight-cast cloud shadows naturally vanish after dusk
    const daylight = Math.max(0, 1.0 - nightAlpha * 1.25);
    if (daylight <= 0.01) return;

    const weights = getEffectiveWeatherWeights(world);
    const baseAlpha = weights.cloudShadowAlpha * daylight;
    if (baseAlpha <= 0.004) return;

    const scaleMult = weights.cloudShadowScale;
    const ctx = this.ctx;
    const timeSec = visualPerfNow() * 0.001;

    // Atmospheric upper wind drift (slow, majestic movement across the world)
    const windVx = world.wind ? (world.wind.vx * 0.35) : 24;
    const windVy = world.wind ? (world.wind.vy * 0.35) : 7;
    const MAP_W = 54000;
    const MAP_H = 32000;

    ctx.save();
    for (let c = 0; c < this.cloudShadows.length; c++) {
      const cluster = this.cloudShadows[c];
      const maxRadius = cluster.baseScale * scaleMult;

      // Pure continuous coordinates advancing smoothly with high-altitude atmospheric wind
      const cx = (((cluster.baseX + timeSec * windVx * cluster.speedMult) % MAP_W) + MAP_W) % MAP_W;
      const cy = (((cluster.baseY + timeSec * windVy * cluster.speedMult) % MAP_H) + MAP_H) % MAP_H;

      // Viewport culling against bounding radius
      if (cx + maxRadius < minX || cx - maxRadius > maxX || cy + maxRadius < minY || cy - maxRadius > maxY) {
        continue;
      }

      // Draw each organic puff with a soft, feathered radial penumbra gradient
      for (let l = 0; l < cluster.lobes.length; l++) {
        const lobe = cluster.lobes[l];
        const lx = cx + lobe.relX * scaleMult;
        const ly = cy + lobe.relY * scaleMult;
        const lr = lobe.radius * scaleMult;

        if (lx + lr < minX || lx - lr > maxX || ly + lr < minY || ly - lr > maxY) {
          continue;
        }

        const lobeAlpha = baseAlpha * lobe.opacityMultiplier;
        const grad = ctx.createRadialGradient(lx, ly, 0, lx, ly, lr);
        grad.addColorStop(0, `rgba(15, 23, 42, ${lobeAlpha.toFixed(3)})`);
        grad.addColorStop(0.55, `rgba(15, 23, 42, ${(lobeAlpha * 0.55).toFixed(3)})`);
        grad.addColorStop(1, 'rgba(15, 23, 42, 0)');

        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(lx, ly, lr, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private renderDetachedParts(
    ctx: CanvasRenderingContext2D,
    world: GameWorld,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number
  ) {
    if (!world.detachedParts || world.detachedParts.length === 0) return;

    for (const part of world.detachedParts) {
      if (part.x < minX - 100 || part.x > maxX + 100 || part.y < minY - 100 || part.y > maxY + 100) {
        continue;
      }

      ctx.save();
      ctx.translate(part.x, part.y);
      ctx.rotate(part.angle);

      // Drop shadow for 2.5D elevation
      ctx.fillStyle = 'rgba(15, 23, 42, 0.40)';
      ctx.beginPath();
      ctx.ellipse(2, 3, part.length * 0.5, part.width * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Metallic body panel fill matching vehicle paint color
      ctx.fillStyle = part.color || '#64748b';
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.35;

      ctx.beginPath();
      if (part.partType === 'hood') {
        // Tapered hood profile
        ctx.moveTo(part.length * 0.5, 0);
        ctx.lineTo(part.length * 0.45, part.width * 0.45);
        ctx.lineTo(-part.length * 0.45, part.width * 0.5);
        ctx.lineTo(-part.length * 0.45, -part.width * 0.5);
        ctx.lineTo(part.length * 0.45, -part.width * 0.45);
      } else if (part.partType === 'bumper_front' || part.partType === 'bumper_rear') {
        // Rounded bumper strip
        ctx.roundRect(-part.length * 0.5, -part.width * 0.5, part.length, part.width, 2.5);
      } else {
        // Door panel
        ctx.rect(-part.length * 0.5, -part.width * 0.5, part.length, part.width);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Metallic stress specular ridge highlights on crumpled regions
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(-part.length * 0.35, -part.width * 0.25);
      ctx.lineTo(part.length * 0.35, part.width * 0.25);
      ctx.stroke();

      // Ambient occlusion deep crease shadow
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
      ctx.beginPath();
      ctx.moveTo(-part.length * 0.35 + 2, -part.width * 0.25 + 1);
      ctx.lineTo(part.length * 0.35 + 2, part.width * 0.25 + 1);
      ctx.stroke();

      // Severed hinge bracket marks
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-part.length * 0.5 - 1.5, -1.8, 1.8, 3.6);

      ctx.restore();
    }
  }
}
