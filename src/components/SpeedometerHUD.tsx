import { isPtoOn } from '../ptoSystem';
import React, { useState } from 'react';
import { Vehicle, CarType, WeatherType, GameCalendarState } from '../types';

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
    default:
      return 'luxury';
  }
}

interface SpeedometerHUDProps {
  vehicle: Vehicle | null;
  speedKmh: number;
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

/**
 * TEMPORARY STUB — full SpeedometerHUD was truncated by an automated push.
 * Replace this file with the complete version from:
 *   - local: /home/workdir/artifacts/SpeedometerHUD.tsx (in the agent session)
 *   - or re-download the last good commit:
 *     https://raw.githubusercontent.com/Mirazstudio-offical/urban-sandboxx/6e1658c8b44fbf8f7e37eb920b6d9103f80ba1de/src/components/SpeedometerHUD.tsx
 * Then apply the refactor patch (remove axle-diff buttons + COM duplicates, unified dark UI).
 */
export const SpeedometerHUD: React.FC<SpeedometerHUDProps> = ({ vehicle, speedKmh, gear }) => {
  if (!vehicle) return null;
  return (
    <div className="fixed bottom-4 right-4 z-50 rounded-[2px] border border-[#2a2e38] bg-[#0b0c0e]/90 px-3 py-2 text-xs text-[#c68a35]">
      HUD stub · {Math.round(speedKmh)} km/h · {gear}
    </div>
  );
};
