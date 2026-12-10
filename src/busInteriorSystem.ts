/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { Player, Vehicle, RollingStockCar, Building, PlayerSeatState } from './types';
import { CAR_CONFIGS } from './vehicleHelpers';
import { sound } from './audio';
import {
  getGazelleWalkableSaloonKind,
  GazelleWalkableSaloonKind,
  resolveVehicleTruckFrameAndBody,
  isGazelleIntegralBody,
} from './truckChassisVariants';

export interface BusSeat {
  id: string;
  localX: number;
  localY: number;
  angle: number; // facing angle relative to vehicle heading
  isDriver?: boolean;
  labelRu: string;
}

export type VehicleDoorKey = 'front' | 'middle' | 'rear' | 'side' | 'tailgate' | 'none';

export interface BusDoor {
  id: string;
  doorKey: VehicleDoorKey;
  nameRu: string;
  openTitle?: string;
  closeTitle?: string;
  enterTitle?: string;
  exitTitle?: string;
  requiresOpen?: boolean;
  localX: number;
  localY: number;
  vestibuleLocalX: number;
  vestibuleLocalY: number;
  exitLocalX?: number;
  exitLocalY?: number;
  width: number;
}

export interface CityBusInteriorLayout {
  halfL: number;
  halfW: number;
  wallInY: number;
  frontWallX: number;
  rearWallX: number;
  rearBenchFrontX: number;
  rearBenchSeatX: number;
  doorFrontX: number;
  doorMidX: number;
  doorRearX: number;
  frontAxleX: number;
  rearAxleX: number;
  cabPartitionX: number;
  cabSideY: number;
  driverSeatX: number;
  driverSeatY: number;
  steerX: number;
  steerY: number;
  leftWinY: number;
  leftAisleY: number;
  rightSingleY: number;
  leftRowXs: number[];
  rightRowXs: number[];
  foldingSeatXs: number[];
  foldingSeatY: number;
  rearSeatYs: number[];
  wheelchairBayX1: number;
  wheelchairBayX2: number;
  wheelchairBayY1: number;
  wheelchairBayY2: number;
}

export interface MinibusInteriorLayout {
  halfL: number;
  halfW: number;
  wallInY: number;
  frontWallX: number;
  rearWallX: number;
  cabPartitionX: number;
  cabPartitionEndY: number;
  driverSeatX: number;
  driverSeatY: number;
  frontPassSeatX: number;
  frontPassSeatY: number;
  steerX: number;
  steerY: number;
  doorSlideX: number;
  frontAxleX: number;
  rearAxleX: number;
  leftSeatY: number;
  rightSeatY: number;
  leftSeatXs: number[];
  rightSeatXs: number[];
  rearBenchX: number;
  rearSeatYs: number[];
}

export interface GazelleInteriorLayout {
  kind: GazelleWalkableSaloonKind;
  isIntegral: boolean;
  isFermer: boolean;
  halfL: number;
  halfW: number;
  cabFrontX: number;
  cabRearX: number;
  cockpitSeatX: number;
  partitionX: number;
  salRearX: number;
  salFrontX: number;
  doorSlideX: number;
  doorSlideHalf: number;
  doorSlideWidth: number;
  escortSeatX: number;
  escortSeatY: number;
  passengerLeftXs: number[];
  passengerRightXs: number[];
  rearBenchX: number;
  rearSeatYs: number[];
}

export interface VanInteriorLayout {
  type: string;
  halfL: number;
  halfW: number;
  wallOutY: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  partitionX: number;
  sideDoorX: number;
  sideDoorHalf: number;
  sideDoorWidth: number;
  hasSideDoor: boolean;
  sideDoorKind: 'slide' | 'hinged' | 'none';
  rearDoorKind: 'barn' | 'rollup' | 'none';
}

export interface TruckBodyInteriorLayout {
  bodyId: string;
  isCovered: boolean;
  isOpenBed: boolean;
  isTipper: boolean;
  isGazelle: boolean;
  halfL: number;
  halfW: number;
  bedX1: number;
  bedX2: number;
  halfBedW: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

/**
 * Half-widths (in px) of the three city bus boarding doors. At roughly 11 px per metre these give clear openings
 * of about 1.0 m (front and rear) and 1.15 m (middle), which is what a real low-floor city bus has. The previous
 * 0.5 m openings were barely wider than the player's shoulders.
 */
export const CITY_BUS_DOOR_HALF_SPAN = { front: 5.6, middle: 6.4, rear: 5.6 } as const;

export function getCityBusInteriorLayout(veh?: { length?: number; width?: number } | null): CityBusInteriorLayout {
  const cfg = CAR_CONFIGS['bus'];
  const halfL = (veh?.length || cfg?.length || 122) * 0.5;
  const halfW = (veh?.width || cfg?.width || 29) * 0.5;
  const wallInY = halfW - 1.25;
  const frontWallX = halfL - 3.6;
  const rearWallX = -halfL + 4.4;
  const rearBenchFrontX = -halfL + 11.4;
  const rearBenchSeatX = -halfL + 8.0;

  const doorFrontX = halfL * 0.76;
  const doorMidX = halfL * 0.075;
  const doorRearX = -halfL * 0.71;
  const frontAxleX = halfL * 0.54;
  const rearAxleX = -halfL * 0.48;

  const cabPartitionX = halfL * 0.635;
  const cabSideY = -1.6;
  const driverSeatX = halfL * 0.745;
  const driverSeatY = -wallInY * 0.59;
  const steerX = halfL * 0.845;
  const steerY = driverSeatY;

  const leftWinY = -wallInY + 2.95;
  const leftAisleY = -wallInY + 8.15;
  const rightSingleY = wallInY - 3.05;

  const leftRowXs = [
    halfL * 0.525, // Over front wheelhouse
    halfL * 0.335, // Ahead of wheelchair bay
    -halfL * 0.19, // Behind wheelchair bay
    -halfL * 0.38, // Ahead of rear wheelhouse
    -halfL * 0.565, // Over rear wheelhouse
  ];
  const rightRowXs = [
    halfL * 0.335, // Ahead of middle door
    -halfL * 0.19, // Behind middle door
    -halfL * 0.375, // Mid-rear single
    -halfL * 0.555, // Ahead of rear door modesty screen
  ];

  const wheelchairBayX1 = -halfL * 0.04;
  const wheelchairBayX2 = halfL * 0.22;
  const wheelchairBayY1 = -wallInY + 0.3;
  const wheelchairBayY2 = -3.4;

  const foldingSeatXs = [halfL * 0.145, halfL * 0.02];
  const foldingSeatY = -wallInY + 2.45;

  const rearSeatYs = [-wallInY * 0.75, -wallInY * 0.265, wallInY * 0.265, wallInY * 0.75];

  return {
    halfL,
    halfW,
    wallInY,
    frontWallX,
    rearWallX,
    rearBenchFrontX,
    rearBenchSeatX,
    doorFrontX,
    doorMidX,
    doorRearX,
    frontAxleX,
    rearAxleX,
    cabPartitionX,
    cabSideY,
    driverSeatX,
    driverSeatY,
    steerX,
    steerY,
    leftWinY,
    leftAisleY,
    rightSingleY,
    leftRowXs,
    rightRowXs,
    foldingSeatXs,
    foldingSeatY,
    rearSeatYs,
    wheelchairBayX1,
    wheelchairBayX2,
    wheelchairBayY1,
    wheelchairBayY2,
  };
}

export function getMinibusInteriorLayout(veh?: { length?: number; width?: number } | null): MinibusInteriorLayout {
  const cfg = CAR_CONFIGS['bus_minibus'];
  const halfL = (veh?.length || cfg?.length || 76) * 0.5;
  const halfW = (veh?.width || cfg?.width || 24) * 0.5;
  const wallInY = halfW - 1.05;
  const frontWallX = halfL * 0.66 - 1.2;
  const rearWallX = -halfL + 2.4;

  const cabPartitionX = halfL * 0.27;
  const cabPartitionEndY = -1.6;
  const driverSeatX = halfL * 0.405;
  const driverSeatY = -wallInY * 0.55;
  const frontPassSeatX = driverSeatX;
  const frontPassSeatY = wallInY * 0.55;
  const steerX = halfL * 0.525;
  const steerY = driverSeatY;

  const doorSlideX = halfL * 0.20;
  const frontAxleX = halfL * 0.58;
  const rearAxleX = -halfL * 0.50;

  const leftSeatY = -wallInY + 3.35;
  const rightSeatY = wallInY - 3.35;
  const rearBenchX = rearWallX + 3.2;

  const leftSeatXs: number[] = [];
  for (let x = cabPartitionX - 5.6; x >= rearBenchX + 5.8; x -= 10.3) {
    leftSeatXs.push(Number(x.toFixed(2)));
  }

  const rightSeatXs: number[] = [];
  for (let x = doorSlideX - 11.4; x >= rearBenchX + 5.8; x -= 10.3) {
    rightSeatXs.push(Number(x.toFixed(2)));
  }

  const rearSeatYs = [-wallInY * 0.66, 0, wallInY * 0.66];

  return {
    halfL,
    halfW,
    wallInY,
    frontWallX,
    rearWallX,
    cabPartitionX,
    cabPartitionEndY,
    driverSeatX,
    driverSeatY,
    frontPassSeatX,
    frontPassSeatY,
    steerX,
    steerY,
    doorSlideX,
    frontAxleX,
    rearAxleX,
    leftSeatY,
    rightSeatY,
    leftSeatXs,
    rightSeatXs,
    rearBenchX,
    rearSeatYs,
  };
}

export function getGazelleInteriorLayout(veh: {
  type?: string;
  length?: number;
  width?: number;
  frameId?: string;
  bodyId?: string;
  engineState?: { frameId?: string; bodyId?: string };
}): GazelleInteriorLayout | null {
  const kind = getGazelleWalkableSaloonKind(veh);
  if (!kind) return null;

  const resolved = resolveVehicleTruckFrameAndBody(veh as {
    type: string;
    frameId?: string;
    bodyId?: string;
    engineState?: { frameId?: string; bodyId?: string };
  });
  const halfL = (veh.length || resolved?.frame.lengthPx || 54) * 0.5;
  const halfW = (veh.width || 22) * 0.5;
  const isFermer = !!resolved?.frame.id.includes('fermer');
  const isIntegral = true;

  const cabinL = isFermer ? 21.8 : 13.8;
  const cabinX = halfL - (isFermer ? 19.2 : 15.2);
  const cabFrontX = cabinX + cabinL * 0.5;
  const cabRearX = cabinX - cabinL * 0.5;
  const cockpitSeatX = cabFrontX - 7.1;
  const partitionX = cabFrontX - 10.8;

  const salRearX = -halfL + 3.2;
  const salFrontX = cabFrontX - 11.4;
  // Realistic GAZelle ЦМФ sliding side door (~1.08 m wide on pass/cargo, ~1.00 m on armored incassation)
  const doorSlideHalf = kind === 'armored_incass' ? 5.0 : 5.4;
  const doorSlideWidth = doorSlideHalf * 2;
  const doorSlideX = salFrontX - 0.1 - doorSlideHalf;

  // Passenger ЦМФ seating rows proportioned to player torso/legs (~9.6 px row pitch, 3 rear seats)
  const rearBenchX = salRearX + 3.2;
  const leftStart = salFrontX - 4.0;
  const leftEnd = rearBenchX + 7.0;
  const passengerLeftXs: number[] = [];
  for (let x = leftStart; x >= leftEnd - 0.5; x -= 9.6) {
    passengerLeftXs.push(Number(x.toFixed(2)));
  }

  const rightStart = doorSlideX - doorSlideHalf - 3.4;
  const passengerRightXs: number[] = [];
  for (let x = rightStart; x >= leftEnd - 0.5; x -= 9.6) {
    passengerRightXs.push(Number(x.toFixed(2)));
  }
  const rearSeatYs = [-6.2, 0, 6.2];

  // Armored cash-in-transit escort seat (near front-left of armored bay)
  const escortSeatX = salFrontX - 3.6;
  const escortSeatY = -5.6;

  return {
    kind,
    isIntegral,
    isFermer,
    halfL,
    halfW,
    cabFrontX,
    cabRearX,
    cockpitSeatX,
    partitionX,
    salRearX,
    salFrontX,
    doorSlideX,
    doorSlideHalf,
    doorSlideWidth,
    escortSeatX,
    escortSeatY,
    passengerLeftXs,
    passengerRightXs,
    rearBenchX,
    rearSeatYs,
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function smoothstep01(t: number): number {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

export function getVehicleDoorProgress(veh: {
  sideDoorOpen?: boolean;
  sideDoorProgress?: number;
  rearDoorsOpen?: boolean;
  rearDoorsProgress?: number;
  frontDoorOpen?: boolean;
  frontDoorProgress?: number;
  midDoorOpen?: boolean;
  midDoorProgress?: number;
  tailgateOpen?: boolean;
  tailgateProgress?: number;
}, doorKey: VehicleDoorKey): number {
  if (doorKey === 'front') {
    if (typeof veh.frontDoorProgress === 'number' && Number.isFinite(veh.frontDoorProgress)) return clamp01(veh.frontDoorProgress);
    return veh.frontDoorOpen ? 1 : 0;
  }
  if (doorKey === 'middle') {
    if (typeof veh.midDoorProgress === 'number' && Number.isFinite(veh.midDoorProgress)) return clamp01(veh.midDoorProgress);
    return veh.midDoorOpen ? 1 : 0;
  }
  if (doorKey === 'tailgate') {
    if (typeof veh.tailgateProgress === 'number' && Number.isFinite(veh.tailgateProgress)) return clamp01(veh.tailgateProgress);
    if (typeof veh.rearDoorsProgress === 'number' && Number.isFinite(veh.rearDoorsProgress)) return clamp01(veh.rearDoorsProgress);
    return veh.tailgateOpen || veh.rearDoorsOpen ? 1 : 0;
  }
  if (doorKey === 'rear') {
    if (typeof veh.rearDoorsProgress === 'number' && Number.isFinite(veh.rearDoorsProgress)) return clamp01(veh.rearDoorsProgress);
    return veh.rearDoorsOpen ? 1 : 0;
  }
  if (doorKey === 'side') {
    if (typeof veh.sideDoorProgress === 'number' && Number.isFinite(veh.sideDoorProgress)) return clamp01(veh.sideDoorProgress);
    return veh.sideDoorOpen ? 1 : 0;
  }
  return 1;
}

export function isVehicleDoorOpen(veh: {
  sideDoorOpen?: boolean;
  rearDoorsOpen?: boolean;
  frontDoorOpen?: boolean;
  midDoorOpen?: boolean;
  tailgateOpen?: boolean;
}, doorKey: VehicleDoorKey): boolean {
  if (doorKey === 'front') return !!veh.frontDoorOpen;
  if (doorKey === 'middle') return !!veh.midDoorOpen;
  if (doorKey === 'tailgate') return !!veh.tailgateOpen || !!veh.rearDoorsOpen;
  if (doorKey === 'rear') return !!veh.rearDoorsOpen;
  if (doorKey === 'side') return !!veh.sideDoorOpen;
  return true;
}

export function setVehicleDoorOpen(veh: Vehicle, doorKey: VehicleDoorKey, open: boolean): void {
  if (doorKey === 'front') {
    veh.frontDoorOpen = open;
    if (veh.frontDoorProgress === undefined) veh.frontDoorProgress = open ? 0 : 1;
  } else if (doorKey === 'middle') {
    veh.midDoorOpen = open;
    if (veh.midDoorProgress === undefined) veh.midDoorProgress = open ? 0 : 1;
  } else if (doorKey === 'tailgate') {
    veh.tailgateOpen = open;
    veh.rearDoorsOpen = open;
    if (veh.tailgateProgress === undefined) veh.tailgateProgress = open ? 0 : 1;
    if (veh.rearDoorsProgress === undefined) veh.rearDoorsProgress = open ? 0 : 1;
  } else if (doorKey === 'rear') {
    veh.rearDoorsOpen = open;
    if (veh.rearDoorsProgress === undefined) veh.rearDoorsProgress = open ? 0 : 1;
  } else if (doorKey === 'side') {
    veh.sideDoorOpen = open;
    if (veh.sideDoorProgress === undefined) veh.sideDoorProgress = open ? 0 : 1;
  }
}

export function getGazelleSideDoorProgress(veh: {
  sideDoorOpen?: boolean;
  sideDoorProgress?: number;
}): number {
  return getVehicleDoorProgress(veh, 'side');
}

export function getGazelleRearDoorsProgress(veh: {
  rearDoorsOpen?: boolean;
  rearDoorsProgress?: number;
}): number {
  return getVehicleDoorProgress(veh, 'rear');
}

export function getVanInteriorLayout(veh?: {
  type?: string;
  length?: number;
  width?: number;
} | null): VanInteriorLayout | null {
  const type = veh?.type;
  if (type !== 'van' && type !== 'van_cargo_old' && type !== 'delivery_truck' && type !== 'van_camper') return null;
  const cfg = type ? CAR_CONFIGS[type] : null;
  const halfL = (veh?.length || cfg?.length || 50) * 0.5;
  const halfW = (veh?.width || cfg?.width || 22) * 0.5;
  const wallOutY = type === 'van_camper' ? halfW * 1.03 : halfW;
  const partitionX = type === 'van_cargo_old' ? halfL * 0.35 : halfL * 0.28;
  const minX = -halfL + 2.5;
  const maxX = partitionX - 0.8;
  const minY = -wallOutY + 1.5;
  const maxY = wallOutY - 1.5;
  const hasSideDoor = type !== 'delivery_truck';
  const sideDoorKind: 'slide' | 'hinged' | 'none' =
    type === 'delivery_truck'
      ? 'none'
      : type === 'van_cargo_old' || type === 'van_camper'
      ? 'hinged'
      : 'slide';
  const rearDoorKind: 'barn' | 'rollup' | 'none' =
    type === 'van_camper'
      ? 'none'
      : type === 'delivery_truck'
      ? 'rollup'
      : 'barn';
  const sideDoorHalf = type === 'van_camper' ? 3.2 : type === 'van_cargo_old' ? 3.3 : 3.6;
  const sideDoorWidth = sideDoorHalf * 2;
  const sideDoorX =
    type === 'van_cargo_old'
      ? Math.min(2.2, maxX - sideDoorHalf - 0.6)
      : Math.min(1.6, maxX - sideDoorHalf - 0.6);
  return {
    type,
    halfL,
    halfW,
    wallOutY,
    minX,
    maxX,
    minY,
    maxY,
    partitionX,
    sideDoorX,
    sideDoorHalf,
    sideDoorWidth,
    hasSideDoor,
    sideDoorKind,
    rearDoorKind,
  };
}

export function getTruckBodyInteriorLayout(veh?: {
  type?: string;
  length?: number;
  width?: number;
  frameId?: string;
  bodyId?: string;
  engineState?: { frameId?: string; bodyId?: string };
} | null): TruckBodyInteriorLayout | null {
  if (!veh || !veh.type) return null;
  const resolved = resolveVehicleTruckFrameAndBody(veh as {
    type: string;
    frameId?: string;
    bodyId?: string;
    engineState?: { frameId?: string; bodyId?: string };
  });
  if (!resolved) return null;
  const bId = resolved.body.id;
  const isCovered =
    bId === 'body_box_insulated' ||
    bId === 'body_covered_slate' ||
    bId === 'body_gazelle_box_iso' ||
    bId === 'body_gazelle_tent' ||
    bId === 'body_gazelle_bread' ||
    bId === 'body_gazelle_utility' ||
    bId === 'body_armored_vault';
  const isOpenBed = bId === 'body_flatbed_wood' || bId === 'body_gazelle_flatbed';
  const isTipper =
    bId === 'body_dump_zil_mmz' ||
    bId === 'body_dump_kamaz_5511' ||
    bId === 'body_gazelle_tipper';

  if (!isCovered && !isOpenBed && !isTipper) return null;

  const halfL = (veh.length || resolved.frame.lengthPx || 70) * 0.5;
  const halfW = (veh.width || 24) * 0.5;
  const platform = resolved.platform;
  const isGazelle = platform === 'gazelle_old' || platform === 'gazelle_business';
  const isFermer = resolved.frame.id.includes('fermer');
  const hasSleeper = resolved.frame.id === 'frm_kamaz_5410_semi' || bId === 'body_fifth_wheel';

  let cabinL = 13.0;
  let cabinX = halfL - cabinL * 1.35;
  if (isGazelle) {
    cabinL = isFermer ? 21.8 : 13.8;
    cabinX = halfL - (isFermer ? 19.2 : 15.2);
  } else if (platform === 'kamaz') {
    cabinL = hasSleeper ? 15.2 : 12.6;
    cabinX = halfL - cabinL * 0.5 - 2.0;
  } else if (platform === 'gaz53') {
    cabinL = 12.8;
    cabinX = halfL - cabinL * 1.35;
  } else if (platform === 'zil130') {
    cabinL = 13.0;
    cabinX = halfL - cabinL * 1.35;
  } else {
    cabinL = 13.4;
    cabinX = halfL - cabinL * 1.35;
  }

  let cabRearX: number;
  let bedX1: number;
  let bedX2: number;
  let halfBedW: number;

  if (isGazelle) {
    cabRearX = cabinX - cabinL * 0.5 - 0.35;
    bedX1 = -halfL + 0.65;
    bedX2 = cabRearX - 0.9;
    halfBedW = halfW + 0.35;
  } else {
    cabRearX = cabinX - cabinL * 0.5 - 0.4;
    const rearBodyX = -halfL + 1.5;
    if (bId === 'body_armored_vault') {
      bedX1 = rearBodyX + 0.4;
      bedX2 = cabRearX - 0.8;
      halfBedW = halfW - 0.4;
    } else if (bId === 'body_flatbed_wood') {
      bedX1 = rearBodyX + 0.5;
      bedX2 = cabRearX - 1.6;
      halfBedW = halfW - 0.3;
    } else if (bId === 'body_covered_slate') {
      bedX1 = rearBodyX + 0.5;
      bedX2 = cabRearX - 1.6;
      halfBedW = halfW - 0.4;
    } else {
      bedX1 = rearBodyX + 0.5;
      bedX2 = cabRearX - 1.4;
      halfBedW = halfW - 0.4;
    }
  }

  const minX = bedX1 + 1.0;
  const maxX = Math.max(minX + 6, bedX2 - 1.4);
  const minY = -halfBedW + 1.4;
  const maxY = halfBedW - 1.4;

  return {
    bodyId: bId,
    isCovered,
    isOpenBed,
    isTipper,
    isGazelle,
    halfL,
    halfW,
    bedX1,
    bedX2,
    halfBedW,
    minX,
    maxX,
    minY,
    maxY,
  };
}

export function isVehicleWalkable(veh?: {
  type?: string;
  frameId?: string;
  bodyId?: string;
  engineState?: { frameId?: string; bodyId?: string };
} | null): boolean {
  if (!veh || !veh.type) return false;
  if (veh.type === 'bus' || veh.type === 'bus_minibus') return true;
  if (isGazelleIntegralBody(veh)) return true;
  if (veh.type === 'van' || veh.type === 'van_cargo_old' || veh.type === 'delivery_truck' || veh.type === 'van_camper') return true;
  return getTruckBodyInteriorLayout(veh) !== null;
}

export interface GazelleRearDoorLeafPose {
  side: -1 | 1;
  hingeX: number;
  hingeY: number;
  tipX: number;
  tipY: number;
  midX: number;
  midY: number;
  dirX: number;
  dirY: number;
  outX: number;
  outY: number;
  length: number;
  swingRad: number;
  openT: number;
}

export interface GazelleDoorVisualPose {
  sideProg: number;
  rearProg: number;
  gapX1: number;
  gapX2: number;
  slideDoorX1: number;
  slideDoorX2: number;
  slideDoorOutY: number;
  slideDoorInY: number;
  slideCenterX: number;
  slideCenterY: number;
  slideTravel: number;
  slidePopT: number;
  slideTrackT: number;
  rearHingeX: number;
  rearSpanHW: number;
  rearLeaves: [GazelleRearDoorLeafPose, GazelleRearDoorLeafPose];
}

/**
 * Shared geometric pose for integral GAZelle right sliding door and rear twin swing barn doors.
 * Used identically by gazelleModels.ts (renderer) and interactionSystem.ts (hitboxes & outlines).
 */
export function getGazelleDoorVisualPose(
  veh: {
    type?: string;
    length?: number;
    width?: number;
    frameId?: string;
    bodyId?: string;
    engineState?: { frameId?: string; bodyId?: string };
    sideDoorOpen?: boolean;
    sideDoorProgress?: number;
    rearDoorsOpen?: boolean;
    rearDoorsProgress?: number;
  },
  layoutOverride?: GazelleInteriorLayout | null,
  rearEndXOverride?: number
): GazelleDoorVisualPose | null {
  const layout = layoutOverride ?? getGazelleInteriorLayout(veh);
  if (!layout || !layout.isIntegral) return null;

  const halfL = layout.halfL;
  const halfW = layout.halfW;
  const cabHW = halfW - 0.35;
  const sideProg = getGazelleSideDoorProgress(veh);
  const rearProg = getGazelleRearDoorsProgress(veh);

  // Sliding right-side door: first pops outward onto rail (0..0.18), then glides rearward (0.18..1.0)
  const gapX1 = layout.doorSlideX - layout.doorSlideHalf;
  const gapX2 = layout.doorSlideX + layout.doorSlideHalf;
  const slideTravel = layout.doorSlideWidth - 0.15;
  const slidePopT = smoothstep01(sideProg / 0.18);
  const slideTrackT = smoothstep01((sideProg - 0.18) / 0.82);
  const slideShiftX = -slideTravel * slideTrackT;
  const popOutY = 1.24 * slidePopT;
  const doorThick = layout.kind === 'armored_incass' ? 1.05 : 0.82;
  const slideDoorX1 = gapX1 + slideShiftX;
  const slideDoorX2 = gapX2 + slideShiftX;
  const slideDoorInY = cabHW - doorThick + popOutY;
  const slideDoorOutY = cabHW + popOutY;

  // Rear twin barn doors hinged at outer rear corners (-halfL, ±rearSpanHW)
  const rearEndX = rearEndXOverride ?? (-halfL + 0.45);
  const rearHingeX = rearEndX + 0.35;
  const rearSpanHW = cabHW * 0.86;
  const leafLen = rearSpanHW - 0.22;
  const maxSwingRad = layout.kind === 'armored_incass' ? 2.05 : 2.30;

  const buildLeaf = (side: -1 | 1): GazelleRearDoorLeafPose => {
    // Natural van twin-door stagger: right primary leaf unlatches slightly before left leaf
    const rawT = side > 0 ? clamp01(rearProg * 1.14) : clamp01((rearProg - 0.12) / 0.88);
    const openT = smoothstep01(rawT);
    const swingRad = openT * maxSwingRad;
    const dirX = -Math.sin(swingRad);
    const dirY = -side * Math.cos(swingRad);
    const outX = -Math.cos(swingRad);
    const outY = side * Math.sin(swingRad);
    const hingeX = rearHingeX;
    const hingeY = side * rearSpanHW;
    const tipX = hingeX + dirX * leafLen;
    const tipY = hingeY + dirY * leafLen;
    return {
      side,
      hingeX,
      hingeY,
      tipX,
      tipY,
      midX: (hingeX + tipX) * 0.5,
      midY: (hingeY + tipY) * 0.5,
      dirX,
      dirY,
      outX,
      outY,
      length: leafLen,
      swingRad,
      openT,
    };
  };

  return {
    sideProg,
    rearProg,
    gapX1,
    gapX2,
    slideDoorX1,
    slideDoorX2,
    slideDoorOutY,
    slideDoorInY,
    slideCenterX: (slideDoorX1 + slideDoorX2) * 0.5,
    slideCenterY: (slideDoorInY + slideDoorOutY) * 0.5,
    slideTravel,
    slidePopT,
    slideTrackT,
    rearHingeX,
    rearSpanHW,
    rearLeaves: [buildLeaf(-1), buildLeaf(1)],
  };
}

export type ArticulatedDoorLeafPose = GazelleRearDoorLeafPose;

function buildTwinRearBarnLeaves(
  rearHingeX: number,
  rearSpanHW: number,
  leafLen: number,
  rearProg: number,
  maxSwingRad: number
): [ArticulatedDoorLeafPose, ArticulatedDoorLeafPose] {
  const buildLeaf = (side: -1 | 1): ArticulatedDoorLeafPose => {
    const rawT = side > 0 ? clamp01(rearProg * 1.14) : clamp01((rearProg - 0.12) / 0.88);
    const openT = smoothstep01(rawT);
    const swingRad = openT * maxSwingRad;
    const dirX = -Math.sin(swingRad);
    const dirY = -side * Math.cos(swingRad);
    const outX = -Math.cos(swingRad);
    const outY = side * Math.sin(swingRad);
    const hingeX = rearHingeX;
    const hingeY = side * rearSpanHW;
    const tipX = hingeX + dirX * leafLen;
    const tipY = hingeY + dirY * leafLen;
    return {
      side,
      hingeX,
      hingeY,
      tipX,
      tipY,
      midX: (hingeX + tipX) * 0.5,
      midY: (hingeY + tipY) * 0.5,
      dirX,
      dirY,
      outX,
      outY,
      length: leafLen,
      swingRad,
      openT,
    };
  };
  return [buildLeaf(-1), buildLeaf(1)];
}

/**
 * Side hinged outward-opening door (hinged at front jamb `hingeX`, closing rearward to `hingeX - length`).
 */
function buildRightSideHingedLeaf(
  hingeX: number,
  hingeY: number,
  length: number,
  sideProg: number,
  maxSwingRad: number = 1.65
): ArticulatedDoorLeafPose {
  const openT = smoothstep01(sideProg);
  const swingRad = openT * maxSwingRad;
  const dirX = -Math.cos(swingRad);
  const dirY = Math.sin(swingRad);
  const outX = Math.sin(swingRad);
  const outY = Math.cos(swingRad);
  const tipX = hingeX + dirX * length;
  const tipY = hingeY + dirY * length;
  return {
    side: 1,
    hingeX,
    hingeY,
    tipX,
    tipY,
    midX: (hingeX + tipX) * 0.5,
    midY: (hingeY + tipY) * 0.5,
    dirX,
    dirY,
    outX,
    outY,
    length,
    swingRad,
    openT,
  };
}

export interface CityBusDoorEntryPose {
  doorKey: 'front' | 'middle' | 'rear';
  dx: number;
  halfSpan: number;
  gapX1: number;
  gapX2: number;
  wallY: number;
  prog: number;
  /** Rearward (-1) and forward (+1) inward-folding planetary door leaves */
  leaves: [ArticulatedDoorLeafPose, ArticulatedDoorLeafPose];
}

export interface CityBusDoorsVisualPose {
  halfL: number;
  halfW: number;
  wallY: number;
  doors: [CityBusDoorEntryPose, CityBusDoorEntryPose, CityBusDoorEntryPose];
}

export function getCityBusDoorsVisualPose(
  veh?: {
    type?: string;
    length?: number;
    width?: number;
    frontDoorOpen?: boolean;
    frontDoorProgress?: number;
    midDoorOpen?: boolean;
    midDoorProgress?: number;
    rearDoorsOpen?: boolean;
    rearDoorsProgress?: number;
  } | null
): CityBusDoorsVisualPose {
  const cb = getCityBusInteriorLayout(veh);
  const wallY = cb.halfW - 0.35;
  const buildEntry = (
    doorKey: 'front' | 'middle' | 'rear',
    dx: number,
    halfSpan: number
  ): CityBusDoorEntryPose => {
    const prog = veh ? getVehicleDoorProgress(veh, doorKey) : 0;
    const openT = smoothstep01(prog);
    // Authentic city-bus planetary door: rotary stanchions swing both leaves INWARD (-Y)
    // and tuck them flush along the front/rear modesty screens inside the stepwell.
    const swingRad = openT * 1.48;
    const leafLen = halfSpan - 0.12;
    const gapX1 = dx - halfSpan;
    const gapX2 = dx + halfSpan;
    const armShiftInY = -0.55 * openT;
    const armSpreadX = 0.25 * openT;

    // Rearward leaf (-1): pivots at rear jamb (gapX1), rotates inward (-Y)
    const rHingeX = gapX1 - armSpreadX;
    const rHingeY = wallY + armShiftInY;
    const rDirX = Math.cos(swingRad);
    const rDirY = -Math.sin(swingRad);
    const rTipX = rHingeX + rDirX * leafLen;
    const rTipY = rHingeY + rDirY * leafLen;
    const rearLeaf: ArticulatedDoorLeafPose = {
      side: -1,
      hingeX: rHingeX,
      hingeY: rHingeY,
      tipX: rTipX,
      tipY: rTipY,
      midX: (rHingeX + rTipX) * 0.5,
      midY: (rHingeY + rTipY) * 0.5,
      dirX: rDirX,
      dirY: rDirY,
      outX: Math.sin(swingRad),
      outY: Math.cos(swingRad),
      length: leafLen,
      swingRad,
      openT,
    };

    // Forward leaf (+1): pivots at front jamb (gapX2), rotates inward (-Y)
    const fHingeX = gapX2 + armSpreadX;
    const fHingeY = wallY + armShiftInY;
    const fDirX = -Math.cos(swingRad);
    const fDirY = -Math.sin(swingRad);
    const fTipX = fHingeX + fDirX * leafLen;
    const fTipY = fHingeY + fDirY * leafLen;
    const fwdLeaf: ArticulatedDoorLeafPose = {
      side: 1,
      hingeX: fHingeX,
      hingeY: fHingeY,
      tipX: fTipX,
      tipY: fTipY,
      midX: (fHingeX + fTipX) * 0.5,
      midY: (fHingeY + fTipY) * 0.5,
      dirX: fDirX,
      dirY: fDirY,
      outX: -Math.sin(swingRad),
      outY: Math.cos(swingRad),
      length: leafLen,
      swingRad,
      openT,
    };

    return {
      doorKey,
      dx,
      halfSpan,
      gapX1,
      gapX2,
      wallY,
      prog,
      leaves: [rearLeaf, fwdLeaf],
    };
  };

  return {
    halfL: cb.halfL,
    halfW: cb.halfW,
    wallY,
    doors: [
      buildEntry('front', cb.doorFrontX, CITY_BUS_DOOR_HALF_SPAN.front),
      buildEntry('middle', cb.doorMidX, CITY_BUS_DOOR_HALF_SPAN.middle),
      buildEntry('rear', cb.doorRearX, CITY_BUS_DOOR_HALF_SPAN.rear),
    ],
  };
}

export interface MinibusDoorVisualPose {
  halfL: number;
  halfW: number;
  cabHW: number;
  sideProg: number;
  rearProg: number;
  gapX1: number;
  gapX2: number;
  slideDoorX1: number;
  slideDoorX2: number;
  slideDoorInY: number;
  slideDoorOutY: number;
  slideCenterX: number;
  slideCenterY: number;
  slideTravel: number;
  slidePopT: number;
  slideTrackT: number;
  rearEndX: number;
  rearHingeX: number;
  rearSpanHW: number;
  rearLeaves: [ArticulatedDoorLeafPose, ArticulatedDoorLeafPose];
}

export function getMinibusDoorVisualPose(
  veh: {
    type?: string;
    length?: number;
    width?: number;
    sideDoorOpen?: boolean;
    sideDoorProgress?: number;
    rearDoorsOpen?: boolean;
    rearDoorsProgress?: number;
  },
  layoutOverride?: MinibusInteriorLayout | null,
  rearEndXOverride?: number
): MinibusDoorVisualPose {
  const mb = layoutOverride ?? getMinibusInteriorLayout(veh);
  const cabHW = mb.halfW - 0.35;
  const sideProg = getVehicleDoorProgress(veh, 'side');
  const rearProg = getVehicleDoorProgress(veh, 'rear');

  const doorSlideHalf = 4.0;
  const gapX1 = mb.doorSlideX - doorSlideHalf;
  const gapX2 = mb.doorSlideX + doorSlideHalf;
  const slideTravel = doorSlideHalf * 2 - 0.1;
  const slidePopT = smoothstep01(sideProg / 0.18);
  const slideTrackT = smoothstep01((sideProg - 0.18) / 0.82);
  const slideShiftX = -slideTravel * slideTrackT;
  const popOutY = 1.15 * slidePopT;
  const doorThick = 0.82;
  const slideDoorX1 = gapX1 + slideShiftX;
  const slideDoorX2 = gapX2 + slideShiftX;
  const slideDoorInY = cabHW - doorThick + popOutY;
  const slideDoorOutY = cabHW + popOutY;

  const rearEndX = rearEndXOverride ?? (-mb.halfL + 0.45);
  const rearHingeX = rearEndX + 0.35;
  const rearSpanHW = cabHW * 0.86;
  const leafLen = rearSpanHW - 0.22;

  return {
    halfL: mb.halfL,
    halfW: mb.halfW,
    cabHW,
    sideProg,
    rearProg,
    gapX1,
    gapX2,
    slideDoorX1,
    slideDoorX2,
    slideDoorInY,
    slideDoorOutY,
    slideCenterX: (slideDoorX1 + slideDoorX2) * 0.5,
    slideCenterY: (slideDoorInY + slideDoorOutY) * 0.5,
    slideTravel,
    slidePopT,
    slideTrackT,
    rearEndX,
    rearHingeX,
    rearSpanHW,
    rearLeaves: buildTwinRearBarnLeaves(rearHingeX, rearSpanHW, leafLen, rearProg, 2.25),
  };
}

export interface VanDoorVisualPose {
  type: string;
  halfL: number;
  halfW: number;
  wallOutY: number;
  cabHW: number;
  sideProg: number;
  rearProg: number;
  hasSideDoor: boolean;
  sideDoorKind: 'slide' | 'hinged' | 'none';
  rearDoorKind: 'barn' | 'rollup' | 'none';
  gapX1: number;
  gapX2: number;
  slideDoorX1: number;
  slideDoorX2: number;
  slideDoorInY: number;
  slideDoorOutY: number;
  slideCenterX: number;
  slideCenterY: number;
  slideTravel: number;
  slidePopT: number;
  sideHingedLeaf: ArticulatedDoorLeafPose | null;
  rearEndX: number;
  rearHingeX: number;
  rearSpanHW: number;
  rearLeaves: [ArticulatedDoorLeafPose, ArticulatedDoorLeafPose] | null;
  shutterRollT: number;
  shutterDrumX: number;
  shutterPanelX1: number;
  shutterPanelX2: number;
}

export function getVanDoorVisualPose(
  veh: {
    type?: string;
    length?: number;
    width?: number;
    sideDoorOpen?: boolean;
    sideDoorProgress?: number;
    rearDoorsOpen?: boolean;
    rearDoorsProgress?: number;
  },
  layoutOverride?: VanInteriorLayout | null,
  rearEndXOverride?: number
): VanDoorVisualPose | null {
  const layout = layoutOverride ?? getVanInteriorLayout(veh);
  if (!layout) return null;

  const cabHW = layout.wallOutY - 0.35;
  const sideProg = layout.hasSideDoor ? getVehicleDoorProgress(veh, 'side') : 0;
  const rearProg = layout.rearDoorKind !== 'none' ? getVehicleDoorProgress(veh, 'rear') : 0;

  const gapX1 = layout.sideDoorX - layout.sideDoorHalf;
  const gapX2 = layout.sideDoorX + layout.sideDoorHalf;
  const slideTravel = layout.sideDoorWidth - 0.1;
  const slidePopT = layout.sideDoorKind === 'slide' ? smoothstep01(sideProg / 0.18) : 0;
  const slideTrackT = layout.sideDoorKind === 'slide' ? smoothstep01((sideProg - 0.18) / 0.82) : 0;
  const slideShiftX = -slideTravel * slideTrackT;
  const popOutY = 1.12 * slidePopT;
  const doorThick = 0.78;
  const slideDoorX1 = gapX1 + slideShiftX;
  const slideDoorX2 = gapX2 + slideShiftX;
  const slideDoorInY = cabHW - doorThick + popOutY;
  const slideDoorOutY = cabHW + popOutY;

  const sideHingedLeaf =
    layout.sideDoorKind === 'hinged'
      ? buildRightSideHingedLeaf(gapX2, cabHW - 0.1, layout.sideDoorWidth - 0.2, sideProg, 1.65)
      : null;

  const rearEndX = rearEndXOverride ?? (-layout.halfL + 0.45);
  const rearHingeX = rearEndX + 0.35;
  const rearSpanHW = cabHW * 0.85;
  const leafLen = rearSpanHW - 0.22;
  const rearLeaves =
    layout.rearDoorKind === 'barn'
      ? buildTwinRearBarnLeaves(rearHingeX, rearSpanHW, leafLen, rearProg, 2.25)
      : null;

  const shutterRollT = layout.rearDoorKind === 'rollup' ? smoothstep01(rearProg) : 0;
  const shutterFullLen = 9.0;
  const shutterDrumX = rearEndX + 0.6 + shutterFullLen;
  const shutterPanelX1 = rearEndX + 0.35 + (shutterDrumX - (rearEndX + 0.35)) * shutterRollT;
  const shutterPanelX2 = Math.max(shutterPanelX1 + 1.35, Math.min(shutterDrumX + 0.8, shutterPanelX1 + 1.6 + shutterRollT * 1.4));

  return {
    type: layout.type,
    halfL: layout.halfL,
    halfW: layout.halfW,
    wallOutY: layout.wallOutY,
    cabHW,
    sideProg,
    rearProg,
    hasSideDoor: layout.hasSideDoor,
    sideDoorKind: layout.sideDoorKind,
    rearDoorKind: layout.rearDoorKind,
    gapX1,
    gapX2,
    slideDoorX1,
    slideDoorX2,
    slideDoorInY,
    slideDoorOutY,
    slideCenterX: (slideDoorX1 + slideDoorX2) * 0.5,
    slideCenterY: (slideDoorInY + slideDoorOutY) * 0.5,
    slideTravel,
    slidePopT,
    sideHingedLeaf,
    rearEndX,
    rearHingeX,
    rearSpanHW,
    rearLeaves,
    shutterRollT,
    shutterDrumX,
    shutterPanelX1,
    shutterPanelX2,
  };
}

export interface TruckBodyDoorVisualPose {
  bodyId: string;
  isCovered: boolean;
  isOpenBed: boolean;
  bx1: number;
  bx2: number;
  bodyHW: number;
  rearProg: number;
  sideProg: number;
  tailProg: number;
  rearHingeX: number;
  rearSpanHW: number;
  rearLeaves: [ArticulatedDoorLeafPose, ArticulatedDoorLeafPose] | null;
  hasBreadSideDoor: boolean;
  sideGapX1: number;
  sideGapX2: number;
  sideHingedLeaf: ArticulatedDoorLeafPose | null;
  tailgateDropLen: number;
  tailgateX1: number;
  tailgateX2: number;
}

export function getTruckBodyDoorVisualPose(
  veh: {
    type?: string;
    length?: number;
    width?: number;
    frameId?: string;
    bodyId?: string;
    engineState?: { frameId?: string; bodyId?: string };
    sideDoorOpen?: boolean;
    sideDoorProgress?: number;
    rearDoorsOpen?: boolean;
    rearDoorsProgress?: number;
    tailgateOpen?: boolean;
    tailgateProgress?: number;
  },
  layoutOverride?: TruckBodyInteriorLayout | null,
  rearCrushOffset: number = 0
): TruckBodyDoorVisualPose | null {
  const tb = layoutOverride ?? getTruckBodyInteriorLayout(veh);
  if (!tb || (!tb.isCovered && !tb.isOpenBed)) return null;

  const bx1 = tb.bedX1 + rearCrushOffset;
  const bx2 = tb.bedX2;
  const bodyHW = tb.halfBedW;
  const rearProg = tb.isCovered ? getVehicleDoorProgress(veh, 'rear') : 0;
  const sideProg = tb.bodyId === 'body_gazelle_bread' ? getVehicleDoorProgress(veh, 'side') : 0;
  const tailProg = tb.isOpenBed ? getVehicleDoorProgress(veh, 'tailgate') : 0;

  const rearHingeX = bx1 + 0.35;
  const rearSpanHW = bodyHW - 0.55;
  const leafLen = rearSpanHW - 0.25;
  const maxSwingRad = tb.bodyId === 'body_armored_vault' ? 2.15 : 2.35;
  const rearLeaves = tb.isCovered
    ? buildTwinRearBarnLeaves(rearHingeX, rearSpanHW, leafLen, rearProg, maxSwingRad)
    : null;

  const hasBreadSideDoor = tb.bodyId === 'body_gazelle_bread';
  const sideMidX = (bx1 + bx2) * 0.5;
  const sideGapX1 = sideMidX - 3.6;
  const sideGapX2 = sideMidX + 3.6;
  const sideHingedLeaf = hasBreadSideDoor
    ? buildRightSideHingedLeaf(sideGapX2, bodyHW - 0.2, 7.0, sideProg, 1.65)
    : null;

  const dropT = smoothstep01(tailProg);
  const tailgateDropLen = 3.8 * dropT;
  const tailgateX1 = tailProg > 0.05 ? bx1 - tailgateDropLen : bx1;
  const tailgateX2 = tailProg > 0.05 ? bx1 + 0.35 : bx1 + 1.6;

  return {
    bodyId: tb.bodyId,
    isCovered: tb.isCovered,
    isOpenBed: tb.isOpenBed,
    bx1,
    bx2,
    bodyHW,
    rearProg,
    sideProg,
    tailProg,
    rearHingeX,
    rearSpanHW,
    rearLeaves,
    hasBreadSideDoor,
    sideGapX1,
    sideGapX2,
    sideHingedLeaf,
    tailgateDropLen,
    tailgateX1,
    tailgateX2,
  };
}

/**
 * Returns list of interactive passenger and driver seats for a bus or walkable GAZelle archetype
 */
export function getBusSeatPositions(busTypeOrVehicle: string | Vehicle): BusSeat[] {
  const veh = typeof busTypeOrVehicle === 'object' ? busTypeOrVehicle : null;
  const busType = typeof busTypeOrVehicle === 'string' ? busTypeOrVehicle : busTypeOrVehicle.type;

  if (veh) {
    const gz = getGazelleInteriorLayout(veh);
    if (gz) {
      const seats: BusSeat[] = [];

      if (gz.isIntegral) {
        seats.push({
          id: 'driver',
          localX: gz.cockpitSeatX,
          localY: -5.3,
          angle: 0,
          isDriver: true,
          labelRu: 'Водительское кресло ГАЗели',
        });
        seats.push({
          id: 'front_pass',
          localX: gz.cockpitSeatX,
          localY: 5.3,
          angle: 0,
          labelRu: 'Переднее место кабины',
        });
      }

      if (gz.kind === 'passenger') {
        gz.passengerLeftXs.forEach((sx, idx) => {
          seats.push({
            id: `gz_seat_l${idx + 1}`,
            localX: sx,
            localY: -6.5,
            angle: 0,
            labelRu: `Пассажирское сиденье (левый ряд, место ${idx + 1})`,
          });
        });
        gz.passengerRightXs.forEach((sx, idx) => {
          seats.push({
            id: `gz_seat_r${idx + 1}`,
            localX: sx,
            localY: 6.5,
            angle: 0,
            labelRu: `Пассажирское сиденье (правый ряд, место ${idx + 1})`,
          });
        });
        gz.rearSeatYs.forEach((ry, idx) => {
          seats.push({
            id: `gz_rear_${idx + 1}`,
            localX: gz.rearBenchX,
            localY: ry,
            angle: 0,
            labelRu: idx === 0 || idx === 2 ? 'Задний ряд салона (у окна)' : 'Задний ряд салона (центр)',
          });
        });
        return seats;
      }

      if (gz.kind === 'armored_incass') {
        seats.push({
          id: 'incass_escort',
          localX: gz.escortSeatX,
          localY: gz.escortSeatY,
          angle: 0,
          labelRu: 'Кресло старшего инкассатора',
        });
        return seats;
      }

      // cargo_cmf has NO rear passenger seats — only front cockpit seats
      return seats;
    }
  }

  if (busType === 'bus_minibus') {
    const mb = getMinibusInteriorLayout(veh);
    const seats: BusSeat[] = [
      { id: 'driver', localX: mb.driverSeatX, localY: mb.driverSeatY, angle: 0, isDriver: true, labelRu: 'Водительское кресло микроавтобуса' },
      { id: 'front_pass', localX: mb.frontPassSeatX, localY: mb.frontPassSeatY, angle: 0, labelRu: 'Переднее пассажирское место' },
    ];
    mb.leftSeatXs.forEach((sx, idx) => {
      seats.push({
        id: `seat_l${idx + 1}`,
        localX: sx,
        localY: mb.leftSeatY,
        angle: 0,
        labelRu: `Пассажирское сиденье (левый ряд, место ${idx + 1})`,
      });
    });
    mb.rightSeatXs.forEach((sx, idx) => {
      seats.push({
        id: `seat_r${idx + 1}`,
        localX: sx,
        localY: mb.rightSeatY,
        angle: 0,
        labelRu: `Пассажирское сиденье (правый ряд, место ${idx + 1})`,
      });
    });
    mb.rearSeatYs.forEach((ry, idx) => {
      seats.push({
        id: `rear_${idx + 1}`,
        localX: mb.rearBenchX,
        localY: ry,
        angle: 0,
        labelRu: idx === 0 ? 'Задний ряд сидений (левое окно)' : idx === 2 ? 'Задний ряд сидений (правое окно)' : 'Задний ряд сидений (центр)',
      });
    });
    return seats;
  }

  // Standard 12m City Bus (Metro Linemaster CityBus)
  const cb = getCityBusInteriorLayout(veh);
  const seats: BusSeat[] = [
    { id: 'driver', localX: cb.driverSeatX, localY: cb.driverSeatY, angle: 0, isDriver: true, labelRu: 'Кресло водителя автобуса' },
  ];

  cb.leftRowXs.forEach((sx, idx) => {
    seats.push({
      id: `seat_l${idx + 1}_w`,
      localX: sx,
      localY: cb.leftWinY,
      angle: 0,
      labelRu: `Сиденье у левого окна (ряд ${idx + 1})`,
    });
    seats.push({
      id: `seat_l${idx + 1}_a`,
      localX: sx,
      localY: cb.leftAisleY,
      angle: 0,
      labelRu: `Сиденье у прохода (левый ряд ${idx + 1})`,
    });
  });

  cb.foldingSeatXs.forEach((sx, idx) => {
    seats.push({
      id: `seat_fold_${idx + 1}`,
      localX: sx,
      localY: cb.foldingSeatY,
      angle: Math.PI / 2,
      labelRu: `Откидное сиденье (накопительная площадка ${idx + 1})`,
    });
  });

  cb.rightRowXs.forEach((sx, idx) => {
    seats.push({
      id: `seat_r${idx + 1}`,
      localX: sx,
      localY: cb.rightSingleY,
      angle: 0,
      labelRu: `Одиночное сиденье (правый ряд ${idx + 1})`,
    });
  });

  cb.rearSeatYs.forEach((ry, idx) => {
    seats.push({
      id: `rear_${idx + 1}`,
      localX: cb.rearBenchSeatX,
      localY: ry,
      angle: 0,
      labelRu: idx === 0 ? 'Задний подиум (левое окно)' : idx === 3 ? 'Задний подиум (правое окно)' : 'Задний подиум автобуса',
    });
  });

  return seats;
}

/**
 * Returns passenger and cargo boarding doors for any walkable vehicle (bus, van, truck body, GAZelle)
 */
export function getBusDoors(busTypeOrVehicle: string | Vehicle, length: number = 122, width: number = 29): BusDoor[] {
  const veh = typeof busTypeOrVehicle === 'object' ? busTypeOrVehicle : null;
  const busType = typeof busTypeOrVehicle === 'string' ? busTypeOrVehicle : busTypeOrVehicle.type;
  const cfg = CAR_CONFIGS[busType];
  const halfL = (veh?.length || cfg?.length || length) / 2;
  const halfW = (veh?.width || cfg?.width || width) / 2;

  if (veh) {
    // 1. Integral GAZelle variants (пассажирская, грузовая ЦМФ, инкассаторская)
    const gz = getGazelleInteriorLayout(veh);
    if (gz) {
      return [
        {
          id: 'door_slide',
          doorKey: 'side',
          nameRu:
            gz.kind === 'passenger'
              ? 'Сдвижная дверь салона'
              : gz.kind === 'armored_incass'
              ? 'Бронедверь отсека инкассации'
              : 'Сдвижная грузовая дверь',
          openTitle: gz.kind === 'armored_incass' ? 'Открыть боковую бронедверь' : 'Открыть боковую дверь',
          closeTitle: gz.kind === 'armored_incass' ? 'Закрыть боковую бронедверь' : 'Закрыть боковую дверь',
          enterTitle:
            gz.kind === 'passenger'
              ? 'Войти в салон ГАЗели'
              : gz.kind === 'armored_incass'
              ? 'Войти в бронеотсек'
              : 'Войти в фургон',
          exitTitle:
            gz.kind === 'passenger'
              ? 'Выйти из салона'
              : gz.kind === 'armored_incass'
              ? 'Выйти из бронеотсека'
              : 'Выйти из фургона',
          requiresOpen: true,
          localX: gz.doorSlideX,
          localY: halfW,
          vestibuleLocalX: gz.doorSlideX,
          vestibuleLocalY: Math.max(2.5, halfW - 6.2),
          exitLocalX: gz.doorSlideX,
          exitLocalY: halfW + 6.8,
          width: gz.doorSlideWidth,
        },
        {
          id: 'door_rear',
          doorKey: 'rear',
          nameRu:
            gz.kind === 'armored_incass'
              ? 'Задние бронедвери сейфового отсека'
              : gz.kind === 'passenger'
              ? 'Задние распашные двери салона'
              : 'Задние распашные ворота',
          openTitle: gz.kind === 'armored_incass' ? 'Открыть задние бронедвери' : 'Открыть задние двери',
          closeTitle: gz.kind === 'armored_incass' ? 'Закрыть задние бронедвери' : 'Закрыть задние двери',
          enterTitle:
            gz.kind === 'passenger'
              ? 'Войти в салон ГАЗели'
              : gz.kind === 'armored_incass'
              ? 'Войти в бронеотсек'
              : 'Войти в фургон',
          exitTitle:
            gz.kind === 'passenger'
              ? 'Выйти из салона'
              : gz.kind === 'armored_incass'
              ? 'Выйти из бронеотсека'
              : 'Выйти из фургона',
          requiresOpen: true,
          localX: -halfL + 0.5,
          localY: 0,
          vestibuleLocalX: gz.salRearX + 3.0,
          vestibuleLocalY: gz.kind === 'armored_incass' ? 1.5 : 0,
          exitLocalX: -halfL - 7.2,
          exitLocalY: 0,
          width: 10,
        },
      ];
    }

    // 2. Specialized Truck Superstructure Bodies (фургоны, будки, кунги, евротенты, открытые борта, самосвалы)
    const tb = getTruckBodyInteriorLayout(veh);
    if (tb) {
      const doors: BusDoor[] = [];
      if (tb.isCovered) {
        let nameRu = 'Задние распашные ворота';
        let openTitle = 'Открыть распашные ворота';
        let closeTitle = 'Закрыть ворота';
        let enterTitle = 'Войти в фургон';
        let exitTitle = 'Выйти из фургона';

        if (tb.bodyId === 'body_covered_slate') {
          nameRu = 'Двери кунга';
          openTitle = 'Открыть двери кунга';
          closeTitle = 'Закрыть двери кунга';
          enterTitle = 'Войти в кунг';
          exitTitle = 'Выйти из кунга';
        } else if (tb.bodyId === 'body_gazelle_tent') {
          nameRu = 'Ворота евротента';
          openTitle = 'Открыть ворота евротента';
          closeTitle = 'Закрыть ворота евротента';
          enterTitle = 'Войти в кузов под тент';
          exitTitle = 'Выйти из-под тента';
        } else if (tb.bodyId === 'body_gazelle_utility') {
          nameRu = 'Двери мастерской АВМ';
          openTitle = 'Открыть двери мастерской';
          closeTitle = 'Закрыть двери мастерской';
          enterTitle = 'Войти в мастерскую АВМ';
          exitTitle = 'Выйти из мастерской';
        } else if (tb.bodyId === 'body_armored_vault') {
          nameRu = 'Бронедвери сейфового отсека';
          openTitle = 'Открыть бронедвери';
          closeTitle = 'Закрыть бронедвери';
          enterTitle = 'Войти в бронеотсек';
          exitTitle = 'Выйти из бронеотсека';
        }

        doors.push({
          id: 'door_rear',
          doorKey: 'rear',
          nameRu,
          openTitle,
          closeTitle,
          enterTitle,
          exitTitle,
          requiresOpen: true,
          localX: tb.bedX1,
          localY: 0,
          vestibuleLocalX: tb.bedX1 + 3.2,
          vestibuleLocalY: 0,
          exitLocalX: tb.bedX1 - 7.0,
          exitLocalY: 0,
          width: tb.halfBedW * 1.8,
        });

        if (tb.bodyId === 'body_gazelle_bread') {
          doors.push({
            id: 'door_side',
            doorKey: 'side',
            nameRu: 'Боковая дверь хлебного фургона',
            openTitle: 'Открыть боковую дверь',
            closeTitle: 'Закрыть боковую дверь',
            enterTitle: 'Войти в хлебный фургон',
            exitTitle: 'Выйти из фургона',
            requiresOpen: true,
            localX: (tb.bedX1 + tb.bedX2) * 0.5,
            localY: tb.halfBedW,
            vestibuleLocalX: (tb.bedX1 + tb.bedX2) * 0.5,
            vestibuleLocalY: tb.halfBedW - 3.8,
            exitLocalX: (tb.bedX1 + tb.bedX2) * 0.5,
            exitLocalY: tb.halfBedW + 6.2,
            width: 7.5,
          });
        }
        return doors;
      }

      if (tb.isOpenBed) {
        // Open flatbed platform with single rear tailgate / climb-in zone
        doors.push({
          id: 'door_tailgate',
          doorKey: 'tailgate',
          nameRu: 'Задний борт бортовой платформы',
          openTitle: 'Откинуть задний борт',
          closeTitle: 'Поднять задний борт',
          enterTitle: 'Залезть в кузов',
          exitTitle: 'Слезть из кузова',
          requiresOpen: false,
          localX: tb.bedX1,
          localY: 0,
          vestibuleLocalX: tb.bedX1 + 4.4,
          vestibuleLocalY: 0,
          exitLocalX: tb.bedX1 - 6.8,
          exitLocalY: 0,
          width: tb.halfBedW * 1.8,
        });
        return doors;
      }

      if (tb.isTipper) {
        // Tipper hopper bed with single rear climb-in zone
        doors.push({
          id: 'door_bed',
          doorKey: 'none',
          nameRu: 'Кузов самосвала',
          enterTitle: 'Залезть в кузов самосвала',
          exitTitle: 'Слезть из кузова',
          requiresOpen: false,
          localX: tb.bedX1,
          localY: 0,
          vestibuleLocalX: tb.bedX1 + 3.6,
          vestibuleLocalY: 0,
          exitLocalX: tb.bedX1 - 6.8,
          exitLocalY: 0,
          width: tb.halfBedW * 1.8,
        });
        return doors;
      }
    }

    // 3. Standalone Vans (Буханка, Sprinter/Transit, Степван Bison, Camper)
    const van = getVanInteriorLayout(veh);
    if (van) {
      const isBukhanka = van.type === 'van_cargo_old';
      const isCamper = van.type === 'van_camper';
      const isDelivery = van.type === 'delivery_truck';
      const doors: BusDoor[] = [];

      if (van.rearDoorKind !== 'none') {
        doors.push({
          id: 'door_rear',
          doorKey: 'rear',
          nameRu: isBukhanka
            ? 'Задние распашные двери Буханки'
            : isDelivery
            ? 'Задняя роллетная дверь фургона'
            : 'Задние распашные двери фургона',
          openTitle: isDelivery ? 'Поднять роллетную дверь' : 'Открыть задние двери',
          closeTitle: isDelivery ? 'Опустить роллетную дверь' : 'Закрыть задние двери',
          enterTitle: isBukhanka ? 'Войти в салон Буханки' : 'Войти в фургон',
          exitTitle: isBukhanka ? 'Выйти из Буханки' : 'Выйти из фургона',
          requiresOpen: true,
          localX: -halfL + 0.5,
          localY: 0,
          vestibuleLocalX: isDelivery ? -halfL + 4.4 : -halfL + 3.2,
          vestibuleLocalY: 0,
          exitLocalX: -halfL - 6.8,
          exitLocalY: 0,
          width: isDelivery ? 14.0 : van.wallOutY * 1.5,
        });
      }

      if (van.hasSideDoor) {
        doors.push({
          id: 'door_slide',
          doorKey: 'side',
          nameRu: isBukhanka
            ? 'Боковая дверь салона Буханки'
            : isCamper
            ? 'Дверь жилого модуля'
            : 'Боковая сдвижная дверь фургона',
          openTitle: 'Открыть боковую дверь',
          closeTitle: 'Закрыть боковую дверь',
          enterTitle: isBukhanka
            ? 'Войти в салон Буханки'
            : isCamper
            ? 'Войти в жилой модуль'
            : 'Войти в грузовой отсек',
          exitTitle: isBukhanka
            ? 'Выйти из Буханки'
            : isCamper
            ? 'Выйти из кемпера'
            : 'Выйти из фургона',
          requiresOpen: true,
          localX: van.sideDoorX,
          localY: van.wallOutY,
          vestibuleLocalX: van.sideDoorX,
          vestibuleLocalY: Math.max(2.0, van.wallOutY - 4.4),
          exitLocalX: van.sideDoorX,
          exitLocalY: van.wallOutY + 6.8,
          width: van.sideDoorWidth,
        });
      }
      return doors;
    }
  }

  // 4. Urban Minibus (РАФ-2203 / микроавтобус)
  if (busType === 'bus_minibus') {
    const mb = getMinibusInteriorLayout(veh ?? { length: halfL * 2, width: halfW * 2 });
    return [
      {
        id: 'door_slide',
        doorKey: 'side',
        nameRu: 'Сдвижная дверь салона микроавтобуса',
        openTitle: 'Открыть боковую дверь',
        closeTitle: 'Закрыть боковую дверь',
        enterTitle: 'Войти в салон микроавтобуса',
        exitTitle: 'Выйти из микроавтобуса',
        requiresOpen: true,
        localX: mb.doorSlideX,
        localY: halfW,
        vestibuleLocalX: mb.doorSlideX,
        vestibuleLocalY: Math.max(2.5, halfW - 6.4),
        exitLocalX: mb.doorSlideX,
        exitLocalY: halfW + 7.2,
        width: 8.0,
      },
      {
        id: 'door_rear',
        doorKey: 'rear',
        nameRu: 'Задние распашные двери микроавтобуса',
        openTitle: 'Открыть задние двери',
        closeTitle: 'Закрыть задние двери',
        enterTitle: 'Войти в салон через задние двери',
        exitTitle: 'Выйти через задние двери',
        requiresOpen: true,
        localX: -halfL + 0.5,
        localY: 0,
        vestibuleLocalX: mb.rearWallX + 2.6,
        vestibuleLocalY: 0,
        exitLocalX: -halfL - 7.0,
        exitLocalY: 0,
        width: 8.5,
      },
    ];
  }

  // 5. City Bus (ЛиАЗ-5256 / Metro Linemaster CityBus) with 3 double boarding doors
  const cb = getCityBusInteriorLayout(veh ?? { length: halfL * 2, width: halfW * 2 });
  return [
    {
      id: 'door_front',
      doorKey: 'front',
      nameRu: 'Передняя дверь автобуса (у кабины)',
      openTitle: 'Открыть переднюю дверь',
      closeTitle: 'Закрыть переднюю дверь',
      enterTitle: 'Войти в салон автобуса',
      exitTitle: 'Спуститься из автобуса',
      requiresOpen: true,
      localX: cb.doorFrontX,
      localY: halfW,
      vestibuleLocalX: cb.doorFrontX,
      vestibuleLocalY: Math.max(3.0, halfW - 7.8),
      exitLocalX: cb.doorFrontX,
      exitLocalY: halfW + 7.6,
      width: CITY_BUS_DOOR_HALF_SPAN.front * 2,
    },
    {
      id: 'door_middle',
      doorKey: 'middle',
      nameRu: 'Средняя дверь автобуса (накопительная площадка)',
      openTitle: 'Открыть среднюю дверь',
      closeTitle: 'Закрыть среднюю дверь',
      enterTitle: 'Войти в салон автобуса',
      exitTitle: 'Спуститься из автобуса',
      requiresOpen: true,
      localX: cb.doorMidX,
      localY: halfW,
      vestibuleLocalX: cb.doorMidX,
      vestibuleLocalY: Math.max(2.5, halfW - 8.2),
      exitLocalX: cb.doorMidX,
      exitLocalY: halfW + 7.6,
      width: CITY_BUS_DOOR_HALF_SPAN.middle * 2,
    },
    {
      id: 'door_rear',
      doorKey: 'rear',
      nameRu: 'Задняя дверь автобуса (выход)',
      openTitle: 'Открыть заднюю дверь',
      closeTitle: 'Закрыть заднюю дверь',
      enterTitle: 'Войти в салон автобуса',
      exitTitle: 'Спуститься из автобуса',
      requiresOpen: true,
      localX: cb.doorRearX,
      localY: halfW,
      vestibuleLocalX: cb.doorRearX,
      vestibuleLocalY: Math.max(2.5, halfW - 8.2),
      exitLocalX: cb.doorRearX,
      exitLocalY: halfW + 7.6,
      width: CITY_BUS_DOOR_HALF_SPAN.rear * 2,
    },
  ];
}

/**
 * Constrains player to stay inside the active vehicle interior, saloon, van, or truck bed
 */
export function constrainPlayerToBusInterior(
  player: Player,
  bus: Vehicle,
  dt: number
): void {
  const gz = getGazelleInteriorLayout(bus);
  const isMinibus = bus.type === 'bus_minibus';
  const isCityBus = bus.type === 'bus';
  const van = getVanInteriorLayout(bus);
  const tb = getTruckBodyInteriorLayout(bus);
  const halfL = bus.length / 2;
  const halfW = bus.width / 2;
  const playerRadius = gz ? 1.95 : (isMinibus ? 2.25 : (isCityBus ? 2.55 : 2.0));

  const cb = isCityBus ? getCityBusInteriorLayout(bus) : null;
  const mb = isMinibus ? getMinibusInteriorLayout(bus) : null;

  let minX: number;
  let maxX: number;
  let minY: number;
  let maxY: number;

  const walls: { x1: number; y1: number; x2: number; y2: number }[] = [];

  if (gz) {
    minX = gz.salRearX - 0.4 + playerRadius;
    maxX = gz.isIntegral ? (gz.cabFrontX - 3.6 - playerRadius) : (gz.salFrontX - playerRadius);
    minY = -halfW + 1.8 + playerRadius;
    maxY = halfW - 1.8 - playerRadius;
    if (gz.isIntegral) {
      walls.push({ x1: gz.partitionX, y1: -halfW + 1.5, x2: gz.partitionX, y2: 1.0 });
      walls.push({ x1: gz.cabFrontX - 3.3, y1: -halfW + 1.5, x2: gz.cabFrontX - 3.3, y2: halfW - 1.5 });
    } else {
      walls.push({ x1: gz.salFrontX + 0.5, y1: -halfW + 1.5, x2: gz.salFrontX + 0.5, y2: halfW - 1.5 });
    }
  } else if (mb) {
    minX = mb.rearWallX + playerRadius;
    maxX = mb.frontWallX - 1.4 - playerRadius;
    minY = -mb.wallInY + playerRadius;
    maxY = mb.wallInY - playerRadius;
    walls.push({ x1: mb.cabPartitionX, y1: -mb.wallInY, x2: mb.cabPartitionX, y2: mb.cabPartitionEndY });
    walls.push({ x1: mb.frontWallX - 1.0, y1: -mb.wallInY, x2: mb.frontWallX - 1.0, y2: mb.wallInY });
  } else if (cb) {
    minX = cb.rearWallX + playerRadius;
    maxX = cb.frontWallX - 1.8 - playerRadius;
    minY = -cb.wallInY + playerRadius;
    maxY = cb.wallInY - playerRadius;
    walls.push({ x1: cb.cabPartitionX, y1: -cb.wallInY, x2: cb.cabPartitionX, y2: cb.cabSideY });
    walls.push({ x1: cb.cabPartitionX + 5.5, y1: cb.cabSideY, x2: cb.frontWallX - 2.4, y2: cb.cabSideY });
    walls.push({ x1: cb.frontWallX - 1.6, y1: -cb.wallInY, x2: cb.frontWallX - 1.6, y2: cb.wallInY });
    walls.push({ x1: cb.rearWallX + 0.8, y1: -cb.wallInY, x2: cb.rearWallX + 0.8, y2: cb.wallInY });
  } else if (van) {
    minX = van.minX + playerRadius;
    maxX = van.maxX - playerRadius;
    minY = van.minY + playerRadius;
    maxY = van.maxY - playerRadius;
    walls.push({ x1: van.partitionX, y1: van.minY, x2: van.partitionX, y2: van.maxY });
  } else if (tb) {
    minX = tb.minX + playerRadius;
    maxX = tb.maxX - playerRadius;
    minY = tb.minY + playerRadius;
    maxY = tb.maxY - playerRadius;
  } else {
    minX = -halfL + 2.5 + playerRadius;
    maxX = halfL * 0.4 - playerRadius;
    minY = -halfW + 1.5 + playerRadius;
    maxY = halfW - 1.5 - playerRadius;
  }

  let px = player.busLocalX ?? (minX + maxX) * 0.5;
  let py = player.busLocalY ?? 0;

  px = Math.max(minX, Math.min(maxX, px));
  py = Math.max(minY, Math.min(maxY, py));

  // Resolve collision against walls
  for (const wall of walls) {
    const dx = wall.x2 - wall.x1;
    const dy = wall.y2 - wall.y1;
    const lenSq = dx * dx + dy * dy;
    let t = 0;
    if (lenSq > 0) {
      t = ((px - wall.x1) * dx + (py - wall.y1) * dy) / lenSq;
      t = Math.max(0, Math.min(1, t));
    }
    const closestX = wall.x1 + t * dx;
    const closestY = wall.y1 + t * dy;

    const distDx = px - closestX;
    const distDy = py - closestY;
    const distSq = distDx * distDx + distDy * distDy;
    const minDist = playerRadius + 0.65;

    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq);
      const overlap = minDist - dist;
      if (dist > 0.001) {
        px += (distDx / dist) * overlap;
        py += (distDy / dist) * overlap;
      } else {
        px += minDist;
      }
    }
  }

  // Resolve collision against solid interior furniture/shelves that leave clear aisles
  const furnitureBoxes: { minX: number; maxX: number; minY: number; maxY: number }[] = [];
  if (van) {
    if (van.type === 'delivery_truck') {
      furnitureBoxes.push(
        { minX: van.minX + 1.8, maxX: van.maxX - 2.0, minY: van.minY + 0.4, maxY: van.minY + 3.2 },
        { minX: van.minX + 1.8, maxX: van.maxX - 2.0, minY: van.maxY - 3.2, maxY: van.maxY - 0.4 }
      );
    } else if (van.type === 'van_camper') {
      furnitureBoxes.push({
        minX: van.minX + 7.5,
        maxX: van.maxX - 1.5,
        minY: van.minY + 0.4,
        maxY: van.minY + 3.6,
      });
      const dinX1 = van.minX + 7.5;
      const dinX2 = Math.min(van.maxX - 1.5, van.sideDoorX - van.sideDoorHalf - 1.0);
      if (dinX2 - dinX1 > 5.5) {
        furnitureBoxes.push({
          minX: dinX1,
          maxX: dinX2,
          minY: van.maxY - 3.6,
          maxY: van.maxY - 0.4,
        });
      }
    }
  }

  for (const box of furnitureBoxes) {
    const closestX = Math.max(box.minX, Math.min(px, box.maxX));
    const closestY = Math.max(box.minY, Math.min(py, box.maxY));
    const distDx = px - closestX;
    const distDy = py - closestY;
    const distSq = distDx * distDx + distDy * distDy;
    const minDist = playerRadius + 0.35;
    if (distSq < minDist * minDist && distSq > 0.0001) {
      const dist = Math.sqrt(distSq);
      const overlap = minDist - dist;
      px += (distDx / dist) * overlap;
      py += (distDy / dist) * overlap;
    } else if (distSq <= 0.0001) {
      const dLeft = px - box.minX;
      const dRight = box.maxX - px;
      const dTop = py - box.minY;
      const dBottom = box.maxY - py;
      const minD = Math.min(dLeft, dRight, dTop, dBottom);
      if (minD === dLeft) px = box.minX - minDist;
      else if (minD === dRight) px = box.maxX + minDist;
      else if (minD === dTop) py = box.minY - minDist;
      else py = box.maxY + minDist;
    }
  }

  player.busLocalX = px;
  player.busLocalY = py;
}

/**
 * Returns list of passenger seats in train coaches (Platskart / Kupe)
 */
export function getTrainCoachSeats(car: RollingStockCar): BusSeat[] {
  const halfL = car.length / 2;
  const scale = (car.width || 30) / 60;
  const isPlatskart = (car.type && car.type.includes('platskart')) ||
    (car.name && car.name.toLowerCase().includes('плацкарт'));

  const wcEndX = -halfL + 85 * scale;
  const saloonStartX = wcEndX;
  const saloonEndX = halfL - 75 * scale;
  const saloonL = saloonEndX - saloonStartX;
  const numComps = 9;
  const compW = saloonL / numComps;

  const seats: BusSeat[] = [];

  for (let i = 0; i < numComps; i++) {
    const compX = saloonStartX + i * compW;
    const compNum = i + 1;

    // Left lower berth / seat (facing right / East)
    seats.push({
      id: `train_comp_${compNum}_l`,
      localX: compX + 8 * scale,
      localY: -7 * scale,
      angle: 0,
      labelRu: `Купе №${compNum} (нижняя полка у окна)`
    });

    // Right lower berth / seat (facing left / West)
    seats.push({
      id: `train_comp_${compNum}_r`,
      localX: compX + compW - 8 * scale,
      localY: -7 * scale,
      angle: Math.PI,
      labelRu: `Купе №${compNum} (нижняя полка у двери)`
    });

    if (isPlatskart) {
      // Side lower berth seats along the corridor
      seats.push({
        id: `train_side_${compNum}_l`,
        localX: compX + 8 * scale,
        localY: 8 * scale,
        angle: 0,
        labelRu: `Боковое место №${compNum * 2} (боковушка)`
      });
      seats.push({
        id: `train_side_${compNum}_r`,
        localX: compX + compW - 8 * scale,
        localY: 8 * scale,
        angle: Math.PI,
        labelRu: `Боковое место №${compNum * 2 + 1} (боковушка)`
      });
    }
  }

  // Conductor compartment chair
  seats.push({
    id: 'conductor_chair',
    localX: saloonEndX + 14 * scale,
    localY: -6 * scale,
    angle: 0,
    labelRu: 'Служебное кресло проводника'
  });

  return seats;
}

/**
 * Sit player down on a seat (bus, train, or building furniture)
 */
export function sitPlayerOnSeat(
  player: Player,
  seatState: PlayerSeatState,
  parentAngle?: number
): void {
  player.sittingState = seatState;
  player.speed = 0;
  player.vx = 0;
  player.vy = 0;

  if (seatState.type === 'bus_seat') {
    if (seatState.targetId && !player.insideBusId) {
      player.insideBusId = seatState.targetId;
    }
    if (typeof seatState.localX === 'number') player.busLocalX = seatState.localX;
    if (typeof seatState.localY === 'number') player.busLocalY = seatState.localY;
    player.angle = (parentAngle ?? 0) + (seatState.angle || 0);
  } else if (seatState.type === 'train_seat') {
    if (seatState.targetId && !player.insideCarId) {
      player.insideCarId = seatState.targetId;
    }
    if (typeof seatState.localX === 'number') player.carLocalX = seatState.localX;
    if (typeof seatState.localY === 'number') player.carLocalY = seatState.localY;
    player.angle = (parentAngle ?? 0) + (seatState.angle || 0);
  } else {
    player.angle = seatState.angle;
  }

  player.aimAngle = player.angle;
  player.x = seatState.worldX;
  player.y = seatState.worldY;

  // Gentle sensory sound on sitting
  sound.playUseItem();
}

/**
 * Stand player up from seat
 */
export function standPlayerUp(player: Player): void {
  if (!player.sittingState) return;
  const seat = player.sittingState;
  if (seat.type === 'bus_seat' && seat.targetId) {
    if (!player.insideBusId) player.insideBusId = seat.targetId;
    if (typeof seat.localX === 'number') player.busLocalX = seat.localX;
    if (typeof seat.localY === 'number') player.busLocalY = seat.localY;
  } else if (seat.type === 'train_seat' && seat.targetId) {
    if (!player.insideCarId) player.insideCarId = seat.targetId;
    if (typeof seat.localX === 'number') player.carLocalX = seat.localX;
    if (typeof seat.localY === 'number') player.carLocalY = seat.localY;
  }
  player.sittingState = null;
  player.vx = 0;
  player.vy = 0;
  player.speed = 0;
  player.aimAngle = player.angle;
  sound.playUseItem();
}
