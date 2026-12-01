import { isPtoOn } from '../ptoSystem';
import React, { useState } from 'react';
import { Vehicle, CarType, WeatherType, GameCalendarState } from '../types';
import { getVehicleRequiredKeyType } from '../items';
import { formatGameDate, getRussianSeasonName } from '../calendarSystem';
import { useKeybinds, formatKeyCode } from '../keybinds';
import { 
  Fuel, 
  Thermometer, 
  Droplet, 
  ArrowLeft, 
  ArrowRight, 
  AlertTriangle, 
  Lightbulb, 
  Power, 
  ChevronDown, 
  ChevronUp,
  Gauge,
  Zap,
  ShieldAlert,
  Clock,
  Compass,
  Activity,
  Key,
  Lock,
  Unlock,
  Car,
  Calendar,
  Snowflake
} from 'lucide-react';
import { sound } from '../audio';
import { TaxiFleetSystem } from '../taxiSystem';
import { getOutsideTemperature } from '../physics';
import { getTerrainSlope } from '../terrainElevation';
import { 
  getVehicleDiffCapabilities, 
  cycleVehicleDiffLock,
  getVehicleTurnSignalDynamicState,
  getVehicleTurnSignalConfig
} from '../vehicleHelpers';

export type DashboardTheme = 'sport' | 'truck' | 'retro' | 'emergency' | 'luxury';

export type TripComputerMode = 'eco' | 'range' | 'trip' | 'sys' | 'tank' | 'gbo';

export function getVehicleDashboardTheme(type?: CarType): DashboardTheme {
  if (!type) return 'luxury';
  
  switch (type) {
    case 'supercar':
    case 'sports':
    case 'muscle':
    case 'muscle_classic':
    case 'hatch_hot':
    case 'coupe_gt':
    case 'moto_sport':
      return 'sport';

    case 'truck_zil_dump':
    case 'truck_semi':
    case 'truck_water':
    case 'truck_flatbed':
    case 'gazelle_old':
    case 'gazelle_business':
    case 'delivery_truck':
    case 'bus':
    case 'bus_minibus':
    case 'pickup':
    case 'offroad_hardcore':
    case 'tractor_mtz82':
    case 'tractor_mtz80':
    case 'tractor_mtz80_old':
    case 'excavator_ek12':
      return 'truck';

    case 'retro_bubble':
    case 'classic_compact':
    case 'micro_car':
    case 'sedan_classic':
    case 'wagon_classic':
    case 'liftback_tavria':
    case 'hatch_samara':
    case 'sedan_samara':
    case 'sedan_nexia':
    case 'moto_izh_jupiter':
    case 'moto_ural_sidecar':
    case 'moto_jawa350':
    case 'moto_chopper':
    case 'moped_soviet':
      return 'retro';

    case 'sedan_luxury':
    case 'suv_luxury':
    case 'wagon_modern':
    case 'wagon_allroad':
    case 'crossover_compact':
    case 'suv':
    case 'suv_classic_box':
    case 'van':
    case 'van_camper':
    case 'van_cargo_old':
    case 'sedan':
    case 'sedan_compact':
    case 'hatchback':
    default:
      return 'luxury';
  }
}

interface SpeedometerHUDProps {
  vehicle: Vehicle | null;
  speedKmh: number;
  /** Changes on every throttled HUD update; forces a re-read of mutable engine data (RPM, temps, fuel). */
  hudTick?: number;
  gear: 'P' | 'D' | 'R' | string;
  isDrifting?: boolean;
  isHandbraking?: boolean;
  playerTurnSignal?: 'none' | 'left' | 'right' | 'hazard';
  playerHeadlightMode?: 'off' | 'low' | 'high';
  timeHour?: number;
  calendar?: GameCalendarState;
  weather?: WeatherType;
  onToggleTurnSignal?: (signal: 'left' | 'right' | 'hazard') => void;
  onToggleHeadlights?: () => void;
  onToggleEngine?: () => void;
  onOpenRadialMenu?: () => void;
  onSelectGear?: (gear: 'P' | 'R' | 'N' | 'D' | number | string) => void;
  onTakeOutKey?: () => void;
  onInsertKey?: (keyType: 'gold' | 'iron') => void;
  hasKeysInInventory?: ('gold' | 'iron')[];
  onToggleDiffLock?: () => void;
  onToggleAxleDiffLock?: (axle: 'center' | 'rear' | 'front') => void;
  isMobileTouch?: boolean;
}

export const SpeedometerHUD: React.FC<SpeedometerHUDProps> = ({
  vehicle,
  speedKmh,
  hudTick: _hudTick,
  gear,
  isDrifting = false,
  isHandbraking = false,
  playerTurnSignal = 'none',
  playerHeadlightMode = 'off',
  timeHour = 12.0,
  calendar,
  weather = 'clear',
  onToggleTurnSignal,
  onToggleHeadlights,
  onToggleEngine,
  onOpenRadialMenu,
  onSelectGear,
  onTakeOutKey,
  onInsertKey,
  hasKeysInInventory = [],
  onToggleDiffLock,
  onToggleAxleDiffLock,
  isMobileTouch = false
}) => {
  const [isMinimized, setIsMinimized] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return isMobileTouch || window.innerWidth < 900;
    }
    return false;
  });
  const [tripMode, setTripMode] = useState<TripComputerMode>('eco');
  const kb = useKeybinds();
  const kLbl = (a: keyof typeof kb) => formatKeyCode(kb[a]);

  if (!vehicle) return null;

  const carType = vehicle.type;
  const theme = getVehicleDashboardTheme(carType);
  const eng = vehicle.engineState;
  const fuel = vehicle.fuelSystem;

  // Real-time sensor values
  const currentRPM = eng?.engineRunning ? Math.round(eng.engineRPM || 800) : 0;
  const coolantTemp = Math.round(eng?.temperature ?? 88);
  const oilPressure = Math.round(eng?.oilPressure ?? (eng?.oilLevel ?? 90));

  const isLpgRunning = !!(vehicle.hasGBO && fuel?.gboActive !== false && (fuel?.gboLevel ?? 0) > 0 && coolantTemp >= 40);
  const fuelLevel = Math.round(isLpgRunning ? (fuel?.gboLevel ?? 100) : (fuel?.tankLevel ?? 75));
  const isEngineRunning = !!eng?.engineRunning;
  const isStalled = !!eng?.isStalled || !!eng?.engineStalled;
  const batteryCharge = Math.round(eng?.batteryCharge ?? 100);

  // Modern On-Board Computer (Trip Computer / БК) Calculations
  let tankCapacityLiters = isLpgRunning ? (fuel?.gboCapacity ?? 42) : (fuel?.tankCapacity || 55);
  let baseAvgConsumption = isLpgRunning ? 9.2 : 7.8; // LPG consumption is ~18% higher by volume
  if (!isLpgRunning) {
    if (theme === 'sport') {
      tankCapacityLiters = fuel?.tankCapacity || 68;
      baseAvgConsumption = 12.5;
    } else if (theme === 'truck') {
      tankCapacityLiters = fuel?.tankCapacity || 180;
      baseAvgConsumption = vehicle.type === 'truck_semi' ? 34.0 : 26.0;
    } else if (theme === 'retro') {
      tankCapacityLiters = fuel?.tankCapacity || 45;
      baseAvgConsumption = 8.5;
    }
  }

  const remainingFuelLiters = ((fuelLevel / 100) * tankCapacityLiters).toFixed(1);

  // Differential Lock Capabilities & Current Axle State
  const diffCaps = getVehicleDiffCapabilities(vehicle.type);
  const dl = vehicle.diffLock;
  const isDiffLocked = !!(dl?.center || dl?.rear || dl?.front);

  let diffLockDesc = 'СВОБОДНЫЙ';
  if (dl?.front && dl?.rear && dl?.center) diffLockDesc = 'ПОЛНАЯ (100%)';
  else if (dl?.center && dl?.rear) diffLockDesc = 'МОБ + МКБ-З';
  else if (dl?.center) diffLockDesc = 'МОБ (МЕЖОСЕВ.)';
  else if (dl?.rear) diffLockDesc = 'МКБ-З (ЗАДНЯЯ)';
  else if (dl?.front) diffLockDesc = 'МКБ-П (ПЕРЕДН.)';

  const handleCycleDiffLock = () => {
    if (onToggleDiffLock) {
      onToggleDiffLock();
    } else {
      const res = cycleVehicleDiffLock(vehicle);
      if (res.isEngaged) sound.playDiffLockEngage();
      else if (res.changed) sound.playDiffLockDisengage();
      else sound.playDiffLockWarning();
    }
  };

  // Compass Heading from vehicle angle
  const headingDeg = (((vehicle.angle * 180) / Math.PI) % 360 + 360) % 360;
  const compassHeadings = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
  const headingIndex = Math.round(headingDeg / 45) % 8;
  const compassHeading = compassHeadings[headingIndex];

  // Slope / Incline Grade % calculation
  const currentSlope = getTerrainSlope(vehicle.x, vehicle.y);
  const cosH = Math.cos(vehicle.angle);
  const sinH = Math.sin(vehicle.angle);
  const slopeAlongHeading = -(currentSlope.slopeX * cosH + currentSlope.slopeY * sinH);
  const gradePercent = Math.round(slopeAlongHeading * 100 * 2.5);

  // In-Game Clock calculation
  const safeTimeHour = ((timeHour % 24) + 24) % 24;
  const gameHours = Math.floor(safeTimeHour);
  const gameMinutes = Math.floor((safeTimeHour % 1) * 60);
  const gameTimeStr = `${String(gameHours).padStart(2, '0')}:${String(gameMinutes).padStart(2, '0')}`;

  // In-Game Ambient Temperature calculation based on unified getOutsideTemperature function
  const currentTempC = Math.round(getOutsideTemperature({ weather, calendar } as any, safeTimeHour));
  const ambientTempStr = `${currentTempC >= 0 ? '+' : ''}${currentTempC}°C`;
  const isIcyRoad = currentTempC <= 0;
  const gameDateStr = calendar ? formatGameDate(calendar, 'dashboard') : '08.10.26';
  const seasonName = calendar ? getRussianSeasonName(calendar.season) : 'Осень';

  // Instant fuel consumption logic (л/100км в движении, л/ч на холостом ходу, 0.0 при торможении двигателем ПХХ)
  let instantConsumptionText = '0.0 L/100';
  let instantConsumptionShort = '0.0 L/100';
  let ecoBarRatio = 0; // 0 to 1

  if (!isEngineRunning) {
    instantConsumptionText = '0.0 L/h';
    instantConsumptionShort = '0.0 L/h';
    ecoBarRatio = 0;
  } else if (speedKmh < 2) {
    const idleFlow = 0.8 + (currentRPM > 950 ? ((currentRPM - 950) / 1000) * 1.6 : 0);
    instantConsumptionText = `${idleFlow.toFixed(1)} L/h`;
    instantConsumptionShort = `${idleFlow.toFixed(1)} L/h`;
    ecoBarRatio = Math.min(1, idleFlow / 3.5);
  } else {
    // Check fuel cutoff (ПХХ) when coasting in gear with zero throttle
    const isDecelCutoff = speedKmh > 18 && (eng?.currentGear && eng.currentGear > 0) && currentRPM > 1300 && (!eng?.clutchPedal || eng.clutchPedal < 0.2);
    if (isDecelCutoff) {
      instantConsumptionText = '0.0 L/100';
      instantConsumptionShort = '0.0 L/100 (CUT)';
      ecoBarRatio = 0.05;
    } else {
      const loadRatio = Math.max(0.35, currentRPM / 2800);
      const calculatedL100 = baseAvgConsumption * loadRatio * (1 + Math.max(0, (speedKmh - 100) / 100) * 0.4);
      const clampedL100 = Math.min(39.9, Math.max(1.8, calculatedL100));
      instantConsumptionText = `${clampedL100.toFixed(1)} L/100`;
      instantConsumptionShort = `${clampedL100.toFixed(1)} L/100`;
      ecoBarRatio = Math.min(1, clampedL100 / 22);
    }
  }

  // Distance to empty (Запас хода)
  const estimatedRangeKm = Math.max(0, Math.round((Number(remainingFuelLiters) / baseAvgConsumption) * 100));

  // Vehicle on-board electrical system voltage
  const sysVoltageStr = isEngineRunning
    ? (14.0 + (batteryCharge / 100) * 0.4).toFixed(1)
    : (11.8 + (batteryCharge / 100) * 0.8).toFixed(1);

  // Odometer & Trip distance
  const totalOdoStr = '014829';
  const tripOdoKm = (((vehicle.distanceTraveled ?? 0) / 1000) % 1000).toFixed(1);

  // Transmission & Gear display
  const isMachinery = carType.startsWith('roller_') || carType.startsWith('paver_') || carType.startsWith('excavator_');
  const isHydro = eng?.transmissionKind === 'HYDRO' || isMachinery;
  let currentGearLabel = String(gear);
  if (isHydro) {
    if (eng?.autoGearMode === 'R' || eng?.currentGear === -1) currentGearLabel = 'R';
    else if (eng?.autoGearMode === 'N' || eng?.autoGearMode === 'P' || eng?.currentGear === 0) currentGearLabel = 'N';
    else currentGearLabel = (eng?.currentGear ?? 1) >= 2 ? 'ТР' : 'РАБ';
  } else if (eng?.transmissionType === 'MANUAL') {
    if (eng.currentGear === -1) currentGearLabel = 'R';
    else if (eng.currentGear === 0) currentGearLabel = 'N';
    else currentGearLabel = String(eng.currentGear);
  } else {
    const autoMode = eng?.autoGearMode || (typeof gear === 'string' && ['P', 'R', 'N', 'D'].includes(gear) ? gear : 'D');
    if (autoMode === 'D') {
      currentGearLabel = eng?.currentGear && eng.currentGear > 1 ? `D${eng.currentGear}` : 'D';
    } else {
      currentGearLabel = autoMode;
    }
  }

  // Max scales based on specific vehicle type & theme
  let maxSpeed = 240;
  let maxRPM = 8000;
  let redlineRPM = 6200;

  if (isMachinery) {
    maxSpeed = 25;
    maxRPM = 2800;
    redlineRPM = 2200;
  } else if (carType.startsWith('tractor_')) {
    maxSpeed = 45;
    maxRPM = 3000;
    redlineRPM = 2200;
  } else if (carType.startsWith('truck_') || carType === 'bus' || carType === 'bus_minibus') {
    maxSpeed = 130;
    maxRPM = 3600;
    redlineRPM = 2600;
  } else if (theme === 'sport') {
    maxSpeed = 340;
    maxRPM = 9000;
    redlineRPM = 7000;
  } else if (theme === 'truck') {
    maxSpeed = 160;
    maxRPM = 4500;
    redlineRPM = 3400;
  } else if (theme === 'retro') {
    maxSpeed = 180;
    maxRPM = 6500;
    redlineRPM = 5200;
  } else if (theme === 'emergency') {
    maxSpeed = 260;
    maxRPM = 7500;
    redlineRPM = 6200;
  }

  // Dynamic Redline Arc path calculation for Tachometer
  const redlineStartAngle = -125 + Math.min(1.0, Math.max(0, redlineRPM / maxRPM)) * 250;
  const redlineEndAngle = 125;
  const radStart = ((redlineStartAngle - 90) * Math.PI) / 180;
  const radEnd = ((redlineEndAngle - 90) * Math.PI) / 180;
  const rArc = 52;
  const cxArc = 70;
  const cyArc = 70;
  const xStart = cxArc + rArc * Math.cos(radStart);
  const yStart = cyArc + rArc * Math.sin(radStart);
  const xEnd = cxArc + rArc * Math.cos(radEnd);
  const yEnd = cyArc + rArc * Math.sin(radEnd);
  const largeArcFlag = (redlineEndAngle - redlineStartAngle) > 180 ? 1 : 0;
  const redlinePathD = `M ${xStart.toFixed(1)} ${yStart.toFixed(1)} A ${rArc} ${rArc} 0 ${largeArcFlag} 1 ${xEnd.toFixed(1)} ${yEnd.toFixed(1)}`;

  // Calculate needle angles: -125deg to +125deg for circular main gauges
  const speedRatio = Math.max(0, Math.min(1, speedKmh / maxSpeed));
  const speedAngle = -125 + speedRatio * 250;

  const rpmRatio = Math.max(0, Math.min(1, currentRPM / maxRPM));
  const rpmAngle = -125 + rpmRatio * 250;

  // Small auxiliary gauges: -55deg to +55deg
  const fuelRatio = Math.max(0, Math.min(1, fuelLevel / 100));
  const fuelAngle = -55 + fuelRatio * 110;

  const tempRatio = Math.max(0, Math.min(1, (coolantTemp - 40) / (130 - 40)));
  const tempAngle = -55 + tempRatio * 110;

  const oilRatio = Math.max(0, Math.min(1, oilPressure / 100));
  const oilAngle = -55 + oilRatio * 110;

  // Warning indicators
  const isOverheating = coolantTemp >= 105;
  const isLowOil = oilPressure < 20 || (eng && eng.oilLevel < 15);
  const isLowFuel = fuelLevel < 15;
  const isBatteryLow = batteryCharge < 20 || (!isEngineRunning && batteryCharge < 100);

  // Theme-specific color & style configurations
  const themeStyles = {
    sport: {
      casingBg: 'bg-stone-950',
      border: 'border-rose-900/60 shadow-[0_0_25px_rgba(225,29,72,0.15)]',
      dialFace: '#09090b',
      dialStroke: '#e11d48',
      tickColor: '#e2e8f0',
      subTickColor: '#475569',
      needleColor: '#f43f5e',
      needleGlow: '#fb7185',
      hubColor: '#18181b',
      hubBorder: '#f43f5e',
      textColor: 'text-rose-400',
      accentBadge: 'bg-rose-950/80 border-rose-600/50 text-rose-300',
      title: 'SPORT GT / TRACK',
    },
    truck: {
      casingBg: 'bg-slate-900',
      border: 'border-amber-700/60 shadow-[0_0_20px_rgba(217,119,6,0.2)]',
      dialFace: '#1c1917',
      dialStroke: '#d97706',
      tickColor: '#fbbf24',
      subTickColor: '#78716c',
      needleColor: '#f59e0b',
      needleGlow: '#fbbf24',
      hubColor: '#292524',
      hubBorder: '#d97706',
      textColor: 'text-amber-400',
      accentBadge: 'bg-amber-950/80 border-amber-600/50 text-amber-300',
      title: 'HEAVY DIESEL PRO',
    },
    retro: {
      casingBg: 'bg-[#1c1917]',
      border: 'border-amber-200/40 shadow-[0_0_20px_rgba(245,230,211,0.15)] ring-1 ring-amber-100/20',
      dialFace: '#1e1c18',
      dialStroke: '#a8a29e',
      tickColor: '#fef3c7',
      subTickColor: '#78716c',
      needleColor: '#ea580c',
      needleGlow: '#f97316',
      hubColor: '#44403c',
      hubBorder: '#fef3c7',
      textColor: 'text-amber-200',
      accentBadge: 'bg-amber-950/70 border-amber-300/40 text-amber-200 font-serif',
      title: 'CLASSIC MOTOR CAR',
    },
    emergency: {
      casingBg: 'bg-slate-950',
      border: 'border-cyan-500/50 shadow-[0_0_25px_rgba(6,182,212,0.2)]',
      dialFace: '#030712',
      dialStroke: '#0284c7',
      tickColor: '#e0f2fe',
      subTickColor: '#64748b',
      needleColor: '#22d3ee',
      needleGlow: '#67e8f9',
      hubColor: '#0f172a',
      hubBorder: '#06b6d4',
      textColor: 'text-cyan-400',
      accentBadge: 'bg-cyan-950/80 border-cyan-500/50 text-cyan-300',
      title: 'EMERGENCY RESPONSE',
    },
    luxury: {
      casingBg: 'bg-zinc-950',
      border: 'border-zinc-700/50 shadow-[0_0_20px_rgba(161,161,170,0.1)]',
      dialFace: '#09090b',
      dialStroke: '#a1a1aa',
      tickColor: '#e4e4e7',
      subTickColor: '#52525b',
      needleColor: '#c68a35',
      needleGlow: '#d4a853',
      hubColor: '#18181b',
      hubBorder: '#c68a35',
      textColor: 'text-amber-500/90',
      accentBadge: 'bg-zinc-900/80 border-amber-700/40 text-amber-400',
      title: 'PREMIUM COMFORT',
    },
  };

  const ts = themeStyles[theme] || themeStyles.luxury;

  // IMPORTANT: the rest of the component (gauges, expanded panel, etc.) continues below.
  // This restore is incomplete in this tool call due to size limits.
  // FALLBACK: full file must be pushed via another method.
  return null;
};
