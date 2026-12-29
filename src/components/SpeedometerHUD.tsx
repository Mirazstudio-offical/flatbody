/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import React, { useState } from 'react';
import { isPtoOn, hasPtoDrive } from '../ptoSystem';
import { Vehicle, CarType, WeatherType, GameCalendarState } from '../types';
import { useKeybinds, formatKeyCode } from '../keybinds';
import {
  Fuel, Thermometer, Droplet, ArrowLeft, ArrowRight, AlertTriangle, Lightbulb,
  ChevronDown, ChevronUp, BatteryWarning, Cog, CircleParking, Wrench
} from 'lucide-react';
import { PositionLightsIcon } from './VehicleControlIcons';
import { sound } from '../audio';
import { TaxiFleetSystem } from '../taxiSystem';
import { getOutsideTemperature } from '../physics';
import { getTerrainSlope } from '../terrainElevation';
import { isTractorWithImplement } from '../tractorBladeSystem';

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

const FONT = "'Barlow Condensed', 'Arial Narrow', sans-serif";
const TEXT = '#ece8dc';
const MUTED = '#a29e93';
const DIM = '#3a3d44';
const AMBER = '#e0ab45';
const RED = '#e5534b';
const GREEN = '#5fc27e';
const BLUE = '#6fb7e8';

/** Round gauge with a 240 degree sweep; the needle rides the rim, clear of the numbers. */
const Dial: React.FC<{ cx: number; ratio: number; redFrom?: number; max: number; unit: string; big: string; bigColor: string }> = ({
  cx, ratio, redFrom, max, unit, big, bigColor
}) => {
  const cy = 64;
  const at = (t: number, r: number) => {
    const a = ((150 + t * 240) * Math.PI) / 180;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)] as const;
  };
  const arc = (from: number, to: number, r: number) => {
    const [x1, y1] = at(from, r);
    const [x2, y2] = at(to, r);
    return `M ${x1} ${y1} A ${r} ${r} 0 ${(to - from) * 240 > 180 ? 1 : 0} 1 ${x2} ${y2}`;
  };
  const v = Math.max(0, Math.min(1, ratio));
  const [nx1, ny1] = at(v, 46);
  const [nx2, ny2] = at(v, 58);
  return (
    <g>
      <circle cx={cx} cy={cy} r={60} fill="#07080a" />
      <path d={arc(0, 1, 55)} fill="none" stroke={DIM} strokeWidth={2} />
      {redFrom !== undefined && redFrom < 1 && <path d={arc(redFrom, 1, 55)} fill="none" stroke={RED} strokeWidth={3} />}
      {[0, 1, 2, 3, 4].map((i) => {
        const t = i / 4;
        const [x1, y1] = at(t, 50);
        const [x2, y2] = at(t, 55);
        const [tx, ty] = at(t, 39);
        const val = max * t;
        return (
          <g key={i}>
            <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={MUTED} strokeWidth={1.5} />
            <text x={tx} y={ty + 3} textAnchor="middle" fontSize={9} fill={MUTED}>{max <= 10 ? +val.toFixed(1) : Math.round(val)}</text>
          </g>
        );
      })}
      <line x1={nx1} y1={ny1} x2={nx2} y2={ny2} stroke="#f0762e" strokeWidth={4} strokeLinecap="round" />
      <text x={cx} y={cy + 9} textAnchor="middle" fontSize={26} fontWeight={700} fill={bigColor}>{big}</text>
      <text x={cx} y={cy + 45} textAnchor="middle" fontSize={9} fill={MUTED}>{unit}</text>
    </g>
  );
};

/** Instrument cluster: readouts only. Every switch lives in VehicleBoardMenu. */
interface SpeedometerHUDProps {
  vehicle: Vehicle | null;
  speedKmh: number;
  /** Changes on every throttled HUD update; forces a re-read of mutable engine data (RPM, temps, fuel). */
  hudTick?: number;
  gear: 'P' | 'D' | 'R' | string;
  isHandbraking?: boolean;
  playerTurnSignal?: 'none' | 'left' | 'right' | 'hazard';
  playerHeadlightMode?: 'off' | 'position' | 'low' | 'high';
  timeHour?: number;
  calendar?: GameCalendarState;
  weather?: WeatherType;
  isMobileTouch?: boolean;
}

export const SpeedometerHUD: React.FC<SpeedometerHUDProps> = ({
  vehicle,
  speedKmh,
  hudTick: _hudTick,
  gear,
  isHandbraking = false,
  playerTurnSignal = 'none',
  playerHeadlightMode = 'off',
  timeHour = 12.0,
  calendar,
  weather = 'clear',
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
  const boardKey = formatKeyCode(kb.vehicleBoard);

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

  const dl = vehicle.diffLock;
  const isDiffLocked = !!(dl?.center || dl?.rear || dl?.front);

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

  // Instant fuel consumption logic (л/100км в движении, л/ч на холостом ходу, 0.0 при торможении двигателем ПХХ)
  let instantConsumptionText = '0.0 L/100';

  if (!isEngineRunning) {
    instantConsumptionText = '0.0 L/h';
  } else if (speedKmh < 2) {
    const idleFlow = 0.8 + (currentRPM > 950 ? ((currentRPM - 950) / 1000) * 1.6 : 0);
    instantConsumptionText = `${idleFlow.toFixed(1)} L/h`;
  } else {
    // Check fuel cutoff (ПХХ) when coasting in gear with zero throttle
    const isDecelCutoff = speedKmh > 18 && (eng?.currentGear && eng.currentGear > 0) && currentRPM > 1300 && (!eng?.clutchPedal || eng.clutchPedal < 0.2);
    if (isDecelCutoff) {
      instantConsumptionText = '0.0 L/100';
    } else {
      const loadRatio = Math.max(0.35, currentRPM / 2800);
      const calculatedL100 = baseAvgConsumption * loadRatio * (1 + Math.max(0, (speedKmh - 100) / 100) * 0.4);
      const clampedL100 = Math.min(39.9, Math.max(1.8, calculatedL100));
      instantConsumptionText = `${clampedL100.toFixed(1)} L/100`;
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

  const fuelRatio = Math.max(0, Math.min(1, fuelLevel / 100));
  const tempRatio = Math.max(0, Math.min(1, (coolantTemp - 40) / (130 - 40)));
  const oilRatio = Math.max(0, Math.min(1, oilPressure / 100));

  // Warning indicators
  const isOverheating = coolantTemp >= 105;
  const isLowOil = oilPressure < 20 || (eng && eng.oilLevel < 15);
  const isLowFuel = fuelLevel < 15;
  const isBatteryLow = batteryCharge < 20 || (!isEngineRunning && batteryCharge < 100);

  // Warning lamps
  const isSeized = !!eng?.isSeized || (eng?.engineHealth ?? 100) <= 10;
  const isKnocking = isEngineRunning && !!(eng?.engineKnocking || fuel?.detonation);
  const isDtcFault = isEngineRunning && !!(
    coolantTemp > 105 ||
    (eng?.engineHealth ?? 100) < 65 ||
    eng?.radiatorPunctured ||
    eng?.oilPunctured ||
    (fuel && (fuel.fuelQuality < 50 || (vehicle.requiredFuel === 'ai95' && fuel.octaneNumber === 92)))
  );
  const isCheckEngine = !isEngineRunning || isSeized || isKnocking || isDtcFault;
  const isBattLit = !isEngineRunning || batteryCharge < 20 || eng?.batteryInstalled === false || eng?.batteryPosConnected === false || eng?.batteryNegConnected === false;
  const isTransWarn = !!eng?.transmissionJammed || (eng?.transmissionHealth ?? 100) < 60 || (eng?.transmissionTemp ?? 0) > 130;
  const isOilLit = !isEngineRunning || !!isLowOil;
  const isParkLit = isHandbraking || (eng?.transmissionType === 'AUTO' && eng?.autoGearMode === 'P');
  const leftOn = playerTurnSignal === 'left' || playerTurnSignal === 'hazard';
  const rightOn = playerTurnSignal === 'right' || playerTurnSignal === 'hazard';

  // Status line: only real equipment readouts (taximeter), no arcadey warning popups over dash lamps
  const taxiOrder = TaxiFleetSystem.getInstance().activeOrder;
  const alert: { text: string; color: string } | null = taxiOrder
    ? {
        text: `ТАКСИ ${Math.round(taxiOrder.baseFare + (taxiOrder.distanceDrivenMeters / 1000) * taxiOrder.ratePerKm + taxiOrder.paidWaitingFare)} ₽`,
        color: AMBER
      }
    : null;
  const gradeStr = Math.abs(gradePercent) >= 2 ? ` ${gradePercent > 0 ? '+' : ''}${gradePercent}%` : '';

  // Modern trip computer only on luxury/sport/emergency vehicles; older/utilitarian vehicles show odometer
  const hasTripComputer = (theme === 'luxury' || theme === 'sport' || theme === 'emergency') && !isMachinery && !carType.startsWith('tractor_');
  const pages: TripComputerMode[] = hasTripComputer ? ['eco', 'range', 'trip', 'sys'] : ['trip'];
  if (vehicle.fluidTank && vehicle.fluidTank.capacity > 0) pages.push('tank');
  if (vehicle.hasGBO) pages.push('gbo');
  const page = pages.includes(tripMode) ? tripMode : pages[0];
  const tank = vehicle.fluidTank;
  const battNote = !isEngineRunning
    ? (batteryCharge < 20 ? 'АКБ разряжен' : 'зажигание')
    : 'заряд от генератора';
  const screen: { label: string; value: string; note: string } =
    page === 'range' ? { label: 'ЗАПАС ХОДА', value: `${estimatedRangeKm} км`, note: `~${remainingFuelLiters} л` }
    : page === 'trip' ? { label: hasTripComputer ? 'ПРОБЕГ A' : 'ОДОМЕТР', value: hasTripComputer ? `${tripOdoKm} км` : `${totalOdoStr} км`, note: hasTripComputer ? `средний ${baseAvgConsumption.toFixed(1)} л/100` : `суточный ${tripOdoKm} км` }
    : page === 'sys' ? { label: 'БОРТСЕТЬ', value: `${sysVoltageStr} В`, note: battNote }
    : page === 'tank' && tank ? {
        label: 'ЦИСТЕРНА',
        value: `${Math.round(tank.currentVolume ?? tank.currentAmount ?? 0)} л`,
        note: tank.drainValveOpen ? 'сливной клапан открыт' : tank.isPunctured ? 'пробоина' : `из ${tank.capacity} л`
      }
    : page === 'gbo' ? {
        label: 'ГАЗ',
        value: (fuel?.gboLevel ?? 0) <= 0 ? 'ПУСТО' : fuel?.gboActive === false ? 'ВЫКЛ' : 'ВКЛ',
        note: fuel?.gboActive === false ? 'выключен, бензин' : coolantTemp < 40 ? 'прогрев' : isLpgRunning ? 'работает на газе' : 'газ пуст'
      }
    : {
        label: 'РАСХОД',
        value: instantConsumptionText.replace('L/h', 'л/ч').replace('L/100', 'л/100'),
        note: `одометр ${totalOdoStr}`
      };
  const nextPage = () => {
    setTripMode(pages[(pages.indexOf(page) + 1) % pages.length]);
    try { sound.click(); } catch {}
  };

  // State flags shown as small captions; they light up, they are not switches
  const flags: { text: string; color: string }[] = [];
  if (isDiffLocked) flags.push({ text: 'ДИФФ', color: AMBER });
  if (isPtoOn(vehicle)) flags.push({ text: 'КОМ', color: hasPtoDrive(vehicle) ? GREEN : AMBER });
  if (eng?.hasTransferCase) flags.push({ text: eng.transferCaseMode === 'LOW' ? 'LO' : 'HI', color: eng.transferCaseMode === 'LOW' ? AMBER : MUTED });
  if (isLpgRunning) flags.push({ text: 'ГАЗ', color: GREEN });
  if (vehicle.isWashingNozzlesActive) flags.push({ text: 'СОПЛА', color: BLUE });

  const bars = [
    { Icon: Fuel, ratio: fuelRatio, text: isLowFuel ? 'LOW' : '', color: isLowFuel ? AMBER : TEXT, name: 'Топливо' },
    { Icon: Thermometer, ratio: tempRatio, text: `${coolantTemp}°`, color: isOverheating ? RED : TEXT, name: 'Температура двигателя' },
    { Icon: Droplet, ratio: oilRatio, text: `${oilPressure}`, color: isLowOil ? RED : TEXT, name: 'Масло' }
  ];

  const lamps = [
    { Icon: Wrench, on: isCheckEngine, color: isSeized ? RED : AMBER, name: 'Check Engine' },
    { Icon: BatteryWarning, on: isBattLit, color: RED, name: 'Аккумулятор' },
    { Icon: Cog, on: isTransWarn, color: RED, name: 'Трансмиссия' },
    { Icon: Droplet, on: isOilLit, color: RED, name: 'Давление масла' },
    { Icon: CircleParking, on: isParkLit, color: RED, name: 'Стояночный тормоз' },
    {
      Icon: playerHeadlightMode === 'position' ? PositionLightsIcon : Lightbulb,
      on: playerHeadlightMode !== 'off',
      color: playerHeadlightMode === 'high' ? BLUE : GREEN,
      name: playerHeadlightMode === 'high' ? 'Дальний свет' : playerHeadlightMode === 'low' ? 'Ближний свет' : playerHeadlightMode === 'position' ? 'Габариты' : 'Фары'
    }
  ];

  return (
    <div
      id="speedometer-cluster"
      // Touch screens: bottom, in the gap between the steering wheel (left 200px) and the gear lever with the
      // pedals (right 332px), scaled down to whatever that gap allows
      className={`fixed bottom-1 z-50 select-none flex flex-col items-center ${isMobileTouch ? 'left-[200px] right-[332px] origin-bottom pointer-events-none [&>*]:pointer-events-auto [&>*]:shrink-0' : 'left-1/2 -translate-x-1/2 pointer-events-auto'}`}
      style={isMobileTouch ? { transform: `scale(${Math.max(0.5, Math.min(1, (window.innerWidth - 532) / (isMinimized ? 195 : window.innerWidth >= 800 ? 350 : 280)))})` } : undefined}
    >
      <button
        type="button"
        onClick={() => setIsMinimized((prev) => !prev)}
        className="h-4 px-4 rounded-t-md bg-[#14161a]/90 border border-b-0 border-white/10 flex items-center justify-center cursor-pointer"
        title={`Свернуть или развернуть приборы. Панель управления: ${boardKey}`}
        aria-label="Свернуть или развернуть приборы"
      >
        {isMinimized ? <ChevronUp className="w-4 h-3 text-[#c9922b]" /> : <ChevronDown className="w-4 h-3 text-[#c9922b]" />}
      </button>

      {isMinimized ? (
        <div className="flex items-center gap-2.5 px-3 h-9 rounded-full border border-white/10 bg-[#14161a]/90 whitespace-nowrap text-[#ece8dc]" style={{ fontFamily: FONT }}>
          <ArrowLeft className="w-3.5 h-3.5" color={leftOn ? GREEN : DIM} />
          <span className="min-w-[3ch] text-right text-[22px] leading-none font-bold tabular-nums" title="Скорость, км/ч">{speedKmh}</span>
          <span className="min-w-[22px] px-1 h-[22px] rounded flex items-center justify-center text-[14px] font-bold bg-black/50 text-[#e0ab45]" title="Передача">{currentGearLabel}</span>
          <span className="flex items-center gap-1" title="Уровень топлива">
            <Fuel className="w-3.5 h-3.5" color={isLowFuel ? AMBER : MUTED} />
            <span className="w-8 h-1 rounded-full bg-white/10 overflow-hidden">
              <span className="block h-full" style={{ width: `${fuelLevel}%`, background: isLowFuel ? AMBER : TEXT }} />
            </span>
          </span>
          {(isOverheating || (isEngineRunning && isLowOil)) && <AlertTriangle className="w-4 h-4" color={RED} />}
          <ArrowRight className="w-3.5 h-3.5" color={rightOn ? GREEN : DIM} />
        </div>
      ) : (
        <svg
          viewBox="0 0 400 128"
          className="block h-auto rounded-2xl border border-white/10 bg-[#101216]/90 shadow-xl"
          // Sized to the gap between the steering wheel (and tractor side levers) and the pedals, so the road stays visible
          style={{
            width: isMobileTouch
              ? (isTractorWithImplement(vehicle) ? 'clamp(206px, calc(100vw - 530px), 340px)' : 'clamp(280px, calc(100vw - 500px), 420px)')
              : 'min(460px, calc(100vw - 16px))',
            fontFamily: FONT,
            fontVariantNumeric: 'tabular-nums'
          }}
        >
          <Dial cx={64} ratio={currentRPM / maxRPM} redFrom={redlineRPM / maxRPM} max={maxRPM / 1000} unit="x1000 об/мин" big={currentGearLabel} bigColor={AMBER} />
          <Dial cx={336} ratio={speedKmh / maxSpeed} max={maxSpeed} unit="км/ч" big={String(speedKmh)} bigColor={TEXT} />

          <text x={200} y={13} textAnchor="middle" fontSize={10} fontWeight={600} fill={alert ? alert.color : MUTED}>
            {alert ? alert.text : `${gameTimeStr}  ${ambientTempStr}  ${compassHeading}${gradeStr}`}
          </text>

          <g onClick={nextPage} className="cursor-pointer" role="button" aria-label="Следующая страница бортового компьютера">
            <rect x={132} y={19} width={136} height={42} rx={6} fill="#07080a" />
            <text x={139} y={31} fontSize={9} fontWeight={600} fill={AMBER}>{screen.label}</text>
            {pages.map((m, i) => (
              <circle key={m} cx={261 - (pages.length - 1 - i) * 6} cy={28} r={1.7} fill={m === page ? AMBER : DIM} />
            ))}
            <text x={139} y={46} fontSize={14} fontWeight={700} fill={TEXT}>{screen.value}</text>
            <text x={139} y={56} fontSize={8.5} fill={MUTED}>{screen.note}</text>
          </g>

          {bars.map(({ Icon, ratio, text, color, name }, i) => {
            const y = 67 + i * 12;
            return (
              <g key={name} aria-label={`${name}: ${text}`}>
                <Icon x={133} y={y} width={9} height={9} color={color === TEXT ? MUTED : color} />
                <rect x={147} y={y + 3} width={96} height={3} rx={1.5} fill={DIM} />
                <rect x={147} y={y + 3} width={Math.max(2, 96 * ratio)} height={3} rx={1.5} fill={color} />
                <text x={268} y={y + 8} textAnchor="end" fontSize={9.5} fontWeight={600} fill={color}>{text}</text>
              </g>
            );
          })}

          <ArrowLeft x={132} y={108} width={13} height={13} color={leftOn ? GREEN : DIM} />
          {lamps.map(({ Icon, on, color, name }, i) => (
            <g key={name} aria-label={name}>
              <Icon x={151 + i * 17} y={109} width={12} height={12} color={on ? color : DIM} />
            </g>
          ))}
          <ArrowRight x={255} y={108} width={13} height={13} color={rightOn ? GREEN : DIM} />

          {flags.length > 0 && (
            <text x={200} y={105} textAnchor="middle" fontSize={8} fontWeight={700}>
              {flags.map((f, i) => (
                <tspan key={f.text} dx={i ? 6 : 0} fill={f.color}>{f.text}</tspan>
              ))}
            </text>
          )}
        </svg>
      )}
    </div>
  );
};
