/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { WeatherType, GameWorld } from './types';
import {
  calculateClimateAtmosphere,
  createInitialCalendarState,
  getInitialSurfaceHydrologyForCalendar,
} from './calendarSystem';

export interface WeatherWeights {
  rain: number;              // 0.0 to 1.0 - liquid precipitation droplet count & streaks
  snow: number;              // 0.0 to 1.0 - falling snow particles
  fog: number;               // 0.0 to 1.0 - volumetric ground mist & headlights fog halos
  overcast: number;          // 0.0 to 1.0 - cloud cover & ambient sky dimming
  storm: number;             // 0.0 to 1.0 - thunderhead darkness & lightning strikes
  drizzle: number;           // 0.0 to 1.0 - fine mist droplets
  blizzard: number;          // 0.0 to 1.0 - arctic snow gales
  clear: number;             // 0.0 to 1.0 - direct sunlight & sky clarity
  cloudShadowAlpha: number;  // 0.0 to 0.35 - opacity of cloud shadows on ground
  cloudShadowScale: number;  // 0.8 to 1.8 - size multiplier for cloud masses
  effectiveGrip: number;     // 0.22 to 1.0 - surface tire adhesion factor (no double-multiplication)
  isWetSurface: boolean;     // whether asphalt has active or residual wet film
  surfaceWetness: number;    // 0.0 to 1.0 - persistent asphalt moisture film
  soilMoisture: number;      // 0.0 to 1.0 - persistent offroad soil/mud saturation
  snowCover: number;         // 0.0 to 1.0 - accumulated snow on grass/earth/roofs
  roadSnowCover: number;     // 0.0 to 1.0 - accumulated snow on asphalt/pavement
  slushLevel: number;        // 0.0 to 1.0 - wet first-snow slush on roads
  roadIceLevel: number;      // 0.0 to 1.0 - real black/glaze ice film on asphalt
  iceFreezeProgress: number; // 0.0 (liquid) -> 0.5 (crust) -> 1.0 (solid ice) for rivers & puddles
}

interface RawWeatherProfile {
  rain: number;
  snow: number;
  fog: number;
  overcast: number;
  storm: number;
  drizzle: number;
  blizzard: number;
  clear: number;
  cloudShadowAlpha: number;
  cloudShadowScale: number;
  grip: number;
  isWet: boolean;
}

export function getRawWeatherProfile(weather: WeatherType, isFreezing: boolean = false): RawWeatherProfile {
  switch (weather) {
    case 'storm':
      return {
        rain: 1.0,
        snow: 0.0,
        fog: 0.05,
        overcast: 1.0,
        storm: 1.0,
        drizzle: 0.0,
        blizzard: 0.0,
        clear: 0.0,
        cloudShadowAlpha: 0.28,
        cloudShadowScale: 1.6,
        grip: 0.62,
        isWet: true
      };
    case 'rain':
      return {
        rain: 0.75,
        snow: 0.0,
        fog: 0.0,
        overcast: 0.85,
        storm: 0.0,
        drizzle: 0.0,
        blizzard: 0.0,
        clear: 0.0,
        cloudShadowAlpha: 0.16,
        cloudShadowScale: 1.2,
        grip: isFreezing ? 0.48 : 0.74,
        isWet: true
      };
    case 'drizzle':
      return {
        rain: 0.35,
        snow: 0.0,
        fog: 0.20,
        overcast: 0.70,
        storm: 0.0,
        drizzle: 0.85,
        blizzard: 0.0,
        clear: 0.0,
        cloudShadowAlpha: 0.12,
        cloudShadowScale: 1.1,
        grip: isFreezing ? 0.58 : 0.86,
        isWet: true
      };
    case 'blizzard':
      return {
        rain: 0.0,
        snow: 1.0,
        fog: 0.30,
        overcast: 1.0,
        storm: 0.5,
        drizzle: 0.0,
        blizzard: 1.0,
        clear: 0.0,
        cloudShadowAlpha: 0.10,
        cloudShadowScale: 1.3,
        grip: 0.46,
        isWet: false
      };
    case 'snow':
      return {
        rain: 0.0,
        snow: 0.65,
        fog: 0.0,
        overcast: 0.75,
        storm: 0.0,
        drizzle: 0.0,
        blizzard: 0.0,
        clear: 0.0,
        cloudShadowAlpha: 0.08,
        cloudShadowScale: 1.1,
        grip: 0.66,
        isWet: !isFreezing
      };
    case 'fog':
      return {
        rain: 0.0,
        snow: 0.0,
        fog: 1.0,
        overcast: 0.55,
        storm: 0.0,
        drizzle: 0.0,
        blizzard: 0.0,
        clear: 0.05,
        cloudShadowAlpha: 0.04,
        cloudShadowScale: 1.0,
        grip: isFreezing ? 0.90 : 0.97,
        isWet: false
      };
    case 'overcast':
      return {
        rain: 0.0,
        snow: 0.0,
        fog: 0.0,
        overcast: 0.60,
        storm: 0.0,
        drizzle: 0.0,
        blizzard: 0.0,
        clear: 0.20,
        cloudShadowAlpha: 0.18,
        cloudShadowScale: 1.25,
        grip: 1.0,
        isWet: false
      };
    case 'clear':
    default:
      return {
        rain: 0.0,
        snow: 0.0,
        fog: 0.0,
        overcast: 0.0,
        storm: 0.0,
        drizzle: 0.0,
        blizzard: 0.0,
        clear: 1.0,
        cloudShadowAlpha: 0.07,
        cloudShadowScale: 1.0,
        grip: 1.0,
        isWet: false
      };
  }
}

/**
 * Ensures persistent hydrology & snowpack fields exist on GameWorld (lazy initialization).
 */
export function ensureWorldSurfaceHydrology(world: GameWorld): void {
  if (
    typeof world.surfaceWetness === 'number' &&
    typeof world.soilMoisture === 'number' &&
    typeof world.snowCover === 'number' &&
    typeof world.roadSnowCover === 'number' &&
    typeof world.slushLevel === 'number' &&
    typeof world.roadIceLevel === 'number' &&
    typeof world.iceFreezeProgress === 'number'
  ) {
    return;
  }
  const cal = world.calendar || createInitialCalendarState(2026, 10, 8, typeof world.timeHour === 'number' ? world.timeHour : 12);
  const init = getInitialSurfaceHydrologyForCalendar(cal, world.weather || 'clear');
  if (typeof world.surfaceWetness !== 'number') world.surfaceWetness = init.surfaceWetness;
  if (typeof world.soilMoisture !== 'number') world.soilMoisture = init.soilMoisture;
  if (typeof world.snowCover !== 'number') world.snowCover = init.snowCover;
  if (typeof world.roadSnowCover !== 'number') world.roadSnowCover = init.roadSnowCover;
  if (typeof world.slushLevel !== 'number') world.slushLevel = init.slushLevel;
  if (typeof world.roadIceLevel !== 'number') world.roadIceLevel = init.roadIceLevel;
  if (typeof world.iceFreezeProgress !== 'number') world.iceFreezeProgress = init.iceFreezeProgress;
}

/**
 * Advances real-time thermodynamic ground hydrology, post-rain drying inertia,
 * first-snow selective accumulation / slush / meltwater generation, cold-road snow clearing,
 * and physically grounded black-ice formation (only from liquid/slush refreezing, freezing rain,
 * or light freezing-fog rime — never purely because dry winter air is below 0°C).
 */
export function updateSurfaceHydrologyAndSnow(world: GameWorld, dt: number): void {
  if (!world || dt <= 0) return;
  ensureWorldSurfaceHydrology(world);

  const clampedDt = Math.min(0.25, dt);
  const cal = world.calendar || createInitialCalendarState(2026, 10, 8, typeof world.timeHour === 'number' ? world.timeHour : 12);
  const current = (world.weather as WeatherType) || 'clear';
  const previous = (world.previousWeather as WeatherType) || current;
  const rawProgress = world.weatherTransition !== undefined ? world.weatherTransition : 1.0;
  const progress = Math.max(0, Math.min(1, rawProgress));
  const atmo = calculateClimateAtmosphere(cal, current, previous, progress);
  const outsideTemp = typeof world.outsideTemp === 'number' && Number.isFinite(world.outsideTemp)
    ? world.outsideTemp
    : atmo.temperature;
  // Asphalt stays slightly warmer than air under sun/urban heat, colder on clear nights
  const asphaltTemp = outsideTemp + (atmo.surfaceTemp - atmo.temperature);
  const grassTemp = outsideTemp - (atmo.solarIntensity < 0.05 ? 0.8 : 0.0) + atmo.solarIntensity * 2.2;
  const rawHumidity = typeof world.humidity === 'number' && Number.isFinite(world.humidity) ? world.humidity : atmo.humidity;
  const humidity = rawHumidity <= 1.0 && rawHumidity > 0 ? rawHumidity * 100 : rawHumidity;
  const windSpeed = world.wind ? (world.wind.speed * (world.wind.gust ?? 1.0)) : 12;

  const t = progress * progress * (3 - 2 * progress);
  const currProf = getRawWeatherProfile(current, outsideTemp <= 0);
  const prevProf = getRawWeatherProfile(previous, outsideTemp <= 0);
  const rainRate = prevProf.rain * (1 - t) + currProf.rain * t;
  const drizzleRate = prevProf.drizzle * (1 - t) + currProf.drizzle * t;
  const snowRate = prevProf.snow * (1 - t) + currProf.snow * t;
  const fogRate = prevProf.fog * (1 - t) + currProf.fog * t;
  const blizzardRate = prevProf.blizzard * (1 - t) + currProf.blizzard * t;

  let surfaceWetness = world.surfaceWetness ?? 0;
  let soilMoisture = world.soilMoisture ?? 0;
  let snowCover = world.snowCover ?? 0;
  let roadSnowCover = world.roadSnowCover ?? 0;
  let slushLevel = world.slushLevel ?? 0;
  let roadIceLevel = world.roadIceLevel ?? 0;
  let iceFreeze = world.iceFreezeProgress ?? 0;

  // --- 1. STANDING WATER FREEZE / THAW PHASE (for rivers & puddles, NOT dry asphalt!) ---
  if (outsideTemp <= 0.0 || asphaltTemp <= -0.2) {
    const frostDepth = Math.max(0.35, Math.abs(Math.min(outsideTemp, asphaltTemp)));
    const freezeRate = 0.016 + Math.min(0.048, frostDepth * 0.0045);
    iceFreeze = Math.min(1.0, iceFreeze + freezeRate * clampedDt);
  } else {
    const thawHeat = Math.max(0.25, outsideTemp + atmo.solarIntensity * 4.0);
    const thawRate = 0.012 + Math.min(0.055, thawHeat * 0.004);
    iceFreeze = Math.max(0.0, iceFreeze - thawRate * clampedDt);
  }

  // --- 2. SNOW ACCUMULATION, SELECTIVE STICKING, SLUSH, MELTING & COLD CLEARING ---
  let meltwaterFlux = 0;

  if (snowRate > 0.02) {
    // Grass, roofs & open soil cool faster and catch first snow earlier than warm urban asphalt
    if (grassTemp > 2.4) {
      meltwaterFlux += snowRate * 0.014;
    } else if (grassTemp > -0.3) {
      const stickFactor = Math.max(0.12, (2.4 - grassTemp) / 2.7);
      snowCover = Math.min(1.0, snowCover + snowRate * (0.0045 + blizzardRate * 0.004) * stickFactor * clampedDt);
      meltwaterFlux += snowRate * (1.0 - stickFactor * 0.55) * 0.012;
      slushLevel = Math.min(1.0, slushLevel + snowRate * 0.018 * clampedDt);
    } else {
      const accRate = (0.0055 + blizzardRate * 0.0065) * snowRate;
      snowCover = Math.min(1.0, snowCover + accRate * clampedDt);
    }

    if (asphaltTemp > 1.2) {
      meltwaterFlux += snowRate * 0.016;
      slushLevel = Math.min(1.0, slushLevel + snowRate * 0.014 * clampedDt);
      roadSnowCover = Math.max(0, roadSnowCover - 0.005 * clampedDt);
    } else if (asphaltTemp > -1.0) {
      const roadStick = Math.max(0.10, (1.2 - asphaltTemp) / 2.2);
      roadSnowCover = Math.min(0.58, roadSnowCover + snowRate * (0.0026 + blizzardRate * 0.003) * roadStick * clampedDt);
      slushLevel = Math.min(1.0, slushLevel + snowRate * 0.018 * clampedDt);
      meltwaterFlux += snowRate * 0.007;
    } else {
      // Cold road below -1°C: snow accumulates steadily up to compacted cap
      const maxRoadSnow = blizzardRate > 0.2 ? 0.88 : 0.62;
      roadSnowCover = Math.min(maxRoadSnow, roadSnowCover + snowRate * (0.0038 + blizzardRate * 0.0052) * clampedDt);
      if (asphaltTemp < -2.5 && slushLevel > 0) {
        const frozenSlush = Math.min(slushLevel, 0.012 * clampedDt);
        slushLevel -= frozenSlush;
        roadIceLevel = Math.min(0.95, roadIceLevel + frozenSlush * 0.65);
      }
    }
  } else {
    // No active snowfall: melt snow if surface warms above freezing or gets strong sun
    const grassMeltDrive = Math.max(0, (grassTemp - 0.2) + atmo.solarIntensity * 2.4);
    if (snowCover > 0 && grassMeltDrive > 0.05) {
      const meltStep = Math.min(snowCover, grassMeltDrive * 0.00055 * clampedDt);
      snowCover -= meltStep;
      // Off-road/roof snowmelt runs off as meltwater/moisture instead of flooding asphalt with slush
      meltwaterFlux += meltStep * 6.0;
    }

    const roadMeltDrive = Math.max(0, (asphaltTemp - 0.0) + atmo.solarIntensity * 3.8);
    if (roadSnowCover > 0 && roadMeltDrive > 0.05) {
      const roadMeltStep = Math.min(roadSnowCover, roadMeltDrive * 0.0012 * clampedDt);
      roadSnowCover -= roadMeltStep;
      meltwaterFlux += roadMeltStep * 10.0;
      slushLevel = Math.min(0.90, slushLevel + roadMeltStep * 2.5);
    } else if (roadSnowCover > 0.02) {
      // Cold dry asphalt clears gradually via traffic dispersion, road wind & sublimation
      const windBlow = Math.min(0.0018, windSpeed * 0.00004);
      const sunSubl = atmo.solarIntensity * 0.0009;
      const trafficClear = 0.0011;
      const dryClearRate = trafficClear + windBlow + sunSubl;
      roadSnowCover = Math.max(0, roadSnowCover - dryClearRate * clampedDt);
    }

    // Slush either drains/melts above freezing or refreezes into rough ice below -0.5°C
    if (slushLevel > 0) {
      if (asphaltTemp < -0.5) {
        const freezeFactor = Math.min(1.8, Math.max(0.4, Math.abs(asphaltTemp) * 0.35));
        const frozenSlush = Math.min(slushLevel, 0.011 * freezeFactor * clampedDt);
        slushLevel -= frozenSlush;
        roadIceLevel = Math.min(0.95, roadIceLevel + frozenSlush * 0.72);
      } else {
        const slushDrain = 0.004 + Math.max(0, asphaltTemp) * 0.0024 + atmo.solarIntensity * 0.006;
        const drained = Math.min(slushLevel, slushDrain * clampedDt);
        slushLevel -= drained;
        meltwaterFlux += drained * 0.85;
      }
    }
  }

  // --- 3. RAIN WETTING & CLIMATE-DRIVEN POST-RAIN DRYING INERTIA ---
  if (rainRate > 0.02) {
    surfaceWetness = Math.min(1.0, surfaceWetness + rainRate * 0.032 * clampedDt);
    soilMoisture = Math.min(1.0, soilMoisture + rainRate * 0.026 * clampedDt);
    if (snowCover > 0 && asphaltTemp > 0.2) {
      const wash = Math.min(snowCover, rainRate * 0.0065 * clampedDt);
      snowCover -= wash;
      meltwaterFlux += wash * 4.0;
    }
    if (roadSnowCover > 0 && asphaltTemp > 0.2) {
      const roadWash = Math.min(roadSnowCover, rainRate * 0.011 * clampedDt);
      roadSnowCover -= roadWash;
      slushLevel = Math.min(0.90, slushLevel + roadWash * 1.8);
    }
  }

  if (meltwaterFlux > 0) {
    surfaceWetness = Math.min(1.0, surfaceWetness + meltwaterFlux * clampedDt);
    soilMoisture = Math.min(1.0, soilMoisture + meltwaterFlux * 1.15 * clampedDt);
  }

  // --- 4. REAL BLACK ICE / GLAZE FORMATION & SUBLIMATION ---
  const freezingRainActive = (rainRate > 0.05 || drizzleRate > 0.05) && asphaltTemp <= 0.0;
  const freezingFogActive = fogRate > 0.35 && asphaltTemp <= -0.5;
  if (freezingRainActive) {
    // Supercooled liquid drops freeze on contact into clear glaze ice
    const glazeRate = (rainRate * 0.036 + drizzleRate * 0.022) * Math.min(1.5, Math.max(0.5, Math.abs(asphaltTemp) * 0.35 + 0.5));
    roadIceLevel = Math.min(1.0, roadIceLevel + glazeRate * clampedDt);
  } else if (asphaltTemp <= 0.0 && surfaceWetness > 0.06) {
    // Existing wet film freezes into black ice (classic evening refreeze after thaw/rain)
    const frostPower = Math.min(2.0, Math.max(0.35, Math.abs(asphaltTemp) * 0.32));
    const filmFreeze = Math.min(surfaceWetness, (0.012 + surfaceWetness * 0.014) * frostPower * clampedDt);
    surfaceWetness -= filmFreeze;
    roadIceLevel = Math.min(1.0, roadIceLevel + filmFreeze * 0.92);
  } else if (freezingFogActive && roadIceLevel < 0.30) {
    // Freezing fog deposits thin patchy hoarfrost/rime, never a solid skating rink
    const rimeRate = fogRate * 0.0045;
    roadIceLevel = Math.min(0.30, roadIceLevel + rimeRate * clampedDt);
  } else if (asphaltTemp > 0.2) {
    // Above freezing: glaze melts back into liquid wet film
    if (roadIceLevel > 0) {
      const meltDrive = (asphaltTemp - 0.1) + atmo.solarIntensity * 3.8;
      const melted = Math.min(roadIceLevel, (0.004 + meltDrive * 0.0038) * clampedDt);
      roadIceLevel -= melted;
      surfaceWetness = Math.min(1.0, surfaceWetness + melted * 0.78);
    }
  } else if (roadIceLevel > 0 && surfaceWetness <= 0.06) {
    // Dry cold weather: ice gradually sublimates and wears away under traffic & sun
    const sublRate = 0.0014 + atmo.solarIntensity * 0.0022 + Math.min(0.0012, windSpeed * 0.00003);
    roadIceLevel = Math.max(0, roadIceLevel - sublRate * clampedDt);
  }

  // --- 5. EVAPORATION WHEN NOT ACTIVELY RAINING ---
  if (rainRate <= 0.05) {
    const tempFactor = outsideTemp <= 0
      ? 0.22
      : Math.max(0.20, Math.min(2.4, 0.25 + outsideTemp * 0.065));
    const sunFactor = 1.0 + atmo.solarIntensity * 1.55;
    const humFactor = Math.max(0.14, 1.0 - (humidity / 112.0));
    const windFactor = 1.0 + Math.min(1.4, windSpeed * 0.012);

    const asphaltDryRate = 0.0022 * tempFactor * sunFactor * humFactor * windFactor;
    if (asphaltTemp > 0.0) {
      surfaceWetness = Math.max(0, surfaceWetness - asphaltDryRate * clampedDt);
    } else {
      // Moisture sublimates slowly when frozen
      surfaceWetness = Math.max(0, surfaceWetness - asphaltDryRate * 0.45 * clampedDt);
    }

    const soilDryRate = asphaltDryRate * 0.28;
    soilMoisture = Math.max(0.05, soilMoisture - soilDryRate * clampedDt);
  }

  world.surfaceWetness = Math.max(0, Math.min(1, surfaceWetness));
  world.soilMoisture = Math.max(0, Math.min(1, soilMoisture));
  world.snowCover = Math.max(0, Math.min(1, snowCover));
  world.roadSnowCover = Math.max(0, Math.min(1, roadSnowCover));
  world.slushLevel = Math.max(0, Math.min(1, slushLevel));
  world.roadIceLevel = Math.max(0, Math.min(1, roadIceLevel));
  world.iceFreezeProgress = Math.max(0, Math.min(1, iceFreeze));
}

/**
 * Calculates continuous, smooth, atmospheric weather blending weights
 * combined with persistent surface hydrology (wetness, snowpack, slush, real road ice).
 */
export function getEffectiveWeatherWeights(
  world: Partial<GameWorld>,
  isFreezing: boolean = false
): WeatherWeights {
  const current = (world.weather as WeatherType) || 'clear';
  const previous = (world.previousWeather as WeatherType) || current;
  const rawProgress = world.weatherTransition !== undefined ? world.weatherTransition : 1.0;
  const progress = Math.max(0, Math.min(1, rawProgress));

  const t = progress * progress * (3 - 2 * progress);

  const currProf = getRawWeatherProfile(current, isFreezing);
  const prevProf = (progress >= 1.0 || previous === current) ? currProf : getRawWeatherProfile(previous, isFreezing);
  const wPrev = (progress >= 1.0 || previous === current) ? 0.0 : (1.0 - t);
  const wCurr = (progress >= 1.0 || previous === current) ? 1.0 : t;

  const rain = prevProf.rain * wPrev + currProf.rain * wCurr;
  const snow = prevProf.snow * wPrev + currProf.snow * wCurr;
  const fog = prevProf.fog * wPrev + currProf.fog * wCurr;
  const overcast = prevProf.overcast * wPrev + currProf.overcast * wCurr;
  const storm = prevProf.storm * wPrev + currProf.storm * wCurr;
  const drizzle = prevProf.drizzle * wPrev + currProf.drizzle * wCurr;
  const blizzard = prevProf.blizzard * wPrev + currProf.blizzard * wCurr;
  const clear = prevProf.clear * wPrev + currProf.clear * wCurr;
  const cloudShadowAlpha = prevProf.cloudShadowAlpha * wPrev + currProf.cloudShadowAlpha * wCurr;
  const cloudShadowScale = prevProf.cloudShadowScale * wPrev + currProf.cloudShadowScale * wCurr;
  const rawWeatherGrip = prevProf.grip * wPrev + currProf.grip * wCurr;

  // Persistent surface state (falls back cleanly for partial world objects)
  const fallbackWinter = world.calendar?.season === 'winter' || world.season === 'winter';
  const surfaceWetness = typeof world.surfaceWetness === 'number'
    ? world.surfaceWetness
    : (rain > 0.05 ? Math.min(1, rain * 0.9) : 0);
  const soilMoisture = typeof world.soilMoisture === 'number'
    ? world.soilMoisture
    : surfaceWetness;
  const snowCover = typeof world.snowCover === 'number'
    ? world.snowCover
    : (fallbackWinter ? 0.78 : 0);
  const roadSnowCover = typeof world.roadSnowCover === 'number'
    ? world.roadSnowCover
    : (fallbackWinter ? (snow > 0.2 ? 0.28 : 0.06) : 0);
  const slushLevel = typeof world.slushLevel === 'number'
    ? world.slushLevel
    : 0;
  const roadIceLevel = typeof world.roadIceLevel === 'number'
    ? world.roadIceLevel
    : ((isFreezing && (rain > 0.1 || drizzle > 0.2)) ? 0.65 : 0);
  const iceFreezeProgress = typeof world.iceFreezeProgress === 'number'
    ? world.iceFreezeProgress
    : (isFreezing ? 1.0 : 0.0);

  // Realistic, single-pass asphalt grip factors (no double-multiplication!):
  // 1. Liquid wet film (1.0 dry -> 0.72 soaked asphalt)
  const wetGrip = 1.0 - surfaceWetness * 0.28;
  // 2. Road snow: cold dry snow grips better (~0.58) than wet melting snow near 0°C (~0.44)
  const snowPenaltyScale = isFreezing ? 0.42 : 0.56;
  const roadSnowGrip = 1.0 - Math.min(0.60, roadSnowCover * snowPenaltyScale);
  // 3. Wet slush (~0.54 at full slush)
  const slushGrip = 1.0 - slushLevel * 0.46;
  // 4. Actual black/glaze ice on asphalt ONLY (dry frosty air alone gives 1.0!)
  const blackIceGrip = 1.0 - Math.min(0.76, roadIceLevel * 0.76);

  const persistentGrip = Math.min(wetGrip, roadSnowGrip, slushGrip, blackIceGrip);
  const effectiveGrip = Math.max(0.22, Math.min(rawWeatherGrip, persistentGrip));

  const isWetSurface =
    rain > 0.05 ||
    surfaceWetness > 0.10 ||
    slushLevel > 0.08 ||
    (snow > 0.05 && !isFreezing);

  return {
    rain,
    snow,
    fog,
    overcast,
    storm,
    drizzle,
    blizzard,
    clear,
    cloudShadowAlpha,
    cloudShadowScale,
    effectiveGrip,
    isWetSurface,
    surfaceWetness,
    soilMoisture,
    snowCover,
    roadSnowCover,
    slushLevel,
    roadIceLevel,
    iceFreezeProgress,
  };
}
