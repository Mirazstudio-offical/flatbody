/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// --- ASTRONOMICAL GREGORIAN CALENDAR & SEASONAL CLIMATE SIMULATION ---
// First-principles physical model:
// 1. Gregorian Calendar with astronomical leap years (год % 4, % 100, % 400).
// 2. Continuous solar declination & seasonal daylight length (photoperiod).
// 3. Realistic continental temperate thermodynamics (Зима, Весна, Лето, Осень).
// 4. Dynamic seasonal meteorology: barometric pressure, snow, blizzard, rain, fog.

import { WeatherType } from './types';

export type Season = 'winter' | 'spring' | 'summer' | 'autumn';

export interface GameCalendarState {
  year: number;          // e.g. 2026
  month: number;         // 1..12
  day: number;           // 1..31
  timeHour: number;      // 0.0 .. 23.999
  season: Season;
  dayOfYear: number;     // 1..365 (or 366 in leap year)
  dayOfWeek: number;     // 1 = Понедельник .. 7 = Воскресенье
  isLeapYear: boolean;
  sunriseHour: number;   // Calculated from solar declination
  sunsetHour: number;    // Calculated from solar declination
  daylightHours: number; // Duration of daylight
}

export interface ClimateAtmosphere {
  temperature: number;      // Current ambient temperature in °C
  surfaceTemp: number;      // Ground/asphalt surface temperature in °C
  humidity: number;         // Relative humidity 0..100%
  pressureHpa: number;      // Atmospheric pressure in hPa (standard 1013.25)
  pressureMmHg: number;     // Pressure in mmHg (standard 760)
  solarIntensity: number;   // 0.0 (night) to 1.0 (high noon clear sun)
  isFreezing: boolean;      // temperature <= 0°C
  isSnowCovered: boolean;   // ground snow persistence
}

export const MONTH_DAYS_NORMAL = [0, 31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
export const MONTH_DAYS_LEAP   = [0, 31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export const MONTH_NAMES_NOMINATIVE = [
  '',
  'Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь',
  'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'
];

export const MONTH_NAMES_GENITIVE = [
  '',
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'
];

export const DAY_OF_WEEK_SHORT = ['', 'ПН', 'ВТ', 'СР', 'ЧТ', 'ПТ', 'СБ', 'ВС'];
export const DAY_OF_WEEK_FULL = [
  '',
  'Понедельник', 'Вторник', 'Среда', 'Четверг', 'Пятница', 'Суббота', 'Воскресенье'
];

/**
 * Checks if the specified year is a leap year according to astronomical Gregorian calendar rules.
 * A year is leap if divisible by 4, except end-of-century years which must be divisible by 400.
 */
export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
}

/**
 * Returns number of days in the specified month (1-12) for the given year.
 */
export function getDaysInMonth(year: number, month: number): number {
  const table = isLeapYear(year) ? MONTH_DAYS_LEAP : MONTH_DAYS_NORMAL;
  if (month < 1 || month > 12) return 31;
  return table[month];
}

/**
 * Computes day of the year (1 to 365/366).
 */
export function getDayOfYear(year: number, month: number, day: number): number {
  const table = isLeapYear(year) ? MONTH_DAYS_LEAP : MONTH_DAYS_NORMAL;
  let doy = 0;
  for (let m = 1; m < month; m++) {
    doy += table[m];
  }
  return doy + day;
}

/**
 * Calculates Day of the Week (1 = Monday ... 7 = Sunday) using Sakamoto's algorithm.
 */
export function getDayOfWeekNumber(year: number, month: number, day: number): number {
  const t = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
  const y = month < 3 ? year - 1 : year;
  const dow = (y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) + t[month - 1] + day) % 7;
  return dow === 0 ? 7 : dow;
}

/**
 * Returns astronomical season for the given month.
 */
export function getSeasonForMonth(month: number): Season {
  if (month === 12 || month === 1 || month === 2) return 'winter';
  if (month >= 3 && month <= 5) return 'spring';
  if (month >= 6 && month <= 8) return 'summer';
  return 'autumn';
}

/**
 * Calculates solar declination, day length, sunrise, and sunset times
 * for latitude 55° N (temperate continental zone, e.g. Central European / Russian latitude).
 */
export function calculateSolarEphemeris(dayOfYear: number, isLeap: boolean): {
  sunriseHour: number;
  sunsetHour: number;
  daylightHours: number;
  solarDeclinationDeg: number;
} {
  const totalDays = isLeap ? 366 : 365;
  // Earth axial tilt is 23.44°
  // Day 355 / 356 is winter solstice (min declination -23.44°)
  // Day 172 / 173 is summer solstice (max declination +23.44°)
  const fractionalYear = ((2 * Math.PI) / totalDays) * (dayOfYear + 10);
  const declinationRad = -23.44 * (Math.PI / 180) * Math.cos(fractionalYear);
  const declinationDeg = declinationRad * (180 / Math.PI);

  const latitudeRad = 55.0 * (Math.PI / 180);

  // Hour angle formula: cos(w0) = -tan(lat) * tan(dec)
  let cosHourAngle = -Math.tan(latitudeRad) * Math.tan(declinationRad);
  cosHourAngle = Math.max(-1.0, Math.min(1.0, cosHourAngle));

  const hourAngleRad = Math.acos(cosHourAngle);
  const hourAngleDeg = hourAngleRad * (180 / Math.PI);

  // Solar daylight hours = 2 * (w0 / 15°)
  const daylightHours = (2 * hourAngleDeg) / 15.0;

  // Local solar noon is at 12:30 (accounting for standard civil time zone offset)
  const solarNoon = 12.5;
  const halfDay = daylightHours / 2.0;

  const sunriseHour = Math.max(3.5, Math.min(9.5, solarNoon - halfDay));
  const sunsetHour = Math.max(15.5, Math.min(22.5, solarNoon + halfDay));

  return {
    sunriseHour,
    sunsetHour,
    daylightHours,
    solarDeclinationDeg: declinationDeg
  };
}

/**
 * Creates default initial calendar state: Thursday, October 8, 2026, 10:00.
 */
export function createInitialCalendarState(
  year: number = 2026,
  month: number = 10,
  day: number = 8,
  timeHour: number = 10.0
): GameCalendarState {
  const leap = isLeapYear(year);
  const doy = getDayOfYear(year, month, day);
  const dow = getDayOfWeekNumber(year, month, day);
  const season = getSeasonForMonth(month);
  const ephemeris = calculateSolarEphemeris(doy, leap);

  return {
    year,
    month,
    day,
    timeHour: ((timeHour % 24) + 24) % 24,
    season,
    dayOfYear: doy,
    dayOfWeek: dow,
    isLeapYear: leap,
    sunriseHour: ephemeris.sunriseHour,
    sunsetHour: ephemeris.sunsetHour,
    daylightHours: ephemeris.daylightHours
  };
}

/**
 * Advances the astronomical calendar by a given amount of in-game hours.
 * Automatically wraps days, months, and leap years according to strict physical time laws.
 */
export function advanceCalendar(
  current: GameCalendarState,
  deltaHours: number
): { calendar: GameCalendarState; wrappedDays: number } {
  let newHour = current.timeHour + deltaHours;
  let wrappedDays = 0;

  let y = current.year;
  let m = current.month;
  let d = current.day;

  while (newHour >= 24.0) {
    newHour -= 24.0;
    wrappedDays++;
    d++;

    const maxDays = getDaysInMonth(y, m);
    if (d > maxDays) {
      d = 1;
      m++;
      if (m > 12) {
        m = 1;
        y++;
      }
    }
  }

  while (newHour < 0.0) {
    newHour += 24.0;
    wrappedDays--;
    d--;

    if (d < 1) {
      m--;
      if (m < 1) {
        m = 12;
        y--;
      }
      d = getDaysInMonth(y, m);
    }
  }

  const leap = isLeapYear(y);
  const doy = getDayOfYear(y, m, d);
  const dow = getDayOfWeekNumber(y, m, d);
  const season = getSeasonForMonth(m);
  const ephemeris = calculateSolarEphemeris(doy, leap);

  return {
    wrappedDays,
    calendar: {
      year: y,
      month: m,
      day: d,
      timeHour: newHour,
      season,
      dayOfYear: doy,
      dayOfWeek: dow,
      isLeapYear: leap,
      sunriseHour: ephemeris.sunriseHour,
      sunsetHour: ephemeris.sunsetHour,
      daylightHours: ephemeris.daylightHours
    }
  };
}

/**
 * Smooth multi-day deterministic synoptic temperature anomaly (°C).
 * Models passing cyclones and anticyclones so continental winters include both
 * thaws (+1..+3°C) and deep cold snaps (-20..-25°C), and autumns have Indian summers.
 */
export function getSynopticTempAnomaly(
  year: number,
  dayOfYear: number,
  timeHour: number,
  season: Season
): number {
  const continuousDay = (year - 2026) * 365.2425 + dayOfYear + timeHour / 24;
  // Reference Oct 8, 2026 (day 281.4) near neutral so default autumn start stays mild (~+9..+11°C)
  const rel = continuousDay - 281.4;
  const w1 = Math.sin((rel * 2 * Math.PI) / 14.3);
  const w2 = Math.sin((rel * 2 * Math.PI) / 8.7 + 1.15);
  const w3 = Math.sin((rel * 2 * Math.PI) / 27.5 - 0.6);
  const combined = w1 * 0.48 + w2 * 0.30 + w3 * 0.22; // roughly -1..+1
  const amp = season === 'winter' ? 11.5 : season === 'summer' ? 6.5 : 6.0;
  return combined * amp;
}

function getWeatherAtmosphereTarget(
  weather: WeatherType,
  baseTemp: number,
  diurnalCycle: number
): { temp: number; humidity: number; pressureHpa: number; solarFactor: number } {
  switch (weather) {
    case 'clear':
      return {
        temp: baseTemp + (diurnalCycle > 0 ? 2.2 : -2.2),
        humidity: Math.max(35, 62 - diurnalCycle * 18),
        pressureHpa: 1022.0,
        solarFactor: 1.0,
      };
    case 'overcast':
      return {
        temp: baseTemp - (diurnalCycle > 0 ? 1.8 : -1.4),
        humidity: 78,
        pressureHpa: 1010.0,
        solarFactor: 0.35,
      };
    case 'drizzle':
      return {
        temp: baseTemp - 1.2,
        humidity: 90,
        pressureHpa: 1006.0,
        solarFactor: 0.24,
      };
    case 'rain':
      return {
        temp: baseTemp - 2.2,
        humidity: 95,
        pressureHpa: 1002.0,
        solarFactor: 0.20,
      };
    case 'storm':
      return {
        temp: baseTemp - 3.8,
        humidity: 98,
        pressureHpa: 994.0,
        solarFactor: 0.08,
      };
    case 'fog':
      return {
        temp: baseTemp - 1.2,
        humidity: 99,
        pressureHpa: 1014.0,
        solarFactor: 0.30,
      };
    case 'snow':
      // Gentle cooling in real winter/transition; clamp only if manually forced on a warm summer day
      return {
        temp: baseTemp > 3.5 ? Math.min(1.5, baseTemp - 1.5) : baseTemp - 1.0,
        humidity: 88,
        pressureHpa: 1007.0,
        solarFactor: 0.24,
      };
    case 'blizzard':
      // Strong arctic advection; clamp only if manually forced in warm weather
      return {
        temp: baseTemp > 0.5 ? Math.min(-3.5, baseTemp - 5.0) : baseTemp - 4.2,
        humidity: 92,
        pressureHpa: 992.0,
        solarFactor: 0.08,
      };
  }
}

/**
 * Computes realistic thermodynamic atmosphere parameters based on calendar day, solar position, and weather.
 * Optionally blends smoothly between previousWeather and weather across weatherTransition (0..1).
 */
export function calculateClimateAtmosphere(
  calendar: GameCalendarState,
  weather: WeatherType = 'clear',
  previousWeather?: WeatherType,
  weatherTransition: number = 1.0
): ClimateAtmosphere {
  const doy = calendar.dayOfYear;
  const hour = calendar.timeHour;

  // 1. Annual Base Temperature Wave (Continental Temperate Climate):
  // Mid-January (doy ~15): -12°C baseline; Mid-July (doy ~196): +22°C baseline
  const annualAngle = ((2 * Math.PI) / (calendar.isLeapYear ? 366 : 365)) * (doy - 105);
  const annualBaseTemp = 5.0 + 17.0 * Math.sin(annualAngle);

  // Smooth multi-day synoptic wave (winter thaws & cold snaps, Indian summer, etc.)
  const synopticAnomaly = getSynopticTempAnomaly(calendar.year, doy, hour, calendar.season);

  // 2. Diurnal Solar Modulation (peak ~14:30 - 15:00, min near dawn)
  const diurnalCycle = Math.sin(((hour - 8.5) / 24) * 2 * Math.PI);
  const amplitude = calendar.season === 'summer' ? 6.5 : (calendar.season === 'winter' ? 3.2 : 4.8);
  const baseTemp = annualBaseTemp + synopticAnomaly + diurnalCycle * amplitude;

  // 3. Meteorological Front Effects (smoothly interpolated during weather transitions)
  const currTarget = getWeatherAtmosphereTarget(weather, baseTemp, diurnalCycle);
  const rawProgress = Math.max(0, Math.min(1, weatherTransition));
  const useBlend = Boolean(previousWeather && previousWeather !== weather && rawProgress < 1.0);
  const smoothT = useBlend ? rawProgress * rawProgress * (3 - 2 * rawProgress) : 1.0;
  const prevTarget = useBlend ? getWeatherAtmosphereTarget(previousWeather!, baseTemp, diurnalCycle) : currTarget;

  const temp = prevTarget.temp * (1 - smoothT) + currTarget.temp * smoothT;
  const humidity = prevTarget.humidity * (1 - smoothT) + currTarget.humidity * smoothT;
  // Subtle synoptic barometric correlation with temperature anomaly
  const synopticPressureOffset = synopticAnomaly * 0.45;
  const pressureHpa = (prevTarget.pressureHpa * (1 - smoothT) + currTarget.pressureHpa * smoothT) + synopticPressureOffset;
  const solarFactor = prevTarget.solarFactor * (1 - smoothT) + currTarget.solarFactor * smoothT;

  // 4. Thermal Solar Intensity (0.0 at night to ~1.0 at clear summer noon, lower in winter at 55°N)
  let solarIntensity = 0.0;
  if (hour >= calendar.sunriseHour && hour <= calendar.sunsetHour) {
    const sunProgress = (hour - calendar.sunriseHour) / (calendar.sunsetHour - calendar.sunriseHour);
    const totalDays = calendar.isLeapYear ? 366 : 365;
    const decRad = -23.44 * (Math.PI / 180) * Math.cos(((2 * Math.PI) / totalDays) * (doy + 10));
    const maxElevRad = Math.max(0.18, (Math.PI / 2) - Math.abs(55.0 * (Math.PI / 180) - decRad));
    // Normalize relative to summer solstice noon at 55°N (~58.4° -> sin ≈ 0.852)
    const seasonalElevScale = Math.max(0.26, Math.min(1.0, Math.sin(maxElevRad) / 0.852));
    solarIntensity = Math.sin(sunProgress * Math.PI) * solarFactor * seasonalElevScale;
  }

  const roundedTemp = Math.round(temp * 10) / 10;
  const isFreezing = roundedTemp <= 0;

  // Surface temperature (asphalt warms up under sun, radiates cold on clear nights)
  let surfaceTemp = roundedTemp;
  if (solarIntensity > 0.08) {
    const clearWeight = weather === 'clear' ? 1.0 : weather === 'overcast' ? 0.35 : 0.15;
    surfaceTemp += solarIntensity * (4.0 + 4.5 * clearWeight);
  } else if (weather === 'clear' && solarIntensity <= 0.05) {
    // Clear night radiative cooling drops pavement slightly below air temp
    surfaceTemp -= 0.8;
  } else if (isFreezing) {
    surfaceTemp -= 0.4;
  }

  const isSnowCovered = calendar.season === 'winter' && roundedTemp < 2.0;

  return {
    temperature: roundedTemp,
    surfaceTemp: Math.round(surfaceTemp * 10) / 10,
    humidity: Math.round(Math.max(20, Math.min(100, humidity))),
    pressureHpa: Math.round(pressureHpa * 10) / 10,
    pressureMmHg: Math.round((pressureHpa * 0.750062) * 10) / 10,
    solarIntensity,
    isFreezing,
    isSnowCovered
  };
}

/**
 * Returns physically suitable weather types for the specified calendar state and temperature.
 * Permits realistic rare freezing rain/drizzle near -3.5..0.5°C, and blocks warm storms in freezing weather.
 */
export function getSeasonalWeatherProbabilities(
  calendar: GameCalendarState,
  temperature: number
): { weather: WeatherType; weight: number }[] {
  const season = calendar.season;
  const isDeepFrost = temperature <= -3.5;
  const isFreezingBand = temperature > -3.5 && temperature <= 0.5;
  const isWetSnowZone = temperature > 0.5 && temperature <= 2.4;

  if (isDeepFrost) {
    return [
      { weather: 'clear', weight: 32 },
      { weather: 'overcast', weight: 30 },
      { weather: 'snow', weight: 26 },
      { weather: 'blizzard', weight: 8 },
      { weather: 'fog', weight: 4 }
    ];
  }

  if (isFreezingBand) {
    const band: { weather: WeatherType; weight: number }[] = [
      { weather: 'overcast', weight: 32 },
      { weather: 'snow', weight: 34 },
      { weather: 'clear', weight: 16 },
      { weather: 'fog', weight: 8 },
      { weather: 'drizzle', weight: 6 }, // rare freezing drizzle -> black ice
      { weather: 'blizzard', weight: temperature <= -1.5 ? 4 : 0 }
    ];
    return band.filter((x) => x.weight > 0);
  }

  if (isWetSnowZone) {
    return [
      { weather: 'overcast', weight: 36 },
      { weather: 'snow', weight: 22 },
      { weather: 'drizzle', weight: 18 },
      { weather: 'fog', weight: 12 },
      { weather: 'clear', weight: 12 }
    ];
  }

  switch (season) {
    case 'winter':
      return [
        { weather: 'overcast', weight: 42 },
        { weather: 'drizzle', weight: 24 },
        { weather: 'fog', weight: 18 },
        { weather: 'clear', weight: 16 }
      ];

    case 'spring':
      return [
        { weather: 'clear', weight: 40 },
        { weather: 'overcast', weight: 25 },
        { weather: 'drizzle', weight: 15 },
        { weather: 'rain', weight: 12 },
        { weather: 'fog', weight: 8 }
      ];

    case 'summer':
      return [
        { weather: 'clear', weight: 52 },
        { weather: 'overcast', weight: 18 },
        { weather: 'rain', weight: 16 },
        { weather: 'storm', weight: 14 }
      ];

    case 'autumn':
      return [
        { weather: 'overcast', weight: 35 },
        { weather: 'drizzle', weight: 22 },
        { weather: 'rain', weight: 18 },
        { weather: 'fog', weight: 15 },
        { weather: 'clear', weight: 10 }
      ];
  }
}

const WEATHER_MARKOV_ALLOWED: Record<WeatherType, Partial<Record<WeatherType, number>>> = {
  clear:    { clear: 0.4, overcast: 1.0, fog: 0.45 },
  overcast: { clear: 0.75, overcast: 0.35, fog: 0.45, drizzle: 0.85, rain: 0.65, snow: 0.90 },
  fog:      { clear: 0.65, overcast: 0.85, drizzle: 0.45, snow: 0.30 },
  drizzle:  { overcast: 1.0, fog: 0.50, rain: 0.70, snow: 0.60, drizzle: 0.25 },
  rain:     { overcast: 0.85, drizzle: 0.95, storm: 0.60, rain: 0.30, snow: 0.30 },
  storm:    { rain: 1.0, overcast: 0.55, drizzle: 0.25 },
  snow:     { overcast: 0.95, blizzard: 0.55, fog: 0.25, drizzle: 0.25, snow: 0.35 },
  blizzard: { snow: 1.0, overcast: 0.45 },
};

/**
 * Returns realistic next-weather probabilities conditioned on currentWeather
 * so weather fronts build and dissipate gradually (never clear -> storm or blizzard -> clear).
 */
export function getTransitionWeatherProbabilities(
  calendar: GameCalendarState,
  temperature: number,
  currentWeather: WeatherType
): { weather: WeatherType; weight: number }[] {
  const seasonal = getSeasonalWeatherProbabilities(calendar, temperature);
  const allowed = WEATHER_MARKOV_ALLOWED[currentWeather] || {};
  const filtered: { weather: WeatherType; weight: number }[] = [];

  for (const item of seasonal) {
    const mult = allowed[item.weather];
    if (!mult || mult <= 0) continue;
    // Extra physical guards
    if (item.weather === 'storm' && temperature < 8.0) continue;
    if (item.weather === 'blizzard' && temperature > -1.5) continue;
    if (item.weather === 'rain' && temperature < -0.5) continue;
    filtered.push({ weather: item.weather, weight: item.weight * mult });
  }

  if (filtered.length === 0) {
    // Safe physical fallback: step through overcast
    return [{ weather: 'overcast', weight: 1 }];
  }
  return filtered;
}

/**
 * Picks a meteorologically coherent next weather state using Markov transitions.
 */
export function pickNextSeasonalWeather(
  calendar: GameCalendarState,
  temperature: number,
  currentWeather: WeatherType
): WeatherType {
  const list = getTransitionWeatherProbabilities(calendar, temperature, currentWeather);
  const total = list.reduce((sum, item) => sum + item.weight, 0);
  let r = Math.random() * total;
  for (const item of list) {
    if (r <= item.weight) return item.weather;
    r -= item.weight;
  }
  return list[0]?.weather ?? 'overcast';
}

/**
 * Computes realistic initial ground hydrology & snowpack when starting a new game or jumping to a specific calendar date.
 * Importantly, dry frosty winter roads are NOT permanently ice-glazed: real black ice (roadIceLevel)
 * starts near 0 on clear/overcast days and appears from freezing rain/drizzle, blizzards, or freezing fog.
 */
export function getInitialSurfaceHydrologyForCalendar(
  calendar: GameCalendarState,
  weather: WeatherType
): {
  surfaceWetness: number;
  soilMoisture: number;
  snowCover: number;
  roadSnowCover: number;
  slushLevel: number;
  roadIceLevel: number;
  iceFreezeProgress: number;
} {
  const atmo = calculateClimateAtmosphere(calendar, weather);
  const isRaining = weather === 'rain' || weather === 'storm' || weather === 'drizzle';
  const isSnowing = weather === 'snow' || weather === 'blizzard';
  const isFreezingPrecip = isRaining && atmo.surfaceTemp <= 0.0;

  let snowCover = 0;
  let roadSnowCover = 0;
  if (calendar.season === 'winter') {
    const isMildThaw = atmo.temperature > 1.5;
    if (calendar.month === 12 && calendar.day <= 10) {
      snowCover = isMildThaw ? 0.14 : 0.25 + (calendar.day / 10) * 0.35;
      roadSnowCover = isSnowing ? 0.18 : 0.04;
    } else {
      snowCover = isMildThaw ? 0.42 : 0.78;
      // Urban roads are normally cleared/treated when no active blizzard/snowfall
      if (weather === 'blizzard') {
        roadSnowCover = 0.56;
      } else if (weather === 'snow') {
        roadSnowCover = atmo.surfaceTemp > 0.0 ? 0.12 : 0.28;
      } else if (isMildThaw) {
        roadSnowCover = 0.03;
      } else {
        roadSnowCover = 0.06;
      }
    }
  } else if (calendar.month === 3 && calendar.day <= 15 && atmo.temperature < 3.0) {
    snowCover = Math.max(0, 0.35 * (1 - calendar.day / 18));
    roadSnowCover = isSnowing ? 0.12 : 0.02;
  } else if (isSnowing) {
    snowCover = atmo.surfaceTemp <= 0.5 ? 0.18 : 0.06;
    roadSnowCover = atmo.surfaceTemp <= -1.0 ? 0.14 : 0.03;
  }

  let surfaceWetness = 0;
  let soilMoisture = 0.12;
  if (isRaining) {
    surfaceWetness = weather === 'storm' ? 0.95 : weather === 'rain' ? 0.80 : 0.50;
    soilMoisture = weather === 'storm' ? 0.95 : weather === 'rain' ? 0.85 : 0.60;
  } else if (isSnowing && atmo.surfaceTemp > -1.0) {
    surfaceWetness = 0.48;
    soilMoisture = 0.55;
  } else if (weather === 'fog' && !atmo.isFreezing) {
    surfaceWetness = 0.14;
    soilMoisture = 0.30;
  } else if (snowCover > 0.1 && atmo.surfaceTemp > 0.5) {
    surfaceWetness = 0.36;
    soilMoisture = 0.62;
  }

  const slushLevel = (isSnowing && atmo.surfaceTemp > -1.2 && atmo.surfaceTemp < 2.5)
    ? 0.42
    : (snowCover > 0.08 && atmo.surfaceTemp > 0.2 && atmo.surfaceTemp < 3.5 ? 0.26 : 0);

  let roadIceLevel = 0.0;
  if (isFreezingPrecip) {
    // Classic freezing rain / freezing drizzle glaze
    roadIceLevel = weather === 'rain' || weather === 'storm' ? 0.82 : 0.58;
  } else if (weather === 'blizzard' && atmo.surfaceTemp <= -1.0) {
    roadIceLevel = 0.22;
  } else if (weather === 'fog' && atmo.surfaceTemp <= -0.5) {
    // Light patchy rime from freezing fog
    roadIceLevel = 0.18;
  } else if (weather === 'snow' && atmo.surfaceTemp <= -1.5) {
    roadIceLevel = 0.05;
  }

  // iceFreezeProgress tracks standing water (rivers/puddles), separate from asphalt roadIceLevel
  const iceFreezeProgress = atmo.isFreezing ? (atmo.temperature < -2.0 ? 1.0 : 0.55) : 0.0;

  return {
    surfaceWetness,
    soilMoisture,
    snowCover,
    roadSnowCover,
    slushLevel,
    roadIceLevel,
    iceFreezeProgress
  };
}

/**
 * Picks a realistic random weather type according to seasonal weights.
 */
export function pickRandomSeasonalWeather(
  calendar: GameCalendarState,
  temperature: number
): WeatherType {
  const list = getSeasonalWeatherProbabilities(calendar, temperature);
  const total = list.reduce((sum, item) => sum + item.weight, 0);
  let r = Math.random() * total;
  for (const item of list) {
    if (r <= item.weight) return item.weather;
    r -= item.weight;
  }
  return 'clear';
}

/**
 * Formats game time as HH:MM.
 */
export function formatGameTime(timeHour: number): string {
  const safe = ((timeHour % 24) + 24) % 24;
  const h = Math.floor(safe);
  const m = Math.floor((safe - h) * 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Formats game date in Russian according to the requested style:
 * - 'short': "08.10.2026"
 * - 'medium': "8 окт 2026, Чт"
 * - 'full': "Четверг, 8 октября 2026 г."
 * - 'dashboard': "ЧТ 08.10.26"
 */
export function formatGameDate(
  calendar: GameCalendarState,
  style: 'short' | 'medium' | 'full' | 'dashboard' = 'full'
): string {
  const { year, month, day, dayOfWeek } = calendar;
  const dStr = String(day).padStart(2, '0');
  const mStr = String(month).padStart(2, '0');
  const dowShort = DAY_OF_WEEK_SHORT[dayOfWeek] || '';
  const dowFull = DAY_OF_WEEK_FULL[dayOfWeek] || '';
  const monthGen = MONTH_NAMES_GENITIVE[month] || '';

  switch (style) {
    case 'short':
      return `${dStr}.${mStr}.${year}`;
    case 'dashboard':
      return `${dowShort} ${dStr}.${mStr}.${String(year).slice(-2)}`;
    case 'medium':
      return `${day} ${monthGen.slice(0, 3)} ${year}, ${dowShort}`;
    case 'full':
    default:
      return `${dowFull}, ${day} ${monthGen} ${year} г.`;
  }
}

/**
 * Returns Russian name for the specified season.
 */
export function getRussianSeasonName(season: Season): string {
  switch (season) {
    case 'winter': return 'Зима';
    case 'spring': return 'Весна';
    case 'summer': return 'Лето';
    case 'autumn': return 'Осень';
  }
}

/**
 * Universal query function to determine if the world environment is sub-zero freezing.
 */
export function isWorldFreezing(world: any, timeHour?: number): boolean {
  if (world && typeof world.outsideTemp === 'number' && Number.isFinite(world.outsideTemp)) {
    return world.outsideTemp <= 0;
  }
  const hour = typeof timeHour === 'number' && Number.isFinite(timeHour)
    ? timeHour
    : (world && typeof world.timeHour === 'number' && Number.isFinite(world.timeHour) ? world.timeHour : 12);
  const cal = world?.calendar || createInitialCalendarState(2026, 10, 8, hour);
  const atmo = calculateClimateAtmosphere(
    cal,
    world?.weather || 'clear',
    world?.previousWeather,
    typeof world?.weatherTransition === 'number' ? world.weatherTransition : 1.0
  );
  return atmo.isFreezing || atmo.surfaceTemp <= 0;
}

/**
 * Returns human-readable meteorological description in Russian.
 */
export function getRussianWeatherDescription(
  weather: WeatherType,
  isFreezing: boolean,
  temperatureC?: number
): string {
  const cold = typeof temperatureC === 'number' ? temperatureC <= 0 : isFreezing;
  const wetSnow = typeof temperatureC === 'number' ? temperatureC > 0.3 : !isFreezing;
  switch (weather) {
    case 'clear':
      return cold ? 'Ясно • Мороз' : 'Ясно • Солнечно';
    case 'overcast':
      return cold ? 'Пасмурно • Мороз' : 'Пасмурно';
    case 'drizzle':
      return cold ? 'Переохлаждённая морось • Гололёд' : 'Сырая морось';
    case 'rain':
      return cold ? 'Ледяной дождь • Гололёд' : 'Обложной дождь';
    case 'storm':
      return cold ? 'Ледяной шторм' : 'Грозовой шторм';
    case 'fog':
      return cold ? 'Морозный туман • Изморозь' : 'Густой туман';
    case 'snow':
      return wetSnow ? 'Мокрый снег' : 'Снегопад';
    case 'blizzard':
      return 'Метель • Буран';
  }
}

export type RoadConditionCode = 'dry' | 'wet' | 'snow' | 'slush' | 'ice';

export interface RoadConditionInfo {
  code: RoadConditionCode;
  label: string;
}

/**
 * Classifies actual physical road surface condition strictly from road-layer state
 * (never reports black ice solely because standing water is frozen).
 */
export function describeRoadCondition(state: {
  roadIceLevel?: number;
  roadSnowCover?: number;
  slushLevel?: number;
  surfaceWetness?: number;
  outsideTemp?: number;
}): RoadConditionInfo {
  const ice = state.roadIceLevel ?? 0;
  const snow = state.roadSnowCover ?? 0;
  const slush = state.slushLevel ?? 0;
  const wet = state.surfaceWetness ?? 0;
  const temp = state.outsideTemp ?? 10;

  if (ice > 0.45) {
    return { code: 'ice', label: 'Гололёд' };
  }
  if (ice > 0.16) {
    return { code: 'ice', label: 'Местами гололедица' };
  }
  if (slush > 0.20) {
    return { code: 'slush', label: 'Мокрый снег и слякоть' };
  }
  if (snow > 0.35) {
    return { code: 'snow', label: 'Плотный снежный накат' };
  }
  if (snow > 0.14) {
    return { code: 'snow', label: 'Местами снег на покрытии' };
  }
  if (wet > 0.14) {
    return { code: 'wet', label: 'Мокрый асфальт' };
  }
  if (temp <= -0.5) {
    return { code: 'dry', label: 'Сухой промороженный асфальт' };
  }
  return { code: 'dry', label: 'Сухое дорожное покрытие' };
}
