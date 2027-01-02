/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { Building, GameWorld, InventoryItem, Player, Vehicle } from './types';
import { onlineManager } from './onlineSystem';
import {
  CAR_CONFIGS,
  ensureVehicleFluidTank,
  getVehicleFuelCapPosition,
  getVehicleWaterHoseAnchor,
  getLiquidNameRu,
  isTrailerVehicle,
  canVehicleHaveHitch,
} from './vehicleHelpers';
import { getAllBuildingEntrances } from './physics';
import { getBuildingLayout, getBuildingFloorsCount, getApartmentDoorSegment } from './buildingInteriors';
import { isPlayerNearGasStationCashier, getNearbyGasPump, getNearbyVehicleForFueling, FUEL_GRADES } from './gasStationSystem';
import { getCityApartments, getApartmentById, getApartmentForPlot, hasPlayerApartmentKey } from './propertySystem';
import {
  FURNITURE_STORAGE_CONFIGS,
  buildFurnitureStorageId,
  getFurnitureStorageUserLabel,
} from './furnitureStorageSystem';
import {
  getBusSeatPositions,
  getBusDoors,
  getTrainCoachSeats,
  getGazelleInteriorLayout,
  getGazelleDoorVisualPose,
  getCityBusDoorsVisualPose,
  getMinibusDoorVisualPose,
  getVanDoorVisualPose,
  getTruckBodyDoorVisualPose,
  getPickupBedDoorVisualPose,
  getTrailerDoorVisualPose,
  getGazelleSideDoorProgress,
  getGazelleRearDoorsProgress,
  isVehicleWalkable,
  isVehicleDoorOpen,
  getVehicleDoorProgress,
  ArticulatedDoorLeafPose,
  GazelleDoorVisualPose,
  CityBusDoorsVisualPose,
  MinibusDoorVisualPose,
  VanDoorVisualPose,
  TruckBodyDoorVisualPose,
  PickupBedDoorVisualPose,
  TrailerDoorVisualPose,
  VehicleDoorKey,
} from './busInteriorSystem';
import {
  isVehicleCraneTruck,
  isVehicleVacuumTruck,
  getVehicleVacuumBodyId,
  getVehicleCraneGeometry,
  resolveVehicleTruckFrameAndBody,
  isGazelleWalkableVehicle,
  isGazelleIntegralBody,
  getGazelleWalkableSaloonKind,
} from './truckChassisVariants';
import { getEngineBayLayout } from './engineBlueprint';
import { getVehicleCabinDimensions } from './vehicleArchetypes';
import { getVehicleHoodOpenProgress } from './engineBayVisuals';
import { getFenceGateSpan, getGraveBlockBlueprint } from './cemeteryRenderer';

export type InteractionType =
  | 'enter_vehicle'
  | 'exit_vehicle'
  | 'enter_crane_cab'
  | 'exit_crane_cab'
  | 'crane_outriggers_panel'
  | 'open_hood'
  | 'close_hood'
  | 'inspect_engine_bay'
  | 'fuel_insert'
  | 'fuel_remove'
  | 'pump_take_nozzle'
  | 'pump_return_nozzle'
  | 'gas_cashier'
  | 'water_hose_take'
  | 'water_hose_stow'
  | 'vacuum_gate_valve_toggle'
  | 'vacuum_pump_panel'
  | 'vacuum_hose_mode_toggle'
  | 'enter_building'
  | 'exit_building'
  | 'building_shop'
  | 'building_elevator'
  | 'pickup_item'
  | 'pickup_litter'
  | 'eco_recycle'
  | 'trash_throw'
  | 'hand_item'
  | 'trailer_hitch'
  | 'trailer_unhitch'
  | 'trailer_hitch_hint'
  | 'trailer_connect_plug'
  | 'trailer_disconnect_plug'
  | 'trailer_connect_brakes'
  | 'trailer_disconnect_brakes'
  | 'trailer_toggle_handbrake'
  | 'real_estate_agency'
  | 'apartment_door_lock'
  | 'apartment_door_locked_nokey'
  | 'apartment_door_enter'
  | 'apartment_exit'
  | 'gate_open_close'
  | 'gate_lock_unlock'
  | 'gate_locked_nokey'
  | 'furniture_storage'
  | 'bed_sleep'
  | 'furniture_pickup'
  | 'furniture_rotate'
  | 'tow_rope_detach'
  | 'enter_passenger_car'
  | 'exit_passenger_car'
  | 'enter_bus_saloon'
  | 'exit_bus_saloon'
  | 'open_vehicle_door'
  | 'close_vehicle_door'
  | 'open_gazelle_door'
  | 'close_gazelle_door'
  | 'sit_seat'
  | 'stand_up';

/**
 * Ties an outline to a moving parent (road vehicle or railway car) by local offset. The renderer re-derives the
 * world position from the parent's live transform every frame, so the contour stays rigidly glued to the body
 * instead of trailing a position that was sampled earlier in the frame.
 */
export interface InteractionOutlineAnchor {
  kind: 'vehicle' | 'rollingStock';
  id: string;
  /** Local centre of a rect or circle outline in the parent's frame. */
  localX: number;
  localY: number;
  /** Rect only: outline rotation relative to the parent. */
  angleOffset: number;
  /** Polygon only: vertices in the parent's frame. */
  localPoints?: { x: number; y: number }[];
}

export type InteractionOutlineShape =
  | {
      kind: 'rect';
      cx: number;
      cy: number;
      width: number;
      height: number;
      angle: number;
      radius?: number;
      anchor?: InteractionOutlineAnchor;
    }
  | {
      kind: 'circle';
      cx: number;
      cy: number;
      radius: number;
      anchor?: InteractionOutlineAnchor;
    }
  | {
      kind: 'polygon';
      points: { x: number; y: number }[];
      anchor?: InteractionOutlineAnchor;
    };

export interface InteractionTarget {
  type: InteractionType;
  actionTitle: string;
  detail?: string;
  x: number;
  y: number;
  worldX?: number;
  worldY?: number;
  dist: number;
  score: number;
  outline: InteractionOutlineShape;
  data?: any;
  isSelfAction?: boolean;
}

export function getAngleDiff(angle1: number, angle2: number): number {
  return Math.abs(((angle1 - angle2 + Math.PI) % (Math.PI * 2)) - Math.PI);
}

export function distanceToRect(x: number, y: number, rx: number, ry: number, rw: number, rh: number): number {
  const cx = Math.max(rx, Math.min(x, rx + rw));
  const cy = Math.max(ry, Math.min(y, ry + rh));
  return Math.hypot(x - cx, y - cy);
}

/**
 * Exact distance from a world point (wx, wy) to an InteractionOutlineShape.
 * Returns { inside: true, dist: 0 } when the point lies inside the shape.
 */
export function pointDistanceToOutline(
  wx: number,
  wy: number,
  outline: InteractionOutlineShape
): { inside: boolean; dist: number } {
  if (!Number.isFinite(wx) || !Number.isFinite(wy)) {
    return { inside: false, dist: Infinity };
  }

  if (outline.kind === 'circle') {
    if (
      !Number.isFinite(outline.cx) ||
      !Number.isFinite(outline.cy) ||
      !Number.isFinite(outline.radius) ||
      outline.radius < 0
    ) {
      return { inside: false, dist: Infinity };
    }
    const d = Math.hypot(wx - outline.cx, wy - outline.cy);
    if (d <= outline.radius) return { inside: true, dist: 0 };
    return { inside: false, dist: d - outline.radius };
  }

  if (outline.kind === 'rect') {
    if (
      !Number.isFinite(outline.cx) ||
      !Number.isFinite(outline.cy) ||
      !Number.isFinite(outline.width) ||
      !Number.isFinite(outline.height) ||
      !Number.isFinite(outline.angle)
    ) {
      return { inside: false, dist: Infinity };
    }
    const dx = wx - outline.cx;
    const dy = wy - outline.cy;
    const cos = Math.cos(-outline.angle);
    const sin = Math.sin(-outline.angle);
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    const hw = outline.width * 0.5;
    const hh = outline.height * 0.5;
    const cx = Math.max(-hw, Math.min(hw, lx));
    const cy = Math.max(-hh, Math.min(hh, ly));
    const dist = Math.hypot(lx - cx, ly - cy);
    return { inside: dist === 0, dist };
  }

  // Polygon hit test + edge distance
  const pts = outline.points;
  const n = pts.length;
  if (n < 3) return { inside: false, dist: Infinity };
  let inside = false;
  let minDist = Infinity;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[i].x;
    const yi = pts[i].y;
    const xj = pts[j].x;
    const yj = pts[j].y;
    if (!Number.isFinite(xi) || !Number.isFinite(yi) || !Number.isFinite(xj) || !Number.isFinite(yj)) {
      return { inside: false, dist: Infinity };
    }
    const intersect = yi > wy !== yj > wy && wx < ((xj - xi) * (wy - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;

    const ex = xj - xi;
    const ey = yj - yi;
    const lenSq = ex * ex + ey * ey;
    const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((wx - xi) * ex + (wy - yi) * ey) / lenSq)) : 0;
    const px = xi + ex * t;
    const py = yi + ey * t;
    const d = Math.hypot(wx - px, wy - py);
    if (d < minDist) minDist = d;
  }
  return { inside, dist: inside ? 0 : minDist };
}

function makeVehicleLocalRect(
  veh: Vehicle,
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  radius: number = 2.5
): InteractionOutlineShape {
  const lx = (xMin + xMax) * 0.5;
  const ly = (yMin + yMax) * 0.5;
  const cos = Math.cos(veh.angle);
  const sin = Math.sin(veh.angle);
  return {
    kind: 'rect',
    cx: veh.x + lx * cos - ly * sin,
    cy: veh.y + lx * sin + ly * cos,
    width: Math.max(4, xMax - xMin),
    height: Math.max(4, yMax - yMin),
    angle: veh.angle,
    radius,
    anchor: { kind: 'vehicle', id: veh.id, localX: lx, localY: ly, angleOffset: 0 },
  };
}

function getVehicleZones(veh: Vehicle): {
  roof: InteractionOutlineShape;
  hood: InteractionOutlineShape | null;
} {
  const cfg = CAR_CONFIGS[veh.type] || CAR_CONFIGS.sedan;
  const L = veh.length || cfg.length || 44;
  const W = veh.width || cfg.width || 20;
  const halfL = L * 0.5;
  const halfW = W * 0.5;
  const t = veh.type as string;

  // Motorcycles / scooters: single seat+body outline
  if (t.startsWith('moto_') || t.includes('scooter') || t.includes('bike')) {
    return {
      roof: makeVehicleLocalRect(veh, -halfL * 0.85, halfL * 0.85, -halfW * 1.15, halfW * 1.15, 3),
      hood: null,
    };
  }

  // PAZ-4234 bus (front diesel service hatch + full passenger roof deck)
  if (t === 'bus') {
    return {
      roof: makeVehicleLocalRect(veh, -halfL * 0.78, halfL * 0.66, -halfW * 0.88, halfW * 0.88, 2.5),
      hood: makeVehicleLocalRect(veh, halfL * 0.68, halfL * 0.99, -halfW * 0.56, halfW * 0.56, 2),
    };
  }
  if (t === 'bus_minibus') {
    return {
      roof: makeVehicleLocalRect(veh, halfL * 0.36, halfL * 0.68, -halfW * 0.86, halfW * 0.74, 2.5),
      hood: makeVehicleLocalRect(veh, halfL * 0.72, halfL * 0.98, -halfW * 0.86, halfW * 0.86, 2),
    };
  }

  // Tractors & road machinery / excavators
  if (t.startsWith('tractor_') || t.startsWith('excavator_') || t.startsWith('roller_') || t.startsWith('paver_')) {
    return {
      roof: makeVehicleLocalRect(veh, -halfL * 0.72, halfL * 0.16, -halfW * 0.88, halfW * 0.88, 2.5),
      hood: makeVehicleLocalRect(veh, halfL * 0.18, halfL * 0.95, -halfW * 0.74, halfW * 0.74, 2),
    };
  }

  // Commercial trucks (unified platforms, GAZelle semi-bonnet, + stepvan)
  const isTruck =
    t.startsWith('truck') ||
    t === 'delivery_truck' ||
    t === 'gazelle_old' ||
    t === 'gazelle_business';
  if (isTruck) {
    if (t === 'gazelle_old' || t === 'gazelle_business') {
      const gz = getGazelleInteriorLayout(veh);
      if (gz) {
        return {
          roof: makeVehicleLocalRect(veh, gz.partitionX + 0.6, gz.cabFrontX - 1.2, -halfW * 0.84, halfW * 0.74, 2.5),
          hood: makeVehicleLocalRect(veh, gz.cabFrontX - 0.4, halfL * 0.99, -halfW * 0.86, halfW * 0.86, 2),
        };
      }
    }
    const { cabinL, cabinX } = getVehicleCabinDimensions(veh, halfL, halfW, 0, 0);
    const cabFrontX = cabinX + cabinL * 0.5;
    const cabRearX = cabinX - cabinL * 0.5;
    const hoodX1 = cabFrontX < halfL * 0.86 ? cabFrontX - 0.2 : Math.max(cabRearX + 1.0, halfL * 0.70);
    return {
      roof: makeVehicleLocalRect(veh, cabRearX + 0.4, cabFrontX - 0.4, -halfW * 0.90, halfW * 0.90, 2.5),
      hood: makeVehicleLocalRect(veh, hoodX1, halfL * 0.99, -halfW * 0.86, halfW * 0.86, 2),
    };
  }

  // Pickups
  if (t.startsWith('pickup')) {
    return {
      roof: makeVehicleLocalRect(veh, -halfL * 0.18, halfL * 0.34, -halfW * 0.88, halfW * 0.88, 2.5),
      hood: makeVehicleLocalRect(veh, halfL * 0.36, halfL * 0.97, -halfW * 0.86, halfW * 0.86, 2.5),
    };
  }

  // Vans (front cab roof zone only so cargo area & boarding doors stay clear)
  if (t === 'van_cargo_old') {
    return {
      roof: makeVehicleLocalRect(veh, halfL * 0.38, halfL * 0.84, -halfW * 0.84, halfW * 0.72, 2.5),
      hood: null,
    };
  }
  if (t.includes('van')) {
    return {
      roof: makeVehicleLocalRect(veh, halfL * 0.30, halfL * 0.66, -halfW * 0.84, halfW * 0.72, 2.5),
      hood: makeVehicleLocalRect(veh, halfL * 0.68, halfL * 0.97, -halfW * 0.86, halfW * 0.86, 2.5),
    };
  }

  // SUVs
  if (t.includes('suv')) {
    return {
      roof: makeVehicleLocalRect(veh, -halfL * 0.62, halfL * 0.34, -halfW * 0.88, halfW * 0.88, 2.5),
      hood: makeVehicleLocalRect(veh, halfL * 0.36, halfL * 0.97, -halfW * 0.86, halfW * 0.86, 2.5),
    };
  }

  // Standard passenger cars (sedan, hatchback, coupe, wagon, sports, supercar)
  return {
    roof: makeVehicleLocalRect(veh, -halfL * 0.58, halfL * 0.28, -halfW * 0.86, halfW * 0.86, 2.5),
    hood: makeVehicleLocalRect(veh, halfL * 0.30, halfL * 0.97, -halfW * 0.86, halfW * 0.86, 2.5),
  };
}

interface VehicleHoodZones {
  closedHood: InteractionOutlineShape;
  raisedHood: InteractionOutlineShape;
  engineBay: InteractionOutlineShape;
  fullBay: InteractionOutlineShape;
}

/**
 * Computes exact non-overlapping world-space rectangles for:
 *  - closedHood: the closed hood panel (`open_hood`)
 *  - raisedHood: the propped-open hood panel (`close_hood`)
 *  - engineBay:  the exposed under-hood compartment in front of the raised hood (`inspect_engine_bay`)
 *  - fullBay:    the entire exposed engine bay when the hood is detached (`inspect_engine_bay`)
 */
function getVehicleHoodInteractionZones(
  veh: Vehicle,
  fallbackHood: InteractionOutlineShape | null
): VehicleHoodZones | null {
  const cfg = CAR_CONFIGS[veh.type] || CAR_CONFIGS.sedan;
  const L = veh.length || cfg.length || 44;
  const W = veh.width || cfg.width || 20;
  const halfL = L * 0.5;
  const halfW = W * 0.5;
  const dmg = veh.damage;
  const fc = dmg?.frontCrumple || 0;
  const rc = dmg?.rearCrumple || 0;
  const ld = dmg?.leftDent || 0;
  const rd = dmg?.rightDent || 0;
  const { cabinL, cabinW, cabinX } = getVehicleCabinDimensions(veh, halfL, halfW, ld, rd);
  const bay = getEngineBayLayout(veh, halfL, halfW, fc, rc, cabinX, cabinL, cabinW);

  if (bay.zone === 'none') {
    if (!fallbackHood) return null;
    // Fallback for machinery without a detailed blueprint layout (e.g. excavator/roller)
    if (fallbackHood.kind === 'rect') {
      const cos = Math.cos(veh.angle);
      const sin = Math.sin(veh.angle);
      const relX = (fallbackHood.cx - veh.x) * cos + (fallbackHood.cy - veh.y) * sin;
      const relY = -(fallbackHood.cx - veh.x) * sin + (fallbackHood.cy - veh.y) * cos;
      const x1 = relX - fallbackHood.width * 0.5;
      const x2 = relX + fallbackHood.width * 0.5;
      const y1 = relY - fallbackHood.height * 0.5;
      const y2 = relY + fallbackHood.height * 0.5;
      const splitX = x1 + Math.max(4.4, (x2 - x1) * 0.34);
      return {
        closedHood: fallbackHood,
        raisedHood: makeVehicleLocalRect(veh, x1 - 0.8, splitX, y1, y2, 1.8),
        engineBay: makeVehicleLocalRect(veh, splitX + 0.3, x2 + 0.4, y1, y2, 1.8),
        fullBay: fallbackHood,
      };
    }
    return {
      closedHood: fallbackHood,
      raisedHood: fallbackHood,
      engineBay: fallbackHood,
      fullBay: fallbackHood,
    };
  }

  const hoodLen = Math.max(4.0, bay.hoodX2 - bay.hoodX1);
  const hw = Math.max(3.6, bay.hoodHalfW);
  const bhw = Math.max(3.4, bay.bayHalfW);

  const closedHood = makeVehicleLocalRect(veh, bay.hoodX1, bay.hoodX2, -hw, hw, 2.2);
  const fullBay = makeVehicleLocalRect(veh, bay.bayX1, bay.bayX2, -bhw, bhw, 2.0);

  // 1. Supercar transparent mid-rear glass deck hinged backward around bay.hoodX1
  if (bay.isTransparentCover) {
    const raisedBack = bay.hoodX1 - Math.max(3.8, hoodLen * 0.30);
    const raisedFront = bay.hoodX1 + 0.8;
    const bayStart = Math.max(raisedFront + 0.35, bay.bayX1 + 0.4);
    const bayEnd = Math.max(bayStart + 4.4, bay.bayX2 + 0.4);
    return {
      closedHood,
      raisedHood: makeVehicleLocalRect(veh, raisedBack, raisedFront, -hw, hw, 1.8),
      engineBay: makeVehicleLocalRect(veh, bayStart, bayEnd, -bhw, bhw, 2.0),
      fullBay,
    };
  }

  // 2. Cab-over truck (KAMAZ): front service panel tilts forward around bay.hoodX2
  if (bay.isCabOver) {
    const openProj = Math.max(4.4, Math.min(5.6, hoodLen * 0.28));
    const raisedStart = bay.hoodX2 - 1.0;
    const raisedEnd = bay.hoodX2 + openProj;
    const bayStart = bay.bayX1;
    const bayEnd = Math.max(bayStart + 4.5, raisedStart - 0.35);
    return {
      closedHood,
      raisedHood: makeVehicleLocalRect(veh, raisedStart, raisedEnd, -hw, hw, 1.8),
      engineBay: makeVehicleLocalRect(veh, bayStart, bayEnd, -bhw, bhw, 2.0),
      fullBay,
    };
  }

  // 3. Standard front- or rear-hinged hood
  const isRearHinge = bay.hingeSide === 'rear';
  const projLen = Math.max(2.5, Math.min(4.8, hoodLen * 0.25));
  if (isRearHinge) {
    // Raised hood stands at the windshield cowl (bay.hoodX1 .. bay.hoodX1 + projLen)
    const raisedStart = bay.hoodX1 - 1.3;
    const raisedEnd = bay.hoodX1 + Math.max(3.5, Math.min(projLen + 0.4, hoodLen * 0.42));
    const bayStart = raisedEnd + 0.35;
    const bayEnd = Math.max(bayStart + 4.5, bay.hoodX2 + 0.6);
    return {
      closedHood,
      raisedHood: makeVehicleLocalRect(veh, raisedStart, raisedEnd, -hw, hw, 1.8),
      engineBay: makeVehicleLocalRect(veh, bayStart, bayEnd, -bhw, bhw, 2.0),
      fullBay,
    };
  } else {
    // Front-hinged hood / rear-engine bus deck (hinged at bay.hoodX2)
    const raisedEnd = bay.hoodX2 + 1.3;
    const raisedStart = bay.hoodX2 - Math.max(3.5, Math.min(projLen + 0.4, hoodLen * 0.42));
    const bayEnd = raisedStart - 0.35;
    const bayStart = Math.min(bayEnd - 4.5, bay.hoodX1 - 0.6);
    return {
      closedHood,
      raisedHood: makeVehicleLocalRect(veh, raisedStart, raisedEnd, -hw, hw, 1.8),
      engineBay: makeVehicleLocalRect(veh, bayStart, bayEnd, -bhw, bhw, 2.0),
      fullBay,
    };
  }
}

function getCraneCabOutline(veh: Vehicle): { outline: InteractionOutlineShape; cx: number; cy: number } {
  const cGeom = getVehicleCraneGeometry(veh);
  const cos = Math.cos(veh.angle);
  const sin = Math.sin(veh.angle);
  const cosT = Math.cos(cGeom.turretAngle);
  const sinT = Math.sin(cGeom.turretAngle);
  const cabLocalX = cGeom.turretLocalX + 1.1 * cosT - -8.8 * sinT;
  const cabLocalY = 1.1 * sinT + -8.8 * cosT;
  const cx = veh.x + cos * cabLocalX - sin * cabLocalY;
  const cy = veh.y + sin * cabLocalX + cos * cabLocalY;
  return {
    cx,
    cy,
    outline: {
      kind: 'rect',
      cx,
      cy,
      width: 14,
      height: 10,
      angle: veh.angle + cGeom.turretAngle,
      radius: 2,
    },
  };
}

export function resolveBuildingShop(bld: Building, roomName: string = ''): { shopType: string; shopTitle: string } | null {
  if (!bld) return null;

  const isResidential =
    bld.type === 'panel_apartment' ||
    bld.type === 'brick_residential' ||
    bld.type === 'modern_residential' ||
    bld.type === 'suburban';
  if (isResidential && !bld.shopBrand) {
    return null;
  }

  const rm = roomName || '';

  if (
    bld.shopBrand === 'gas_station_shop' ||
    bld.type === 'gas_station_shop' ||
    bld.id === 'bld_gas_station_shop_se' ||
    rm.includes('АЗС') ||
    (bld.nameRu && bld.nameRu.includes('АЗС'))
  ) {
    return { shopType: 'gas_station_shop', shopTitle: bld.nameRu || 'АЗС «НефтьМагистраль» 24/7' };
  }

  if (
    bld.shopBrand === 'pharmacy_36_6' ||
    bld.type === 'pharmacy_store' ||
    rm.includes('Аптека') ||
    rm.includes('Панацея') ||
    rm.includes('Медпункт') ||
    bld.type === 'hospital'
  ) {
    return { shopType: 'pharmacy', shopTitle: rm || bld.nameRu || 'Аптека "36.6"' };
  }
  if (bld.shopBrand === 'cofix_bakery' || bld.type === 'bakery_cafe' || rm.includes('Урбан') || rm.includes('Пекарня') || rm.includes('Cofix')) {
    return { shopType: 'cafe', shopTitle: rm || bld.nameRu || 'Кафе & Пекарня "Cofix"' };
  }
  if (bld.shopBrand === 'bean_bistro' || bld.type === 'coffee_bistro' || rm.includes('Bean & Bistro') || rm.includes('Кофейня') || rm.includes('Кафе')) {
    return { shopType: 'cafe', shopTitle: rm || bld.nameRu || 'Кафе & Кофейня "Bean & Bistro"' };
  }
  if (bld.shopBrand === 'dodo_pizza' || rm.includes('Пиццерия') || rm.includes('Империя') || rm.includes('Пицца')) {
    return { shopType: 'pizzeria', shopTitle: rm || bld.nameRu || 'Пиццерия "Пицца-Империя"' };
  }
  if (bld.shopBrand === 'vkusno_tochka' || rm.includes('Бургер-Клаб') || rm.includes('Бургерная') || rm.includes('Фастфуд')) {
    return { shopType: 'fast_food', shopTitle: rm || bld.nameRu || 'Ресторан "Бургер-Клаб"' };
  }
  if (bld.shopBrand === 'mvideo' || rm.includes('Электро-Маркет') || rm.includes('Электроника') || rm.includes('Гаджет')) {
    return { shopType: 'electronics', shopTitle: rm || bld.nameRu || 'Гипермаркет электроники "Электро-Маркет"' };
  }
  if (bld.shopBrand === 'sportmaster' || rm.includes('Спорт-Олимп') || rm.includes('Спорт')) {
    return { shopType: 'sports_shop', shopTitle: rm || bld.nameRu || 'Спортивный гипермаркет "Спорт-Олимп"' };
  }
  if (bld.type === 'car_dealership' || rm.includes('Автосалон') || rm.includes('Шоурум')) {
    return { shopType: 'car_dealership', shopTitle: rm || bld.nameRu || 'Автосалон "Премиум Арт"' };
  }
  if (bld.shopBrand === 'pitstop_service' || rm.includes('PIT-STOP') || rm.includes('Авто')) {
    return { shopType: 'auto_shop', shopTitle: rm || bld.nameRu || 'Автомастерская & Сервис "PIT-STOP"' };
  }
  if (bld.shopBrand === 'splav_gear' || rm.includes('Тракт') || rm.includes('Туризм') || rm.includes('Охота') || rm.includes('Снаряжение')) {
    return { shopType: 'gear_shop', shopTitle: rm || bld.nameRu || 'Магазин "Охота & Туризм Тракт"' };
  }
  if (bld.shopBrand === 'perekrestok' || rm.includes('Азимут')) {
    return { shopType: 'supermarket', shopTitle: rm || bld.nameRu || 'Супермаркет "Азимут 24/7"' };
  }
  if (
    bld.shopBrand === 'pyaterochka' ||
    bld.type === 'supermarket_store' ||
    (bld.nameRu && (bld.nameRu.includes('Пятёрочк') || bld.nameRu.includes('Пятерочк'))) ||
    rm.includes('Регуляр') ||
    rm.includes('Пятёрочк') ||
    rm.includes('Пятерочк')
  ) {
    return { shopType: 'supermarket', shopTitle: rm || bld.nameRu || 'Супермаркет "Пятёрочка 24/7"' };
  }
  if (rm.includes('Суши') || rm.includes('WOK') || rm.includes('Сакура')) {
    return { shopType: 'sushi_asian', shopTitle: rm || 'Суши-Бар "Сакура"' };
  }
  if (rm.includes('Кинобар') || rm.includes('Синема') || rm.includes('Попкорн')) {
    return { shopType: 'cinema_bar', shopTitle: rm || 'Кинобар & Попкорн' };
  }
  if (rm.includes('Одежда') || rm.includes('Мода') || rm.includes('Бутик')) {
    return { shopType: 'clothing', shopTitle: rm || 'Бутик Одежды & Обуви' };
  }
  if (rm.includes('Книжн') || rm.includes('Логос')) {
    return { shopType: 'bookstore', shopTitle: rm || 'Книжная Лавка "Логос"' };
  }
  if (bld.type === 'police_station') {
    return { shopType: 'gear_shop', shopTitle: 'Арсенал & Снаряжение полиции' };
  }
  if (bld.type === 'shopping_mall' || bld.type === 'commercial' || bld.type === 'shop') {
    return { shopType: 'supermarket', shopTitle: rm || bld.nameRu || 'Супермаркет 24/7' };
  }

  return null;
}

/**
 * Checks whether the player's currently active hand holds an item that can be activated
 * via right-click (PC) or long-tap (mobile).
 */
export function getActiveHandUsableItem(player: Player | null | undefined): { hand: 'left' | 'right'; item: InventoryItem } | null {
  if (!player || player.isInVehicle) return null;
  const activeHand: 'left' | 'right' = player.activeHand === 'left' ? 'left' : 'right';
  const handItem = activeHand === 'left' ? player.leftHandItem || null : player.rightHandItem || null;
  if (!handItem) return null;

  const isOpenableContainer =
    handItem.itemId === 'wallet' ||
    (handItem.isContainer && !handItem.singleUseContainer);

  if (
    handItem.usable ||
    handItem.fluidStorage ||
    isOpenableContainer ||
    handItem.category === 'food' ||
    handItem.category === 'drink' ||
    handItem.category === 'med'
  ) {
    return { hand: activeHand, item: handItem };
  }
  return null;
}

export function canUseActiveHandItem(player: Player | null | undefined): boolean {
  return getActiveHandUsableItem(player) !== null;
}

type AnchorParent = { kind: 'vehicle' | 'rollingStock'; id: string; x: number; y: number; angle: number };

/**
 * Finds the moving body (road vehicle or railway car) an interaction target belongs to: first by what the
 * target itself carries, then by where the player currently is (inside a saloon, a carriage or a cab).
 */
function resolveAnchorParent(
  data: any,
  player: Player,
  world: GameWorld
): AnchorParent | null {
  const vehicles = world.vehicles || [];
  const cars = world.rollingStock || [];
  const lookup = (id: unknown): AnchorParent | null => {
    if (typeof id !== 'string' || !id) return null;
    const v = vehicles.find((c) => c.id === id);
    if (v) return { kind: 'vehicle', id: v.id, x: v.x, y: v.y, angle: v.angle };
    const rs = cars.find((c) => c.id === id);
    if (rs) return { kind: 'rollingStock', id: rs.id, x: rs.x, y: rs.y, angle: rs.angle };
    return null;
  };

  if (data && typeof data === 'object') {
    const hinted =
      lookup(data.bus?.id) ||
      lookup(data.car?.id) ||
      lookup(data.veh?.id) ||
      lookup(data.vehicle?.id) ||
      lookup(data.trailer?.id) ||
      lookup(data.targetId) ||
      (typeof data.angle === 'number' ? lookup(data.id) : null);
    if (hinted) return hinted;
  }

  if (player.insideBusId) return lookup(player.insideBusId);
  if (player.insideCarId) return lookup(player.insideCarId);
  if (player.isInVehicle && player.currentVehicleId) return lookup(player.currentVehicleId);
  return null;
}

/**
 * Returns the outline tied to its moving parent by local offset, so the renderer can re-derive the world
 * position from the parent's live transform every frame. Outlines that already carry an anchor are kept.
 */
function withParentAnchor(
  outline: InteractionOutlineShape,
  data: any,
  player: Player,
  world: GameWorld
): InteractionOutlineShape {
  if (outline.anchor) return outline;
  const parent = resolveAnchorParent(data, player, world);
  if (!parent) return outline;

  const cos = Math.cos(parent.angle);
  const sin = Math.sin(parent.angle);
  const toLocal = (wx: number, wy: number) => {
    const dx = wx - parent.x;
    const dy = wy - parent.y;
    return { x: dx * cos + dy * sin, y: -dx * sin + dy * cos };
  };

  if (outline.kind === 'rect') {
    const l = toLocal(outline.cx, outline.cy);
    return {
      ...outline,
      anchor: { kind: parent.kind, id: parent.id, localX: l.x, localY: l.y, angleOffset: outline.angle - parent.angle },
    };
  }
  if (outline.kind === 'circle') {
    const l = toLocal(outline.cx, outline.cy);
    return {
      ...outline,
      anchor: { kind: parent.kind, id: parent.id, localX: l.x, localY: l.y, angleOffset: 0 },
    };
  }
  return {
    ...outline,
    anchor: {
      kind: parent.kind,
      id: parent.id,
      localX: 0,
      localY: 0,
      angleOffset: 0,
      localPoints: outline.points.map((pt) => toLocal(pt.x, pt.y)),
    },
  };
}

interface CandidateEntry {
  target: InteractionTarget;
  inside: boolean;
  pointerDist: number;
  priority: number; // lower number = higher priority when overlapping
}

const _interactionPropsScratch: any[] = [];

interface WalkableDoorPosesBundle {
  doorPose: GazelleDoorVisualPose | null;
  cbPose: CityBusDoorsVisualPose | null;
  mbPose: MinibusDoorVisualPose | null;
  vanPose: VanDoorVisualPose | null;
  tbPose: TruckBodyDoorVisualPose | null;
  pbPose: PickupBedDoorVisualPose | null;
  trPose: TrailerDoorVisualPose | null;
}

function getWalkableDoorPoses(veh: Vehicle): WalkableDoorPosesBundle {
  const isGzIntegral = isGazelleIntegralBody(veh);
  return {
    doorPose: isGzIntegral ? getGazelleDoorVisualPose(veh) : null,
    cbPose: veh.type === 'bus' ? getCityBusDoorsVisualPose(veh) : null,
    mbPose: veh.type === 'bus_minibus' ? getMinibusDoorVisualPose(veh) : null,
    vanPose: getVanDoorVisualPose(veh),
    tbPose: !isGzIntegral ? getTruckBodyDoorVisualPose(veh) : null,
    pbPose: getPickupBedDoorVisualPose(veh),
    trPose: getTrailerDoorVisualPose(veh),
  };
}

function getWalkableSideDoorSpan(
  poses: WalkableDoorPosesBundle,
  doorKey: VehicleDoorKey,
  fallbackWidth?: number
): number {
  if (poses.doorPose && doorKey === 'side') {
    return poses.doorPose.gapX2 - poses.doorPose.gapX1;
  }
  if (poses.cbPose && (doorKey === 'front' || doorKey === 'middle' || doorKey === 'rear')) {
    const entry = poses.cbPose.doors.find((d) => d.doorKey === doorKey);
    if (entry) return entry.gapX2 - entry.gapX1;
  }
  if (poses.mbPose && doorKey === 'side') {
    return poses.mbPose.gapX2 - poses.mbPose.gapX1;
  }
  if (poses.vanPose && doorKey === 'side') {
    return poses.vanPose.gapX2 - poses.vanPose.gapX1;
  }
  if (poses.tbPose && poses.tbPose.hasBreadSideDoor && doorKey === 'side') {
    return poses.tbPose.sideGapX2 - poses.tbPose.sideGapX1;
  }
  if (poses.trPose && doorKey === 'side') {
    if (poses.trPose.hasSideDoor) return poses.trPose.sideGapX2 - poses.trPose.sideGapX1;
    if (poses.trPose.hasSideDropBoard) return poses.trPose.sideBoardX2 - poses.trPose.sideBoardX1;
  }
  return fallbackWidth || 8;
}

interface DoorLeafOutlineRect {
  cx: number;
  cy: number;
  width: number;
  height: number;
  angle: number;
}

function getOpenDoorLeafWorldRects(
  veh: Vehicle,
  cos: number,
  sin: number,
  poses: WalkableDoorPosesBundle,
  doorKey: VehicleDoorKey,
  sideDoorSpanW: number
): DoorLeafOutlineRect[] {
  const toWorldRect = (lx: number, ly: number, w: number, h: number, relAngle = 0): DoorLeafOutlineRect => ({
    cx: veh.x + lx * cos - ly * sin,
    cy: veh.y + lx * sin + ly * cos,
    width: w,
    height: h,
    angle: veh.angle + relAngle,
  });

  const leavesToRects = (leaves: ArticulatedDoorLeafPose[]): DoorLeafOutlineRect[] =>
    leaves.map((leaf) =>
      toWorldRect(leaf.midX, leaf.midY, leaf.length + 1.5, 3.6, Math.atan2(leaf.dirY, leaf.dirX))
    );

  if (poses.doorPose) {
    if (doorKey === 'side') {
      return [toWorldRect(poses.doorPose.slideCenterX, poses.doorPose.slideCenterY, sideDoorSpanW + 0.8, 4.2)];
    }
    if (doorKey === 'rear') {
      return leavesToRects(poses.doorPose.rearLeaves);
    }
  }

  if (poses.cbPose && (doorKey === 'front' || doorKey === 'middle' || doorKey === 'rear')) {
    const entry = poses.cbPose.doors.find((d) => d.doorKey === doorKey);
    if (entry) {
      return leavesToRects(entry.leaves);
    }
  }

  if (poses.mbPose) {
    if (doorKey === 'side') {
      return [toWorldRect(poses.mbPose.slideCenterX, poses.mbPose.slideCenterY, sideDoorSpanW + 0.8, 4.2)];
    }
    if (doorKey === 'rear') {
      return leavesToRects(poses.mbPose.rearLeaves);
    }
  }

  if (poses.vanPose) {
    if (doorKey === 'side') {
      if (poses.vanPose.sideDoorKind === 'slide') {
        return [toWorldRect(poses.vanPose.slideCenterX, poses.vanPose.slideCenterY, sideDoorSpanW + 0.8, 4.2)];
      }
      if (poses.vanPose.sideHingedLeaf) {
        return leavesToRects([poses.vanPose.sideHingedLeaf]);
      }
    }
    if (doorKey === 'rear') {
      if (poses.vanPose.rearDoorKind === 'barn' && poses.vanPose.rearLeaves) {
        return leavesToRects(poses.vanPose.rearLeaves);
      }
      if (poses.vanPose.rearDoorKind === 'rollup') {
        return [toWorldRect(poses.vanPose.shutterDrumX, 0, 3.6, Math.max(10, (veh.width || 23) * 0.56))];
      }
    }
  }

  if (poses.tbPose) {
    if (doorKey === 'side' && poses.tbPose.sideHingedLeaf) {
      return leavesToRects([poses.tbPose.sideHingedLeaf]);
    }
    if (doorKey === 'rear' && poses.tbPose.rearLeaves) {
      return leavesToRects(poses.tbPose.rearLeaves);
    }
    if (doorKey === 'tailgate' && poses.tbPose.isOpenBed) {
      return [
        toWorldRect(
          (poses.tbPose.tailgateX1 + poses.tbPose.tailgateX2) * 0.5,
          0,
          Math.max(3.6, poses.tbPose.tailgateDropLen + 1.0),
          Math.max(14, (veh.width || 24) * 0.78)
        ),
      ];
    }
  }

  if (poses.pbPose) {
    if (doorKey === 'tailgate') {
      return [
        toWorldRect(
          (poses.pbPose.tailgateX1 + poses.pbPose.tailgateX2) * 0.5,
          0,
          Math.max(3.6, poses.pbPose.tailDropLen + 1.0),
          Math.max(12, poses.pbPose.bedHalfW * 1.9)
        ),
      ];
    }
    if (doorKey === 'rear' && poses.pbPose.hasTonneau) {
      return [
        toWorldRect(
          (poses.pbPose.tonneauRearX + poses.pbPose.tonneauFrontX) * 0.5,
          0,
          Math.max(4.4, poses.pbPose.tonneauFrontX - poses.pbPose.tonneauRearX + 0.8),
          Math.max(12, poses.pbPose.bedHalfW * 1.9)
        ),
      ];
    }
  }

  if (poses.trPose) {
    if (doorKey === 'rear' && poses.trPose.rearLeaves) {
      return leavesToRects(poses.trPose.rearLeaves);
    }
    if (doorKey === 'side') {
      if (poses.trPose.sideHingedLeaf) {
        return leavesToRects([poses.trPose.sideHingedLeaf]);
      }
      if (poses.trPose.hasSideDropBoard) {
        return [
          toWorldRect(
            (poses.trPose.sideBoardX1 + poses.trPose.sideBoardX2) * 0.5,
            (poses.trPose.sideBoardY1 + poses.trPose.sideBoardY2) * 0.5,
            Math.max(8, poses.trPose.sideBoardX2 - poses.trPose.sideBoardX1),
            Math.max(3.8, poses.trPose.sideDropLen + 1.2)
          ),
        ];
      }
    }
    if (doorKey === 'tailgate') {
      if (poses.trPose.hasTailgate) {
        return [
          toWorldRect(
            (poses.trPose.tailgateX1 + poses.trPose.tailgateX2) * 0.5,
            0,
            Math.max(3.8, poses.trPose.tailDropLen + 1.0),
            Math.max(14, poses.trPose.boxW * 1.85)
          ),
        ];
      }
      if (poses.trPose.hasRamps) {
        const rampMidX = (poses.trPose.rampTipX + poses.trPose.rampHingeX) * 0.5;
        const rampLen = Math.max(4.5, poses.trPose.rampSpanLen + 1.0);
        const rampY = poses.trPose.boxW * 0.52;
        const rampW = Math.max(6.0, poses.trPose.boxW * 0.80);
        return [
          toWorldRect(rampMidX, -rampY, rampLen, rampW),
          toWorldRect(rampMidX, rampY, rampLen, rampW),
        ];
      }
    }
  }

  return [];
}

/**
 * Direct spatial pointer interaction resolver (PC hover/RMB & Mobile long-tap).
 * Evaluates all reachable interactive objects/zones under `pointerWorldPos` and returns
 * the single best target with its exact world-space white outline geometry.
 */
export function findPointedInteraction(
  player: Player | null | undefined,
  world: GameWorld | null | undefined,
  pointerWorldPos: { x: number; y: number } | null | undefined,
  isTouch: boolean = false,
  propsGrid?: any
): InteractionTarget | null {
  if (!player || !world || !pointerWorldPos) return null;
  const mx = pointerWorldPos.x;
  const my = pointerWorldPos.y;
  if (!Number.isFinite(mx) || !Number.isFinite(my)) return null;

  const px = player.x;
  const py = player.y;
  const touchBonus = isTouch ? 7 : 0;

  const hits: CandidateEntry[] = [];

  const tryAdd = (
    target: Omit<InteractionTarget, 'dist' | 'score'>,
    maxReach: number,
    hitPad: number,
    priority: number,
    ignoreReach: boolean = false
  ) => {
    if (!Number.isFinite(target.x) || !Number.isFinite(target.y)) return;
    const ptrHit = pointDistanceToOutline(mx, my, target.outline);
    const effectivePad = hitPad + touchBonus;
    if (!ptrHit.inside && (!Number.isFinite(ptrHit.dist) || ptrHit.dist > effectivePad)) return;

    const playerDist = ignoreReach ? 0 : pointDistanceToOutline(px, py, target.outline).dist;
    if (!ignoreReach && (!Number.isFinite(playerDist) || playerDist > maxReach)) return;

    const score = (ptrHit.inside ? 0 : 100) + priority * 10 + ptrHit.dist * 2;
    const anchoredOutline = withParentAnchor(target.outline, target.data, player, world);
    hits.push({
      target: {
        ...target,
        outline: anchoredOutline,
        dist: playerDist,
        score,
      },
      inside: ptrHit.inside,
      pointerDist: ptrHit.dist,
      priority,
    });
  };

  // ==========================================
  // 0. INSIDE VEHICLE OR CRANE OPERATOR CAB
  // ==========================================
  if (player.isInVehicle) {
    const veh = (world.vehicles || []).find((v) => v.id === player.currentVehicleId);
    if (!veh) return null;

    if (player.craneOperatorActive && isVehicleCraneTruck(veh)) {
      const cab = getCraneCabOutline(veh);
      tryAdd(
        {
          type: 'exit_crane_cab',
          actionTitle: 'Покинуть кабину крановщика',
          x: cab.cx,
          y: cab.cy,
          outline: cab.outline,
          data: veh,
        },
        999,
        6,
        1,
        true
      );
    } else {
      const zones = getVehicleZones(veh);
      const centerX = zones.roof.kind === 'rect' ? zones.roof.cx : veh.x;
      const centerY = zones.roof.kind === 'rect' ? zones.roof.cy : veh.y;
      tryAdd(
        {
          type: 'exit_vehicle',
          actionTitle: 'Выйти из машины',
          x: centerX,
          y: centerY,
          outline: zones.roof,
          data: veh,
        },
        999,
        4,
        1,
        true
      );
    }

    return pickBest(hits);
  }

  // ==========================================
  // 0.25. SITTING POSTURE (Chair / Sofa / Bench / Bus / Train)
  // ==========================================
  if (player.sittingState) {
    tryAdd(
      {
        type: 'stand_up',
        actionTitle: 'Встать',
        detail: player.sittingState.labelRu,
        x: px,
        y: py,
        outline: { kind: 'circle', cx: px, cy: py, radius: 12 },
        isSelfAction: true,
      },
      999,
      6,
      1,
      true
    );
    return pickBest(hits);
  }

  // ==========================================
  // 0.5. INSIDE BUS SALOON
  // ==========================================
  if (player.insideBusId) {
    const bus = (world.vehicles || []).find((v) => v.id === player.insideBusId);
    if (!bus) {
      player.insideBusId = null;
      return null;
    }

    const cos = Math.cos(bus.angle);
    const sin = Math.sin(bus.angle);
    const localX = player.busLocalX ?? bus.length * 0.5 - 14;
    const localY = player.busLocalY ?? 5.5;

    // Exit doors (opened leaves move to physical leaf hitboxes so doorway remains cleanly clickable)
    const doors = getBusDoors(bus, bus.length, bus.width);
    const isGzWalkable = isGazelleWalkableVehicle(bus);
    const gzKind = getGazelleWalkableSaloonKind(bus);
    const doorPoses = getWalkableDoorPoses(bus);
    const exitTitle = gzKind === 'armored_incass'
      ? 'Выйти из бронеотсека'
      : gzKind === 'cargo_cmf'
      ? 'Выйти из фургона'
      : isGzWalkable
      ? 'Выйти из салона'
      : 'Спуститься из автобуса';
    for (const d of doors) {
      const distLocal = Math.hypot(localX - d.vestibuleLocalX, localY - d.vestibuleLocalY);
      const panelWX = bus.x + d.localX * cos - d.localY * sin;
      const panelWY = bus.y + d.localX * sin + d.localY * cos;
      const distPanel = Math.hypot(localX - d.localX, localY - d.localY);

      if (distLocal < 38 || distPanel < 34) {
        const requiresOpen = d.requiresOpen !== false;
        const doorKey: VehicleDoorKey = d.doorKey || 'rear';
        const isTargetOpen = doorKey === 'none' ? true : isVehicleDoorOpen(bus, doorKey);
        const prog = doorKey === 'none' ? 1 : getVehicleDoorProgress(bus, doorKey);

        const openTitle = d.openTitle || (doorKey === 'tailgate' ? 'Откинуть задний борт' : 'Открыть дверь');
        const closeTitle = d.closeTitle || (doorKey === 'tailgate' ? 'Поднять задний борт' : 'Закрыть дверь');
        const currentExitTitle = d.exitTitle || exitTitle;

        const isRearDoor = doorKey === 'rear' || doorKey === 'tailgate';
        const isAxisRear = isRearDoor && Math.abs(d.localY) < 2.0;
        const sideSign = Math.sign(d.localY || 1);
        const sideDoorSpanW = getWalkableSideDoorSpan(doorPoses, doorKey, d.width);
        const isPickupTonneau = !!(doorPoses.pbPose?.hasTonneau && doorKey === 'rear');
        const pbPose = doorPoses.pbPose;
        const exitLX =
          isPickupTonneau && pbPose
            ? (pbPose.bedRearX + pbPose.tonneauRearX) * 0.5
            : isAxisRear
            ? d.localX + 2.6
            : d.localX;
        const exitLY = isAxisRear ? 0 : d.localY - sideSign * 2.1;
        const exitWX = bus.x + exitLX * cos - exitLY * sin;
        const exitWY = bus.y + exitLX * sin + exitLY * cos;
        const exitW =
          isPickupTonneau && pbPose
            ? Math.max(5.0, pbPose.tonneauRearX - pbPose.bedRearX)
            : isAxisRear
            ? 5.6
            : bus.type === 'bus'
            ? Math.max(4.6, sideDoorSpanW - 1.8)
            : Math.max(3.8, sideDoorSpanW - 1.2);
        const exitH =
          isPickupTonneau && pbPose
            ? Math.max(10, pbPose.bedHalfW * 1.75)
            : isAxisRear
            ? Math.max(12, bus.width * 0.68)
            : 5.2;

        if (requiresOpen) {
          if (!isTargetOpen && prog <= 0.22) {
            const closedLX =
              isPickupTonneau && pbPose ? (pbPose.bedRearX + pbPose.tonneauFrontX) * 0.5 : d.localX;
            const closedLY = isAxisRear ? 0 : d.localY - sideSign * 0.6;
            const closedWX = bus.x + closedLX * cos - closedLY * sin;
            const closedWY = bus.y + closedLX * sin + closedLY * cos;
            const closedW =
              isPickupTonneau && pbPose
                ? Math.max(6.8, pbPose.tonneauFrontX - pbPose.bedRearX)
                : isAxisRear
                ? 6.2
                : sideDoorSpanW + 1.0;
            const closedH =
              isPickupTonneau && pbPose
                ? Math.max(12, pbPose.bedHalfW * 1.85)
                : isAxisRear
                ? Math.max(14, bus.width * 0.74)
                : 7.0;
            tryAdd(
              {
                type: 'open_vehicle_door',
                actionTitle: openTitle,
                detail: d.nameRu,
                x: closedWX,
                y: closedWY,
                outline: {
                  kind: 'rect',
                  cx: closedWX,
                  cy: closedWY,
                  width: closedW,
                  height: closedH,
                  angle: bus.angle,
                  radius: 1.5,
                },
                data: { bus, door: d, doorKey },
              },
              44,
              4.5,
              0
            );
          } else if (isTargetOpen && prog >= 0.60) {
            tryAdd(
              {
                type: 'exit_bus_saloon',
                actionTitle: currentExitTitle,
                detail: d.nameRu,
                x: exitWX,
                y: exitWY,
                outline: {
                  kind: 'rect',
                  cx: exitWX,
                  cy: exitWY,
                  width: exitW,
                  height: exitH,
                  angle: bus.angle,
                  radius: 2,
                },
                data: { bus, door: d },
              },
              44,
              3.8,
              1
            );

            // Close door option strictly on the moved open door leaves / shutter drum / folded tonneau (priority 0 beats exit)
            const leafRects = getOpenDoorLeafWorldRects(bus, cos, sin, doorPoses, doorKey, sideDoorSpanW);
            if (leafRects.length > 0) {
              for (const lr of leafRects) {
                tryAdd(
                  {
                    type: 'close_vehicle_door',
                    actionTitle: closeTitle,
                    detail: d.nameRu,
                    x: lr.cx,
                    y: lr.cy,
                    outline: {
                      kind: 'rect',
                      cx: lr.cx,
                      cy: lr.cy,
                      width: lr.width,
                      height: lr.height,
                      angle: lr.angle,
                      radius: 1.2,
                    },
                    data: { bus, door: d, doorKey },
                  },
                  46,
                  3.0,
                  0
                );
              }
            } else {
              tryAdd(
                {
                  type: 'close_vehicle_door',
                  actionTitle: closeTitle,
                  detail: d.nameRu,
                  x: panelWX,
                  y: panelWY,
                  outline: {
                    kind: 'rect',
                    cx: panelWX,
                    cy: panelWY,
                    width: isAxisRear ? 7.0 : sideDoorSpanW + 1.0,
                    height: isAxisRear ? Math.max(14, bus.width * 0.74) : 6.0,
                    angle: bus.angle,
                    radius: 1.5,
                  },
                  data: { bus, door: d, doorKey },
                },
                46,
                3.0,
                0
              );
            }
          }
        } else if (doorKey === 'tailgate' || doorKey === 'side') {
          // Flatbed / pickup / trailer rear tailgate, hydraulic ramps, and drop sideboard
          const isSideDrop = doorKey === 'side';
          const allowClimbOut = !(pbPose?.hasTonneau && doorKey === 'tailgate' && pbPose.tonneauProg < 0.55);
          const climbOutLX = isSideDrop
            ? d.localX
            : !isTargetOpen && prog <= 0.22
            ? d.localX + 5.2
            : d.localX + 4.4;
          const climbOutLY = isSideDrop ? d.localY - sideSign * 2.6 : 0;
          const climbOutW = isSideDrop
            ? Math.max(8, sideDoorSpanW * 0.9)
            : !isTargetOpen && prog <= 0.22
            ? 6.2
            : 5.8;
          const climbOutH = isSideDrop ? 4.8 : Math.max(12, bus.width * 0.70);
          const climbOutWX = bus.x + climbOutLX * cos - climbOutLY * sin;
          const climbOutWY = bus.y + climbOutLX * sin + climbOutLY * cos;
          const isMidAnim = (isTargetOpen && prog < 0.60) || (!isTargetOpen && prog > 0.22);

          if (allowClimbOut) {
            tryAdd(
              {
                type: 'exit_bus_saloon',
                actionTitle: currentExitTitle,
                detail: d.nameRu,
                x: climbOutWX,
                y: climbOutWY,
                outline: {
                  kind: 'rect',
                  cx: climbOutWX,
                  cy: climbOutWY,
                  width: climbOutW,
                  height: climbOutH,
                  angle: bus.angle,
                  radius: 2,
                },
                data: { bus, door: d },
              },
              44,
              4.0,
              isMidAnim ? 0 : 1
            );
          }

          if (!isTargetOpen && prog <= 0.22) {
            const tailLX = isSideDrop ? d.localX : d.localX - 0.5;
            const tailLY = isSideDrop ? d.localY - sideSign * 0.3 : 0;
            const tailWX = bus.x + tailLX * cos - tailLY * sin;
            const tailWY = bus.y + tailLX * sin + tailLY * cos;
            tryAdd(
              {
                type: 'open_vehicle_door',
                actionTitle: openTitle,
                detail: d.nameRu,
                x: tailWX,
                y: tailWY,
                outline: {
                  kind: 'rect',
                  cx: tailWX,
                  cy: tailWY,
                  width: isSideDrop ? sideDoorSpanW : 3.8,
                  height: isSideDrop ? 3.8 : Math.max(14, bus.width * 0.78),
                  angle: bus.angle,
                  radius: 1.5,
                },
                data: { bus, door: d, doorKey },
              },
              44,
              4.0,
              0
            );
          } else if (isTargetOpen && prog >= 0.60) {
            const tailRects = getOpenDoorLeafWorldRects(bus, cos, sin, doorPoses, doorKey, sideDoorSpanW);
            if (tailRects.length > 0) {
              for (const tr of tailRects) {
                tryAdd(
                  {
                    type: 'close_vehicle_door',
                    actionTitle: closeTitle,
                    detail: d.nameRu,
                    x: tr.cx,
                    y: tr.cy,
                    outline: {
                      kind: 'rect',
                      cx: tr.cx,
                      cy: tr.cy,
                      width: tr.width,
                      height: tr.height,
                      angle: tr.angle,
                      radius: 1.5,
                    },
                    data: { bus, door: d, doorKey },
                  },
                  44,
                  3.5,
                  0
                );
              }
            } else {
              tryAdd(
                {
                  type: 'close_vehicle_door',
                  actionTitle: closeTitle,
                  detail: d.nameRu,
                  x: panelWX,
                  y: panelWY,
                  outline: {
                    kind: 'rect',
                    cx: panelWX,
                    cy: panelWY,
                    width: isSideDrop ? sideDoorSpanW : 4.8,
                    height: isSideDrop ? 4.4 : Math.max(14, bus.width * 0.78),
                    angle: bus.angle,
                    radius: 1.5,
                  },
                  data: { bus, door: d, doorKey },
                },
                44,
                3.5,
                0
              );
            }
          }
        } else {
          // Tipper hopper bed climb-out
          const tipLX = d.localX + 2.2;
          const tipWX = bus.x + tipLX * cos;
          const tipWY = bus.y + tipLX * sin;
          tryAdd(
            {
              type: 'exit_bus_saloon',
              actionTitle: currentExitTitle,
              detail: d.nameRu,
              x: tipWX,
              y: tipWY,
              outline: {
                kind: 'rect',
                cx: tipWX,
                cy: tipWY,
                width: 8.4,
                height: Math.max(12, bus.width * 0.68),
                angle: bus.angle,
                radius: 2,
              },
              data: { bus, door: d },
            },
            44,
            4.5,
            0
          );
        }
      }
    }

    // Bus / GAZelle saloon seats
    const seats = getBusSeatPositions(bus);
    for (const s of seats) {
      const seatWorldX = bus.x + s.localX * cos - s.localY * sin;
      const seatWorldY = bus.y + s.localX * sin + s.localY * cos;
      const isStretcher = s.id === 'med_stretcher' || s.id === 'lab_patient_couch';
      tryAdd(
        {
          type: 'sit_seat',
          actionTitle: s.isDriver
            ? (isGzWalkable ? 'Сесть за руль ГАЗели' : 'Сесть за руль автобуса')
            : (isStretcher ? 'Лечь на кушетку / носилки' : 'Сесть на сиденье'),
          detail: s.labelRu,
          x: seatWorldX,
          y: seatWorldY,
          outline: {
            kind: 'rect',
            cx: seatWorldX,
            cy: seatWorldY,
            width: 8,
            height: 8,
            angle: bus.angle + s.angle,
            radius: 2,
            anchor: { kind: 'vehicle', id: bus.id, localX: s.localX, localY: s.localY, angleOffset: s.angle },
          },
          data: {
            type: 'bus_seat',
            targetId: bus.id,
            localX: s.localX,
            localY: s.localY,
            angle: s.angle,
            labelRu: s.labelRu,
            worldX: seatWorldX,
            worldY: seatWorldY,
          },
        },
        24,
        3,
        2
      );
    }

    return pickBest(hits);
  }

  // ==========================================
  // 0.75. INSIDE TRAIN PASSENGER CARRIAGE
  // ==========================================
  if (player.insideCarId) {
    const car = (world.rollingStock || []).find((c) => c.id === player.insideCarId);
    if (!car) {
      player.insideCarId = null;
      return null;
    }

    const halfL = car.length * 0.5;
    const halfW = car.width * 0.5;
    const cScale = (car.width || 30) / 60;
    const cos = Math.cos(car.angle);
    const sin = Math.sin(car.angle);

    const exitDoors = [
      { id: 'work_north', lx: halfL - 19 * cScale, ly: -halfW + 2, exitLocalY: -halfW - 7 },
      { id: 'work_south', lx: halfL - 19 * cScale, ly: halfW - 2, exitLocalY: halfW + 7 },
      { id: 'nonwork_north', lx: -halfL + 18 * cScale, ly: -halfW + 2, exitLocalY: -halfW - 7 },
      { id: 'nonwork_south', lx: -halfL + 18 * cScale, ly: halfW - 2, exitLocalY: halfW + 7 },
    ];
    for (const d of exitDoors) {
      const wx = car.x + d.lx * cos - d.ly * sin;
      const wy = car.y + d.lx * sin + d.ly * cos;
      tryAdd(
        {
          type: 'exit_passenger_car',
          actionTitle: 'Спуститься из вагона',
          x: wx,
          y: wy,
          outline: {
            kind: 'rect',
            cx: wx,
            cy: wy,
            width: 12,
            height: 7,
            angle: car.angle,
            radius: 1.5,
            anchor: { kind: 'rollingStock', id: car.id, localX: d.lx, localY: d.ly, angleOffset: 0 },
          },
          data: { car, doorId: d.id, exitLocalY: d.exitLocalY },
        },
        28,
        4,
        1
      );
    }

    const trainSeats = getTrainCoachSeats(car);
    for (const s of trainSeats) {
      const wx = car.x + s.localX * cos - s.localY * sin;
      const wy = car.y + s.localX * sin + s.localY * cos;
      tryAdd(
        {
          type: 'sit_seat',
          actionTitle: 'Сесть на место',
          detail: s.labelRu,
          x: wx,
          y: wy,
          outline: {
            kind: 'rect',
            cx: wx,
            cy: wy,
            width: 9,
            height: 7,
            angle: car.angle + s.angle,
            radius: 1.5,
            anchor: { kind: 'rollingStock', id: car.id, localX: s.localX, localY: s.localY, angleOffset: s.angle },
          },
          data: {
            type: 'train_seat',
            targetId: car.id,
            localX: s.localX,
            localY: s.localY,
            angle: s.angle,
            labelRu: s.labelRu,
            worldX: wx,
            worldY: wy,
          },
        },
        24,
        3,
        2
      );
    }

    return pickBest(hits);
  }

  // ==========================================
  // 1. INSIDE BUILDING OR APARTMENT
  // ==========================================
  if (player.isInsideBuilding && player.insideBuildingId) {
    const bld = world.buildings?.find((b) => b.id === player.insideBuildingId);
    if (bld) {
      const currentFloor = player.currentFloor || 0;
      const layout = getBuildingLayout(bld, currentFloor, player.insideApartmentId);

      // 1a. Exit doors
      const exits = layout.exits && layout.exits.length > 0 ? layout.exits : layout.exitZone ? [layout.exitZone] : [];
      for (const ex of exits) {
        const cx = bld.x + ex.x + ex.width * 0.5;
        const cy = bld.y + ex.y + ex.height * 0.5;
        tryAdd(
          {
            type: 'exit_building',
            actionTitle: bld.type === 'suburban' ? 'Выйти во двор' : 'Выйти на улицу',
            x: cx,
            y: cy,
            outline: {
              kind: 'rect',
              cx,
              cy,
              width: Math.max(12, ex.width),
              height: Math.max(8, ex.height),
              angle: 0,
              radius: 2,
            },
            data: bld,
          },
          52,
          4,
          2
        );
      }

      // 1b. Elevators & stairs
      if (!player.isInsideApartment) {
        const totalFloors = getBuildingFloorsCount(bld);
        if (layout.elevators) {
          for (const el of layout.elevators) {
            const cx = bld.x + el.x + el.width * 0.5;
            const cy = bld.y + el.y + el.height * 0.5;
            tryAdd(
              {
                type: 'building_elevator',
                actionTitle: 'Вызвать лифт',
                detail: `Этаж ${currentFloor + 1} из ${totalFloors}`,
                x: cx,
                y: cy,
                outline: {
                  kind: 'rect',
                  cx,
                  cy,
                  width: Math.max(12, el.width),
                  height: Math.max(12, el.height),
                  angle: 0,
                  radius: 2,
                },
                data: { sz: el, bld },
              },
              54,
              4,
              2
            );
          }
        }
        if (layout.stairs) {
          for (const st of layout.stairs) {
            const cx = bld.x + st.x + st.width * 0.5;
            const cy = bld.y + st.y + st.height * 0.5;
            tryAdd(
              {
                type: 'building_elevator',
                actionTitle: 'Лестничный марш',
                detail: `Этаж ${currentFloor + 1} из ${totalFloors}`,
                x: cx,
                y: cy,
                outline: {
                  kind: 'rect',
                  cx,
                  cy,
                  width: Math.max(12, st.width),
                  height: Math.max(12, st.height),
                  angle: 0,
                  radius: 2,
                },
                data: { sz: st, bld },
              },
              54,
              4,
              2
            );
          }
        }
      }

      // 1c. Interior furniture (exact rotated rectangle outlines)
      if (layout.furniture && layout.furniture.length > 0) {
        const aptOwned =
          player.isInsideApartment && player.insideApartmentId
            ? Boolean(getApartmentById(player.insideApartmentId)?.isOwned)
            : false;

        for (let fIdx = 0; fIdx < layout.furniture.length; fIdx++) {
          const furn = layout.furniture[fIdx];
          const fw = furn.width || 20;
          const fh = furn.height || 20;

          // Prevent interacting with apartment furniture from outside the apartment
          if (!player.isInsideApartment && layout.rooms && layout.rooms.length > 0) {
            const fx = furn.x + fw * 0.5;
            const fy = furn.y + fh * 0.5;
            const isInAnyAptRoom = layout.rooms.some((rm) => {
              if (rm && rm.name && (rm.name.startsWith('Кв.') || rm.name.startsWith('Кв. '))) {
                return fx >= rm.x && fx <= rm.x + rm.width && fy >= rm.y && fy <= rm.y + rm.height;
              }
              return false;
            });
            if (isInAnyAptRoom) continue;
          }

          const furnWorldX = bld.x + furn.x + fw * 0.5;
          const furnWorldY = bld.y + furn.y + fh * 0.5;
          const furnAngle = furn.angle || 0;
          const furnOutline: InteractionOutlineShape = {
            kind: 'rect',
            cx: furnWorldX,
            cy: furnWorldY,
            width: fw,
            height: fh,
            angle: furnAngle,
            radius: 1.5,
          };

          let hasPrimaryFurnitureAction = false;

          // 1) Agency desks & shop registers / counters / vending machines
          const isAgencyFurniture =
            bld.type === 'real_estate_agency' &&
            (furn.type === 'desk_reception' || furn.type === 'computer' || furn.type === 'desk' || furn.type === 'table');
          if (furn.type === 'cash_register' || furn.type === 'counter' || furn.type === 'vending_machine' || isAgencyFurniture) {
            if (bld.type === 'real_estate_agency') {
              hasPrimaryFurnitureAction = true;
              tryAdd(
                {
                  type: 'real_estate_agency',
                  actionTitle: 'Росреестр и каталог квартир',
                  x: furnWorldX,
                  y: furnWorldY,
                  outline: furnOutline,
                  data: { bld },
                },
                58,
                3,
                1
              );
            } else {
              let furnRoomName = '';
              if (layout.rooms && layout.rooms.length > 0) {
                const fx = furn.x + fw * 0.5;
                const fy = furn.y + fh * 0.5;
                const rmFound = layout.rooms.find(
                  (rm) => fx >= rm.x && fx <= rm.x + rm.width && fy >= rm.y && fy <= rm.y + rm.height
                );
                if (rmFound) furnRoomName = rmFound.name;
              }
              const shopInfo = resolveBuildingShop(bld, furnRoomName);
              if (shopInfo || furn.type === 'vending_machine') {
                hasPrimaryFurnitureAction = true;
                const resolvedShopType = shopInfo?.shopType || 'cafe';
                const resolvedShopTitle =
                  shopInfo?.shopTitle || (furn.type === 'vending_machine' ? 'Торговый автомат' : 'Магазин');
                tryAdd(
                  {
                    type: 'building_shop',
                    actionTitle: resolvedShopTitle,
                    x: furnWorldX,
                    y: furnWorldY,
                    outline: furnOutline,
                    data: { zone: { shopType: resolvedShopType }, shopTitle: resolvedShopTitle, bld },
                  },
                  58,
                  3,
                  1
                );
              }
            }
          }

          // 2) Storage & appliances (table, desk, kitchen_counter + built-in sink, fridge, stove, sink, bath, washing_machine, microwave, cooler, wardrobe, safe, etc.)
          const storageCfg = FURNITURE_STORAGE_CONFIGS[furn.type];
          if (storageCfg && !hasPrimaryFurnitureAction) {
            hasPrimaryFurnitureAction = true;
            const isKitchenCounter = furn.type === 'kitchen_counter';

            // Kitchen counter has a dedicated built-in stainless steel sink sub-zone on its left end
            if (isKitchenCounter) {
              const cosA = Math.cos(furnAngle);
              const sinA = Math.sin(furnAngle);
              const sinkW = Math.min(fw * 0.36, Math.max(5.5, fh * 1.1));
              const sinkLocalX = -fw * 0.5 + Math.max(1.0, fw * 0.055) + sinkW * 0.5;
              const sinkWorldX = furnWorldX + sinkLocalX * cosA;
              const sinkWorldY = furnWorldY + sinkLocalX * sinA;
              const sinkOutline: InteractionOutlineShape = {
                kind: 'rect',
                cx: sinkWorldX,
                cy: sinkWorldY,
                width: sinkW,
                height: Math.max(4, fh * 0.88),
                angle: furnAngle,
                radius: 1.5,
              };

              tryAdd(
                {
                  type: 'furniture_storage',
                  actionTitle: 'Раковина гарнитура',
                  x: sinkWorldX,
                  y: sinkWorldY,
                  outline: sinkOutline,
                  data: {
                    bld,
                    currentFloor,
                    furn,
                    furnitureIndex: fIdx,
                    furnitureType: 'sink',
                    subSlot: 'sink',
                    hasBuiltInSink: true,
                    aptId: player.insideApartmentId,
                    customTitle: 'Раковина кухонного гарнитура',
                  },
                },
                56,
                2,
                1 // Higher priority than whole kitchen counter so pointing at sink selects sink!
              );
            }

            const storageLookupId = buildFurnitureStorageId(
              bld.id,
              currentFloor,
              fIdx,
              player.insideApartmentId
            );
            const savedUserLabel = getFurnitureStorageUserLabel(storageLookupId);
            const baseShortName = storageCfg.nameRu.split(' / ')[0];
            const promptTitle = savedUserLabel ? `${baseShortName} · «${savedUserLabel}»` : storageCfg.nameRu;

            tryAdd(
              {
                type: 'furniture_storage',
                actionTitle: promptTitle,
                x: furnWorldX,
                y: furnWorldY,
                outline: furnOutline,
                data: {
                  bld,
                  currentFloor,
                  furn,
                  furnitureIndex: fIdx,
                  furnitureType: furn.type,
                  hasBuiltInSink: isKitchenCounter,
                  aptId: player.insideApartmentId,
                  customTitle: storageCfg.nameRu,
                },
              },
              56,
              3,
              2
            );
          }

          // 3) Beds (sleep / lie down)
          if (
            furn.type === 'bed' ||
            furn.type === 'kids_bed' ||
            furn.type === 'bed_hospital' ||
            furn.type === 'jail_cot'
          ) {
            hasPrimaryFurnitureAction = true;
            const isAptBed = furn.type === 'bed' || furn.type === 'kids_bed';
            const apt = player.insideApartmentId ? getApartmentById(player.insideApartmentId) : undefined;
            const hasKey = apt ? hasPlayerApartmentKey(player, apt) : false;
            const isForeignApt = Boolean(isAptBed && player.isInsideApartment && apt && !apt.isOwned && !hasKey);

            tryAdd(
              {
                type: 'bed_sleep',
                actionTitle: isForeignApt ? 'Чужая кровать' : 'Лечь на кровать',
                x: furnWorldX,
                y: furnWorldY,
                worldX: furnWorldX,
                worldY: furnWorldY,
                outline: furnOutline,
                data: {
                  bld,
                  currentFloor,
                  furn,
                  furnitureIndex: fIdx,
                  furnitureType: furn.type,
                  aptId: player.insideApartmentId,
                  worldX: furnWorldX,
                  worldY: furnWorldY,
                  isForeignApt,
                },
              },
              56,
              3,
              2
            );
          }

          // 4) Chairs, benches, sofas, bean bags, exam tables (sit down)
          if (
            furn.type === 'chair' ||
            furn.type === 'bench' ||
            furn.type === 'sofa' ||
            furn.type === 'bean_bag' ||
            furn.type === 'exam_table'
          ) {
            hasPrimaryFurnitureAction = true;
            const label =
              furn.type === 'chair'
                ? 'Стул'
                : furn.type === 'bench'
                ? 'Скамейка'
                : furn.type === 'sofa'
                ? 'Диван'
                : furn.type === 'bean_bag'
                ? 'Кресло-мешок'
                : 'Кушетка';
            tryAdd(
              {
                type: 'sit_seat',
                actionTitle: label,
                detail: label,
                x: furnWorldX,
                y: furnWorldY,
                outline: furnOutline,
                data: {
                  type: 'furniture_seat',
                  targetId: bld.id,
                  furnitureIndex: fIdx,
                  worldX: furnWorldX,
                  worldY: furnWorldY,
                  angle: furnAngle,
                  labelRu: label,
                },
              },
              56,
              3,
              2
            );
          }

          // 5) Decorative owned furniture without other primary action can be picked up
          if (!hasPrimaryFurnitureAction && aptOwned && player.insideApartmentId) {
            const apt = getApartmentById(player.insideApartmentId);
            const staticCount = apt?.layout?.furniture?.length || 0;
            const isDeveloperFurniture = fIdx < staticCount;
            tryAdd(
              {
                type: 'furniture_pickup',
                actionTitle: 'Убрать мебель',
                x: furnWorldX,
                y: furnWorldY,
                outline: furnOutline,
                data: {
                  bld,
                  currentFloor,
                  furnitureIndex: fIdx,
                  furnitureType: furn.type,
                  aptId: player.insideApartmentId,
                  isDeveloperFurniture,
                },
              },
              50,
              2,
              4
            );
          }
        }
      }

      // 1d. Gas station cashier desk fallback inside shop
      if (isPlayerNearGasStationCashier(player, world)) {
        tryAdd(
          {
            type: 'gas_cashier',
            actionTitle: 'Касса АЗС',
            x: 5275,
            y: 4958,
            outline: { kind: 'rect', cx: 5275, cy: 4958, width: 28, height: 14, angle: 0, radius: 2 },
            data: null,
          },
          65,
          4,
          1
        );
      }

      // 1e. Apartment doors inside corridors
      const apartments = getCityApartments();
      const floorApts = apartments.filter((a) => a.buildingId === bld.id && a.floor === currentFloor);
      for (const apt of floorApts) {
        const rm = layout.rooms?.find(
          (r) => r.name === `Кв. ${apt.apartmentNumber}` || r.name === `Кв.${apt.apartmentNumber}`
        );
        if (!rm) continue;
        const door = getApartmentDoorSegment(rm, layout.walls);
        const doorLocalX = door ? (door.x1 + door.x2) * 0.5 : rm.x + rm.width * 0.5;
        const doorLocalY = door ? (door.y1 + door.y2) * 0.5 : rm.y + rm.height * 0.5;
        const doorWorldX = bld.x + doorLocalX;
        const doorWorldY = bld.y + doorLocalY;
        const doorLen = door ? Math.max(10, Math.hypot(door.x2 - door.x1, door.y2 - door.y1)) : 12;
        const doorAngle = door ? Math.atan2(door.y2 - door.y1, door.x2 - door.x1) : 0;
        const hasKey = hasPlayerApartmentKey(player, apt);

        if (apt.isLocked) {
          tryAdd(
            {
              type: hasKey ? 'apartment_door_lock' : 'apartment_door_locked_nokey',
              actionTitle: `Кв. №${apt.apartmentNumber}`,
              x: doorWorldX,
              y: doorWorldY,
              outline: { kind: 'rect', cx: doorWorldX, cy: doorWorldY, width: doorLen, height: 6, angle: doorAngle, radius: 1 },
              data: { apt, hasKey },
            },
            42,
            4,
            1
          );
        } else if (hasKey) {
          tryAdd(
            {
              type: 'apartment_door_lock',
              actionTitle: `Замок Кв. №${apt.apartmentNumber}`,
              x: doorWorldX,
              y: doorWorldY,
              outline: { kind: 'rect', cx: doorWorldX, cy: doorWorldY, width: doorLen, height: 6, angle: doorAngle, radius: 1 },
              data: { apt, hasKey },
            },
            42,
            4,
            2
          );
        }
      }
    }
  } else {
    // ==========================================
    // 2. EXTERIOR WORLD: VEHICLES, MACHINERY, PUMPS, BUILDINGS, PROPS
    // ==========================================

    // 2a. Water & Vacuum Hose Stow/Take + Vacuum Pump Bay + Crane Stations + Fuel Cap + Hood + Roof + Bus Doors
    if (world.vehicles) {
      for (const veh of world.vehicles) {
        const cfg = CAR_CONFIGS[veh.type] || CAR_CONFIGS.sedan;
        const maxBound = Math.max(veh.length || cfg.length || 44, veh.width || cfg.width || 20) * 0.65 + 95;
        if (Math.abs(veh.x - px) > maxBound || Math.abs(veh.y - py) > maxBound) continue;

        const cos = Math.cos(veh.angle);
        const sin = Math.sin(veh.angle);
        const isTrailer = isTrailerVehicle(veh);

        // --- Water / Vacuum Hose, Rear ANM-53 Gate Valve, KO-560 RVD Reel, & Side Vacuum Pump Bay ---
        ensureVehicleFluidTank(veh);
        const isVacVehicle = isVehicleVacuumTruck(veh) && !!veh.fluidTank;

        if (isVacVehicle && veh.fluidTank) {
          const halfL = (veh.length || cfg.length) / 2;
          const halfW = (veh.width || cfg.width) / 2;
          const vacBodyId = getVehicleVacuumBodyId(veh);
          const resolvedTruck = resolveVehicleTruckFrameAndBody(veh);
          const toWorld = (lx: number, ly: number) => ({
            x: veh.x + cos * lx - sin * ly,
            y: veh.y + sin * lx + cos * ly,
          });

          const holdingThisVehHose = !!player.heldWaterHose && player.heldWaterHose.vehicleId === veh.id;
          const holdingJetter = holdingThisVehHose && !!player.heldWaterHose?.isJetterHose;
          const isGateOpen = !!veh.fluidTank.drainValveOpen;

          const dmg = veh.damage;
          const hasSoftbody = !!(dmg?.deformedVertices && dmg.deformedVertices.length >= 16);
          const rc = hasSoftbody ? 0 : Math.min(halfL * 0.55, dmg?.rearCrumple || 0);
          const ld = hasSoftbody ? 0 : Math.min(halfW * 0.65, dmg?.leftDent || 0);
          const rd = hasSoftbody ? 0 : Math.min(halfW * 0.65, dmg?.rightDent || 0);
          const { cabinL, cabinX } = getVehicleCabinDimensions(veh, halfL, halfW, ld, rd);
          const truckCabRearX = cabinX - cabinL * 0.5 - 0.4;
          const truckRearBodyX = -halfL + rc + 1.5;

          if (veh.type === 'trailer_vacuum') {
            const tankFront = halfL * 0.54;
            const tankRear = -halfL * 0.82;
            const trayX1 = tankRear + 1.5;
            const trayX2 = tankFront - 1.0;
            const trayLen = Math.max(10, trayX2 - trayX1);
            const trayY = -halfW * 0.86;

            // 1. Rear ANM-53 slide gate valve (Задвижка АНМ-53)
            const gatePos = toWorld(tankRear - 1.8, 0);
            tryAdd(
              {
                type: 'vacuum_gate_valve_toggle',
                actionTitle: isGateOpen ? 'Закрыть шибер АНМ-53' : 'Открыть шибер АНМ-53',
                x: gatePos.x,
                y: gatePos.y,
                outline: {
                  kind: 'rect',
                  cx: gatePos.x,
                  cy: gatePos.y,
                  width: 5.4,
                  height: 5.4,
                  angle: veh.angle,
                  radius: 1.5,
                },
                data: veh,
              },
              60,
              4,
              1
            );

            // 2. Left side suction hose carrier tray (Левый пенал рукава)
            const trayPos = toWorld((trayX1 + trayX2) * 0.5, trayY);
            const trayOutline: InteractionOutlineShape = {
              kind: 'rect',
              cx: trayPos.x,
              cy: trayPos.y,
              width: trayLen + 1.0,
              height: 3.4,
              angle: veh.angle,
              radius: 1.4,
            };
            if (holdingThisVehHose) {
              tryAdd(
                {
                  type: 'water_hose_stow',
                  actionTitle: 'Уложить вакуумный рукав',
                  x: trayPos.x,
                  y: trayPos.y,
                  outline: trayOutline,
                  data: veh,
                },
                62,
                4,
                0
              );
            } else if (!player.heldWaterHose && veh.fluidTank.hasWaterHose) {
              tryAdd(
                {
                  type: 'water_hose_take',
                  actionTitle: 'Взять вакуумный рукав',
                  detail: getLiquidNameRu(veh.fluidTank.liquidType || 'water'),
                  x: trayPos.x,
                  y: trayPos.y,
                  outline: trayOutline,
                  data: { veh, hoseMode: 'vacuum' as const },
                },
                62,
                4,
                1
              );
            }

            // 3. Front vacuum pump mounted on drawbar directly ahead of cistern
            const pumpPos = toWorld(tankFront + 2.6, 0);
            tryAdd(
              {
                type: 'vacuum_pump_panel',
                actionTitle: 'Пульт вакуум-насоса',
                x: pumpPos.x,
                y: pumpPos.y,
                outline: {
                  kind: 'rect',
                  cx: pumpPos.x,
                  cy: pumpPos.y,
                  width: 5.6,
                  height: 5.8,
                  angle: veh.angle,
                  radius: 1.6,
                },
                data: veh,
              },
              64,
              4,
              1
            );
          } else {
            const bodyX1 = resolvedTruck ? truckRearBodyX + 0.4 : -halfL + 3.2;
            const bodyX2 = resolvedTruck ? truckCabRearX - 0.6 : halfL * 0.25;

            if (vacBodyId === 'body_vacuum_kombi_ko560') {
              const totalLen = Math.max(16, bodyX2 - bodyX1);
              const bodyW = halfW * 2 - 1.2;
              const compLen = Math.min(8.8, totalLen * 0.27);
              const compX1 = bodyX2 - compLen;
              const tankFront = compX1 - 0.5;
              const tankRear = bodyX1 + 3.1;
              const vacW = Math.min(14.2, bodyW * 0.57);
              const saddleGap = 0.55;
              const saddleW = Math.max(3.6, (bodyW - vacW) * 0.5 - saddleGap);
              const leftSaddleY = -bodyW / 2;
              const rackX1 = tankRear + 1.2;
              const rackX2 = tankFront - 1.2;
              const rackLen = Math.max(8, rackX2 - rackX1);
              const rackY = leftSaddleY + 0.45;
              const rackW = Math.min(2.2, saddleW - 0.8);
              const reelX = tankRear - 1.8;

              // 1. Rear lower ANM-53 gate valve
              const gatePos = toWorld(tankRear - 4.4, -1.4);
              tryAdd(
                {
                  type: 'vacuum_gate_valve_toggle',
                  actionTitle: isGateOpen ? 'Закрыть шибер АНМ-53' : 'Открыть шибер АНМ-53',
                  x: gatePos.x,
                  y: gatePos.y,
                  outline: {
                    kind: 'rect',
                    cx: gatePos.x,
                    cy: gatePos.y,
                    width: 3.6,
                    height: 3.0,
                    angle: veh.angle,
                    radius: 1.2,
                  },
                  data: veh,
                },
                60,
                4,
                1
              );

              // 2. Rear orange RVD high-pressure jetter hose reel (Барабан РВД)
              const reelPos = toWorld(reelX, 1.4);
              const reelOutline: InteractionOutlineShape = {
                kind: 'rect',
                cx: reelPos.x,
                cy: reelPos.y,
                width: 3.8,
                height: 6.2,
                angle: veh.angle,
                radius: 1.4,
              };
              if (holdingThisVehHose && holdingJetter) {
                tryAdd(
                  {
                    type: 'water_hose_stow',
                    actionTitle: 'Смотать рукав РВД',
                    x: reelPos.x,
                    y: reelPos.y,
                    outline: reelOutline,
                    data: veh,
                  },
                  62,
                  4,
                  0
                );
              } else if (!player.heldWaterHose && veh.fluidTank.hasWaterHose) {
                tryAdd(
                  {
                    type: 'water_hose_take',
                    actionTitle: 'Взять рукав РВД',
                    detail: 'Промывка ВД',
                    x: reelPos.x,
                    y: reelPos.y,
                    outline: reelOutline,
                    data: { veh, hoseMode: 'jetter' as const },
                  },
                  62,
                  4,
                  1
                );
              }

              // 3. Left side saddle hose rack for corrugated vacuum hose (Левый пенал)
              const rackPos = toWorld((rackX1 + rackX2) * 0.5, rackY + rackW * 0.5);
              const rackOutline: InteractionOutlineShape = {
                kind: 'rect',
                cx: rackPos.x,
                cy: rackPos.y,
                width: rackLen + 0.8,
                height: rackW + 1.8,
                angle: veh.angle,
                radius: 1.4,
              };
              if (holdingThisVehHose && !holdingJetter) {
                tryAdd(
                  {
                    type: 'water_hose_stow',
                    actionTitle: 'Уложить вакуумный рукав',
                    x: rackPos.x,
                    y: rackPos.y,
                    outline: rackOutline,
                    data: veh,
                  },
                  62,
                  4,
                  0
                );
              } else if (!player.heldWaterHose && veh.fluidTank.hasWaterHose) {
                tryAdd(
                  {
                    type: 'water_hose_take',
                    actionTitle: 'Взять вакуумный рукав',
                    detail: getLiquidNameRu(veh.fluidTank.liquidType || 'water'),
                    x: rackPos.x,
                    y: rackPos.y,
                    outline: rackOutline,
                    data: { veh, hoseMode: 'vacuum' as const },
                  },
                  62,
                  4,
                  1
                );
              }

              // 4. Side pump bay compartment behind cab
              const pumpPos = toWorld(compX1 + compLen * 0.5, -bodyW * 0.5 + 1.4);
              tryAdd(
                {
                  type: 'vacuum_pump_panel',
                  actionTitle: 'Пульт вакуум-насоса',
                  x: pumpPos.x,
                  y: pumpPos.y,
                  outline: {
                    kind: 'rect',
                    cx: pumpPos.x,
                    cy: pumpPos.y,
                    width: Math.max(7.5, compLen),
                    height: 5.5,
                    angle: veh.angle,
                    radius: 1.6,
                  },
                  data: veh,
                },
                64,
                4,
                1
              );
            } else if (vacBodyId === 'body_vacuum_sludge_ko505') {
              const pumpBayX2 = bodyX2;
              const pumpBayX1 = pumpBayX2 - 7.0;
              const pumpMidX = (pumpBayX1 + pumpBayX2) / 2;
              const bayW = halfW * 2 - 2.6;
              const tankFront = pumpBayX1 - 0.5;
              const tankRear = bodyX1 + 2.6;
              const tankW = Math.min(17.4, halfW * 1.36);
              const ko505TrayW = 2.25;
              const lTrayY = -tankW / 2 - 0.55 - ko505TrayW;
              const tX1 = tankRear + 0.6;
              const tX2 = tankFront - 0.6;
              const tLen = Math.max(10, tX2 - tX1);
              const doorShift = veh.fluidTank.rearDoorOpen ? -3.8 : 0;

              // 1. Rear lower discharge gate valve АНМ-53
              const gatePos = toWorld(tankRear + doorShift - 4.2, 0);
              tryAdd(
                {
                  type: 'vacuum_gate_valve_toggle',
                  actionTitle: isGateOpen ? 'Закрыть шибер АНМ-53' : 'Открыть шибер АНМ-53',
                  x: gatePos.x,
                  y: gatePos.y,
                  outline: {
                    kind: 'rect',
                    cx: gatePos.x,
                    cy: gatePos.y,
                    width: 4.0,
                    height: 3.8,
                    angle: veh.angle,
                    radius: 1.5,
                  },
                  data: veh,
                },
                60,
                4,
                holdingThisVehHose ? 0 : 1
              );

              // 2. Left side hose carrier tray (Левый пенал рукава)
              const trayPos = toWorld((tX1 + tX2) * 0.5, lTrayY + ko505TrayW * 0.5);
              const trayOutline: InteractionOutlineShape = {
                kind: 'rect',
                cx: trayPos.x,
                cy: trayPos.y,
                width: tLen + 0.8,
                height: ko505TrayW + 1.8,
                angle: veh.angle,
                radius: 1.4,
              };
              if (holdingThisVehHose) {
                tryAdd(
                  {
                    type: 'water_hose_stow',
                    actionTitle: 'Уложить вакуумный рукав',
                    x: trayPos.x,
                    y: trayPos.y,
                    outline: trayOutline,
                    data: veh,
                  },
                  64,
                  4,
                  0
                );
              } else if (!player.heldWaterHose && veh.fluidTank.hasWaterHose) {
                tryAdd(
                  {
                    type: 'water_hose_take',
                    actionTitle: 'Взять вакуумный рукав',
                    detail: getLiquidNameRu(veh.fluidTank.liquidType || 'water'),
                    x: trayPos.x,
                    y: trayPos.y,
                    outline: trayOutline,
                    data: { veh, hoseMode: 'vacuum' as const },
                  },
                  64,
                  4,
                  1
                );
              }

              // 3. Revolving hydraulic suction boom tip (Всасывающая стрела)
              const boomTip = getVehicleWaterHoseAnchor(veh);
              if (boomTip) {
                const boomOutline: InteractionOutlineShape = {
                  kind: 'circle',
                  cx: boomTip.x,
                  cy: boomTip.y,
                  radius: 4.4,
                };
                if (holdingThisVehHose) {
                  tryAdd(
                    {
                      type: 'water_hose_stow',
                      actionTitle: 'Уложить вакуумный рукав',
                      x: boomTip.x,
                      y: boomTip.y,
                      outline: boomOutline,
                      data: veh,
                    },
                    64,
                    4,
                    1
                  );
                } else if (!player.heldWaterHose && veh.fluidTank.hasWaterHose) {
                  tryAdd(
                    {
                      type: 'water_hose_take',
                      actionTitle: 'Взять вакуумный рукав',
                      detail: getLiquidNameRu(veh.fluidTank.liquidType || 'water'),
                      x: boomTip.x,
                      y: boomTip.y,
                      outline: boomOutline,
                      data: { veh, hoseMode: 'vacuum' as const },
                    },
                    64,
                    4,
                    1
                  );
                }
              }

              // 4. VK-6M2 pump bay behind cab (left side)
              const pumpPos = toWorld(pumpMidX, -bayW * 0.5 + 3.2);
              tryAdd(
                {
                  type: 'vacuum_pump_panel',
                  actionTitle: 'Пульт вакуум-насоса',
                  x: pumpPos.x,
                  y: pumpPos.y,
                  outline: {
                    kind: 'rect',
                    cx: pumpPos.x,
                    cy: pumpPos.y,
                    width: 7.4,
                    height: 6.4,
                    angle: veh.angle,
                    radius: 1.6,
                  },
                  data: veh,
                },
                64,
                4,
                1
              );
            } else if (vacBodyId === 'body_vacuum_twin_ko505') {
              const eqX2 = bodyX2;
              const eqX1 = eqX2 - 6.0;
              const eqMidX = (eqX1 + eqX2) / 2;
              const platW = halfW * 2 - 2.8;
              const tankFront = eqX1 - 0.5;
              const tankRear = bodyX1 + 2.9;
              const trayW = 2.05;
              const trayGap = 0.45;
              const centerGap = 1.25;
              const availForTwin = Math.max(14, halfW * 2 - 0.6 - 2 * (trayW + trayGap) - centerGap);
              const singleTankW = Math.min(9.4, availForTwin * 0.5);
              const outerSpanHalf = singleTankW + centerGap * 0.5;
              const lTrayY = -outerSpanHalf - trayGap - trayW;
              const tX1 = tankRear + 0.5;
              const tX2 = tankFront - 0.3;
              const tLen = Math.max(10, tX2 - tX1);

              // 1. Rear Y-collector + ANM-53 gate valve
              const gatePos = toWorld(tankRear - 3.8, 0);
              tryAdd(
                {
                  type: 'vacuum_gate_valve_toggle',
                  actionTitle: isGateOpen ? 'Закрыть шибер АНМ-53' : 'Открыть шибер АНМ-53',
                  x: gatePos.x,
                  y: gatePos.y,
                  outline: {
                    kind: 'rect',
                    cx: gatePos.x,
                    cy: gatePos.y,
                    width: 5.4,
                    height: 6.0,
                    angle: veh.angle,
                    radius: 1.5,
                  },
                  data: veh,
                },
                60,
                4,
                1
              );

              // 2. Left side hose carrier tray (Левый пенал)
              const trayPos = toWorld((tX1 + tX2) * 0.5, lTrayY + trayW * 0.5);
              const trayOutline: InteractionOutlineShape = {
                kind: 'rect',
                cx: trayPos.x,
                cy: trayPos.y,
                width: tLen + 0.8,
                height: trayW + 1.8,
                angle: veh.angle,
                radius: 1.4,
              };
              if (holdingThisVehHose) {
                tryAdd(
                  {
                    type: 'water_hose_stow',
                    actionTitle: 'Уложить вакуумный рукав',
                    x: trayPos.x,
                    y: trayPos.y,
                    outline: trayOutline,
                    data: veh,
                  },
                  62,
                  4,
                  0
                );
              } else if (!player.heldWaterHose && veh.fluidTank.hasWaterHose) {
                tryAdd(
                  {
                    type: 'water_hose_take',
                    actionTitle: 'Взять вакуумный рукав',
                    detail: getLiquidNameRu(veh.fluidTank.liquidType || 'water'),
                    x: trayPos.x,
                    y: trayPos.y,
                    outline: trayOutline,
                    data: { veh, hoseMode: 'vacuum' as const },
                  },
                  62,
                  4,
                  1
                );
              }

              // 3. Front side pump bay behind cab
              const pumpPos = toWorld(eqMidX, -platW * 0.5 + 3.0);
              tryAdd(
                {
                  type: 'vacuum_pump_panel',
                  actionTitle: 'Пульт вакуум-насоса',
                  x: pumpPos.x,
                  y: pumpPos.y,
                  outline: {
                    kind: 'rect',
                    cx: pumpPos.x,
                    cy: pumpPos.y,
                    width: 6.8,
                    height: 6.6,
                    angle: veh.angle,
                    radius: 1.6,
                  },
                  data: veh,
                },
                64,
                4,
                1
              );
            } else {
              // Standard KO-503 vacuum sewage truck (and fallback for other vacuum bodies)
              const eqX2 = bodyX2;
              const eqX1 = eqX2 - 5.8;
              const eqMidX = (eqX1 + eqX2) / 2;
              const platW = halfW * 2 - 3.6;
              const tankFront = eqX1 - 0.5;
              const tankRear = bodyX1 + 2.6;
              const tankW = Math.min(13.8, halfW * 1.12);
              const trayGap = 0.85;
              const trayW = 2.4;
              const leftTrayY = -tankW / 2 - trayGap - trayW;
              const trayX1 = tankRear + 0.4;
              const trayX2 = tankFront - 0.2;
              const trayLen = Math.max(8, trayX2 - trayX1);

              // 1. Rear ANM-53 slide gate valve
              const gatePos = toWorld(tankRear - 3.8, 0);
              tryAdd(
                {
                  type: 'vacuum_gate_valve_toggle',
                  actionTitle: isGateOpen ? 'Закрыть шибер АНМ-53' : 'Открыть шибер АНМ-53',
                  x: gatePos.x,
                  y: gatePos.y,
                  outline: {
                    kind: 'rect',
                    cx: gatePos.x,
                    cy: gatePos.y,
                    width: 5.4,
                    height: 6.0,
                    angle: veh.angle,
                    radius: 1.5,
                  },
                  data: veh,
                },
                60,
                4,
                1
              );

              // 2. Left side hose carrier tray (Левый пенал)
              const trayPos = toWorld((trayX1 + trayX2) * 0.5, leftTrayY + trayW * 0.5);
              const trayOutline: InteractionOutlineShape = {
                kind: 'rect',
                cx: trayPos.x,
                cy: trayPos.y,
                width: trayLen + 0.8,
                height: trayW + 1.8,
                angle: veh.angle,
                radius: 1.4,
              };
              if (holdingThisVehHose) {
                tryAdd(
                  {
                    type: 'water_hose_stow',
                    actionTitle: 'Уложить вакуумный рукав',
                    x: trayPos.x,
                    y: trayPos.y,
                    outline: trayOutline,
                    data: veh,
                  },
                  62,
                  4,
                  0
                );
              } else if (!player.heldWaterHose && veh.fluidTank.hasWaterHose) {
                tryAdd(
                  {
                    type: 'water_hose_take',
                    actionTitle: 'Взять вакуумный рукав',
                    detail: getLiquidNameRu(veh.fluidTank.liquidType || 'water'),
                    x: trayPos.x,
                    y: trayPos.y,
                    outline: trayOutline,
                    data: { veh, hoseMode: 'vacuum' as const },
                  },
                  62,
                  4,
                  1
                );
              }

              // 3. Front side pump bay behind cab
              const pumpPos = toWorld(eqMidX, -platW * 0.5 + 2.9);
              tryAdd(
                {
                  type: 'vacuum_pump_panel',
                  actionTitle: 'Пульт вакуум-насоса',
                  x: pumpPos.x,
                  y: pumpPos.y,
                  outline: {
                    kind: 'rect',
                    cx: pumpPos.x,
                    cy: pumpPos.y,
                    width: 6.6,
                    height: 6.4,
                    angle: veh.angle,
                    radius: 1.6,
                  },
                  data: veh,
                },
                64,
                4,
                1
              );
            }
          }
        } else {
          // Non-vacuum water / fire / barrel hose anchors
          if (player.heldWaterHose && player.heldWaterHose.vehicleId === veh.id) {
            const anchor = getVehicleWaterHoseAnchor(veh) || { x: veh.x, y: veh.y };
            tryAdd(
              {
                type: 'water_hose_stow',
                actionTitle: 'Уложить шланг',
                x: anchor.x,
                y: anchor.y,
                outline: { kind: 'circle', cx: anchor.x, cy: anchor.y, radius: 8.5 },
                data: veh,
              },
              58,
              5,
              0
            );
          } else if (!player.heldWaterHose && veh.fluidTank?.hasWaterHose) {
            const anchor = getVehicleWaterHoseAnchor(veh);
            if (anchor) {
              tryAdd(
                {
                  type: 'water_hose_take',
                  actionTitle: 'Взять шланг',
                  detail: getLiquidNameRu(veh.fluidTank.liquidType || 'water'),
                  x: anchor.x,
                  y: anchor.y,
                  outline: { kind: 'circle', cx: anchor.x, cy: anchor.y, radius: 8.5 },
                  data: veh,
                },
                58,
                5,
                1
              );
            }
          }
        }

        // --- Crane Truck: Outrigger Control Box + Turntable Operator Cabin ---
        if (isVehicleCraneTruck(veh)) {
          const L = veh.length || cfg.length;
          const W = veh.width || cfg.width;
          const outX = veh.x + cos * (-L * 0.08) - sin * (W * 0.52 + 6);
          const outY = veh.y + sin * (-L * 0.08) + cos * (W * 0.52 + 6);
          tryAdd(
            {
              type: 'crane_outriggers_panel',
              actionTitle: 'Пульт выносных опор',
              x: outX,
              y: outY,
              outline: {
                kind: 'rect',
                cx: outX,
                cy: outY,
                width: 14,
                height: 9,
                angle: veh.angle,
                radius: 2,
              },
              data: veh,
            },
            62,
            5,
            1
          );

          const craneDriver =
            onlineManager.status === 'connected' ? onlineManager.getRemoteDriverOf(veh.id) : null;
          if (!craneDriver && !(veh as any).isRemoteControlled) {
            const cab = getCraneCabOutline(veh);
            tryAdd(
              {
                type: 'enter_crane_cab',
                actionTitle: 'Кабина крановщика',
                x: cab.cx,
                y: cab.cy,
                outline: cab.outline,
                data: veh,
              },
              68,
              5,
              1
            );
          }
        }

        // --- Fuel Cap (Insert / Remove Gas Nozzle) ---
        if (player.heldFuelNozzle) {
          const nearbyFuelVeh = getNearbyVehicleForFueling(px, py, world);
          if (nearbyFuelVeh && nearbyFuelVeh.id === veh.id) {
            const capPos = getVehicleFuelCapPosition(veh);
            const grade = FUEL_GRADES[player.heldFuelNozzle.fuelType];
            tryAdd(
              {
                type: 'fuel_insert',
                actionTitle: `Вставить пистолет (${grade?.nameRu || ''})`,
                x: capPos.x,
                y: capPos.y,
                outline: { kind: 'circle', cx: capPos.x, cy: capPos.y, radius: 7.5 },
                data: veh,
              },
              56,
              6,
              0
            );
          }
        } else if (veh.fuelingState?.nozzleInTank) {
          const capPos = getVehicleFuelCapPosition(veh);
          const pump = world.gasPumps?.find((gp) => gp.id === veh.fuelingState?.pumpId);
          tryAdd(
            {
              type: 'fuel_remove',
              actionTitle: 'Вынуть пистолет',
              x: capPos.x,
              y: capPos.y,
              outline: { kind: 'circle', cx: capPos.x, cy: capPos.y, radius: 7.5 },
              data: { vehicle: veh, pump },
            },
            56,
            6,
            0
          );
        }

        // --- Non-trailer Vehicle Zones: Hood, Bus Doors, Roof/Cabin ---
        if (!isTrailer) {
          const zones = getVehicleZones(veh);

          // Hood & Under-Hood Engine Bay (two-step: open hood first -> inspect engine bay OR close hood)
          const hoodZones = getVehicleHoodInteractionZones(veh, zones.hood);
          if (hoodZones) {
            const isDetached = !!veh.damage?.hoodDetached;
            const isHoodTargetOpen = !!veh.engineState?.hoodOpen;
            const hoodProg = getVehicleHoodOpenProgress(veh);

            if (isDetached) {
              const bx = hoodZones.fullBay.kind === 'rect' ? hoodZones.fullBay.cx : veh.x;
              const by = hoodZones.fullBay.kind === 'rect' ? hoodZones.fullBay.cy : veh.y;
              tryAdd(
                {
                  type: 'inspect_engine_bay',
                  actionTitle: 'Подкапотное пространство',
                  detail: cfg.name,
                  x: bx,
                  y: by,
                  outline: hoodZones.fullBay,
                  data: veh,
                },
                62,
                2.5,
                1
              );
            } else if (isHoodTargetOpen && hoodProg >= 0.82) {
              // Hood is fully propped open: expose BOTH the engine bay (inspect) and the raised hood panel (close)
              const bx = hoodZones.engineBay.kind === 'rect' ? hoodZones.engineBay.cx : veh.x;
              const by = hoodZones.engineBay.kind === 'rect' ? hoodZones.engineBay.cy : veh.y;
              tryAdd(
                {
                  type: 'inspect_engine_bay',
                  actionTitle: 'Подкапотное пространство',
                  detail: cfg.name,
                  x: bx,
                  y: by,
                  outline: hoodZones.engineBay,
                  data: veh,
                },
                62,
                2,
                1
              );

              const hx = hoodZones.raisedHood.kind === 'rect' ? hoodZones.raisedHood.cx : veh.x;
              const hy = hoodZones.raisedHood.kind === 'rect' ? hoodZones.raisedHood.cy : veh.y;
              tryAdd(
                {
                  type: 'close_hood',
                  actionTitle: 'Закрыть капот',
                  detail: cfg.name,
                  x: hx,
                  y: hy,
                  outline: hoodZones.raisedHood,
                  data: veh,
                },
                62,
                2,
                1
              );
            } else if (!isHoodTargetOpen && hoodProg <= 0.15) {
              // Hood is closed: first click opens the hood with animations (does not open modal)
              const hx = hoodZones.closedHood.kind === 'rect' ? hoodZones.closedHood.cx : veh.x;
              const hy = hoodZones.closedHood.kind === 'rect' ? hoodZones.closedHood.cy : veh.y;
              tryAdd(
                {
                  type: 'open_hood',
                  actionTitle: 'Открыть капот',
                  detail: cfg.name,
                  x: hx,
                  y: hy,
                  outline: hoodZones.closedHood,
                  data: veh,
                },
                62,
                2,
                2
              );
            }
          }

          // Roof / Cabin (enter vehicle!)
          const remoteDriver =
            onlineManager.status === 'connected' ? onlineManager.getRemoteDriverOf(veh.id) : null;
          if (!remoteDriver && !(veh as any).isRemoteControlled) {
            const rx = zones.roof.kind === 'rect' ? zones.roof.cx : veh.x;
            const ry = zones.roof.kind === 'rect' ? zones.roof.cy : veh.y;
            tryAdd(
              {
                type: 'enter_vehicle',
                actionTitle: 'Сесть в машину',
                detail: cfg.name,
                x: rx,
                y: ry,
                outline: zones.roof,
                data: veh,
              },
              68,
              2,
              3
            );
          }
        } else {
          // --- Trailer Hitch / Coupler / Plug / Brakes / Handbrake ---
          const couplerOffset = veh.couplerOffset !== undefined ? veh.couplerOffset : cfg.length * 0.5 + 8;
          const couplerX = veh.x + cos * couplerOffset;
          const couplerY = veh.y + sin * couplerOffset;
          const couplerOutline: InteractionOutlineShape = {
            kind: 'rect',
            cx: couplerX,
            cy: couplerY,
            width: 14,
            height: 10,
            angle: veh.angle,
            radius: 2,
          };

          const trailer = veh;
          const isHitched = !!trailer.towedById;
          const towingVeh = isHitched ? world.vehicles.find((v) => v.id === trailer.towedById) : null;

          if (!isHitched) {
            let nearestTowing: Vehicle | null = null;
            let minDist = 48;
            for (const other of world.vehicles) {
              if (other.id === trailer.id || isTrailerVehicle(other)) continue;
              if (!canVehicleHaveHitch(other) || other.trailerId) continue;
              const oCfg = CAR_CONFIGS[other.type] || CAR_CONFIGS.sedan;
              const hOffset = other.hitchOffset !== undefined ? other.hitchOffset : -oCfg.length * 0.5 - 2;
              const hX = other.x + Math.cos(other.angle) * hOffset;
              const hY = other.y + Math.sin(other.angle) * hOffset;
              const d = Math.hypot(couplerX - hX, couplerY - hY);
              if (d < minDist) {
                minDist = d;
                nearestTowing = other;
              }
            }

            if (nearestTowing) {
              tryAdd(
                {
                  type: 'trailer_hitch',
                  actionTitle: 'Сцепить прицеп',
                  x: couplerX,
                  y: couplerY,
                  outline: couplerOutline,
                  data: { trailer, towingVeh: nearestTowing },
                },
                58,
                5,
                1
              );
            } else {
              // Unhitched trailer: allow toggling trailer parking brake on coupler/wheel area
              tryAdd(
                {
                  type: 'trailer_toggle_handbrake',
                  actionTitle: 'Стояночный тормоз прицепа',
                  x: couplerX,
                  y: couplerY,
                  outline: couplerOutline,
                  data: trailer,
                },
                58,
                5,
                2
              );
            }
          } else if (towingVeh) {
            const needsPlug = trailer.type !== 'trailer_barrel';
            const hasBrakes = trailer.type === 'trailer_flatbed_2axle' || trailer.type.startsWith('trailer_semi');
            const isPlugConnected = !!trailer.trailerPlugConnected;
            const isBrakesConnected = !!trailer.trailerBrakesConnected;
            const isHandbrakeEngaged = trailer.trailerParkingBrakeEngaged !== false;

            if (needsPlug && !isPlugConnected) {
              tryAdd(
                {
                  type: 'trailer_connect_plug',
                  actionTitle: 'Подключить электрокабель',
                  x: couplerX,
                  y: couplerY,
                  outline: couplerOutline,
                  data: { trailer, towingVeh },
                },
                58,
                5,
                1
              );
            } else if (hasBrakes && !isBrakesConnected) {
              tryAdd(
                {
                  type: 'trailer_connect_brakes',
                  actionTitle: 'Подключить пневмошланги',
                  x: couplerX,
                  y: couplerY,
                  outline: couplerOutline,
                  data: { trailer, towingVeh },
                },
                58,
                5,
                1
              );
            } else if (isHandbrakeEngaged) {
              tryAdd(
                {
                  type: 'trailer_toggle_handbrake',
                  actionTitle: 'Отпустить тормоз прицепа',
                  x: couplerX,
                  y: couplerY,
                  outline: couplerOutline,
                  data: trailer,
                },
                58,
                5,
                1
              );
            } else if (hasBrakes && isBrakesConnected) {
              tryAdd(
                {
                  type: 'trailer_disconnect_brakes',
                  actionTitle: 'Отключить пневмошланги',
                  x: couplerX,
                  y: couplerY,
                  outline: couplerOutline,
                  data: { trailer, towingVeh },
                },
                58,
                5,
                1
              );
            } else if (needsPlug && isPlugConnected) {
              tryAdd(
                {
                  type: 'trailer_disconnect_plug',
                  actionTitle: 'Отключить электрокабель',
                  x: couplerX,
                  y: couplerY,
                  outline: couplerOutline,
                  data: { trailer, towingVeh },
                },
                58,
                5,
                1
              );
            } else {
              tryAdd(
                {
                  type: 'trailer_unhitch',
                  actionTitle: 'Отцепить прицеп',
                  x: couplerX,
                  y: couplerY,
                  outline: couplerOutline,
                  data: { trailer, towingVeh },
                },
                58,
                5,
                1
              );
            }
          }
        }

        // --- Walkable Boarding Doors, Tailgates, Side Drop-Boards, Tonneaus & Ramps (vehicles AND trailers) ---
        if (isVehicleWalkable(veh)) {
          const busDoors = getBusDoors(veh, veh.length, veh.width);
          const doorPoses = getWalkableDoorPoses(veh);
          const pbPose = doorPoses.pbPose;

          for (const bd of busDoors) {
            const dwx = veh.x + bd.localX * cos - bd.localY * sin;
            const dwy = veh.y + bd.localX * sin + bd.localY * cos;
            const requiresOpen = bd.requiresOpen !== false;
            const doorKey: VehicleDoorKey = bd.doorKey || 'rear';
            const isTargetOpen = doorKey === 'none' ? true : isVehicleDoorOpen(veh, doorKey);
            const prog = doorKey === 'none' ? 1 : getVehicleDoorProgress(veh, doorKey);

            const openTitle = bd.openTitle || (doorKey === 'tailgate' ? 'Откинуть задний борт' : 'Открыть дверь');
            const closeTitle = bd.closeTitle || (doorKey === 'tailgate' ? 'Поднять задний борт' : 'Закрыть дверь');
            const enterTitle = bd.enterTitle || 'Войти в салон';
            const isRearDoor = doorKey === 'rear' || doorKey === 'tailgate';
            const isAxisRear = isRearDoor && Math.abs(bd.localY) < 2.0;
            const sideSign = Math.sign(bd.localY || 1);
            const sideDoorSpanW = getWalkableSideDoorSpan(doorPoses, doorKey, bd.width);
            const isPickupTonneau = !!(pbPose?.hasTonneau && doorKey === 'rear');

            if (requiresOpen) {
              if (!isTargetOpen && prog <= 0.22) {
                const closedLX = isPickupTonneau && pbPose ? (pbPose.bedRearX + pbPose.tonneauFrontX) * 0.5 : bd.localX;
                const closedLY = isAxisRear ? 0 : bd.localY - sideSign * 0.6;
                const closedWX = veh.x + closedLX * cos - closedLY * sin;
                const closedWY = veh.y + closedLX * sin + closedLY * cos;
                const closedW =
                  isPickupTonneau && pbPose
                    ? Math.max(6.8, pbPose.tonneauFrontX - pbPose.bedRearX)
                    : isAxisRear
                    ? 6.2
                    : sideDoorSpanW + 1.0;
                const closedH =
                  isPickupTonneau && pbPose
                    ? Math.max(12, pbPose.bedHalfW * 1.85)
                    : isAxisRear
                    ? Math.max(14, veh.width * 0.78)
                    : 7.2;
                tryAdd(
                  {
                    type: 'open_vehicle_door',
                    actionTitle: openTitle,
                    detail: bd.nameRu,
                    x: closedWX,
                    y: closedWY,
                    outline: {
                      kind: 'rect',
                      cx: closedWX,
                      cy: closedWY,
                      width: closedW,
                      height: closedH,
                      angle: veh.angle,
                      radius: 1.5,
                    },
                    data: { bus: veh, door: bd, doorKey },
                  },
                  64,
                  4.5,
                  0
                );
              } else if (isTargetOpen && prog >= 0.65) {
                const entryLX =
                  isPickupTonneau && pbPose
                    ? (pbPose.bedRearX + pbPose.tonneauRearX) * 0.5
                    : isAxisRear
                    ? bd.localX + 2.6
                    : bd.localX;
                const entryLY = isAxisRear ? 0 : bd.localY - sideSign * 2.1;
                const entryWX = veh.x + entryLX * cos - entryLY * sin;
                const entryWY = veh.y + entryLX * sin + entryLY * cos;
                const boardW =
                  isPickupTonneau && pbPose
                    ? Math.max(5.0, pbPose.tonneauRearX - pbPose.bedRearX)
                    : isAxisRear
                    ? 5.6
                    : veh.type === 'bus'
                    ? Math.max(4.6, sideDoorSpanW - 1.8)
                    : Math.max(3.8, sideDoorSpanW - 1.2);
                const boardH =
                  isPickupTonneau && pbPose
                    ? Math.max(10, pbPose.bedHalfW * 1.75)
                    : isAxisRear
                    ? Math.max(12, veh.width * 0.72)
                    : 5.4;
                tryAdd(
                  {
                    type: 'enter_bus_saloon',
                    actionTitle: enterTitle,
                    detail: bd.nameRu,
                    x: entryWX,
                    y: entryWY,
                    outline: {
                      kind: 'rect',
                      cx: entryWX,
                      cy: entryWY,
                      width: boardW,
                      height: boardH,
                      angle: veh.angle,
                      radius: 1.5,
                    },
                    data: { bus: veh, door: bd },
                  },
                  64,
                  3.8,
                  1
                );

                const leafRects = getOpenDoorLeafWorldRects(veh, cos, sin, doorPoses, doorKey, sideDoorSpanW);
                if (leafRects.length > 0) {
                  for (const lr of leafRects) {
                    tryAdd(
                      {
                        type: 'close_vehicle_door',
                        actionTitle: closeTitle,
                        detail: bd.nameRu,
                        x: lr.cx,
                        y: lr.cy,
                        outline: {
                          kind: 'rect',
                          cx: lr.cx,
                          cy: lr.cy,
                          width: lr.width,
                          height: lr.height,
                          angle: lr.angle,
                          radius: 1.2,
                        },
                        data: { bus: veh, door: bd, doorKey },
                      },
                      66,
                      3.0,
                      0
                    );
                  }
                } else {
                  tryAdd(
                    {
                      type: 'close_vehicle_door',
                      actionTitle: closeTitle,
                      detail: bd.nameRu,
                      x: dwx,
                      y: dwy,
                      outline: {
                        kind: 'rect',
                        cx: dwx,
                        cy: dwy,
                        width: isAxisRear ? 6.5 : sideDoorSpanW + 1.0,
                        height: isAxisRear ? Math.max(14, veh.width * 0.78) : 5.8,
                        angle: veh.angle,
                        radius: 1.5,
                      },
                      data: { bus: veh, door: bd, doorKey },
                    },
                    66,
                    3.0,
                    0
                  );
                }
              }
            } else if (doorKey === 'tailgate' || doorKey === 'side') {
              const isSideDrop = doorKey === 'side';
              const allowClimbIn = !(pbPose?.hasTonneau && doorKey === 'tailgate' && pbPose.tonneauProg < 0.55);
              const climbLX = isSideDrop
                ? bd.localX
                : !isTargetOpen && prog <= 0.22
                ? bd.localX + 5.2
                : bd.localX + 4.4;
              const climbLY = isSideDrop ? bd.localY - sideSign * 2.6 : 0;
              const climbW = isSideDrop
                ? Math.max(8, sideDoorSpanW * 0.9)
                : !isTargetOpen && prog <= 0.22
                ? 6.2
                : 5.8;
              const climbH = isSideDrop ? 4.8 : Math.max(12, veh.width * 0.70);
              const climbWX = veh.x + climbLX * cos - climbLY * sin;
              const climbWY = veh.y + climbLX * sin + climbLY * cos;
              const isMidAnim = (isTargetOpen && prog < 0.65) || (!isTargetOpen && prog > 0.22);

              if (allowClimbIn) {
                tryAdd(
                  {
                    type: 'enter_bus_saloon',
                    actionTitle: enterTitle,
                    detail: bd.nameRu,
                    x: climbWX,
                    y: climbWY,
                    outline: {
                      kind: 'rect',
                      cx: climbWX,
                      cy: climbWY,
                      width: climbW,
                      height: climbH,
                      angle: veh.angle,
                      radius: 1.5,
                    },
                    data: { bus: veh, door: bd },
                  },
                  64,
                  4.0,
                  isMidAnim ? 0 : 1
                );
              }

              if (!isTargetOpen && prog <= 0.22) {
                const tailLX = isSideDrop ? bd.localX : bd.localX - 0.5;
                const tailLY = isSideDrop ? bd.localY - sideSign * 0.3 : 0;
                const tailWX = veh.x + tailLX * cos - tailLY * sin;
                const tailWY = veh.y + tailLX * sin + tailLY * cos;
                tryAdd(
                  {
                    type: 'open_vehicle_door',
                    actionTitle: openTitle,
                    detail: bd.nameRu,
                    x: tailWX,
                    y: tailWY,
                    outline: {
                      kind: 'rect',
                      cx: tailWX,
                      cy: tailWY,
                      width: isSideDrop ? sideDoorSpanW : 3.8,
                      height: isSideDrop ? 3.8 : Math.max(14, veh.width * 0.78),
                      angle: veh.angle,
                      radius: 1.5,
                    },
                    data: { bus: veh, door: bd, doorKey },
                  },
                  64,
                  4.0,
                  0
                );
              } else if (isTargetOpen && prog >= 0.65) {
                const tailRects = getOpenDoorLeafWorldRects(veh, cos, sin, doorPoses, doorKey, sideDoorSpanW);
                if (tailRects.length > 0) {
                  for (const tr of tailRects) {
                    tryAdd(
                      {
                        type: 'close_vehicle_door',
                        actionTitle: closeTitle,
                        detail: bd.nameRu,
                        x: tr.cx,
                        y: tr.cy,
                        outline: {
                          kind: 'rect',
                          cx: tr.cx,
                          cy: tr.cy,
                          width: tr.width,
                          height: tr.height,
                          angle: tr.angle,
                          radius: 1.5,
                        },
                        data: { bus: veh, door: bd, doorKey },
                      },
                      66,
                      3.5,
                      0
                    );
                  }
                } else {
                  tryAdd(
                    {
                      type: 'close_vehicle_door',
                      actionTitle: closeTitle,
                      detail: bd.nameRu,
                      x: dwx,
                      y: dwy,
                      outline: {
                        kind: 'rect',
                        cx: dwx,
                        cy: dwy,
                        width: isSideDrop ? sideDoorSpanW : 4.8,
                        height: isSideDrop ? 4.4 : Math.max(14, veh.width * 0.78),
                        angle: veh.angle,
                        radius: 1.5,
                      },
                      data: { bus: veh, door: bd, doorKey },
                    },
                    66,
                    3.5,
                    0
                  );
                }
              }
            } else {
              // Tipper bed direct rear climb-in
              const tipLX = bd.localX + 2.2;
              const tipWX = veh.x + tipLX * cos;
              const tipWY = veh.y + tipLX * sin;
              tryAdd(
                {
                  type: 'enter_bus_saloon',
                  actionTitle: enterTitle,
                  detail: bd.nameRu,
                  x: tipWX,
                  y: tipWY,
                  outline: {
                    kind: 'rect',
                    cx: tipWX,
                    cy: tipWY,
                    width: 8.4,
                    height: Math.max(12, veh.width * 0.72),
                    angle: veh.angle,
                    radius: 1.5,
                  },
                  data: { bus: veh, door: bd },
                },
                64,
                4.5,
                0
              );
            }
          }
        }
      }
    }

    // 2b. Tow ropes (detach / cancel drag)
    if (world.towingRopes) {
      for (const rope of world.towingRopes) {
        const vehA = world.vehicles.find((v) => v.id === rope.vehicleAId);
        const vehB = world.vehicles.find((v) => v.id === rope.vehicleBId);
        if (vehA) {
          const cfgA = CAR_CONFIGS[vehA.type] || CAR_CONFIGS.sedan;
          const ax = vehA.x + (rope.isFrontA ? 1 : -1) * Math.cos(vehA.angle) * (cfgA.length * 0.5 + 1);
          const ay = vehA.y + (rope.isFrontA ? 1 : -1) * Math.sin(vehA.angle) * (cfgA.length * 0.5 + 1);
          tryAdd(
            {
              type: 'tow_rope_detach',
              actionTitle: 'Отцепить трос',
              x: ax,
              y: ay,
              outline: { kind: 'circle', cx: ax, cy: ay, radius: 7.5 },
              data: { rope, isEndA: true },
            },
            54,
            5,
            1
          );
        }
        if (vehB) {
          const cfgB = CAR_CONFIGS[vehB.type] || CAR_CONFIGS.sedan;
          const bx = vehB.x + (rope.isFrontB ? 1 : -1) * Math.cos(vehB.angle) * (cfgB.length * 0.5 + 1);
          const by = vehB.y + (rope.isFrontB ? 1 : -1) * Math.sin(vehB.angle) * (cfgB.length * 0.5 + 1);
          tryAdd(
            {
              type: 'tow_rope_detach',
              actionTitle: 'Отцепить трос',
              x: bx,
              y: by,
              outline: { kind: 'circle', cx: bx, cy: by, radius: 7.5 },
              data: { rope, isEndA: false },
            },
            54,
            5,
            1
          );
        }
      }
    }
    if (player.heldTowRope) {
      const veh = world.vehicles.find((v) => v.id === player.heldTowRope?.vehicleId);
      if (veh) {
        const cfg = CAR_CONFIGS[veh.type] || CAR_CONFIGS.sedan;
        const ax = veh.x + (player.heldTowRope.isFront ? 1 : -1) * Math.cos(veh.angle) * (cfg.length * 0.5 + 1);
        const ay = veh.y + (player.heldTowRope.isFront ? 1 : -1) * Math.sin(veh.angle) * (cfg.length * 0.5 + 1);
        tryAdd(
          {
            type: 'tow_rope_detach',
            actionTitle: 'Снять буксировочный трос',
            x: ax,
            y: ay,
            outline: { kind: 'circle', cx: ax, cy: ay, radius: 8 },
            data: { isDragging: true },
          },
          56,
          5,
          0
        );
      }
    }

    // 2c. Gas Station Pumps
    const nearPump = getNearbyGasPump(px, py, world);
    if (nearPump) {
      const pumpOutline: InteractionOutlineShape = {
        kind: 'rect',
        cx: nearPump.x,
        cy: nearPump.y,
        width: 22,
        height: 16,
        angle: 0,
        radius: 2,
      };
      if (player.heldFuelNozzle) {
        tryAdd(
          {
            type: 'pump_return_nozzle',
            actionTitle: 'Повесить пистолет',
            x: nearPump.x,
            y: nearPump.y,
            outline: pumpOutline,
            data: nearPump,
          },
          56,
          4,
          1
        );
      } else {
        tryAdd(
          {
            type: 'pump_take_nozzle',
            actionTitle: 'Взять пистолет',
            x: nearPump.x,
            y: nearPump.y,
            outline: pumpOutline,
            data: nearPump,
          },
          56,
          4,
          1
        );
      }
    }

    // 2d. Passenger Train Cars (Outside boarding doors)
    const passengerCars = (world.rollingStock || []).filter(
      (car) =>
        car.type.startsWith('passenger_') ||
        car.type.includes('coach') ||
        car.type.includes('platskart') ||
        car.type.includes('kupe') ||
        car.name?.includes('вагон') ||
        car.name?.includes('Рельсовый автобус')
    );
    for (const car of passengerCars) {
      const halfL = car.length * 0.5;
      const halfW = car.width * 0.5;
      if (Math.hypot(px - car.x, py - car.y) > halfL + 85) continue;
      const cos = Math.cos(car.angle);
      const sin = Math.sin(car.angle);
      const cScale = (car.width || 30) / 60;
      const doors = [
        { id: 'work_north', name: 'Рабочий тамбур', localX: halfL - 19 * cScale, localY: -halfW, vestibuleLocalX: halfL - 19 * cScale, vestibuleLocalY: -8 * cScale },
        { id: 'work_south', name: 'Рабочий тамбур', localX: halfL - 19 * cScale, localY: halfW, vestibuleLocalX: halfL - 19 * cScale, vestibuleLocalY: 8 * cScale },
        { id: 'nonwork_north', name: 'Нерабочий тамбур', localX: -halfL + 18 * cScale, localY: -halfW, vestibuleLocalX: -halfL + 18 * cScale, vestibuleLocalY: -8 * cScale },
        { id: 'nonwork_south', name: 'Нерабочий тамбур', localX: -halfL + 18 * cScale, localY: halfW, vestibuleLocalX: -halfL + 18 * cScale, vestibuleLocalY: 8 * cScale },
      ];
      for (const d of doors) {
        const dwx = car.x + d.localX * cos - d.localY * sin;
        const dwy = car.y + d.localX * sin + d.localY * cos;
        tryAdd(
          {
            type: 'enter_passenger_car',
            actionTitle: 'Подняться в вагон',
            x: dwx,
            y: dwy,
            outline: { kind: 'rect', cx: dwx, cy: dwy, width: 12, height: 7, angle: car.angle, radius: 1.5 },
            data: { car, door: d },
          },
          44,
          5,
          1
        );
      }
    }

    // 2e. Building Entrances (Outside)
    if (world.buildings) {
      const apartments = getCityApartments();
      for (const bld of world.buildings) {
        if (bld.type === 'park_monument') continue;
        // Fast bounding rejection
        if (
          px < bld.x - 90 ||
          px > bld.x + bld.width + 90 ||
          py < bld.y - 90 ||
          py > bld.y + bld.height + 90
        ) {
          continue;
        }
        const ents = getAllBuildingEntrances(bld);
        for (const ent of ents) {
          const hasNormal = typeof ent.nx === 'number' && typeof ent.ny === 'number';
          const isHorizontal = !hasNormal && (ent.side === 'north' || ent.side === 'south');
          const entOutline: InteractionOutlineShape = {
            kind: 'rect',
            cx: ent.x,
            cy: ent.y,
            width: hasNormal ? 22 : isHorizontal ? 22 : 12,
            height: hasNormal ? 12 : isHorizontal ? 12 : 22,
            angle: hasNormal ? Math.atan2(ent.ny!, ent.nx!) - Math.PI / 2 : 0,
            radius: 2,
          };

          if (bld.type === 'suburban') {
            const apt = apartments.find((a) => a.buildingId === bld.id) || getApartmentForPlot(bld.id);
            if (apt && apt.isLocked) {
              const hasKey = hasPlayerApartmentKey(player, apt);
              tryAdd(
                {
                  type: hasKey ? 'apartment_door_lock' : 'apartment_door_locked_nokey',
                  actionTitle: hasKey ? 'Отпереть дверь' : 'Дверь заперта',
                  x: ent.x,
                  y: ent.y,
                  outline: entOutline,
                  data: { apt, hasKey },
                },
                56,
                4,
                2
              );
              continue;
            }
          }

          tryAdd(
            {
              type: 'enter_building',
              actionTitle: bld.nameRu || 'Войти',
              x: ent.x,
              y: ent.y,
              outline: entOutline,
              data: { bld, ent },
            },
            56,
            4,
            2
          );
        }
      }
    }

    // 2f. World Props (Dumpsters, Trash Cans, Gates, Wickets, Security Barriers, Cemetery Fences)
    if (world.props) {
      const propsToCheck = propsGrid
        ? propsGrid.queryRadius(px, py, 140, _interactionPropsScratch)
        : world.props;
      for (let pi = 0; pi < propsToCheck.length; pi++) {
        const prop = propsToCheck[pi];
        if (!propsGrid && (Math.abs(prop.x - px) > 140 || Math.abs(prop.y - py) > 140)) continue;

        if (prop.type === 'dumpster') {
          tryAdd(
            {
              type: 'eco_recycle',
              actionTitle: 'Сдать тару',
              x: prop.x,
              y: prop.y,
              outline: { kind: 'rect', cx: prop.x, cy: prop.y, width: 20, height: 14, angle: prop.angle || 0, radius: 2 },
              data: prop,
            },
            56,
            4,
            2
          );
        } else if (prop.type === 'trash_can') {
          tryAdd(
            {
              type: 'trash_throw',
              actionTitle: 'Выбросить мусор',
              x: prop.x,
              y: prop.y,
              outline: { kind: 'circle', cx: prop.x, cy: prop.y, radius: 8 },
              data: prop,
            },
            52,
            4,
            2
          );
        } else if (prop.type === 'cottage_gate' || prop.type === 'wicket_gate' || prop.type === 'security_barrier') {
          const isGate = prop.type === 'cottage_gate';
          const isBarrier = prop.type === 'security_barrier';
          const gateOutline: InteractionOutlineShape = {
            kind: 'rect',
            cx: prop.x,
            cy: prop.y,
            width: isGate ? (prop.gateWidth ?? 34) : isBarrier ? 28 : 16,
            height: 10,
            angle: prop.angle || 0,
            radius: 2,
          };
          const apt = getApartmentForPlot(prop.plotId || prop.id);
          const hasKey = hasPlayerApartmentKey(player, apt);

          if (!prop.isOpen && prop.isLocked) {
            tryAdd(
              {
                type: hasKey ? 'gate_lock_unlock' : 'gate_locked_nokey',
                actionTitle: hasKey ? 'Отпереть ворота' : 'Заперто',
                x: prop.x,
                y: prop.y,
                outline: gateOutline,
                data: { prop, apt, hasKey },
              },
              isGate ? 72 : 56,
              4,
              2
            );
          } else {
            tryAdd(
              {
                type: 'gate_open_close',
                actionTitle: prop.isOpen ? 'Закрыть' : 'Открыть',
                x: prop.x,
                y: prop.y,
                outline: gateOutline,
                data: { prop, apt, hasKey },
              },
              isGate ? 72 : 56,
              4,
              2
            );
          }
        } else if (prop.type === 'grave_family_fence' && !prop.isBroken) {
          const pAngle = prop.angle || 0;
          const fw = prop.gateWidth ?? 56;
          const fh = prop.armLength ?? 46;
          const gateLocalY = fh * 0.5;
          const gx = prop.x - Math.sin(pAngle) * gateLocalY;
          const gy = prop.y + Math.cos(pAngle) * gateLocalY;
          tryAdd(
            {
              type: 'gate_open_close',
              actionTitle: prop.isOpen ? 'Закрыть калитку' : 'Открыть калитку',
              x: gx,
              y: gy,
              outline: {
                kind: 'rect',
                cx: gx,
                cy: gy,
                width: Math.max(12, getFenceGateSpan(fw) * 2 + 2),
                height: 11,
                angle: pAngle,
                radius: 1.5,
              },
              data: { prop },
            },
            56,
            6,
            2
          );
        } else if (prop.type === 'grave_block') {
          const bp = getGraveBlockBlueprint(prop);
          if (bp.gates.length > 0) {
            const pAngle = prop.angle || 0;
            const cosP = Math.cos(pAngle);
            const sinP = Math.sin(pAngle);
            const openMask = prop.openSubGates ?? 0;
            for (let gi = 0; gi < bp.gates.length; gi++) {
              const g = bp.gates[gi];
              const gx = prop.x + cosP * g.cx - sinP * g.cy;
              const gy = prop.y + sinP * g.cx + cosP * g.cy;
              const isOpen = Boolean(openMask & (1 << g.gateIndex));
              tryAdd(
                {
                  type: 'gate_open_close',
                  actionTitle: isOpen ? 'Закрыть калитку' : 'Открыть калитку',
                  x: gx,
                  y: gy,
                  outline: {
                    kind: 'rect',
                    cx: gx,
                    cy: gy,
                    width: Math.max(12, g.width + 2),
                    height: 11,
                    angle: pAngle + g.angle,
                    radius: 1.5,
                  },
                  data: { prop, subGateIndex: g.gateIndex },
                },
                56,
                6,
                2
              );
            }
          }
        }
      }
    }
  }

  // ==========================================
  // 3. GROUND ITEMS (Both inside buildings & outside)
  // ==========================================
  if (world.groundItems && world.groundItems.length > 0) {
    for (const gi of world.groundItems) {
      if (Math.abs(gi.x - px) > 70 || Math.abs(gi.y - py) > 70) continue;
      tryAdd(
        {
          type: 'pickup_item',
          actionTitle: gi.item.nameRu,
          x: gi.x,
          y: gi.y,
          outline: { kind: 'circle', cx: gi.x, cy: gi.y, radius: 8.5 },
          data: gi,
        },
        52,
        5,
        1
      );
    }
  }

  // ==========================================
  // 4. STREET LITTER (Outside)
  // ==========================================
  if (!player.isInsideBuilding && world.litter && world.litter.length > 0) {
    for (const lit of world.litter) {
      if (lit.isAirborne || (lit.altitude || 0) > 1.5 || lit.type === 'leaf') continue;
      if (Math.abs(lit.x - px) > 65 || Math.abs(lit.y - py) > 65) continue;
      tryAdd(
        {
          type: 'pickup_litter',
          actionTitle: 'Мусор',
          x: lit.x,
          y: lit.y,
          outline: { kind: 'circle', cx: lit.x, cy: lit.y, radius: 7 },
          data: lit,
        },
        48,
        5,
        2
      );
    }
  }

  return pickBest(hits);
}

function pickBest(hits: CandidateEntry[]): InteractionTarget | null {
  if (hits.length === 0) return null;
  hits.sort((a, b) => {
    if (a.inside !== b.inside) return a.inside ? -1 : 1;
    if (a.priority !== b.priority) return a.priority - b.priority;
    const da = Number.isFinite(a.pointerDist) ? a.pointerDist : Infinity;
    const db = Number.isFinite(b.pointerDist) ? b.pointerDist : Infinity;
    return da - db;
  });
  return hits[0].target;
}

/**
 * Legacy alias for callers expecting `findActiveInteraction`.
 */
export function findActiveInteraction(
  player: Player,
  world: GameWorld,
  mouseWorldPos?: { x: number; y: number } | null,
  _unusedFilter?: unknown,
  propsGrid?: any
): InteractionTarget | null {
  return findPointedInteraction(player, world, mouseWorldPos, false, propsGrid);
}
