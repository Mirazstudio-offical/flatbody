/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Pure, dependency-free data index for all 63 new fictional passenger cars.
 * Safe to import from `engineBlueprint.ts`, `vehicleMasterRegistry.ts`,
 * `vehicleAppearanceModifiers.ts`, and `vehicleArchetypes.ts` without cycles.
 */
import type {
  CarType,
  TurnSignalSoundType,
  TurnSignalType,
  VehicleTurnSignalConfig,
} from '../types';
import type { EngineBayBounds } from '../engineBlueprint';
import type {
  HeadlightBulbType,
  MasterVehicleConfig,
  VehicleChassisAnatomy,
  VehicleHeadlightConfig,
  VehicleOpticsMounts,
} from '../vehicleMasterRegistry';
import { NEW_PASSENGER_VEHICLES } from './passengerSpecs';
import type { NewPassengerVisualSpec, NewVehicleEntry } from './types';

function clampVal(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/**
 * Shared 16-point silhouette builder used by softbody physics (`vehicleArchetypes.ts`)
 * and top-down visual rendering (`passengerRenderer.ts`) so every bodyClass + era
 * reads distinctly and matches Flatbody proportions.
 */
export function buildNewPassengerBodyPolygon(
  p: NewPassengerVisualSpec,
  halfL: number,
  halfW: number,
  fc: number,
  rc: number,
  ld = 0,
  rd = 0,
  fld = 0,
  frd = 0,
  rld = 0,
  rrd = 0
): { x: number; y: number }[] {
  const bc = p.bodyClass;
  const sideW = halfW;
  const waistW = sideW * (1 - clampVal(p.waistPinch ?? 0, 0, 0.08));
  const flare = p.fenderFlare ?? 0;

  if (bc === 'micro' && p.rearEngine) {
    // Rear-engine classic bubble (ZAZ-965 / Fiat 500 silhouette): narrow rounded nose, puffed rear engine haunches
    const noseW = sideW * clampVal(p.noseWFrac, 0.70, 0.80);
    const tailW = sideW * clampVal(p.tailWFrac, 0.62, 0.72);
    return [
      { x: halfL - fc + 0.25, y: 0 },
      { x: halfL - fc - 1.15, y: noseW },
      { x: halfL - frd - 2.3, y: sideW * 0.92 - frd * 0.35 },
      { x: halfL * 0.38, y: sideW * 0.96 - rd * 0.35 },
      { x: 0, y: sideW * 0.98 - rd * 0.35 },
      { x: -halfL * 0.44, y: sideW * 1.02 - rd * 0.35 },
      { x: -halfL + rrd + 1.25, y: sideW * 0.94 - rrd * 0.35 },
      { x: -halfL + rc + 0.45, y: tailW },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc + 0.45, y: -tailW },
      { x: -halfL + rld + 1.25, y: -sideW * 0.94 + rld * 0.35 },
      { x: -halfL * 0.44, y: -sideW * 1.02 + ld * 0.35 },
      { x: 0, y: -sideW * 0.98 + ld * 0.35 },
      { x: halfL * 0.38, y: -sideW * 0.96 + ld * 0.35 },
      { x: halfL - fld - 2.3, y: -sideW * 0.92 + fld * 0.35 },
      { x: halfL - fc - 1.15, y: -noseW },
    ];
  }

  if (bc === 'micro') {
    // Urban / Kei city microcar (Matiz / Oka / Fortwo): stubby upright nose, broad square cabin flanks
    const noseW = sideW * clampVal(p.noseWFrac, 0.76, 0.86);
    const tailW = sideW * clampVal(p.tailWFrac, 0.60, 0.72);
    return [
      { x: halfL - fc, y: 0 },
      { x: halfL - fc - 0.7, y: noseW },
      { x: halfL - frd - 1.7, y: sideW - frd * 0.35 },
      { x: halfL * 0.42, y: sideW - rd * 0.35 },
      { x: 0, y: sideW - rd * 0.35 },
      { x: -halfL * 0.52, y: sideW - rd * 0.35 },
      { x: -halfL + rrd + 0.8, y: sideW * 0.95 - rrd * 0.35 },
      { x: -halfL + rc + 0.25, y: tailW },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc + 0.25, y: -tailW },
      { x: -halfL + rld + 0.8, y: -sideW * 0.95 + rld * 0.35 },
      { x: -halfL * 0.52, y: -sideW + ld * 0.35 },
      { x: 0, y: -sideW + ld * 0.35 },
      { x: halfL * 0.42, y: -sideW + ld * 0.35 },
      { x: halfL - fld - 1.7, y: -sideW + fld * 0.35 },
      { x: halfL - fc - 0.7, y: -noseW },
    ];
  }

  if (bc === 'supercar') {
    // Low wedge nose, swept fenders, air-intake waist tuck, wide muscular rear haunches
    const noseW = sideW * clampVal(p.noseWFrac, 0.70, 0.78);
    const tailW = sideW * clampVal(p.tailWFrac, 0.58, 0.68);
    return [
      { x: halfL - fc + 0.5, y: 0 },
      { x: halfL - fc - 1.8, y: noseW },
      { x: halfL - frd - 3.2, y: sideW * 0.94 - frd * 0.35 },
      { x: halfL * 0.30, y: Math.min(sideW * 0.96, waistW * 0.96) - rd * 0.35 },
      { x: 0, y: Math.min(sideW * 0.96, waistW * 0.96) - rd * 0.35 },
      { x: -halfL * 0.45, y: sideW * (1.04 + flare * 0.15) - rd * 0.35 },
      { x: -halfL + rrd + 1.0, y: sideW * 0.98 - rrd * 0.35 },
      { x: -halfL + rc + 0.3, y: tailW },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc + 0.3, y: -tailW },
      { x: -halfL + rld + 1.0, y: -sideW * 0.98 + rld * 0.35 },
      { x: -halfL * 0.45, y: -sideW * (1.04 + flare * 0.15) + ld * 0.35 },
      { x: 0, y: -Math.min(sideW * 0.96, waistW * 0.96) + ld * 0.35 },
      { x: halfL * 0.30, y: -Math.min(sideW * 0.96, waistW * 0.96) + ld * 0.35 },
      { x: halfL - fld - 3.2, y: -sideW * 0.94 + fld * 0.35 },
      { x: halfL - fc - 1.8, y: -noseW },
    ];
  }

  if (bc === 'muscle') {
    // Broad square bluff nose, straight flanks, flared rear quarter haunches
    const noseW = sideW * clampVal(p.noseWFrac, 0.86, 0.92);
    const tailW = sideW * clampVal(p.tailWFrac, 0.56, 0.66);
    return [
      { x: halfL - fc, y: 0 },
      { x: halfL - fc - 0.25, y: noseW },
      { x: halfL - frd - 2.0, y: sideW - frd * 0.35 },
      { x: halfL * 0.40, y: sideW - rd * 0.35 },
      { x: 0, y: waistW - rd * 0.35 },
      { x: -halfL * 0.45, y: sideW * (1.02 + flare * 0.15) - rd * 0.35 },
      { x: -halfL + rrd + 0.8, y: sideW * 0.96 - rrd * 0.35 },
      { x: -halfL + rc + 0.2, y: tailW },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc + 0.2, y: -tailW },
      { x: -halfL + rld + 0.8, y: -sideW * 0.96 + rld * 0.35 },
      { x: -halfL * 0.45, y: -sideW * (1.02 + flare * 0.15) + ld * 0.35 },
      { x: 0, y: -waistW + ld * 0.35 },
      { x: halfL * 0.40, y: -sideW + ld * 0.35 },
      { x: halfL - fld - 2.0, y: -sideW + fld * 0.35 },
      { x: halfL - fc - 0.25, y: -noseW },
    ];
  }

  if (bc === 'coupe') {
    // GT coupe: sculpted tapered nose, sleek front shoulders, subtle waist tuck, muscular rear hips
    const noseW = sideW * clampVal(p.noseWFrac, 0.74, 0.82);
    const tailW = sideW * clampVal(p.tailWFrac, 0.58, 0.66);
    return [
      { x: halfL - fc + 0.2, y: 0 },
      { x: halfL - fc - 1.15, y: noseW },
      { x: halfL - frd - 2.6, y: sideW * 0.97 - frd * 0.35 },
      { x: halfL * 0.38, y: waistW * 0.98 - rd * 0.35 },
      { x: 0, y: waistW * 0.98 - rd * 0.35 },
      { x: -halfL * 0.45, y: sideW * (1.01 + flare * 0.12) - rd * 0.35 },
      { x: -halfL + rrd + 1.0, y: sideW * 0.93 - rrd * 0.35 },
      { x: -halfL + rc + 0.35, y: tailW },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc + 0.35, y: -tailW },
      { x: -halfL + rld + 1.0, y: -sideW * 0.93 + rld * 0.35 },
      { x: -halfL * 0.45, y: -sideW * (1.01 + flare * 0.12) + ld * 0.35 },
      { x: 0, y: -waistW * 0.98 + ld * 0.35 },
      { x: halfL * 0.38, y: -waistW * 0.98 + ld * 0.35 },
      { x: halfL - fld - 2.6, y: -sideW * 0.97 + fld * 0.35 },
      { x: halfL - fc - 1.15, y: -noseW },
    ];
  }

  if (bc === 'box4x4') {
    // Rugged boxy 4x4: strictly flat square front & flat square tail
    const noseW = sideW * clampVal(p.noseWFrac, 0.90, 0.96);
    const tailW = sideW * clampVal(p.tailWFrac, 0.54, 0.64);
    return [
      { x: halfL - fc, y: 0 },
      { x: halfL - fc - 0.15, y: noseW },
      { x: halfL - frd - 1.5, y: sideW - frd * 0.35 },
      { x: halfL * 0.50, y: sideW - rd * 0.35 },
      { x: 0, y: sideW - rd },
      { x: -halfL * 0.50, y: sideW - rd * 0.35 },
      { x: -halfL + rrd + 0.45, y: sideW * 0.98 - rrd * 0.35 },
      { x: -halfL + rc + 0.15, y: tailW },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc + 0.15, y: -tailW },
      { x: -halfL + rld + 0.45, y: -sideW * 0.98 + rld * 0.35 },
      { x: -halfL * 0.50, y: -sideW + ld * 0.35 },
      { x: 0, y: -sideW + ld },
      { x: halfL * 0.50, y: -sideW + ld * 0.35 },
      { x: halfL - fld - 1.5, y: -sideW + fld * 0.35 },
      { x: halfL - fc - 0.15, y: -noseW },
    ];
  }

  if (bc === 'pickup') {
    // Pickup truck: bluff truck nose, cab flanks, stepped/flared rear bed (dually hips when p.dually)
    const bedFlareW = p.dually ? sideW + 2.0 : sideW + flare * 0.25;
    const noseW = sideW * clampVal(p.noseWFrac, 0.84, 0.91);
    const tailW = sideW * clampVal(p.tailWFrac, 0.66, 0.74);
    return [
      { x: halfL - fc, y: 0 },
      { x: halfL - fc - 0.5, y: noseW },
      { x: halfL - frd - 2.0, y: sideW - frd * 0.35 },
      { x: halfL * 0.35, y: sideW - rd * 0.35 },
      { x: 0, y: sideW - rd * 0.35 },
      { x: -halfL * 0.55, y: bedFlareW - rd * 0.35 },
      { x: -halfL + rrd + 0.6, y: bedFlareW * 0.96 - rrd * 0.35 },
      { x: -halfL + rc + 0.1, y: tailW },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc + 0.1, y: -tailW },
      { x: -halfL + rld + 0.6, y: -bedFlareW * 0.96 + rld * 0.35 },
      { x: -halfL * 0.55, y: -bedFlareW + ld * 0.35 },
      { x: 0, y: -sideW + ld * 0.35 },
      { x: halfL * 0.35, y: -sideW + ld * 0.35 },
      { x: halfL - fld - 2.0, y: -sideW + fld * 0.35 },
      { x: halfL - fc - 0.5, y: -noseW },
    ];
  }

  if (bc === 'wagon' || bc === 'suv') {
    // 2-Box Estate / Utility SUV: parallel straight flanks down to square cargo tailgate
    const noseW = sideW * clampVal(p.noseWFrac, 0.78, 0.88);
    const tailW = sideW * clampVal(p.tailWFrac, 0.64, 0.74);
    return [
      { x: halfL - fc, y: 0 },
      { x: halfL - fc - 0.75, y: noseW },
      { x: halfL - frd - 1.9, y: sideW - frd * 0.35 },
      { x: halfL * 0.45, y: sideW - rd * 0.35 },
      { x: 0, y: sideW - rd * 0.35 },
      { x: -halfL * 0.50, y: sideW - rd * 0.35 },
      { x: -halfL + rrd + 0.8, y: sideW * 0.97 - rrd * 0.35 },
      { x: -halfL + rc + 0.2, y: tailW },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc + 0.2, y: -tailW },
      { x: -halfL + rld + 0.8, y: -sideW * 0.97 + rld * 0.35 },
      { x: -halfL * 0.50, y: -sideW + ld * 0.35 },
      { x: 0, y: -sideW + ld * 0.35 },
      { x: halfL * 0.45, y: -sideW + ld * 0.35 },
      { x: halfL - fld - 1.9, y: -sideW + fld * 0.35 },
      { x: halfL - fc - 0.75, y: -noseW },
    ];
  }

  if (bc === 'hatch' || bc === 'crossover') {
    // Compact 2-box Hatch / Crossover: clean straight flanks, distinctly tapered rear corners
    const noseW = sideW * clampVal(p.noseWFrac, 0.75, 0.84);
    const tailW = sideW * clampVal(p.tailWFrac, 0.56, 0.66);
    return [
      { x: halfL - fc, y: 0 },
      { x: halfL - fc - 0.8, y: noseW },
      { x: halfL - frd - 2.0, y: sideW - frd * 0.35 },
      { x: halfL * 0.45, y: sideW - rd * 0.35 },
      { x: 0, y: sideW - rd * 0.35 },
      { x: -halfL * 0.45, y: sideW - rd * 0.35 },
      { x: -halfL + rrd + 1.2, y: sideW * 0.92 - rrd * 0.35 },
      { x: -halfL + rc + 0.4, y: tailW },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc + 0.4, y: -tailW },
      { x: -halfL + rld + 1.2, y: -sideW * 0.92 + rld * 0.35 },
      { x: -halfL * 0.45, y: -sideW + ld * 0.35 },
      { x: 0, y: -sideW + ld * 0.35 },
      { x: halfL * 0.45, y: -sideW + ld * 0.35 },
      { x: halfL - fld - 2.0, y: -sideW + fld * 0.35 },
      { x: halfL - fc - 0.8, y: -noseW },
    ];
  }

  // Default: SEDAN & LIFTBACK (3-Box Notchback: tapered front corners, parallel doors, stepped rear deck)
  const noseW = sideW * clampVal(p.noseWFrac, 0.76, 0.86);
  const tailW = sideW * clampVal(p.tailWFrac, 0.58, 0.68);
  const rearCornerW = bc === 'liftback' ? sideW * 0.91 : sideW * 0.95;
  return [
    { x: halfL - fc, y: 0 },
    { x: halfL - fc - 0.8, y: noseW },
    { x: halfL - frd - 2.0, y: sideW - frd * 0.35 },
    { x: halfL * 0.45, y: sideW - rd * 0.35 },
    { x: 0, y: sideW - rd * 0.35 },
    { x: -halfL * 0.45, y: sideW - rd * 0.35 },
    { x: -halfL + rrd + 1.2, y: rearCornerW - rrd * 0.35 },
    { x: -halfL + rc + 0.4, y: tailW },
    { x: -halfL + rc, y: 0 },
    { x: -halfL + rc + 0.4, y: -tailW },
    { x: -halfL + rld + 1.2, y: -rearCornerW + rld * 0.35 },
    { x: -halfL * 0.45, y: -sideW + ld * 0.35 },
    { x: 0, y: -sideW + ld * 0.35 },
    { x: halfL * 0.45, y: -sideW + ld * 0.35 },
    { x: halfL - fld - 2.0, y: -sideW + fld * 0.35 },
    { x: halfL - fc - 0.8, y: -noseW },
  ];
}

export const ALL_NEW_FICTIONAL_VEHICLES: NewVehicleEntry[] = [
  ...NEW_PASSENGER_VEHICLES,
];

export const NEW_VEHICLE_MAP: ReadonlyMap<string, NewVehicleEntry> = new Map(
  ALL_NEW_FICTIONAL_VEHICLES.map((entry) => [entry.meta.type, entry])
);

export function getNewVehicleEntry(type: string | undefined): NewVehicleEntry | undefined {
  if (!type) return undefined;
  return NEW_VEHICLE_MAP.get(type);
}

export function isNewFictionalVehicle(type: string | undefined): boolean {
  if (!type) return false;
  return NEW_VEHICLE_MAP.has(type);
}

export function isNewPassengerVehicle(type: string | undefined): boolean {
  return getNewVehicleEntry(type)?.family === 'passenger';
}

export function hasNewVehicleEngineBay(type: string | undefined): boolean {
  const entry = getNewVehicleEntry(type);
  if (!entry) return false;
  return entry.passenger?.bayZone !== 'none';
}

const EMPTY_BAY: EngineBayBounds = {
  zone: 'none',
  bayX1: 0,
  bayX2: 0,
  bayHalfW: 0,
  hoodX1: 0,
  hoodX2: 0,
  hoodHalfW: 0,
  hingeSide: 'rear',
  isTransparentCover: false,
  isNarrowTractorBonnet: false,
  isTruckHood: false,
  isCabOver: false,
};

export function getNewVehicleEngineBayLayoutPure(
  type: string,
  halfL: number,
  halfW: number,
  fc: number,
  rc: number
): EngineBayBounds {
  const entry = getNewVehicleEntry(type);
  if (!entry || !entry.passenger) return EMPTY_BAY;

  const p = entry.passenger;
  const zone = p.bayZone ?? (p.rearEngine ? 'rear' : p.midEngine ? 'mid_rear' : 'front');
  if (zone === 'none') return EMPTY_BAY;
  const noseX = halfL - fc;
  const tailX = -halfL + rc;
  const wsFrontX = halfL * p.wsFrontFrac;
  const rearGlassX = halfL * p.rearGlassFrac;

  if (zone === 'mid_rear') {
    const bayFrontX = rearGlassX - 0.2;
    const bayRearX = Math.max(tailX + 2.6, Math.min(bayFrontX - 4.0, rearGlassX - 9.5));
    const hw = halfW * 0.50;
    return {
      zone: 'mid_rear',
      bayX1: bayRearX,
      bayX2: bayFrontX,
      bayHalfW: hw,
      hoodX1: bayRearX - 0.4,
      hoodX2: bayFrontX + 0.2,
      hoodHalfW: hw + 0.4,
      hingeSide: p.hingeSide ?? 'front',
      isTransparentCover: !!p.isTransparentCover,
      isNarrowTractorBonnet: false,
      isTruckHood: false,
      isCabOver: false,
    };
  }

  if (zone === 'rear') {
    const x1 = tailX + 1.9;
    const x2 = Math.max(x1 + 3.2, rearGlassX - 0.4);
    const hw = halfW * 0.60;
    return {
      zone: 'rear',
      bayX1: x1 + 0.4,
      bayX2: x2 - 0.4,
      bayHalfW: hw - 0.4,
      hoodX1: x1,
      hoodX2: x2,
      hoodHalfW: hw,
      hingeSide: p.hingeSide ?? 'front',
      isTransparentCover: !!p.isTransparentCover,
      isNarrowTractorBonnet: false,
      isTruckHood: false,
      isCabOver: false,
    };
  }

  const frontMargin =
    p.bumper === 'steel_winch' || p.bumper === 'chrome_blade' || p.bumper === 'chrome_step' ? 2.4 : 2.7;
  const hoodFrontX = Math.max(wsFrontX + 2.2, noseX - frontMargin);
  const cowlFrontX = wsFrontX + Math.min(1.4, Math.max(0.45, (hoodFrontX - wsFrontX) * 0.16));
  const hoodX1 = Math.min(hoodFrontX - 1.8, cowlFrontX);
  const hoodX2 = hoodFrontX;
  const hw = Math.min(halfW * (p.bodyClass === 'box4x4' ? 0.72 : 0.76), halfW * (p.noseWFrac * 0.85));
  return {
    zone: 'front',
    bayX1: hoodX1 + 0.35,
    bayX2: hoodX2 - 0.4,
    bayHalfW: Math.max(3.6, hw - 0.6),
    hoodX1,
    hoodX2,
    hoodHalfW: hw,
    hingeSide: p.hingeSide ?? 'rear',
    isTransparentCover: !!p.isTransparentCover,
    isNarrowTractorBonnet: false,
    isTruckHood: false,
    isCabOver: false,
  };
}

/**
 * Pure optics mount computation (single source of truth shared between
 * `vehicleMasterRegistry.ts` and the integrated lamp renderers).
 */
export function computeNewVehicleOpticsMountsPure(entry: NewVehicleEntry): VehicleOpticsMounts {
  if (entry.meta.opticsOverride) return entry.meta.opticsOverride;
  const L = entry.meta.length;
  const W = entry.meta.width;
  const halfL = L * 0.5;
  const halfW = W * 0.5;

  const p = entry.passenger;
  const hlInset = p?.headlightInset ?? 1.7;
  const hlYFrac = p?.headlightYFrac ?? 0.68;
  const tlInset = p?.taillightInset ?? 1.4;
  const tlYFrac = p?.taillightYFrac ?? 0.72;

  const hlXFrac = (halfL - hlInset) / L;
  const tlXFrac = (-halfL + tlInset) / L;
  const yHL = (halfW * hlYFrac) / W;
  const yTL = (halfW * tlYFrac) / W;

  const hasFog = !!p?.hasFogLights;
  const hasChmsl = !!p?.hasChmsl;

  return {
    headlightLeft: { xFrac: Number(hlXFrac.toFixed(3)), yFrac: Number((-yHL).toFixed(3)) },
    headlightRight: { xFrac: Number(hlXFrac.toFixed(3)), yFrac: Number(yHL.toFixed(3)) },
    taillightLeft: { xFrac: Number(tlXFrac.toFixed(3)), yFrac: Number((-yTL).toFixed(3)) },
    taillightRight: { xFrac: Number(tlXFrac.toFixed(3)), yFrac: Number(yTL.toFixed(3)) },
    ...(hasFog
      ? {
          fogLightLeft: { xFrac: Number((hlXFrac + 0.01).toFixed(3)), yFrac: Number((-yHL * 0.85).toFixed(3)) },
          fogLightRight: { xFrac: Number((hlXFrac + 0.01).toFixed(3)), yFrac: Number((yHL * 0.85).toFixed(3)) },
        }
      : {}),
    ...(hasChmsl
      ? {
          thirdBrakeLight: {
            enabled: true,
            xFrac: p?.bodyClass === 'sedan' || p?.bodyClass === 'coupe' || p?.bodyClass === 'muscle' ? -0.26 : -0.36,
            yFrac: 0,
            width: Math.min(5.2, W * 0.24),
            height: 0.9,
            type: p?.rearLamp === 'full_lightbar' ? 'oled_bar' : 'led_strip',
          },
        }
      : {}),
  };
}

function buildHeadlightConfig(bulbType: HeadlightBulbType, colorTemp: string): VehicleHeadlightConfig {
  switch (bulbType) {
    case 'vintage_sealed_beam':
      return { bulbType, riseTime: 0.28, decayTime: 0.36, colorTemp, hasIgnitionFlicker: true };
    case 'halogen_standard':
      return { bulbType, riseTime: 0.18, decayTime: 0.26, colorTemp, hasIgnitionFlicker: false };
    case 'hid_xenon':
      return { bulbType, riseTime: 0.42, decayTime: 0.12, colorTemp, hasIgnitionFlicker: true };
    case 'led_matrix':
      return { bulbType, riseTime: 0.04, decayTime: 0.06, colorTemp, hasIgnitionFlicker: false };
  }
}

function normalizeTurnSound(raw: string): TurnSignalSoundType {
  switch (raw) {
    case 'bimetal_relay':
    case 'heavy_truck_relay':
      return 'bimetal_relay';
    case 'bcm_relay':
      return 'bcm_relay';
    case 'modern_soft_tick':
    case 'electronic_click':
      return 'electronic_click';
    case 'digital_chime':
    case 'luxury_acoustic':
      return 'luxury_acoustic';
    default:
      return 'bcm_relay';
  }
}

function normalizeRepeaterStyle(
  raw: string | undefined,
  turnType: TurnSignalType,
  hasMirror: boolean
): VehicleTurnSignalConfig['repeaterStyle'] {
  if (raw === 'fender_round') return 'fender_round';
  if (raw === 'fender_rect' || raw === 'side_marker') return 'fender_rect';
  if (raw === 'mirror_led' || raw === 'mirror_led_static' || raw === 'mirror_led_dynamic' || hasMirror) {
    return turnType === 'dynamic_sequential_led' ? 'mirror_led_dynamic' : 'mirror_led_static';
  }
  return turnType === 'incandescent_classic' ? 'fender_round' : 'fender_rect';
}

function buildTurnSignalConfig(entry: NewVehicleEntry): VehicleTurnSignalConfig {
  const m = entry.meta;
  const isSeq = m.turnType === 'dynamic_sequential_led';
  const hasMirror = !!m.hasMirrorRepeaters;
  const hasFender = !!m.hasFenderRepeaters;
  const freq =
    m.turnType === 'incandescent_classic'
      ? 1.42
      : m.turnType === 'incandescent_modern'
        ? 1.52
        : 1.58;
  return {
    type: m.turnType,
    baseFrequency: freq,
    dutyCycle: m.turnType === 'led_crisp' ? 0.48 : 0.5,
    sweepDuration: isSeq ? 0.28 : 0,
    hasSideMirrorRepeaters: hasMirror,
    hasFenderRepeaters: hasFender,
    repeaterStyle: normalizeRepeaterStyle(m.repeaterStyle, m.turnType, hasMirror),
    soundType: normalizeTurnSound(m.turnSound),
  };
}

function buildChassisAnatomy(entry: NewVehicleEntry): VehicleChassisAnatomy {
  const m = entry.meta;
  const wbFrac = Math.min(0.84, Math.max(0.45, m.wheelBase / Math.max(1, m.length)));
  const p = entry.passenger!;
  return {
    xNose: 0.5,
    xCowl: Number((p.wsFrontFrac * 0.5).toFixed(3)),
    xA: Number((p.wsRearFrac * 0.5).toFixed(3)),
    xB: Number((((p.wsRearFrac + p.roofRearFrac) * 0.5) * 0.5).toFixed(3)),
    xC: Number((p.roofRearFrac * 0.5).toFixed(3)),
    xRearHeader: Number((p.rearGlassFrac * 0.5).toFixed(3)),
    xTail: -0.5,
    xFrontAxle: Number((wbFrac * 0.5).toFixed(3)),
    xRearAxle: Number((-wbFrac * 0.5).toFixed(3)),
    xEngine: p.rearEngine ? -0.28 : p.midEngine ? -0.14 : 0.26,
    xCore: -0.02,
  };
}

function buildMasterConfig(entry: NewVehicleEntry): MasterVehicleConfig {
  const m = entry.meta;
  return {
    id: `cat_${m.id}`,
    type: m.type as CarType,
    name: m.name,
    nameRu: m.nameRu,
    brand: m.brand,
    category: m.category,
    classType: m.classType,
    year: m.year,
    descriptionRu: m.descriptionRu,
    priceRub: m.priceRub,
    width: m.width,
    length: m.length,
    wheelBase: m.wheelBase,
    mass: m.mass,
    maxSpeed: m.maxSpeed,
    reverseMaxSpeed: m.reverseMaxSpeed,
    acceleration: m.acceleration,
    brakingForce: m.brakingForce,
    friction: m.friction,
    turnSpeed: m.turnSpeed,
    maxSteerAngle: m.maxSteerAngle,
    minSteerAngle: m.minSteerAngle,
    grip: m.grip,
    driftGrip: m.driftGrip,
    topSpeedKmh: m.maxSpeed,
    powerHp: m.powerHp,
    accelSec: m.accelSec,
    displacementL: m.displacementL,
    engineSpec: m.engineSpec,
    driveType: m.driveType,
    transmission: m.transmission,
    gearRatios: m.gearRatios,
    finalDriveRatio: m.finalDriveRatio,
    hasTransferCase: m.hasTransferCase,
    powertrainCategory: m.powertrainCategory,
    fuelType: m.fuelType,
    fuelTypeLabel: m.fuelTypeLabel,
    tankCapacity: m.tankCapacity,
    lpgCapacity: m.lpgCapacity,
    fuelCapOffset: m.fuelCapOffset,
    diffCapabilities: m.diffCapabilities,
    headlightConfig: buildHeadlightConfig(m.bulbType, m.colorTemp),
    turnSignalConfig: buildTurnSignalConfig(entry),
    hasRoadTrainLights: !!m.hasRoadTrainLights,
    bodyPanels: {
      hasHood: m.hasHood ?? true,
      hasFrontBumper: m.hasFrontBumper ?? true,
      hasRearBumper: m.hasRearBumper ?? true,
      hasFenders: m.hasFenders ?? true,
      hasDoors: m.hasDoors ?? true,
      hasTrunk: m.hasTrunk ?? true,
    },
    keyTier: m.keyTier,
    requiredKeyType: null,
    availableColors: m.availableColors,
    chassisAnatomy: buildChassisAnatomy(entry),
    opticsMounts: computeNewVehicleOpticsMountsPure(entry),
  };
}

export const NEW_FICTIONAL_VEHICLE_CONFIGS: Record<string, MasterVehicleConfig> = Object.fromEntries(
  ALL_NEW_FICTIONAL_VEHICLES.map((entry) => [entry.meta.type, buildMasterConfig(entry)])
);

export const NEW_FICTIONAL_CAR_TYPES: readonly string[] = ALL_NEW_FICTIONAL_VEHICLES.map((e) => e.meta.type);
