/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { Vehicle } from './types';
import {
  renderMotoIzhJupiter,
  renderMotoUralSidecar,
  renderMotoJawa350,
  renderMotoSport,
  renderMotoChopper,
  renderMopedSoviet
} from './motorcycleVisuals';
import { resolveVehicleTruckFrameAndBody, isGazelleIntegralBody } from './truckChassisVariants';
import { getEngineBayLayout } from './engineBlueprint';
import {
  createArticulatedHoodDeform,
  DeformFn,
  drawDetachedHoodHingeStubs,
  drawNativeHoodOverEffects,
  drawNativeHoodUnderEffects,
  isVehicleHoodVisualOpenOrBuckled,
  renderMuscleBlowerScoop,
} from './engineBayVisuals';
import { isRedrawnPassengerCar, renderPassengerCarUpperLayer, renderPassengerCarHoodLayer } from './passengerCarModels';
import { isRedrawnVanBus, renderVanBusUpperLayer, renderVanBusHoodLayer } from './vanBusModels';
import { isRedrawnMotorcycle, renderMotorcycleUpperLayer } from './motorcycleModels';
import { isRedrawnHeavyEquipment, renderHeavyEquipmentUpperLayer, renderHeavyEquipmentHoodLayer } from './heavyEquipmentModels';
import { isRedrawnGazelle, renderGazelleUpperLayer, renderGazelleHoodLayer } from './gazelleModels';
import { buildNewPassengerBodyPolygon, getNewVehicleEntry, isNewFictionalVehicle, renderNewVehicleUpper, renderNewVehicleHood } from './newVehicles';
import { getBespokeModelPolygon } from './bespokeModels';

export interface VehicleRenderContext {
  ctx: CanvasRenderingContext2D;
  car: Vehicle;
  halfL: number;
  halfW: number;
  fc: number;
  rc: number;
  cabinX: number;
  cabinL: number;
  cabinW: number;
  deform: (x: number, y: number) => [number, number];
  drawDeformedRect: (x: number, y: number, w: number, h: number, fill: string | CanvasGradient) => void;
  drawDeformedLine: (x1: number, y1: number, x2: number, y2: number, stroke: string, width?: number, isDotted?: boolean) => void;
  drawDeformedCircle: (cx: number, cy: number, r: number, fill: string, stroke?: string, lineWidth?: number) => void;
  nightAlpha: number;
  renderLayer?: 'chassis' | 'upper' | 'both';
  cameraAngle?: number;
}

/**
 * Computes an authentic 16-point perimeter base polygon matching the true archetype
 * of each vehicle (Sedan with stepped trunk, Wagon with full estate rear, Pickup with cargo bed,
 * Supercar with wedge nose & wide hips, Muscle car with broad front & flared rear quarters,
 * Boxy 4x4, Van, Microcar, etc.)
 */
function getVehicleBasePolygonRaw(
  car: Vehicle,
  halfL: number,
  halfW: number,
  fc: number,
  rc: number,
  ld: number,
  rd: number,
  fld: number,
  frd: number,
  rld: number,
  rrd: number
): { x: number; y: number }[] {
  const type = car.type;

  const bespokePoly = getBespokeModelPolygon(car, halfL, halfW, fc, rc, ld, rd, fld, frd, rld, rrd);
  if (bespokePoly) {
    return bespokePoly;
  }

  // 0. NEW FICTIONAL PASSENGER CARS (63 bespoke silhouettes driven by exact Flatbody bodyClass proportions)
  const nvEntry = getNewVehicleEntry(type);
  if (nvEntry?.passenger) {
    return buildNewPassengerBodyPolygon(
      nvEntry.passenger,
      halfL,
      halfW,
      fc,
      rc,
      ld,
      rd,
      fld,
      frd,
      rld,
      rrd
    );
  }

  // 1. SEDANS (3-Box Notchback: Defined front hood/fenders, straight door flanks, distinct rectangular stepped trunk)
  const isSedan = type === 'sedan' || type === 'sedan_classic' || type === 'sedan_luxury' || 
                  type === 'sedan_compact' || type === 'classic_compact' ||
                  type === 'sedan_logan' || type === 'sedan_nexia' || 
                  type === 'sedan_accent' || type === 'sedan_polo' || type === 'sedan_samara';

  if (isSedan) {
    const sideW = halfW;
    return [
      { x: halfL - fc, y: 0 },
      { x: halfL - fc - 0.8, y: sideW * 0.78 },
      { x: halfL - frd - 2.0, y: sideW - frd * 0.35 },
      { x: halfL * 0.45, y: sideW - rd * 0.35 },
      { x: 0, y: sideW - rd * 0.35 },
      { x: -halfL * 0.45, y: sideW - rd * 0.35 },
      { x: -halfL + rrd + 1.2, y: sideW * 0.95 - rrd * 0.35 },
      { x: -halfL + rc + 0.4, y: sideW * 0.62 },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc + 0.4, y: -sideW * 0.62 },
      { x: -halfL + rld + 1.2, y: -sideW * 0.95 + rld * 0.35 },
      { x: -halfL * 0.45, y: -sideW + ld * 0.35 },
      { x: 0, y: -sideW + ld * 0.35 },
      { x: halfL * 0.45, y: -sideW + ld * 0.35 },
      { x: halfL - fld - 2.0, y: -sideW + fld * 0.35 },
      { x: halfL - fc - 0.8, y: -sideW * 0.78 }
    ];
  }

  // 2. STATION WAGONS / ESTATES (2-Box Full Estate: Parallel straight body flanks extending to square rear tailgate)
  const isWagon = type === 'wagon_classic' || type === 'wagon_modern' || type === 'wagon_allroad';
  if (isWagon) {
    const sideW = halfW;
    return [
      { x: halfL - fc, y: 0 },
      { x: halfL - fc - 0.8, y: sideW * 0.78 },
      { x: halfL - frd - 2.0, y: sideW - frd * 0.35 },
      { x: halfL * 0.45, y: sideW - rd * 0.35 },
      { x: 0, y: sideW - rd * 0.35 },
      { x: -halfL * 0.50, y: sideW - rd * 0.35 },
      { x: -halfL + rrd + 0.8, y: sideW * 0.98 - rrd * 0.35 },
      { x: -halfL + rc + 0.2, y: sideW * 0.68 },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc + 0.2, y: -sideW * 0.68 },
      { x: -halfL + rld + 0.8, y: -sideW * 0.98 + rld * 0.35 },
      { x: -halfL * 0.50, y: -sideW + ld * 0.35 },
      { x: 0, y: -sideW + ld * 0.35 },
      { x: halfL * 0.45, y: -sideW + ld * 0.35 },
      { x: halfL - fld - 2.0, y: -sideW + fld * 0.35 },
      { x: halfL - fc - 0.8, y: -sideW * 0.78 }
    ];
  }

  // 3. PICKUP TRUCKS (Hood + Cab + Rectangular Open Cargo Bed, Dually wide hips for Heavy)
  const isPickup = type === 'pickup' || type === 'pickup_heavy';
  if (isPickup) {
    const isHeavy = type === 'pickup_heavy';
    const bedFlareW = isHeavy ? (halfW + 2.0) : halfW;
    return [
      { x: halfL - fc, y: 0 },
      { x: halfL - fc - 0.5, y: halfW * 0.88 },
      { x: halfL - frd - 2.0, y: halfW - frd * 0.35 },
      { x: halfL * 0.35, y: halfW - rd * 0.35 },
      { x: 0, y: halfW - rd * 0.35 },
      { x: -halfL * 0.55, y: bedFlareW - rd * 0.35 },
      { x: -halfL + rrd + 0.6, y: bedFlareW * 0.96 - rrd * 0.35 },
      { x: -halfL + rc + 0.1, y: halfW * 0.70 },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc + 0.1, y: -halfW * 0.70 },
      { x: -halfL + rld + 0.6, y: -bedFlareW * 0.96 + rld * 0.35 },
      { x: -halfL * 0.55, y: -bedFlareW + ld * 0.35 },
      { x: 0, y: -halfW + ld * 0.35 },
      { x: halfL * 0.35, y: -halfW + ld * 0.35 },
      { x: halfL - fld - 2.0, y: -halfW + fld * 0.35 },
      { x: halfL - fc - 0.5, y: -halfW * 0.88 }
    ];
  }

  // 4. SUPERCAR (Low wedge nose, wide muscular rear hips)
  if (type === 'supercar') {
    return [
      { x: halfL - fc + 0.5, y: 0 },
      { x: halfL - fc - 1.8, y: halfW * 0.76 },
      { x: halfL - frd - 3.2, y: halfW * 0.94 - frd * 0.35 },
      { x: halfL * 0.30, y: halfW * 0.96 - rd * 0.35 },
      { x: 0, y: halfW * 0.96 - rd * 0.35 },
      { x: -halfL * 0.45, y: halfW * 1.04 - rd * 0.35 },
      { x: -halfL + rrd + 1.0, y: halfW * 0.98 - rrd * 0.35 },
      { x: -halfL + rc + 0.3, y: halfW * 0.60 },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc + 0.3, y: -halfW * 0.60 },
      { x: -halfL + rld + 1.0, y: -halfW * 0.98 + rld * 0.35 },
      { x: -halfL * 0.45, y: -halfW * 1.04 + ld * 0.35 },
      { x: 0, y: -halfW * 0.96 + ld * 0.35 },
      { x: halfL * 0.30, y: -halfW * 0.96 + ld * 0.35 },
      { x: halfL - fld - 3.2, y: -halfW * 0.94 + fld * 0.35 },
      { x: halfL - fc - 1.8, y: -halfW * 0.76 }
    ];
  }

  // 5. CLASSIC & MODERN MUSCLE (Broad rectangular front, long hood, muscular proportions)
  if (type === 'muscle_classic' || type === 'muscle') {
    return [
      { x: halfL - fc, y: 0 },
      { x: halfL - fc - 0.2, y: halfW * 0.90 },
      { x: halfL - frd - 2.0, y: halfW - frd * 0.35 },
      { x: halfL * 0.40, y: halfW - rd * 0.35 },
      { x: 0, y: halfW - rd * 0.35 },
      { x: -halfL * 0.45, y: halfW * 1.02 - rd * 0.35 },
      { x: -halfL + rrd + 0.8, y: halfW * 0.96 - rrd * 0.35 },
      { x: -halfL + rc + 0.2, y: halfW * 0.58 },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc + 0.2, y: -halfW * 0.58 },
      { x: -halfL + rld + 0.8, y: -halfW * 0.96 + rld * 0.35 },
      { x: -halfL * 0.45, y: -halfW * 1.02 + ld * 0.35 },
      { x: 0, y: -halfW + ld * 0.35 },
      { x: halfL * 0.40, y: -halfW + ld * 0.35 },
      { x: halfL - fld - 2.0, y: -halfW + fld * 0.35 },
      { x: halfL - fc - 0.2, y: -halfW * 0.90 }
    ];
  }

  // 5h. CONFIGURABLE TRUCKS (ГАЗ-53, ЗИЛ-130, ЗИЛ-4331, КАМАЗ with modular chassis frames & superstructures)
  const resolvedTruck = resolveVehicleTruckFrameAndBody(car);
  if (resolvedTruck) {
    const { platform, body } = resolvedTruck;
    const isBareRear = body.id === 'body_none' || body.id === 'body_fifth_wheel';
    const cabDims = getVehicleCabinDimensions(car, halfL, halfW, ld, rd);
    const cabRearX = cabDims.cabinX - cabDims.cabinL / 2 - 0.4;
    const rearX = -halfL + rc + 0.4;
    const frameW = halfW * 0.36; // Realistic narrow ladder frame rail width

    if (platform === 'gazelle_old' || platform === 'gazelle_business') {
      const cabFrontX = halfL - fc;
      const isNewBiz = platform === 'gazelle_business';
      const isIntegral = isGazelleIntegralBody(car);
      const noseW = isNewBiz ? halfW * 0.72 : halfW * 0.84;
      const cabW = halfW * 0.96;
      const rearW = isIntegral ? cabW : (isBareRear ? frameW : halfW * 1.02);
      const shoulderX = halfL - (isNewBiz ? 4.2 : 2.8);
      return [
        { x: cabFrontX, y: 0 },
        { x: cabFrontX - (isNewBiz ? 0.55 : 0.15), y: noseW },
        { x: shoulderX, y: cabW - frd * 0.35 },
        { x: cabRearX, y: cabW - rd * 0.35 },
        { x: cabRearX - 0.3, y: rearW },
        { x: 0, y: rearW - (isBareRear ? 0 : rd * 0.35) },
        { x: -halfL * 0.45, y: rearW - (isBareRear ? 0 : rd * 0.35) },
        { x: rearX, y: rearW - (isBareRear ? 0 : rrd * 0.35) },
        { x: rearX, y: 0 },
        { x: rearX, y: -rearW + (isBareRear ? 0 : rld * 0.35) },
        { x: -halfL * 0.45, y: -rearW + (isBareRear ? 0 : ld * 0.35) },
        { x: 0, y: -rearW + (isBareRear ? 0 : ld * 0.35) },
        { x: cabRearX - 0.3, y: -rearW },
        { x: cabRearX, y: -cabW + ld * 0.35 },
        { x: shoulderX, y: -cabW + fld * 0.35 },
        { x: cabFrontX - (isNewBiz ? 0.55 : 0.15), y: -noseW }
      ];
    } else if (platform === 'kamaz') {
      const cabFrontX = halfL - fc;
      const cabW = halfW * 0.94;
      const rearW = isBareRear ? frameW : halfW * 0.94;
      return [
        { x: cabFrontX, y: 0 },
        { x: cabFrontX - 0.1, y: cabW },
        { x: halfL - 5.0, y: cabW - frd * 0.35 },
        { x: cabRearX, y: cabW - rd * 0.35 },
        { x: cabRearX - 0.3, y: rearW },
        { x: 0, y: rearW - (isBareRear ? 0 : rd * 0.35) },
        { x: -halfL * 0.45, y: rearW - (isBareRear ? 0 : rd * 0.35) },
        { x: rearX, y: rearW - (isBareRear ? 0 : rrd * 0.35) },
        { x: rearX, y: 0 },
        { x: rearX, y: -rearW + (isBareRear ? 0 : rld * 0.35) },
        { x: -halfL * 0.45, y: -rearW + (isBareRear ? 0 : ld * 0.35) },
        { x: 0, y: -rearW + (isBareRear ? 0 : ld * 0.35) },
        { x: cabRearX - 0.3, y: -rearW },
        { x: cabRearX, y: -cabW + ld * 0.35 },
        { x: halfL - 5.0, y: -cabW + fld * 0.35 },
        { x: cabFrontX - 0.1, y: -cabW }
      ];
    } else {
      // Hooded Soviet/Russian Trucks: GAZ-53, ZIL-130, ZIL-4331
      const hoodFrontX = halfL - fc;
      const hoodW = platform === 'zil4331' ? halfW * 0.80 : halfW * 0.72;
      const fenderW = halfW * 0.92;
      const cabW = halfW * 0.88;
      const rearW = isBareRear ? frameW : halfW * 0.94;
      const fenderMidX = halfL - 6.8;

      return [
        { x: hoodFrontX, y: 0 },
        { x: hoodFrontX - 0.5, y: hoodW * 0.85 },
        { x: fenderMidX, y: fenderW - frd * 0.35 },
        { x: cabRearX, y: cabW - rd * 0.35 },
        { x: cabRearX - 0.3, y: rearW },
        { x: 0, y: rearW - (isBareRear ? 0 : rd * 0.35) },
        { x: -halfL * 0.45, y: rearW - (isBareRear ? 0 : rd * 0.35) },
        { x: rearX, y: rearW - (isBareRear ? 0 : rrd * 0.35) },
        { x: rearX, y: 0 },
        { x: rearX, y: -rearW + (isBareRear ? 0 : rld * 0.35) },
        { x: -halfL * 0.45, y: -rearW + (isBareRear ? 0 : ld * 0.35) },
        { x: 0, y: -rearW + (isBareRear ? 0 : ld * 0.35) },
        { x: cabRearX - 0.3, y: -rearW },
        { x: cabRearX, y: -cabW + ld * 0.35 },
        { x: fenderMidX, y: -fenderW + fld * 0.35 },
        { x: hoodFrontX - 0.5, y: -hoodW * 0.85 }
      ];
    }
  }

  // 6. BOXY 4X4 & HEAVY COMMERCIAL RIGS (Strictly sharp rectangular perimeter, flat square front & flat square rear)
  const isBoxyRig = type === 'suv_classic_box' || type === 'offroad_hardcore' || 
                    type === 'truck_water';
  if (isBoxyRig) {
    return [
      { x: halfL - fc, y: 0 },
      { x: halfL - fc - 0.1, y: halfW * 0.95 },
      { x: halfL - frd - 1.5, y: halfW - frd * 0.35 },
      { x: halfL * 0.50, y: halfW - rd * 0.35 },
      { x: 0, y: halfW - rd },
      { x: -halfL * 0.50, y: halfW - rd * 0.35 },
      { x: -halfL + rrd + 0.4, y: halfW * 0.98 - rrd * 0.35 },
      { x: -halfL + rc + 0.1, y: halfW * 0.55 },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc + 0.1, y: -halfW * 0.55 },
      { x: -halfL + rld + 0.4, y: -halfW * 0.98 + rld * 0.35 },
      { x: -halfL * 0.50, y: -halfW + ld * 0.35 },
      { x: 0, y: -halfW + ld },
      { x: halfL * 0.50, y: -halfW + ld * 0.35 },
      { x: halfL - fld - 1.5, y: -halfW + fld * 0.35 },
      { x: halfL - fc - 0.1, y: -halfW * 0.95 }
    ];
  }

  // CAMPERVAN / MOTORHOME (RV) (Aerodynamic front cab, wide residential living box body, flat insulated rear)
  if (type === 'van_camper') {
    const cabW = halfW * 0.88;
    const bodyW = halfW * 1.03;
    return [
      { x: halfL - fc, y: 0 },
      { x: halfL - fc - 0.6, y: cabW * 0.88 },
      { x: halfL - frd - 2.2, y: cabW - frd * 0.35 },
      { x: halfL * 0.33, y: cabW - rd * 0.35 },
      { x: halfL * 0.25, y: bodyW - rd * 0.35 },
      { x: 0, y: bodyW - rd },
      { x: -halfL * 0.64, y: bodyW - rd * 0.35 },
      { x: -halfL + rrd + 1.1, y: bodyW * 0.96 - rrd * 0.35 },
      { x: -halfL + rc + 0.2, y: bodyW * 0.82 },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc + 0.2, y: -bodyW * 0.82 },
      { x: -halfL + rld + 1.1, y: -bodyW * 0.96 + rld * 0.35 },
      { x: -halfL * 0.64, y: -bodyW + ld * 0.35 },
      { x: 0, y: -bodyW + ld },
      { x: halfL * 0.25, y: -bodyW + ld * 0.35 },
      { x: halfL * 0.33, y: -cabW + ld * 0.35 },
      { x: halfL - fld - 2.2, y: -cabW + fld * 0.35 },
      { x: halfL - fc - 0.6, y: -cabW * 0.88 }
    ];
  }

  // 6b. PAZ-4234 City Bus (strict 90° overhead rounded box hull)
  if (type === 'bus') {
    const sideW = halfW;
    return [
      { x: halfL - fc, y: 0 },
      { x: halfL - fc - 0.6, y: sideW * 0.80 },
      { x: halfL - frd - 2.2, y: sideW - frd * 0.35 },
      { x: halfL * 0.50, y: sideW - rd * 0.35 },
      { x: 0, y: sideW - rd * 0.35 },
      { x: -halfL * 0.60, y: sideW - rd * 0.35 },
      { x: -halfL + rrd + 2.0, y: sideW * 0.96 - rrd * 0.35 },
      { x: -halfL + rc + 0.5, y: sideW * 0.80 },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc + 0.5, y: -sideW * 0.80 },
      { x: -halfL + rld + 2.0, y: -sideW * 0.96 + rld * 0.35 },
      { x: -halfL * 0.60, y: -sideW + ld * 0.35 },
      { x: 0, y: -sideW + ld * 0.35 },
      { x: halfL * 0.50, y: -sideW + ld * 0.35 },
      { x: halfL - fld - 2.2, y: -sideW + fld * 0.35 },
      { x: halfL - fc - 0.6, y: -sideW * 0.80 },
    ];
  }

  // 7. VANS, MINIBUSES & DELIVERY
  const isVan = type === 'van' || type === 'bus_minibus' ||
                type === 'van_cargo_old' ||
                type === 'delivery_truck';
  if (isVan) {
    const sideW = halfW;
    const frontNoseW = type === 'delivery_truck' ? halfW * 0.88 : (type === 'van_cargo_old' ? halfW * 0.82 : halfW * 0.90);
    return [
      { x: halfL - fc, y: 0 },
      { x: halfL - fc - 0.5, y: frontNoseW },
      { x: halfL - frd - 2.0, y: sideW - frd * 0.35 },
      { x: halfL * 0.50, y: sideW - rd * 0.35 },
      { x: 0, y: sideW - rd * 0.35 },
      { x: -halfL * 0.60, y: sideW - rd * 0.35 },
      { x: -halfL + rrd + 1.0, y: sideW * 0.98 - rrd * 0.35 },
      { x: -halfL + rc + 0.2, y: sideW * 0.82 },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc + 0.2, y: -sideW * 0.82 },
      { x: -halfL + rld + 1.0, y: -sideW * 0.98 + rld * 0.35 },
      { x: -halfL * 0.60, y: -sideW + ld * 0.35 },
      { x: 0, y: -sideW + ld * 0.35 },
      { x: halfL * 0.50, y: -sideW + ld * 0.35 },
      { x: halfL - fld - 2.0, y: -sideW + fld * 0.35 },
      { x: halfL - fc - 0.5, y: -frontNoseW }
    ];
  }

  // 8. HATCHBACKS & HOT HATCHES (Compact 2-box, short hood, straight clean flanks, tapered rear hatch)
  const isHatch = type === 'hatchback' || type === 'hatch_hot' || type === 'micro_car' || 
                  type === 'retro_bubble' || type === 'compact_matiz' || type === 'liftback_tavria' || 
                  type === 'hatch_samara';
  if (isHatch) {
    const sideW = halfW;
    return [
      { x: halfL - fc, y: 0 },
      { x: halfL - fc - 0.8, y: sideW * 0.76 },
      { x: halfL - frd - 2.0, y: sideW - frd * 0.35 },
      { x: halfL * 0.45, y: sideW - rd * 0.35 },
      { x: 0, y: sideW - rd * 0.35 },
      { x: -halfL * 0.45, y: sideW - rd * 0.35 },
      { x: -halfL + rrd + 1.2, y: sideW * 0.92 - rrd * 0.35 },
      { x: -halfL + rc + 0.4, y: sideW * 0.58 },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc + 0.4, y: -sideW * 0.58 },
      { x: -halfL + rld + 1.2, y: -sideW * 0.92 + rld * 0.35 },
      { x: -halfL * 0.45, y: -sideW + ld * 0.35 },
      { x: 0, y: -sideW + ld * 0.35 },
      { x: halfL * 0.45, y: -sideW + ld * 0.35 },
      { x: halfL - fld - 2.0, y: -sideW + fld * 0.35 },
      { x: halfL - fc - 0.8, y: -sideW * 0.76 }
    ];
  }

  // 9. TRACTORS (Slim Belarus hood, front ballast/yoke, wide UK / compact MK cab, 15.5R38 rear fenders & 3-point hitch)
  const isTractor = type === 'tractor_mtz82' || type === 'tractor_mtz80' || type === 'tractor_mtz80_old';
  if (isTractor) {
    const isOld = type === 'tractor_mtz80_old';
    const hoodW = isOld ? halfW * 0.31 : halfW * 0.34;
    const cabShoulderW = isOld ? halfW * 0.58 : halfW * 0.74;
    const hitchRearX = -halfL + rc + 0.4;
    return [
      { x: halfL - fc, y: 0 },
      { x: halfL - fc - 0.5, y: hoodW * 1.15 },
      { x: halfL * 0.74, y: hoodW - frd * 0.25 },
      { x: halfL * 0.08, y: hoodW - rd * 0.25 },
      { x: -halfL * 0.02, y: cabShoulderW - rd * 0.3 },
      { x: -halfL * 0.18, y: halfW * 0.97 - rd * 0.3 },
      { x: -halfL * 0.78, y: halfW * 0.97 - rrd * 0.3 },
      { x: -halfL * 0.84, y: halfW * 0.42 },
      { x: hitchRearX, y: halfW * 0.32 },
      { x: hitchRearX, y: 0 },
      { x: hitchRearX, y: -halfW * 0.32 },
      { x: -halfL * 0.84, y: -halfW * 0.42 },
      { x: -halfL * 0.78, y: -halfW * 0.97 + rld * 0.3 },
      { x: -halfL * 0.18, y: -halfW * 0.97 + ld * 0.3 },
      { x: -halfL * 0.02, y: -cabShoulderW + ld * 0.3 },
      { x: halfL * 0.08, y: -hoodW + ld * 0.25 },
      { x: halfL * 0.74, y: -hoodW + fld * 0.25 },
      { x: halfL - fc - 0.5, y: -hoodW * 1.15 }
    ];
  }

  // 9b. TRACTOR BARREL & VACUUM TRAILERS (A-frame drawbar + cylindrical tank on single axle)
  if (type === 'trailer_barrel' || type === 'trailer_vacuum') {
    const tankFront = halfL * 0.54;
    const tankRear = -halfL + rc;
    const bodyW = halfW * 0.92;
    return [
      { x: halfL - fc, y: 0 },
      { x: halfL * 0.74, y: halfW * 0.32 },
      { x: tankFront, y: bodyW * 0.84 },
      { x: halfL * 0.16, y: bodyW - rd * 0.25 },
      { x: -halfL * 0.28, y: bodyW - rd * 0.25 },
      { x: tankRear + 1.2, y: bodyW * 0.88 - rrd * 0.25 },
      { x: tankRear, y: bodyW * 0.72 },
      { x: tankRear, y: 0 },
      { x: tankRear, y: -bodyW * 0.72 },
      { x: tankRear + 1.2, y: -bodyW * 0.88 + rld * 0.25 },
      { x: -halfL * 0.28, y: -bodyW + ld * 0.25 },
      { x: halfL * 0.16, y: -bodyW + ld * 0.25 },
      { x: tankFront, y: -bodyW * 0.84 },
      { x: halfL * 0.74, y: -halfW * 0.32 }
    ];
  }

  // 9c. 2-AXLE FLATBED FARM TRAILER 2-PTS-4 & HEAVY SEMI-TRAILERS
  if (type === 'trailer_flatbed_2axle' || type.startsWith('trailer_semi')) {
    const isSemi = type.startsWith('trailer_semi');
    const boxFront = isSemi ? halfL * 0.96 : halfL * 0.68;
    const boxRear = -halfL + rc;
    const sideW = halfW * 0.96;
    if (!isSemi) {
      // 2-PTS-4 has front drawbar tongue + rectangular dump box
      return [
        { x: halfL - fc, y: 0 },
        { x: halfL * 0.82, y: sideW * 0.36 },
        { x: boxFront, y: sideW },
        { x: halfL * 0.20, y: sideW - rd * 0.3 },
        { x: -halfL * 0.35, y: sideW - rd * 0.3 },
        { x: boxRear + 1.0, y: sideW - rrd * 0.3 },
        { x: boxRear, y: sideW * 0.86 },
        { x: boxRear, y: 0 },
        { x: boxRear, y: -sideW * 0.86 },
        { x: boxRear + 1.0, y: -sideW + rld * 0.3 },
        { x: -halfL * 0.35, y: -sideW + ld * 0.3 },
        { x: halfL * 0.20, y: -sideW + ld * 0.3 },
        { x: boxFront, y: -sideW },
        { x: halfL * 0.82, y: -sideW * 0.36 }
      ];
    }
    // Semi-trailers: full-width rectangular bulkhead & tri-axle rear
    return [
      { x: boxFront - fc, y: 0 },
      { x: boxFront - fc, y: sideW * 0.94 },
      { x: boxFront - frd - 1.2, y: sideW - frd * 0.3 },
      { x: halfL * 0.24, y: sideW - rd * 0.3 },
      { x: 0, y: sideW - rd * 0.3 },
      { x: -halfL * 0.42, y: sideW - rd * 0.3 },
      { x: boxRear + rrd + 0.8, y: sideW - rrd * 0.3 },
      { x: boxRear, y: sideW * 0.92 },
      { x: boxRear, y: 0 },
      { x: boxRear, y: -sideW * 0.92 },
      { x: boxRear + rld + 0.8, y: -sideW + rld * 0.3 },
      { x: -halfL * 0.42, y: -sideW + ld * 0.3 },
      { x: 0, y: -sideW + ld * 0.3 },
      { x: halfL * 0.24, y: -sideW + ld * 0.3 },
      { x: boxFront - fld - 1.2, y: -sideW + fld * 0.3 },
      { x: boxFront - fc, y: -sideW * 0.94 }
    ];
  }

  // 9d. ROAD MACHINERY (ASPHALT PAVER, PNEUMATIC ROLLER, ARTICULATED TANDEM ROLLERS)
  if (type === 'paver_asphalt_wheeled') {
    const screedW = halfW * 1.06;
    return [
      { x: halfL - fc, y: 0 },
      { x: halfL - fc, y: halfW * 0.48 },
      { x: halfL * 0.90, y: halfW * 0.96 },
      { x: halfL * 0.12, y: halfW * 0.96 },
      { x: 0, y: halfW * 0.82 },
      { x: -halfL * 0.60, y: halfW * 0.94 },
      { x: -halfL * 0.72, y: halfW * 0.88 },
      { x: -halfL * 0.76, y: screedW },
      { x: -halfL + rc, y: screedW },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc, y: -screedW },
      { x: -halfL * 0.76, y: -screedW },
      { x: -halfL * 0.72, y: -halfW * 0.88 },
      { x: -halfL * 0.60, y: -halfW * 0.94 },
      { x: 0, y: -halfW * 0.82 },
      { x: halfL * 0.12, y: -halfW * 0.96 },
      { x: halfL * 0.90, y: -halfW * 0.96 },
      { x: halfL - fc, y: -halfW * 0.48 },
    ];
  }

  // Pneumatic tire roller has a full-width rectangular ballast steel hull (NOT hourglass waist!)
  if (type === 'roller_pneumatic') {
    const hullW = halfW * 0.95;
    return [
      { x: halfL - fc, y: 0 },
      { x: halfL - fc, y: hullW * 0.82 },
      { x: halfL - fc - 1.2, y: hullW },
      { x: halfL * 0.45, y: hullW },
      { x: 0, y: hullW },
      { x: -halfL * 0.45, y: hullW },
      { x: -halfL + rc + 1.2, y: hullW },
      { x: -halfL + rc, y: hullW * 0.82 },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc, y: -hullW * 0.82 },
      { x: -halfL + rc + 1.2, y: -hullW },
      { x: -halfL * 0.45, y: -hullW },
      { x: 0, y: -hullW },
      { x: halfL * 0.45, y: -hullW },
      { x: halfL - fc - 1.2, y: -hullW },
      { x: halfL - fc, y: -hullW * 0.82 },
    ];
  }

  const isArticulatedRoller = type === 'roller_heavy_tandem' || type === 'roller_compact_sidewalk';
  if (isArticulatedRoller) {
    const gamma = car.steerAngle || 0;
    const cosF = Math.cos(gamma);
    const sinF = Math.sin(gamma);

    const drumW = type === 'roller_compact_sidewalk' ? halfW * 0.95 : halfW * 0.98;
    const waistW = halfW * 0.44;

    const rawFront = [
      { x: halfL - fc, y: 0 },
      { x: halfL - fc, y: drumW },
      { x: halfL * 0.34, y: drumW },
      { x: halfL * 0.12, y: waistW * 1.25 },
      { x: 0, y: waistW }
    ];

    const rawRear = [
      { x: -halfL * 0.12, y: waistW * 1.25 },
      { x: -halfL * 0.34, y: drumW },
      { x: -halfL + rc, y: drumW },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc, y: -drumW },
      { x: -halfL * 0.34, y: -drumW },
      { x: -halfL * 0.12, y: -waistW * 1.25 },
      { x: 0, y: -waistW }
    ];

    const rawFrontLeft = [
      { x: halfL * 0.12, y: -waistW * 1.25 },
      { x: halfL * 0.34, y: -drumW },
      { x: halfL - fc, y: -drumW }
    ];

    const rotatedFront = rawFront.map(p => ({
      x: p.x * cosF - p.y * sinF,
      y: p.x * sinF + p.y * cosF
    }));

    const rotatedFrontLeft = rawFrontLeft.map(p => ({
      x: p.x * cosF - p.y * sinF,
      y: p.x * sinF + p.y * cosF
    }));

    return [...rotatedFront, ...rawRear, ...rotatedFrontLeft];
  }

  // 9b. WHEELED EXCAVATOR (ТВЭКС ЕК-12-20)
  if (type === 'excavator_ek12') {
    const uL = halfL * 0.88;
    const uW = halfW * 0.96;
    return [
      { x: uL, y: -uW * 0.72 },
      { x: uL * 0.75, y: -uW },
      { x: -uL * 0.78, y: -uW },
      { x: -uL, y: -uW * 0.82 },
      { x: -uL, y: uW * 0.82 },
      { x: -uL * 0.78, y: uW },
      { x: uL * 0.75, y: uW },
      { x: uL, y: uW * 0.72 },
    ];
  }

  // 10. MOTORCYCLE WITH SIDECAR (Ural M-67 — Clean Clockwise Non-Self-Intersecting Outline)
  if (type === 'moto_ural_sidecar') {
    return [
      { x: halfL - fc, y: -halfW * 0.44 },
      { x: halfL * 0.70, y: -halfW * 0.20 },
      { x: halfL * 0.56, y: halfW * 0.32 },
      { x: halfL * 0.48, y: halfW * 0.72 },
      { x: halfL * 0.08, y: halfW * 0.96 },
      { x: -halfL * 0.44, y: halfW * 0.96 },
      { x: -halfL * 0.72, y: halfW * 0.76 },
      { x: -halfL * 0.76, y: halfW * 0.24 },
      { x: -halfL + rc + 0.2, y: -halfW * 0.24 },
      { x: -halfL + rc, y: -halfW * 0.44 },
      { x: -halfL + rc + 0.2, y: -halfW * 0.64 },
      { x: -halfL * 0.44, y: -halfW * 0.68 },
      { x: -halfL * 0.04, y: -halfW * 0.76 },
      { x: halfL * 0.36, y: -halfW * 0.92 },
      { x: halfL * 0.60, y: -halfW * 0.72 },
      { x: halfL * 0.84, y: -halfW * 0.60 }
    ];
  }

  // 11. MOTORCYCLES & MOPEDS (Slender single-track chassis, handlebars, teardrop fuel tank, saddle)
  const isSoloMoto = type === 'moto_izh_jupiter' || type === 'moto_jawa350' || type === 'moto_sport' || type === 'moto_chopper' || type === 'moped_soviet';
  if (isSoloMoto) {
    return [
      { x: halfL - fc, y: 0 },
      { x: halfL * 0.76, y: halfW * 0.28 },
      { x: halfL * 0.44, y: halfW * 0.96 },
      { x: halfL * 0.20, y: halfW * 0.56 },
      { x: 0, y: halfW * 0.44 },
      { x: -halfL * 0.28, y: halfW * 0.40 },
      { x: -halfL * 0.64, y: halfW * 0.36 },
      { x: -halfL + rc + 0.5, y: halfW * 0.24 },
      { x: -halfL + rc, y: 0 },
      { x: -halfL + rc + 0.5, y: -halfW * 0.24 },
      { x: -halfL * 0.64, y: -halfW * 0.36 },
      { x: -halfL * 0.28, y: -halfW * 0.40 },
      { x: 0, y: -halfW * 0.44 },
      { x: halfL * 0.20, y: -halfW * 0.56 },
      { x: halfL * 0.44, y: -halfW * 0.96 },
      { x: halfL * 0.76, y: -halfW * 0.28 }
    ];
  }

  // Default / Modern SUV / Crossover / Sports Coupe (Clean modern profile)
  const sideW = halfW;
  return [
    { x: halfL - fc, y: 0 },
    { x: halfL - fc - 0.6, y: sideW * 0.78 },
    { x: halfL - frd - 2.0, y: sideW - frd * 0.35 },
    { x: halfL * 0.45, y: sideW - rd * 0.35 },
    { x: 0, y: sideW - rd * 0.35 },
    { x: -halfL * 0.45, y: sideW - rd * 0.35 },
    { x: -halfL + rrd + 1.2, y: sideW * 0.95 - rrd * 0.35 },
    { x: -halfL + rc + 0.3, y: sideW * 0.62 },
    { x: -halfL + rc, y: 0 },
    { x: -halfL + rc + 0.3, y: -sideW * 0.62 },
    { x: -halfL + rld + 1.2, y: -sideW * 0.95 + rld * 0.35 },
    { x: -halfL * 0.45, y: -sideW + ld * 0.35 },
    { x: 0, y: -sideW + ld * 0.35 },
    { x: halfL * 0.45, y: -sideW + ld * 0.35 },
    { x: halfL - fld - 2.0, y: -sideW + fld * 0.35 },
    { x: halfL - fc - 0.6, y: -sideW * 0.78 }
  ];
}

/**
 * Computes exact authentic cabin dimensions (position, length, width) for every vehicle archetype
 */
export function getVehicleCabinDimensions(
  car: Vehicle,
  halfL: number,
  halfW: number,
  ld: number,
  rd: number
): { cabinL: number; cabinW: number; cabinX: number } {
  const type = car.type;
  const nvEntry = getNewVehicleEntry(type);
  if (nvEntry?.passenger) {
    const p = nvEntry.passenger;
    const wsFrontX = halfL * p.wsFrontFrac;
    const rearGlassX = halfL * p.rearGlassFrac;
    return {
      cabinL: Math.max(4, wsFrontX - rearGlassX),
      cabinW: Math.max(8, car.width * p.cabinWFrac - (ld + rd) * 0.3),
      cabinX: (wsFrontX + rearGlassX) * 0.5,
    };
  }

  let cabinL = car.length * 0.52;
  let cabinW = Math.max(8, car.width * 0.80 - (ld + rd) * 0.3);
  let cabinX = -car.length * 0.05;

  const resolvedTruck = resolveVehicleTruckFrameAndBody(car);
  if (resolvedTruck) {
    const { platform, frame, body } = resolvedTruck;
    if (platform === 'gazelle_old' || platform === 'gazelle_business') {
      const isFermer = frame.id.includes('fermer');
      cabinL = isFermer ? 21.8 : 13.8;
      cabinW = car.width * 0.86;
      cabinX = halfL - (isFermer ? 19.2 : 15.2);
    } else if (platform === 'kamaz') {
      const hasSleeper = frame.id === 'frm_kamaz_5410_semi' || body.id === 'body_fifth_wheel';
      cabinL = hasSleeper ? 15.2 : 12.6;
      cabinW = car.width * 0.90;
      cabinX = halfL - cabinL / 2 - 2.0;
    } else if (platform === 'gaz53') {
      cabinL = 12.8;
      cabinW = car.width * 0.86;
      cabinX = halfL - cabinL * 1.35;
    } else if (platform === 'zil130') {
      cabinL = 13.0;
      cabinW = car.width * 0.86;
      cabinX = halfL - cabinL * 1.35;
    } else {
      // zil4331
      cabinL = 13.4;
      cabinW = car.width * 0.86;
      cabinX = halfL - cabinL * 1.35;
    }
    return { cabinL, cabinW, cabinX };
  }

  if (type === 'truck_semi') {
    // Sleeper cab with rear bunk compartment
    cabinL = car.length * 0.28;
    cabinW = car.width * 0.92;
    cabinX = halfL - cabinL / 2 - 2;
  } else if (type === 'truck_flatbed' || type === 'truck_water' || type === 'truck_zil_dump') {
    cabinL = car.length * (type === 'truck_zil_dump' ? 0.22 : 0.20);
    cabinW = car.width * 0.86;
    cabinX = halfL - cabinL * 1.35;
  } else if (type === 'bus') {
    cabinL = car.length * 0.88;
    cabinW = car.width * 0.90;
    cabinX = -car.length * 0.02;
  } else if (type === 'van' || type === 'bus_minibus') {
    cabinL = car.length * 0.82;
    cabinW = car.width * 0.86;
    cabinX = -car.length * 0.04;
  } else if (type === 'muscle') {
    cabinL = car.length * 0.46;
    cabinW = car.width * 0.78;
    cabinX = -car.length * 0.04;
  } else if (type === 'sports') {
    cabinL = car.length * 0.44;
    cabinW = car.width * 0.74;
    cabinX = -car.length * 0.08;
  } else if (type === 'hatchback') {
    cabinL = car.length * 0.54;
    cabinW = car.width * 0.78;
    cabinX = -car.length * 0.10;
  } else if (type === 'suv') {
    cabinL = car.length * 0.58;
    cabinW = car.width * 0.82;
    cabinX = -car.length * 0.04;
  } else if (type === 'pickup') {
    cabinL = car.length * 0.36;
    cabinW = car.width * 0.82;
    cabinX = car.length * 0.10;
  } else if (type === 'pickup_heavy') {
    cabinL = car.length * 0.35;
    cabinW = car.width * 0.82;
    cabinX = car.length * 0.12;
  } else if (type === 'wagon_classic' || type === 'wagon_modern' || type === 'wagon_allroad') {
    cabinL = car.length * 0.66;
    cabinW = car.width * 0.80;
    cabinX = -car.length * 0.08;
  } else if (type === 'sedan_classic' || type === 'classic_compact' || type === 'sedan_nexia') {
    cabinL = car.length * 0.48;
    cabinW = car.width * 0.78;
    cabinX = -car.length * 0.04;
  } else if (type === 'sedan_luxury') {
    cabinL = car.length * 0.52;
    cabinW = car.width * 0.82;
    cabinX = -car.length * 0.06;
  } else if (type === 'sedan_logan') {
    cabinL = car.length * 0.53;
    cabinW = car.width * 0.82;
    cabinX = -car.length * 0.03;
  } else if (type === 'sedan_polo' || type === 'sedan_accent') {
    cabinL = car.length * 0.51;
    cabinW = car.width * 0.80;
    cabinX = -car.length * 0.05;
  } else if (type === 'sedan_samara') {
    cabinL = car.length * 0.49;
    cabinW = car.width * 0.78;
    cabinX = -car.length * 0.04;
  } else if (type === 'compact_matiz') {
    cabinL = car.length * 0.62;
    cabinW = car.width * 0.84;
    cabinX = -car.length * 0.02;
  } else if (type === 'liftback_tavria') {
    cabinL = car.length * 0.55;
    cabinW = car.width * 0.80;
    cabinX = -car.length * 0.06;
  } else if (type === 'hatch_samara') {
    cabinL = car.length * 0.53;
    cabinW = car.width * 0.80;
    cabinX = -car.length * 0.08;
  } else if (type === 'sedan_compact' || type === 'sedan') {
    cabinL = car.length * 0.50;
    cabinW = car.width * 0.78;
    cabinX = -car.length * 0.05;
  } else if (type === 'hatch_hot') {
    cabinL = car.length * 0.52;
    cabinW = car.width * 0.80;
    cabinX = -car.length * 0.10;
  } else if (type === 'micro_car') {
    cabinL = car.length * 0.56;
    cabinW = car.width * 0.86;
    cabinX = -car.length * 0.02;
  } else if (type === 'retro_bubble') {
    cabinL = car.length * 0.48;
    cabinW = car.width * 0.78;
    cabinX = car.length * 0.02;
  } else if (type === 'suv_luxury') {
    cabinL = car.length * 0.60;
    cabinW = car.width * 0.84;
    cabinX = -car.length * 0.04;
  } else if (type === 'offroad_hardcore' || type === 'suv_classic_box') {
    cabinL = car.length * 0.58;
    cabinW = car.width * 0.82;
    cabinX = -car.length * 0.04;
  } else if (type === 'crossover_compact') {
    cabinL = car.length * 0.54;
    cabinW = car.width * 0.80;
    cabinX = -car.length * 0.06;
  } else if (type === 'supercar') {
    cabinL = car.length * 0.42;
    cabinW = car.width * 0.74;
    cabinX = car.length * 0.06;
  } else if (type === 'muscle_classic') {
    cabinL = car.length * 0.45;
    cabinW = car.width * 0.78;
    cabinX = -car.length * 0.05;
  } else if (type === 'coupe_gt') {
    cabinL = car.length * 0.46;
    cabinW = car.width * 0.76;
    cabinX = -car.length * 0.06;
  } else if (type === 'van_camper') {
    cabinL = car.length * 0.84;
    cabinW = car.width * 0.90;
    cabinX = -car.length * 0.03;
  } else if (type === 'van_cargo_old') {
    cabinL = car.length * 0.74;
    cabinW = car.width * 0.84;
    cabinX = 0;
  } else if (type === 'delivery_truck') {
    cabinL = car.length * 0.28;
    cabinW = car.width * 0.86;
    cabinX = car.length * 0.18;
  } else if (type === 'tractor_mtz80_old') {
    cabinL = car.length * 0.29;
    cabinW = car.width * 0.58;
    cabinX = -car.length * 0.125;
  } else if (type === 'tractor_mtz82' || type === 'tractor_mtz80') {
    cabinL = car.length * 0.31;
    cabinW = car.width * 0.74;
    cabinX = -car.length * 0.125;
  } else if (type === 'roller_heavy_tandem' || type === 'roller_pneumatic') {
    cabinL = car.length * 0.38;
    cabinW = car.width * 0.85;
    cabinX = 0;
  } else if (type === 'roller_compact_sidewalk') {
    cabinL = car.length * 0.35;
    cabinW = car.width * 0.80;
    cabinX = -car.length * 0.12;
  } else if (type === 'paver_asphalt_wheeled') {
    cabinL = car.length * 0.32;
    cabinW = car.width * 0.92;
    cabinX = -car.length * 0.18;
  } else if (type === 'excavator_ek12') {
    cabinL = 13.5;
    cabinW = 9.4;
    cabinX = -1.8;
  } else if (type === 'moto_ural_sidecar') {
    cabinL = car.length * 0.48;
    cabinW = car.width * 0.75;
    cabinX = -car.length * 0.05;
  } else if (type === 'moto_izh_jupiter' || type === 'moto_jawa350' || type === 'moto_sport' || type === 'moto_chopper' || type === 'moped_soviet') {
    cabinL = car.length * 0.45;
    cabinW = car.width * 0.40;
    cabinX = 0;
  }

  return { cabinL, cabinW, cabinX };
}

export interface RoadTrainLightAnchors {
  x: number;
  offsetsY: [number, number, number];
}

/**
 * Single source of truth for the 3 orange "road train" roof marker lights (огни автопоезда).
 * Shared between vehicle cab rendering and lightmap/additive glow emitters.
 */
export function getRoadTrainLightAnchors(
  car: Vehicle,
  cabinX: number,
  cabinL: number
): RoadTrainLightAnchors | null {
  const type = car.type || '';
  if (type.startsWith('trailer_') || car.isTrailer) return null;

  const resolvedTruck = resolveVehicleTruckFrameAndBody(car);

  const isZil4331 = resolvedTruck ? resolvedTruck.platform === 'zil4331' : type === 'truck_water';
  if (isZil4331) {
    const roofL = cabinL * 0.66;
    const roofX = cabinX + cabinL * 0.03;
    return { x: roofX + roofL / 2 - 1.1, offsetsY: [-2.8, 0, 2.8] };
  }

  const isZil130 = resolvedTruck ? resolvedTruck.platform === 'zil130' : type === 'truck_zil_dump';
  if (isZil130) {
    const roofL = cabinL * 0.66;
    const roofX = cabinX + cabinL * 0.03;
    return { x: roofX + roofL / 2 - 1.0, offsetsY: [-2.6, 0, 2.6] };
  }

  const isKamaz = resolvedTruck ? resolvedTruck.platform === 'kamaz' : type === 'truck_semi';
  if (isKamaz) {
    const hasSleeper = resolvedTruck
      ? (resolvedTruck.frame.id === 'frm_kamaz_5410_semi' || resolvedTruck.body.id === 'body_fifth_wheel')
      : type === 'truck_semi';
    const roofL = cabinL * (hasSleeper ? 0.74 : 0.70);
    const roofX = cabinX + cabinL * (hasSleeper ? 0.04 : 0.08);
    return { x: roofX + roofL / 2 - 1.1, offsetsY: [-3.0, 0, 3.0] };
  }

  return null;
}

/**
 * Renders the high-fidelity greenhouse (windshield, roof, side glass, pillars),
 * hood shutlines, trunk deck for sedans, full estate roof for wagons, open bed for pickups,
 * glass engine cover for supercars, muscle blower, etc.
 */
export function renderVehicleGreenhouseAndBodyPanels(vCtx: VehicleRenderContext): void {
  const {
    ctx, car, halfL, halfW, fc, rc,
    cabinX, cabinL, cabinW, deform,
    drawDeformedRect, drawDeformedLine, drawDeformedCircle
  } = vCtx;

  const type = car.type;
  const dmg = car.damage;

  // Redrawn vehicles use bespoke integrated upper-layer models
  if (isNewFictionalVehicle(type)) {
    renderNewVehicleUpper(vCtx);
    return;
  }
  if (isRedrawnPassengerCar(type)) {
    renderPassengerCarUpperLayer(vCtx);
    return;
  }
  if (isRedrawnVanBus(type)) {
    renderVanBusUpperLayer(vCtx);
    return;
  }
  if (isRedrawnMotorcycle(type)) {
    renderMotorcycleUpperLayer(vCtx);
    return;
  }
  if (isRedrawnHeavyEquipment(type)) {
    renderHeavyEquipmentUpperLayer(vCtx);
    return;
  }
  if (isRedrawnGazelle(type)) {
    renderGazelleUpperLayer(vCtx);
    return;
  }

  // If bus or trailer, handled separately (trailers have no cabin/greenhouse)
  if (type === 'bus' || type.startsWith('trailer_') || type === 'trailer_barrel' || type === 'trailer_flatbed_2axle' || type === 'trailer_semi' || car.isTrailer) {
    return;
  }

  // =========================================================================
  // 1. SEDAN ARCHETYPE (Notchback: Front hood, A/B/C pillars, distinct SEPARATE REAR TRUNK DECK!)
  // =========================================================================
  const isSedan = type === 'sedan' || type === 'sedan_classic' || type === 'sedan_luxury' || 
                  type === 'sedan_compact' || type === 'classic_compact' ||
                  type === 'sedan_logan' || type === 'sedan_nexia' || 
                  type === 'sedan_accent' || type === 'sedan_polo' || type === 'sedan_samara';

  if (isSedan) {
    const hoodX1 = cabinX + cabinL / 2;
    const hoodX2 = halfL - fc;
    const trunkX1 = -halfL + rc;
    const trunkX2 = cabinX - cabinL / 2;

    // --- FRONT HOOD SHUTLINES & CREASES ---
    // Cowl seam at base of windshield
    drawDeformedLine(hoodX1, -cabinW * 0.48, hoodX1, cabinW * 0.48, 'rgba(0,0,0,0.4)', 1.0);
    // Twin character creases down the hood
    drawDeformedLine(hoodX1 - 1, -halfW * 0.35, hoodX2 - 2, -halfW * 0.28, 'rgba(255,255,255,0.25)', 0.8);
    drawDeformedLine(hoodX1 - 1, halfW * 0.35, hoodX2 - 2, halfW * 0.28, 'rgba(255,255,255,0.25)', 0.8);
    // Windshield washer nozzles
    drawDeformedCircle(hoodX1 - 1.2, -halfW * 0.25, 0.7, '#0f172a');
    drawDeformedCircle(hoodX1 - 1.2, halfW * 0.25, 0.7, '#0f172a');

    // --- CABIN GREENHOUSE (Glass Base & Pillars) ---
    drawDeformedRect(cabinX - cabinL / 2, -cabinW / 2, cabinL, cabinW, '#0f172a');

    // Roof panel (sized from A-pillar to C-pillar)
    const roofL = cabinL * 0.58;
    const roofW = cabinW * 0.82;
    const roofX = cabinX + cabinL * 0.04;
    drawDeformedRect(roofX - roofL / 2, -roofW / 2, roofL, roofW, car.roofColor || car.color);

    // Roof ditch molding / gutter channels
    drawDeformedLine(roofX - roofL / 2, -roofW / 2 + 0.5, roofX + roofL / 2, -roofW / 2 + 0.5, 'rgba(0,0,0,0.3)', 0.8);
    drawDeformedLine(roofX - roofL / 2, roofW / 2 - 0.5, roofX + roofL / 2, roofW / 2 - 0.5, 'rgba(0,0,0,0.3)', 0.8);

    // Sunroof on luxury/modern sedans
    if (type === 'sedan_luxury') {
      drawDeformedRect(roofX - 2.5, -roofW * 0.32, 5.0, roofW * 0.64, '#0f172a');
      drawDeformedLine(roofX - 2.5, 0, roofX + 2.5, 0, '#475569', 0.8);
    }

    // Logan front roof whip antenna
    if (type === 'sedan_logan') {
      drawDeformedCircle(roofX + roofL / 2 - 1.5, 0, 1.0, '#0f172a');
      drawDeformedLine(roofX + roofL / 2 - 1.5, 0, roofX + roofL / 2 + 2.5, 0, '#0f172a', 1.0);
    }

    // Polo shark-fin antenna
    if (type === 'sedan_polo') {
      drawDeformedRect(roofX - roofL / 2 + 1.2, -0.6, 1.8, 1.2, '#0f172a');
    }

    // Front Windshield (Raked glass)
    const fWsX1 = roofX + roofL / 2;
    const fWsX2 = cabinX + cabinL / 2;
    drawDeformedRect(fWsX1, -cabinW / 2 + 1, fWsX2 - fWsX1, cabinW - 2, 'rgba(56, 189, 248, 0.16)');
    drawDeformedLine(fWsX1 + 1, -cabinW / 2 + 2, fWsX2 - 1, cabinW / 2 - 2, 'rgba(255, 255, 255, 0.25)', 1.2);

    // Rear Windshield (Sloped rear glass)
    const rWsX1 = cabinX - cabinL / 2;
    const rWsX2 = roofX - roofL / 2;
    drawDeformedRect(rWsX1, -cabinW / 2 + 1.2, rWsX2 - rWsX1, cabinW - 2.4, 'rgba(56, 189, 248, 0.14)');
    // Defroster heater grid lines
    drawDeformedLine(rWsX1 + 1, -cabinW * 0.32, rWsX2 - 1, -cabinW * 0.32, 'rgba(245, 158, 11, 0.25)', 0.6);
    drawDeformedLine(rWsX1 + 1, 0, rWsX2 - 1, 0, 'rgba(245, 158, 11, 0.25)', 0.6);
    drawDeformedLine(rWsX1 + 1, cabinW * 0.32, rWsX2 - 1, cabinW * 0.32, 'rgba(245, 158, 11, 0.25)', 0.6);

    // Side Windows with B-Pillar & C-Pillar
    const sideWinH = (cabinW - roofW) / 2 - 0.5;
    drawDeformedRect(roofX - roofL / 2, -cabinW / 2 + 0.5, roofL, sideWinH, 'rgba(56, 189, 248, 0.10)');
    drawDeformedRect(roofX - roofL / 2, roofW / 2, roofL, sideWinH, 'rgba(56, 189, 248, 0.10)');
    // Black vertical B-Pillar dividing front & rear door glass
    const bPillarX = roofX + 1.5;
    drawDeformedRect(bPillarX - 0.8, -cabinW / 2 + 0.2, 1.6, sideWinH + 0.4, '#0f172a');
    drawDeformedRect(bPillarX - 0.8, roofW / 2 - 0.2, 1.6, sideWinH + 0.4, '#0f172a');

    // --- PROMINENT DISTINCT SEDAN REAR TRUNK DECK (БАГАЖНИК) ---
    // Render the metal trunk deck lid
    const trunkDeckL = trunkX2 - trunkX1 - 1.5;
    const trunkDeckW = halfW * 1.60;
    drawDeformedRect(trunkX1 + 1.5, -trunkDeckW / 2, trunkDeckL, trunkDeckW, car.color);
    // Trunk lid shutline border
    drawDeformedLine(trunkX2, -trunkDeckW / 2, trunkX1 + 2, -trunkDeckW / 2, 'rgba(0,0,0,0.35)', 1.0);
    drawDeformedLine(trunkX2, trunkDeckW / 2, trunkX1 + 2, trunkDeckW / 2, 'rgba(0,0,0,0.35)', 1.0);
    drawDeformedLine(trunkX1 + 2, -trunkDeckW / 2, trunkX1 + 2, trunkDeckW / 2, 'rgba(0,0,0,0.35)', 1.0);

    // Specific trunk details per model
    if (type === 'sedan_samara') {
      // VAZ-21099 / 2115 factory pedestal rear trunk spoiler wing
      const spX = trunkX1 + 2.0;
      drawDeformedRect(spX, -trunkDeckW * 0.44, 1.8, trunkDeckW * 0.88, '#1e293b');
      drawDeformedRect(spX + 0.3, -2.0, 0.8, 4.0, '#ef4444'); // spoiler 3rd brake light
    } else if (type === 'sedan_nexia') {
      // Daewoo Nexia full-width dark red taillight panel along rear edge
      drawDeformedRect(trunkX1 + 1.0, -trunkDeckW * 0.42, 1.2, trunkDeckW * 0.84, '#7f1d1d');
      drawDeformedRect(trunkX1 + 1.0, -1.5, 1.2, 3.0, '#1e293b'); // license plate recess
    } else {
      // Chrome badge / key lock in center of trunk lid
      drawDeformedCircle(trunkX1 + 3.5, 0, 0.8, '#cbd5e1');
      // High-mount third brake light at base of rear glass
      drawDeformedRect(trunkX2 - 0.6, -1.8, 0.8, 3.6, '#ef4444');
    }

    // Side rub-strips for budget models (Logan, Samara, Nexia)
    if (type === 'sedan_logan' || type === 'sedan_samara' || type === 'sedan_nexia') {
      drawDeformedLine(cabinX - cabinL * 0.35, -halfW + 0.4, cabinX + cabinL * 0.35, -halfW + 0.4, '#0f172a', 1.0);
      drawDeformedLine(cabinX - cabinL * 0.35, halfW - 0.4, cabinX + cabinL * 0.35, halfW - 0.4, '#0f172a', 1.0);
    }

    return;
  }

  // =========================================================================
  // 2. STATION WAGON ARCHETYPE (Универсал: Full-Length Extended Roof & 3 Side Windows)
  // =========================================================================
  const isWagon = type === 'wagon_classic' || type === 'wagon_modern' || type === 'wagon_allroad';
  if (isWagon) {
    const hoodX1 = cabinX + cabinL / 2;
    const hoodX2 = halfL - fc;
    drawDeformedLine(hoodX1, -cabinW * 0.48, hoodX1, cabinW * 0.48, 'rgba(0,0,0,0.4)', 1.0);

    // Full greenhouse glass base
    drawDeformedRect(cabinX - cabinL / 2, -cabinW / 2, cabinL, cabinW, '#0f172a');

    // Extended long estate roof panel running all the way to rear D-pillar
    const roofL = cabinL * 0.82;
    const roofW = cabinW * 0.82;
    const roofX = cabinX - cabinL * 0.04;
    drawDeformedRect(roofX - roofL / 2, -roofW / 2, roofL, roofW, car.roofColor || car.color);

    // Longitudinal Roof Rails (Satin silver / black)
    const railColor = type === 'wagon_modern' ? '#cbd5e1' : '#1e293b';
    drawDeformedLine(roofX - roofL / 2 + 1, -roofW / 2 + 0.8, roofX + roofL / 2 - 1, -roofW / 2 + 0.8, railColor, 1.4);
    drawDeformedLine(roofX - roofL / 2 + 1, roofW / 2 - 0.8, roofX + roofL / 2 - 1, roofW / 2 - 0.8, railColor, 1.4);

    // Front Windshield
    const fWsX1 = roofX + roofL / 2;
    const fWsX2 = cabinX + cabinL / 2;
    drawDeformedRect(fWsX1, -cabinW / 2 + 1, fWsX2 - fWsX1, cabinW - 2, 'rgba(56, 189, 248, 0.16)');
    drawDeformedLine(fWsX1 + 1, -cabinW / 2 + 2, fWsX2 - 1, cabinW / 2 - 2, 'rgba(255, 255, 255, 0.25)', 1.2);

    // Near-vertical rear tailgate window right at rear edge
    const rWsX1 = cabinX - cabinL / 2;
    const rWsX2 = roofX - roofL / 2;
    drawDeformedRect(rWsX1, -cabinW / 2 + 1, rWsX2 - rWsX1, cabinW - 2, 'rgba(56, 189, 248, 0.14)');
    // Rear wiper
    drawDeformedLine(rWsX1 + 0.5, 0, rWsX2 - 0.5, 2.5, '#0f172a', 0.8);

    // 3 Side Windows with B-Pillar, C-Pillar & D-Pillar
    const sideWinH = (cabinW - roofW) / 2 - 0.5;
    drawDeformedRect(roofX - roofL / 2, -cabinW / 2 + 0.5, roofL, sideWinH, 'rgba(56, 189, 248, 0.10)');
    drawDeformedRect(roofX - roofL / 2, roofW / 2, roofL, sideWinH, 'rgba(56, 189, 248, 0.10)');
    // B-Pillar
    const bPillarX = roofX + roofL * 0.22;
    drawDeformedRect(bPillarX - 0.8, -cabinW / 2 + 0.2, 1.6, sideWinH + 0.4, '#0f172a');
    drawDeformedRect(bPillarX - 0.8, roofW / 2 - 0.2, 1.6, sideWinH + 0.4, '#0f172a');
    // C-Pillar
    const cPillarX = roofX - roofL * 0.15;
    drawDeformedRect(cPillarX - 0.8, -cabinW / 2 + 0.2, 1.6, sideWinH + 0.4, '#0f172a');
    drawDeformedRect(cPillarX - 0.8, roofW / 2 - 0.2, 1.6, sideWinH + 0.4, '#0f172a');

    return;
  }

  // =========================================================================
  // 3. PICKUP TRUCK ARCHETYPE (Enclosed Cab + RECESSED OPEN CARGO BED / КУЗОВ)
  // =========================================================================
  const isPickup = type === 'pickup' || type === 'pickup_heavy';
  if (isPickup) {
    const isHeavy = type === 'pickup_heavy';
    const bedX1 = -halfL + rc + 2;
    const bedX2 = cabinX - cabinL / 2 - 1.2;
    const bedW = isHeavy ? (halfW * 2 - 2.5) : (halfW * 2 - 3.2);

    // --- ENCLOSED CAB GREENHOUSE ---
    drawDeformedRect(cabinX - cabinL / 2, -cabinW / 2, cabinL, cabinW, '#0f172a');

    const roofL = cabinL * 0.65;
    const roofW = cabinW * 0.84;
    const roofX = cabinX + cabinL * 0.05;
    drawDeformedRect(roofX - roofL / 2, -roofW / 2, roofL, roofW, car.roofColor || car.color);

    // Front Windshield
    const fWsX1 = roofX + roofL / 2;
    const fWsX2 = cabinX + cabinL / 2;
    drawDeformedRect(fWsX1, -cabinW / 2 + 1, fWsX2 - fWsX1, cabinW - 2, 'rgba(56, 189, 248, 0.16)');
    drawDeformedLine(fWsX1 + 1, -cabinW / 2 + 2, fWsX2 - 1, cabinW / 2 - 2, 'rgba(255, 255, 255, 0.25)', 1.2);

    // Flat Vertical Rear Cab Window
    const rWsX1 = cabinX - cabinL / 2;
    const rWsX2 = roofX - roofL / 2;
    drawDeformedRect(rWsX1, -cabinW * 0.40, rWsX2 - rWsX1, cabinW * 0.80, 'rgba(56, 189, 248, 0.14)');
    drawDeformedLine((rWsX1 + rWsX2) / 2, -cabinW * 0.15, (rWsX1 + rWsX2) / 2, cabinW * 0.15, '#0f172a', 1.0); // Center sliding pane

    // Side Door Windows
    const sideWinH = (cabinW - roofW) / 2 - 0.5;
    drawDeformedRect(roofX - roofL / 2, -cabinW / 2 + 0.5, roofL, sideWinH, 'rgba(56, 189, 248, 0.10)');
    drawDeformedRect(roofX - roofL / 2, roofW / 2, roofL, sideWinH, 'rgba(56, 189, 248, 0.10)');

    // --- RECESSED OPEN TRUCK BED (ОТКРЫТЫЙ КУЗОВ) ---
    // Dark textured bed liner floor
    drawDeformedRect(bedX1, -bedW / 2, bedX2 - bedX1, bedW, '#1e293b');
    // Longitudinal floor ribs
    for (let by = -bedW / 2 + 2.4; by < bedW / 2; by += 2.6) {
      drawDeformedLine(bedX1 + 1, by, bedX2 - 1, by, '#334155', 0.9);
    }
    // Inner wheel arches / tubs
    drawDeformedRect(bedX1 + 3, -bedW / 2, 8, 2.2, '#0f172a');
    drawDeformedRect(bedX1 + 3, bedW / 2 - 2.2, 8, 2.2, '#0f172a');
    // Diamond plate tool chest or cargo crate
    if (!isHeavy) {
      drawDeformedRect(bedX2 - 6.5, -bedW / 2 + 1.5, 5.5, bedW - 3.0, '#475569');
      drawDeformedLine(bedX2 - 6.5, 0, bedX2 - 1.0, 0, '#cbd5e1', 1.0);
    }
    // Rear Tailgate shutlines and handle
    drawDeformedLine(bedX1, -bedW / 2, bedX1, bedW / 2, 'rgba(0,0,0,0.5)', 1.2);
    drawDeformedRect(bedX1 - 1.0, -1.8, 1.2, 3.6, '#0f172a'); // Tailgate latch

    return;
  }

  // =========================================================================
  // 4. SUPERCAR ARCHETYPE (Glass Teardrop Canopy & TRANSPARENT REAR ENGINE BAY)
  // =========================================================================
  if (type === 'supercar') {
    // Jet-fighter glass canopy cockpit
    drawDeformedRect(cabinX - cabinL / 2, -cabinW / 2, cabinL, cabinW, '#020617');

    const roofL = cabinL * 0.45;
    const roofW = cabinW * 0.78;
    const roofX = cabinX + cabinL * 0.08;
    drawDeformedRect(roofX - roofL / 2, -roofW / 2, roofL, roofW, car.roofColor || car.color);
    drawDeformedLine(roofX - roofL / 2, 0, roofX + roofL / 2, 0, 'rgba(0,0,0,0.4)', 1.2); // Central aerodynamic roof channel

    // Wraparound Panoramic Windshield
    const fWsX1 = roofX + roofL / 2;
    const fWsX2 = cabinX + cabinL / 2;
    drawDeformedRect(fWsX1, -cabinW / 2 + 0.8, fWsX2 - fWsX1, cabinW - 1.6, 'rgba(56, 189, 248, 0.20)');
    drawDeformedLine(fWsX1 + 1, -cabinW / 2 + 1.5, fWsX2 - 1, cabinW / 2 - 1.5, 'rgba(255, 255, 255, 0.35)', 1.4);

    // Rear transparent glass mid-engine bay is rendered dynamically from the real selected
    // engine modifier in `engineBayVisuals.ts` (`renderUnderHoodEngineBay` + `renderArticulatedHoodAndBlower`).
    return;
  }

  // =========================================================================
  // 5. MUSCLE CAR ARCHETYPE (Wide Hood, Recessed Fastback Glass, Blower & Stripes)
  // =========================================================================
  if (type === 'muscle_classic' || type === 'muscle') {
    const hoodX1 = cabinX + cabinL / 2;
    const hoodX2 = halfL - fc;

    // Cockpit
    drawDeformedRect(cabinX - cabinL / 2, -cabinW / 2, cabinL, cabinW, '#0f172a');

    const roofL = cabinL * 0.60;
    const roofW = cabinW * 0.82;
    const roofX = cabinX + cabinL * 0.05;
    drawDeformedRect(roofX - roofL / 2, -roofW / 2, roofL, roofW, car.roofColor || car.color);

    // Chrome Windshield Frame
    const fWsX1 = roofX + roofL / 2;
    const fWsX2 = cabinX + cabinL / 2;
    drawDeformedRect(fWsX1, -cabinW / 2 + 1, fWsX2 - fWsX1, cabinW - 2, 'rgba(56, 189, 248, 0.16)');
    drawDeformedLine(fWsX2, -cabinW / 2 + 1, fWsX2, cabinW / 2 - 1, '#cbd5e1', 1.2); // Chrome cowl trim

    // Recessed Sloped Rear Window with Flying Buttress C-Pillars
    const rWsX1 = cabinX - cabinL / 2;
    const rWsX2 = roofX - roofL / 2;
    drawDeformedRect(rWsX1, -cabinW * 0.40, rWsX2 - rWsX1, cabinW * 0.80, 'rgba(56, 189, 248, 0.14)');
    drawDeformedRect(rWsX1, -cabinW / 2, rWsX2 - rWsX1, cabinW * 0.10, car.color); // Left flying buttress
    drawDeformedRect(rWsX1, cabinW * 0.40, rWsX2 - rWsX1, cabinW * 0.10, car.color); // Right flying buttress

    // Wide Rear Trunk Deck
    const trunkX1 = -halfL + rc;
    const trunkX2 = cabinX - cabinL / 2;
    drawDeformedRect(trunkX1 + 1, -halfW * 0.85, trunkX2 - trunkX1 - 1, halfW * 1.70, car.color);

    // Dual Racing Stripes (hood portion renders on the articulated hood in renderArchetypeHoodLayer)
    const stripeW = 2.4;
    const stripeDist = 2.6;
    drawDeformedLine(-halfL + rc + 1, -stripeDist, hoodX1, -stripeDist, '#ffffff', stripeW);
    drawDeformedLine(-halfL + rc + 1, stripeDist, hoodX1, stripeDist, '#ffffff', stripeW);

    return;
  }

  // =========================================================================
  // 5B. TRACTOR ARCHETYPE (MTZ-82.1, MTZ-80 Belarus & MTZ-80 Old Veteran)
  // =========================================================================
  const isTractor = type === 'tractor_mtz82' || type === 'tractor_mtz80' || type === 'tractor_mtz80_old';
  if (isTractor) {
    const isOld = type === 'tractor_mtz80_old';
    const is82 = type === 'tractor_mtz82';
    const hoodX1 = cabinX + cabinL / 2;
    const hoodX2 = halfL - fc - 0.5;
    const hoodW = halfW * 0.70;

    // --- 1. ENGINE BAY CAVITY (tractor bonnet itself renders natively in renderArchetypeHoodLayer) ---
    if (isVehicleHoodVisualOpenOrBuckled(car)) {
      drawDeformedRect(hoodX1 + 0.2, -hoodW * 0.46, hoodX2 - hoodX1 - 0.6, hoodW * 0.92, '#0b0f17');
    }

    // Engine cowl rubber seal strip at windshield base
    drawDeformedLine(hoodX1, -hoodW / 2, hoodX1, hoodW / 2, '#0f172a', 1.2);

    // --- 2. CABIN GREENHOUSE (Glass Base & Frame) ---
    drawDeformedRect(cabinX - cabinL / 2, -cabinW / 2, cabinL, cabinW, '#0f172a');

    // --- 3. CABIN INTERIOR ---
    // Operator Seat
    const seatX = cabinX - cabinL * 0.08;
    const seatW = cabinW * 0.40;
    const seatL = cabinL * 0.38;
    drawDeformedRect(seatX - seatL / 2, -seatW / 2, seatL, seatW, isOld ? '#451a03' : '#1e293b');

    // Steering Console & Wheel
    const dashX = cabinX + cabinL * 0.32;
    drawDeformedRect(dashX - 1.2, -cabinW * 0.25, 2.0, cabinW * 0.50, '#1e293b');
    const wheelX = cabinX + cabinL * 0.18;
    const wheelRadius = isOld ? 2.6 : 3.0;
    drawDeformedCircle(wheelX, 0, wheelRadius, '#0f172a');
    drawDeformedCircle(wheelX, 0, wheelRadius - 0.8, '#1e293b');
    drawDeformedCircle(wheelX, 0, 0.8, '#64748b');

    // --- 4. CABIN ROOF PANEL ---
    let roofL: number;
    let roofW: number;
    let roofX: number;
    let roofColor: string;

    if (isOld) {
      // MTZ-80 Old: Compact vintage roof
      roofL = cabinL * 0.62;
      roofW = cabinW * 0.82;
      roofX = cabinX - cabinL * 0.02;
      roofColor = car.roofColor || '#94a3b8';

      drawDeformedRect(roofX - roofL / 2, -roofW / 2, roofL, roofW, roofColor);
      drawDeformedLine(roofX - roofL / 2, -roofW / 2, roofX + roofL / 2, -roofW / 2, 'rgba(0,0,0,0.25)', 0.8);
      drawDeformedLine(roofX - roofL / 2, roofW / 2, roofX + roofL / 2, roofW / 2, 'rgba(0,0,0,0.25)', 0.8);
      // Round mushroom dome roof vent
      drawDeformedCircle(roofX, 0, 2.2, '#475569');
      drawDeformedCircle(roofX, 0, 1.2, '#94a3b8');
    } else {
      // MTZ-82.1 / MTZ-80: Unified Cabin White/Cream Roof
      roofL = cabinL * 0.68;
      roofW = cabinW * 0.84;
      roofX = cabinX - cabinL * 0.02;
      roofColor = car.roofColor || '#f8fafc';

      drawDeformedRect(roofX - roofL / 2, -roofW / 2, roofL, roofW, roofColor);

      // Clean roof perimeter & central hatch
      drawDeformedLine(roofX - roofL / 2, -roofW / 2 + 0.6, roofX + roofL / 2, -roofW / 2 + 0.6, 'rgba(0,0,0,0.18)', 0.8);
      drawDeformedLine(roofX - roofL / 2, roofW / 2 - 0.6, roofX + roofL / 2, roofW / 2 - 0.6, 'rgba(0,0,0,0.18)', 0.8);

      // Central Emergency Ventilation Roof Hatch
      const hatchL = roofL * 0.44;
      const hatchW = roofW * 0.48;
      drawDeformedRect(roofX - hatchL / 2, -hatchW / 2, hatchL, hatchW, '#0f172a');
      drawDeformedRect(roofX - hatchL / 2 + 0.5, -hatchW / 2 + 0.5, hatchL - 1.0, hatchW - 1.0, '#f1f5f9');
    }


    // --- 5. PANORAMIC CABIN GLASS & PILLARS ---
    // Front Windshield
    const fWsX1 = roofX + roofL / 2;
    const fWsX2 = cabinX + cabinL / 2;
    drawDeformedRect(fWsX1, -cabinW / 2 + 0.8, fWsX2 - fWsX1, cabinW - 1.6, 'rgba(56, 189, 248, 0.22)');
    drawDeformedLine(fWsX1 + 0.8, -cabinW * 0.35, fWsX2 - 0.8, cabinW * 0.25, 'rgba(255, 255, 255, 0.35)', 1.2);
    // Windshield Wiper
    drawDeformedLine(fWsX2 - 0.5, -cabinW * 0.30, fWsX1 + 1.2, 0, '#0f172a', 1.0);

    // Rear Implement Window
    const rWsX1 = cabinX - cabinL / 2;
    const rWsX2 = roofX - roofL / 2;
    drawDeformedRect(rWsX1, -cabinW / 2 + 0.8, rWsX2 - rWsX1, cabinW - 1.6, 'rgba(56, 189, 248, 0.18)');

    // Side Door Windows
    const sideWinH = (cabinW - roofW) / 2 - 0.4;
    drawDeformedRect(roofX - roofL / 2, -cabinW / 2 + 0.5, roofL, sideWinH, 'rgba(56, 189, 248, 0.14)');
    drawDeformedRect(roofX - roofL / 2, roofW / 2 - 0.1, roofL, sideWinH, 'rgba(56, 189, 248, 0.14)');
    // Black door frame pillar divider
    const bPillarX = roofX + roofL * 0.05;
    drawDeformedRect(bPillarX - 0.6, -cabinW / 2 + 0.2, 1.2, sideWinH + 0.4, '#0f172a');
    drawDeformedRect(bPillarX - 0.6, roofW / 2 - 0.2, 1.2, sideWinH + 0.4, '#0f172a');

    return;
  }

  // =========================================================================
  // 5C. MOTORCYCLES & MOPEDS (100% Prototype-Accurate Custom Textures & Parts)
  // =========================================================================
  if (type === 'moto_izh_jupiter') {
    renderMotoIzhJupiter(vCtx);
    return;
  }
  if (type === 'moto_ural_sidecar') {
    renderMotoUralSidecar(vCtx);
    return;
  }
  if (type === 'moto_jawa350') {
    renderMotoJawa350(vCtx);
    return;
  }
  if (type === 'moto_sport') {
    renderMotoSport(vCtx);
    return;
  }
  if (type === 'moto_chopper') {
    renderMotoChopper(vCtx);
    return;
  }
  if (type === 'moped_soviet') {
    renderMopedSoviet(vCtx);
    return;
  }

  // =========================================================================
  // 5D. VANS, DELIVERY, ARMORED & COMMERCIAL TRANSPORTERS
  // =========================================================================
  const resolvedTruckForCab = resolveVehicleTruckFrameAndBody(car);
  const isVanType = !resolvedTruckForCab && (type === 'van' || type === 'bus_minibus' || type === 'delivery_truck' || type === 'van_cargo_old');
  if (isVanType) {
    const isRetro = type === 'van_cargo_old';
    const isDelivery = type === 'delivery_truck';

    // 1. Base greenhouse glass & cabin pillars
    drawDeformedRect(cabinX - cabinL / 2, -cabinW / 2, cabinL, cabinW, '#0f172a');

    // 2. Full-length solid metal van roof (extends all the way back to the cargo doors)
    const roofL = cabinL * (isDelivery ? 0.88 : 0.84);
    const roofW = cabinW * 0.84;
    const roofX = cabinX - cabinL * 0.04;
    drawDeformedRect(roofX - roofL / 2, -roofW / 2, roofL, roofW, car.roofColor || car.color);

    // Aerodynamic roof stamping ribs (longitudinal stiffeners)
    for (let ry = -roofW * 0.32; ry <= roofW * 0.32; ry += roofW * 0.16) {
      drawDeformedLine(roofX - roofL / 2 + 2, ry, roofX + roofL / 2 - 2, ry, 'rgba(0,0,0,0.15)', 1.0);
      drawDeformedLine(roofX - roofL / 2 + 2, ry - 0.5, roofX + roofL / 2 - 2, ry - 0.5, 'rgba(255,255,255,0.15)', 0.6);
    }


    // 3. Front Cab Windshield
    const fWsX1 = roofX + roofL / 2;
    const fWsX2 = cabinX + cabinL / 2;
    drawDeformedRect(fWsX1, -cabinW / 2 + 1, fWsX2 - fWsX1, cabinW - 2, 'rgba(56, 189, 248, 0.18)');
    drawDeformedLine(fWsX1 + 1, -cabinW / 2 + 2, fWsX2 - 1, cabinW / 2 - 2, 'rgba(255, 255, 255, 0.25)', 1.2);

    if (isRetro) {
      // Retro split windshield center bar («Буханка»)
      drawDeformedLine(fWsX1, 0, fWsX2, 0, car.color, 2.0);
    } else {
      // Dual windshield wipers
      drawDeformedLine(fWsX1 + 1, -cabinW * 0.25, fWsX2 - 1, -cabinW * 0.05, '#0f172a', 1.0);
      drawDeformedLine(fWsX1 + 1, cabinW * 0.05, fWsX2 - 1, cabinW * 0.25, '#0f172a', 1.0);
    }

    // 4. Front Driver & Passenger Door Windows
    const cabWindowL = cabinL * 0.26;
    const cabWinStartX = roofX + roofL / 2 - cabWindowL;
    const sideWinH = (cabinW - roofW) / 2 - 0.4;
    drawDeformedRect(cabWinStartX, -cabinW / 2 + 0.4, cabWindowL, sideWinH, 'rgba(56, 189, 248, 0.12)');
    drawDeformedRect(cabWinStartX, roofW / 2, cabWindowL, sideWinH, 'rgba(56, 189, 248, 0.12)');

    // Vertical A-pillar & B-pillar dividers
    drawDeformedRect(cabWinStartX - 0.8, -cabinW / 2 + 0.2, 1.6, sideWinH + 0.4, '#0f172a');
    drawDeformedRect(cabWinStartX - 0.8, roofW / 2 - 0.2, 1.6, sideWinH + 0.4, '#0f172a');

    // 5. Side sliding cargo door seam & guide rail track (right side)
    const slideDoorX1 = roofX - roofL * 0.35;
    const slideDoorX2 = cabWinStartX - 1.0;
    drawDeformedLine(slideDoorX1, roofW / 2 + 0.5, slideDoorX2, roofW / 2 + 0.5, 'rgba(0,0,0,0.4)', 1.2);
    // Dark guide rail indentation along right quarter panel
    drawDeformedLine(slideDoorX1 - 8, roofW / 2 + 0.8, slideDoorX1, roofW / 2 + 0.8, '#0f172a', 1.4);
    // Sliding door handle
    drawDeformedRect(slideDoorX2 - 3, roofW / 2 - 0.5, 2.5, 1.0, '#0f172a');

    // 6. Rear Double Cargo Doors (50/50 Split)
    const rWsX1 = cabinX - cabinL / 2;
    const rWsX2 = roofX - roofL / 2;
    // Rear door vertical dividing shutline seam down the center
    drawDeformedLine(-halfL + rc + 0.2, 0, roofX - roofL / 2 + 4, 0, 'rgba(0,0,0,0.55)', 1.4);
    // Rear door handle / license plate pocket
    drawDeformedRect(rWsX1 - 0.5, 1.5, 1.6, 2.8, '#0f172a');

    if (!isDelivery) {
      // Twin rear door tinted window panes with black rubber seals
      const rearGlassW = cabinW * 0.32;
      drawDeformedRect(rWsX1, -cabinW * 0.40, rWsX2 - rWsX1, rearGlassW, '#0f172a');
      drawDeformedRect(rWsX1 + 0.4, -cabinW * 0.38, rWsX2 - rWsX1 - 0.8, rearGlassW - 0.8, 'rgba(56, 189, 248, 0.16)');
      drawDeformedRect(rWsX1, cabinW * 0.40 - rearGlassW, rWsX2 - rWsX1, rearGlassW, '#0f172a');
      drawDeformedRect(rWsX1 + 0.4, cabinW * 0.40 - rearGlassW + 0.4, rWsX2 - rWsX1 - 0.8, rearGlassW - 0.8, 'rgba(56, 189, 248, 0.16)');
      // Defroster lines
      drawDeformedLine(rWsX1 + 1, -cabinW * 0.24, rWsX2 - 1, -cabinW * 0.24, 'rgba(245, 158, 11, 0.2)', 0.6);
      drawDeformedLine(rWsX1 + 1, cabinW * 0.24, rWsX2 - 1, cabinW * 0.24, 'rgba(245, 158, 11, 0.2)', 0.6);
    }

    // High-mount third brake light at top of rear doors
    drawDeformedRect(roofX - roofL / 2 - 0.4, -1.8, 1.0, 3.6, '#ef4444');

    return;
  }

  // =========================================================================
  // 5E. CAMPERVAN / MOTORHOME (RV LIVING MODULE & EXPEDITION CAMPER)
  // =========================================================================
  if (type === 'van_camper') {
    // 1. Cabin & Residential Module Shell
    drawDeformedRect(cabinX - cabinL / 2, -cabinW / 2, cabinL, cabinW, '#0f172a');

    // Extended High-Top Camper Roof (clean white gelcoat insulated shell)
    const roofL = cabinL * 0.86;
    const roofW = cabinW * 0.86;
    const roofX = cabinX - cabinL * 0.04;
    drawDeformedRect(roofX - roofL / 2, -roofW / 2, roofL, roofW, '#f8fafc');

    // 2. Aerodynamic Over-Cab Alcove Sleeper Pod (over front cab)
    const alcoveX1 = roofX + roofL / 2 - 2;
    const alcoveX2 = cabinX + cabinL / 2 + 1;
    drawDeformedRect(alcoveX1, -roofW * 0.46, alcoveX2 - alcoveX1, roofW * 0.92, '#f1f5f9');
    drawDeformedLine(alcoveX1, -roofW * 0.46, alcoveX2, -roofW * 0.42, 'rgba(0,0,0,0.15)', 1.0);
    drawDeformedLine(alcoveX1, roofW * 0.46, alcoveX2, roofW * 0.42, 'rgba(0,0,0,0.15)', 1.0);

    // Front Windshield
    const fWsX1 = roofX + roofL / 2;
    const fWsX2 = cabinX + cabinL / 2;
    drawDeformedRect(fWsX1, -cabinW / 2 + 1.2, fWsX2 - fWsX1, cabinW - 2.4, 'rgba(56, 189, 248, 0.18)');
    drawDeformedLine(fWsX1 + 1, -cabinW / 2 + 2, fWsX2 - 1, cabinW / 2 - 2, 'rgba(255, 255, 255, 0.25)', 1.2);

    // Front Cab Side Windows
    const cabWinL = cabinL * 0.24;
    const cabWinStartX = roofX + roofL / 2 - cabWinL;
    const sideWinH = (cabinW - roofW) / 2 - 0.4;
    drawDeformedRect(cabWinStartX, -cabinW / 2 + 0.4, cabWinL, sideWinH, 'rgba(56, 189, 248, 0.14)');
    drawDeformedRect(cabWinStartX, roofW / 2, cabWinL, sideWinH, 'rgba(56, 189, 248, 0.14)');

    // 3. Side Acrylic Camper Windows (living room & rear bedroom windows)
    const midWinX = roofX - roofL * 0.05;
    drawDeformedRect(midWinX - 3.5, -cabinW / 2 + 0.4, 7.0, sideWinH, '#1e293b');
    drawDeformedRect(midWinX - 3.0, -cabinW / 2 + 0.6, 6.0, sideWinH - 0.4, 'rgba(56, 189, 248, 0.18)');
    // Rear bedroom side windows
    const rearWinX = roofX - roofL * 0.36;
    drawDeformedRect(rearWinX - 3.0, -cabinW / 2 + 0.4, 6.0, sideWinH, '#1e293b');
    drawDeformedRect(rearWinX - 2.5, -cabinW / 2 + 0.6, 5.0, sideWinH - 0.4, 'rgba(56, 189, 248, 0.18)');
    drawDeformedRect(rearWinX - 3.0, roofW / 2, 6.0, sideWinH, '#1e293b');
    drawDeformedRect(rearWinX - 2.5, roofW / 2 + 0.2, 5.0, sideWinH - 0.4, 'rgba(56, 189, 248, 0.18)');

    // 4. Large Living Room Panoramic Roof Skylight (Dometic Heki dome)
    const skyX = roofX + roofL * 0.18;
    drawDeformedRect(skyX - 3.5, -3.5, 7.0, 7.0, '#334155'); // Outer frame
    drawDeformedRect(skyX - 2.8, -2.8, 5.6, 5.6, '#38bdf8'); // Tinted acrylic dome
    drawDeformedLine(skyX - 2.8, 0, skyX + 2.8, 0, 'rgba(255,255,255,0.4)', 0.8);

    // 5. Aerodynamic RV Roof Air Conditioner Unit
    const acX = roofX - roofL * 0.08;
    drawDeformedRect(acX - 4.5, -3.2, 9.0, 6.4, '#e2e8f0');
    drawDeformedRect(acX - 4.0, -2.8, 8.0, 5.6, '#ffffff');
    drawDeformedLine(acX - 2.5, -2.0, acX - 2.5, 2.0, '#94a3b8', 1.0); // Side intake vents
    drawDeformedLine(acX + 2.5, -2.0, acX + 2.5, 2.0, '#94a3b8', 1.0);

    // 6. Monocrystalline Photovoltaic Solar Panel Array
    const solX = roofX - roofL * 0.32;
    drawDeformedRect(solX - 5.0, -roofW * 0.38, 10.0, roofW * 0.76, '#0f172a');
    drawDeformedRect(solX - 4.5, -roofW * 0.35, 9.0, roofW * 0.70, '#1e3a8a');
    for (let sy = -roofW * 0.30; sy <= roofW * 0.30; sy += 2.8) {
      drawDeformedLine(solX - 4.5, sy, solX + 4.5, sy, '#60a5fa', 0.8);
    }

    // 7. Full-Length Side Roll-Out Awning Cassette (Right roof edge)
    drawDeformedRect(roofX - roofL * 0.44, roofW / 2 - 0.8, roofL * 0.88, 2.2, '#94a3b8');
    drawDeformedLine(roofX - roofL * 0.44, roofW / 2 + 0.3, roofX + roofL * 0.44, roofW / 2 + 0.3, '#475569', 0.8);

    // 8. Utility Service Hatches (water inlet & shore power)
    drawDeformedCircle(roofX - roofL * 0.15, -halfW + 0.6, 1.2, '#0284c7'); // Fresh water cap
    drawDeformedRect(roofX - roofL * 0.28, -halfW + 0.2, 2.2, 1.0, '#cbd5e1'); // 230V flap

    // 9. Rear Camper Wall & Double Door / Equipment Mountings
    const rWsX1 = cabinX - cabinL / 2;
    drawDeformedLine(rWsX1, -cabinW * 0.45, rWsX1, cabinW * 0.45, 'rgba(0,0,0,0.5)', 1.2);
    // Rear high-mount third brake light
    drawDeformedRect(rWsX1 + 0.5, -1.8, 1.0, 3.6, '#ef4444');

    return;
  }

  // =========================================================================
  // 5F-1. GAZ-53 HOODED TRUCK CABIN (ГАЗ-53 «Газон»)
  // =========================================================================
  const isGaz53TruckCab = resolvedTruckForCab ? resolvedTruckForCab.platform === 'gaz53' : (type === 'truck_flatbed');
  if (isGaz53TruckCab) {
    const hoodX1 = cabinX + cabinL / 2;
    const hoodX2 = halfL - fc - 0.5;
    const hoodW = halfW * 1.32;
    const fenderW = halfW * 2 - 1.0;
    const bodyId = resolvedTruckForCab?.body.id;
    const isEmergency = bodyId === 'body_fire_pumper' || bodyId === 'body_fire_ladder' || bodyId === 'body_fire_rescue';
    const cabColor = isEmergency ? '#dc2626' : (car.color || '#0284c7');

    // Front Fender Wings (Скругленные крылья над передними колесами ГАЗ-53)
    drawDeformedRect(hoodX1 - 0.8, -fenderW / 2, hoodX2 - hoodX1 + 0.8, fenderW, cabColor);
    // Dark inner wheel well shadow & mudguard lip
    drawDeformedLine(hoodX1 + 1.8, -fenderW / 2 + 0.5, hoodX2 - 3.2, -fenderW / 2 + 0.5, 'rgba(0,0,0,0.45)', 1.0);
    drawDeformedLine(hoodX1 + 1.8, fenderW / 2 - 0.5, hoodX2 - 3.2, fenderW / 2 - 0.5, 'rgba(0,0,0,0.45)', 1.0);
    // Fender-to-hood valley seams
    drawDeformedLine(hoodX1, -hoodW / 2, hoodX2 - 0.8, -hoodW / 2, 'rgba(0,0,0,0.4)', 0.9);
    drawDeformedLine(hoodX1, hoodW / 2, hoodX2 - 0.8, hoodW / 2, 'rgba(0,0,0,0.4)', 0.9);

    // Central Recessed Engine Bay Cavity when open/buckled/detached (GAZ-53 hood renders natively in renderArchetypeHoodLayer)
    if (isVehicleHoodVisualOpenOrBuckled(car)) {
      drawDeformedRect(hoodX1 + 0.25, -hoodW * 0.46, hoodX2 - hoodX1 - 0.7, hoodW * 0.92, '#0b0f17');
    }

    // Top-of-fender turn signal pods (Указатели поворота УП-101 на крыльях ГАЗ-53)
    const pfX = (hoodX1 + hoodX2) * 0.54;
    [-fenderW / 2 + 1.7, fenderW / 2 - 1.7].forEach(pfY => {
      drawDeformedCircle(pfX, pfY, 1.1, '#0f172a');
      drawDeformedCircle(pfX, pfY, 0.75, '#f59e0b');
    });

    // Strict 2D Top-Down Hood Nose Leading Edge & Steel Bumper
    drawDeformedLine(hoodX2 - 0.4, -hoodW / 2 + 0.6, hoodX2 - 0.4, hoodW / 2 - 0.6, 'rgba(255,255,255,0.28)', 0.8);
    drawDeformedLine(hoodX2, -fenderW / 2 + 0.6, hoodX2, fenderW / 2 - 0.6, 'rgba(0,0,0,0.4)', 0.9);

    const bumperX = hoodX2 - 0.2;
    drawDeformedRect(bumperX, -halfW + 0.4, 1.7, halfW * 2 - 0.8, '#1e293b');
    drawDeformedLine(bumperX + 0.2, -halfW + 0.8, bumperX + 0.2, halfW - 0.8, '#475569', 0.7);
    drawDeformedRect(bumperX + 1.2, -halfW * 0.38, 1.2, 1.4, '#cbd5e1');
    drawDeformedRect(bumperX + 1.2, halfW * 0.38 - 1.4, 1.2, 1.4, '#cbd5e1');

    // Rounded Cabin Shell & Curved Roof (Кабина ГАЗ-53)
    drawDeformedRect(cabinX - cabinL / 2, -cabinW / 2, cabinL, cabinW, '#0f172a');

    const roofL = cabinL * 0.66;
    const roofW = cabinW * 0.88;
    const roofX = cabinX + cabinL * 0.02;
    drawDeformedRect(roofX - roofL / 2, -roofW / 2, roofL, roofW, isEmergency ? '#dc2626' : (car.roofColor || cabColor));

    // Roof stamping ribs & circular ventilation dome hatch
    drawDeformedLine(roofX - roofL / 2 + 1.4, -roofW * 0.26, roofX + roofL / 2 - 1.4, -roofW * 0.26, 'rgba(0,0,0,0.22)', 0.8);
    drawDeformedLine(roofX - roofL / 2 + 1.4, roofW * 0.26, roofX + roofL / 2 - 1.4, roofW * 0.26, 'rgba(0,0,0,0.22)', 0.8);
    drawDeformedCircle(roofX - 0.8, 0, 1.4, 'rgba(0,0,0,0.18)', 'rgba(255,255,255,0.25)', 0.6);

    // Roof lightbars & beacons are now rendered via independent roofLightbarId modifier

    // Curved Panoramic Front Windshield with Wipers
    const fWsX1 = roofX + roofL / 2;
    const fWsX2 = cabinX + cabinL / 2;
    drawDeformedRect(fWsX1, -cabinW / 2 + 0.8, fWsX2 - fWsX1, cabinW - 1.6, 'rgba(56, 189, 248, 0.24)');
    drawDeformedLine(fWsX1 + 0.8, -cabinW / 2 + 1.4, fWsX2 - 0.8, cabinW / 2 - 1.4, 'rgba(255, 255, 255, 0.32)', 1.1);
    drawDeformedLine(fWsX1 + 0.8, -cabinW * 0.25, fWsX2 - 0.8, -cabinW * 0.06, '#0f172a', 1.0);
    drawDeformedLine(fWsX1 + 0.8, cabinW * 0.06, fWsX2 - 0.8, cabinW * 0.25, '#0f172a', 1.0);

    // Side Windows with Quarter-Lights & Tubular Bracket Mirrors
    const sideWinH = (cabinW - roofW) / 2 - 0.4;
    drawDeformedRect(roofX - roofL / 2, -cabinW / 2 + 0.4, roofL, sideWinH, 'rgba(56, 189, 248, 0.14)');
    drawDeformedRect(roofX - roofL / 2, roofW / 2, roofL, sideWinH, 'rgba(56, 189, 248, 0.14)');
    drawDeformedLine(roofX + roofL * 0.18, -cabinW / 2 + 0.4, roofX + roofL * 0.18, -cabinW / 2 + 0.4 + sideWinH, '#0f172a', 0.8);
    drawDeformedLine(roofX + roofL * 0.18, roofW / 2, roofX + roofL * 0.18, roofW / 2 + sideWinH, '#0f172a', 0.8);

    const mirrorX = roofX + roofL * 0.25;
    drawDeformedLine(mirrorX, -cabinW / 2, mirrorX - 1.2, -halfW - 2.6, '#1e293b', 1.0);
    drawDeformedRect(mirrorX - 2.4, -halfW - 3.3, 2.4, 1.4, '#0f172a');
    drawDeformedLine(mirrorX, cabinW / 2, mirrorX - 1.2, halfW + 2.6, '#1e293b', 1.0);
    drawDeformedRect(mirrorX - 2.4, halfW + 1.9, 2.4, 1.4, '#0f172a');

    // Cab Entry Side Footsteps
    drawDeformedRect(cabinX - cabinL * 0.25, -halfW + 0.2, cabinL * 0.5, 1.4, '#334155');
    drawDeformedRect(cabinX - cabinL * 0.25, halfW - 1.6, cabinL * 0.5, 1.4, '#334155');

    // Rear cab wall with small rectangular back window
    const rWsX1 = cabinX - cabinL / 2;
    drawDeformedLine(rWsX1, -cabinW / 2 + 0.8, rWsX1, cabinW / 2 - 0.8, '#0f172a', 1.5);
    drawDeformedRect(rWsX1 + 0.4, -cabinW * 0.22, 0.8, cabinW * 0.44, 'rgba(56, 189, 248, 0.16)');

    return;
  }

  // =========================================================================
  // 5F-2. ZIL-4331 ANGULAR HOODED TRUCK CABIN (ЗИЛ-4331 / ЗИЛ-433360 / ЗИЛ-133ГЯ)
  // =========================================================================
  const isZil4331TruckCab = resolvedTruckForCab ? resolvedTruckForCab.platform === 'zil4331' : (type === 'truck_water');
  if (isZil4331TruckCab) {
    const hoodX1 = cabinX + cabinL / 2;
    const hoodX2 = halfL - fc - 0.5;
    const hoodW = halfW * 1.48;
    const fenderW = halfW * 2 - 1.0;
    const bodyId = resolvedTruckForCab?.body.id;
    const isEmergency = bodyId === 'body_fire_pumper' || bodyId === 'body_fire_ladder' || bodyId === 'body_fire_rescue';
    const cabColor = isEmergency ? '#dc2626' : (car.color || '#0284c7');

    // Angular ZIL-4331 Front Fender Wings
    drawDeformedRect(hoodX1 - 0.8, -fenderW / 2, hoodX2 - hoodX1 + 0.8, fenderW, cabColor);
    drawDeformedLine(hoodX1 + 1.5, -fenderW / 2 + 0.6, hoodX2 - 2.5, -fenderW / 2 + 0.6, 'rgba(0,0,0,0.45)', 1.0);
    drawDeformedLine(hoodX1 + 1.5, fenderW / 2 - 0.6, hoodX2 - 2.5, fenderW / 2 - 0.6, 'rgba(0,0,0,0.45)', 1.0);
    // Sharp angular fender-to-hood step seams
    drawDeformedLine(hoodX1, -hoodW / 2, hoodX2 - 0.5, -hoodW / 2, 'rgba(0,0,0,0.45)', 1.0);
    drawDeformedLine(hoodX1, hoodW / 2, hoodX2 - 0.5, hoodW / 2, 'rgba(0,0,0,0.45)', 1.0);

    // Recessed Engine Bay Cavity when open/buckled/detached (ZIL-4331 hood renders natively in renderArchetypeHoodLayer)
    if (isVehicleHoodVisualOpenOrBuckled(car)) {
      drawDeformedRect(hoodX1 + 0.25, -hoodW * 0.46, hoodX2 - hoodX1 - 0.9, hoodW * 0.92, '#0b0f17');
    }

    // Armored/service stripes are now controlled by the independent liveryId modifier

    // White Front Grille Mask top edge («Намордник» ЗИЛ-4331)
    drawDeformedRect(hoodX2 - 0.9, -hoodW / 2 + 0.6, 0.9, hoodW - 1.2, '#f8fafc');
    drawDeformedLine(hoodX2, -fenderW / 2 + 0.4, hoodX2, fenderW / 2 - 0.4, 'rgba(0,0,0,0.4)', 0.9);

    // Heavy Front Channel Bumper with integrated steps and tow hooks
    drawDeformedRect(hoodX2 - 0.3, -halfW + 0.2, 2.1, halfW * 2 - 0.4, '#0f172a');
    drawDeformedRect(hoodX2 + 0.1, -halfW * 0.72, 1.3, halfW * 0.34, '#334155');
    drawDeformedRect(hoodX2 + 0.1, halfW * 0.38, 1.3, halfW * 0.34, '#334155');
    drawDeformedRect(hoodX2 + 1.2, -halfW * 0.40, 1.2, 1.8, '#cbd5e1');
    drawDeformedRect(hoodX2 + 1.2, halfW * 0.40 - 1.8, 1.2, 1.8, '#cbd5e1');

    // Enclosed Cab Base & Roof
    drawDeformedRect(cabinX - cabinL / 2, -cabinW / 2, cabinL, cabinW, '#0f172a');

    const roofL = cabinL * 0.66;
    const roofW = cabinW * 0.86;
    const roofX = cabinX + cabinL * 0.03;
    drawDeformedRect(roofX - roofL / 2, -roofW / 2, roofL, roofW, isEmergency ? '#dc2626' : (car.roofColor || cabColor));

    // Roof stiffener channels & roof hatch
    drawDeformedLine(roofX - roofL / 2 + 1, -roofW * 0.28, roofX + roofL / 2 - 1, -roofW * 0.28, 'rgba(0,0,0,0.22)', 0.8);
    drawDeformedLine(roofX - roofL / 2 + 1, roofW * 0.28, roofX + roofL / 2 - 1, roofW * 0.28, 'rgba(0,0,0,0.22)', 0.8);
    drawDeformedRect(roofX - 2.2, -2.2, 3.2, 4.4, 'rgba(0,0,0,0.12)');

    // Road Train Marker Lights (3 оранжевых фонарика «автопоезд») on cab roof front
    const rtZil4331 = getRoadTrainLightAnchors(car, cabinX, cabinL);
    if (rtZil4331) {
      const markerX = rtZil4331.x;
      const isTrainOn = Boolean(car.roadTrainLightsOn) && Boolean(car.engineState?.ignition || car.engineState?.engineRunning || car.positionLightsOn || car.headlightsOn);
      const mBody = '#1c1917';
      const mLens = isTrainOn ? '#f59e0b' : '#78350f';
      const mCore = isTrainOn ? '#fef08a' : '#451a03';
      rtZil4331.offsetsY.forEach(my => {
        drawDeformedRect(markerX - 0.7, my - 0.5, 1.4, 1.0, mBody);
        drawDeformedRect(markerX - 0.5, my - 0.35, 1.0, 0.7, mLens);
        if (isTrainOn) {
          drawDeformedCircle(markerX, my, 0.3, mCore);
        }
      });
    }

    // Roof lightbars & beacons are now rendered via independent roofLightbarId modifier

    // Wide Panoramic Front Windshield with dual wipers
    const fWsX1 = roofX + roofL / 2;
    const fWsX2 = cabinX + cabinL / 2;
    drawDeformedRect(fWsX1, -cabinW / 2 + 0.8, fWsX2 - fWsX1, cabinW - 1.6, 'rgba(56, 189, 248, 0.22)');
    drawDeformedLine(fWsX1 + 0.8, -cabinW / 2 + 1.5, fWsX2 - 0.8, cabinW / 2 - 1.5, 'rgba(255, 255, 255, 0.3)', 1.2);
    drawDeformedLine(fWsX1 + 0.8, -cabinW * 0.25, fWsX2 - 0.8, -cabinW * 0.05, '#0f172a', 1.0);
    drawDeformedLine(fWsX1 + 0.8, cabinW * 0.05, fWsX2 - 0.8, cabinW * 0.25, '#0f172a', 1.0);

    // Side Door Windows & Extended Bracket Side Mirrors
    const sideWinH = (cabinW - roofW) / 2 - 0.4;
    drawDeformedRect(roofX - roofL / 2, -cabinW / 2 + 0.4, roofL, sideWinH, 'rgba(56, 189, 248, 0.14)');
    drawDeformedRect(roofX - roofL / 2, roofW / 2, roofL, sideWinH, 'rgba(56, 189, 248, 0.14)');

    const mirrorX = roofX + roofL * 0.25;
    drawDeformedLine(mirrorX, -cabinW / 2, mirrorX - 1.0, -halfW - 2.5, '#0f172a', 1.0);
    drawDeformedRect(mirrorX - 2.2, -halfW - 3.2, 2.4, 1.4, '#1e293b');
    drawDeformedLine(mirrorX, cabinW / 2, mirrorX - 1.0, halfW + 2.5, '#0f172a', 1.0);
    drawDeformedRect(mirrorX - 2.2, halfW + 1.8, 2.4, 1.4, '#1e293b');

    // Cab Entry Footsteps
    drawDeformedRect(cabinX - cabinL * 0.24, -halfW + 0.2, cabinL * 0.50, 1.5, '#334155');
    drawDeformedRect(cabinX - cabinL * 0.24, halfW - 1.7, cabinL * 0.50, 1.5, '#334155');

    // Rear cab wall
    const rWsX1 = cabinX - cabinL / 2;
    drawDeformedLine(rWsX1, -cabinW / 2 + 0.8, rWsX1, cabinW / 2 - 0.8, '#0f172a', 1.5);
    drawDeformedRect(rWsX1 + 0.4, -cabinW * 0.22, 0.8, cabinW * 0.44, 'rgba(56, 189, 248, 0.16)');

    return;
  }

  // =========================================================================
  // 5F-3. ZIL-130 HOODED TRUCK CABIN (ЗИЛ-130 / ЗИЛ-131 / ЗИЛ-133Г2)
  // =========================================================================
  const isZil130TruckCab = resolvedTruckForCab ? resolvedTruckForCab.platform === 'zil130' : (type === 'truck_zil_dump');
  if (isZil130TruckCab) {
    const hoodX1 = cabinX + cabinL / 2;
    const hoodX2 = halfL - fc - 0.4;
    const hoodW = halfW * 1.34;
    const fenderW = halfW * 2 - 1.2;
    const bodyId = resolvedTruckForCab?.body.id;
    const isEmergency = bodyId === 'body_fire_pumper' || bodyId === 'body_fire_ladder' || bodyId === 'body_fire_rescue';
    const cabColor = isEmergency ? '#dc2626' : (car.color || '#0284c7');
    const roofColor = isEmergency ? '#dc2626' : (car.roofColor || '#f8fafc');

    // Front Fender Wings (Скругленные раздутые крылья ЗИЛ-130 над передними колесами)
    drawDeformedRect(hoodX1 - 0.8, -fenderW / 2, hoodX2 - hoodX1 + 0.8, fenderW, cabColor);
    drawDeformedLine(hoodX1 + 1.5, -fenderW / 2 + 0.6, hoodX2 - 3, -fenderW / 2 + 0.6, 'rgba(0,0,0,0.45)', 1.0);
    drawDeformedLine(hoodX1 + 1.5, fenderW / 2 - 0.6, hoodX2 - 3, fenderW / 2 - 0.6, 'rgba(0,0,0,0.45)', 1.0);
    // Fender-to-hood valley seams
    drawDeformedLine(hoodX1, -hoodW / 2, hoodX2 - 0.8, -hoodW / 2, 'rgba(0,0,0,0.42)', 0.9);
    drawDeformedLine(hoodX1, hoodW / 2, hoodX2 - 0.8, hoodW / 2, 'rgba(0,0,0,0.42)', 0.9);

    // Recessed Engine Bay Cavity when open/buckled/detached (ZIL-130 hood renders natively in renderArchetypeHoodLayer)
    if (isVehicleHoodVisualOpenOrBuckled(car)) {
      drawDeformedRect(hoodX1 + 0.25, -hoodW * 0.46, hoodX2 - hoodX1 - 0.85, hoodW * 0.92, '#0b0f17');
    }

    // Vintage amber teardrop/round clearance/indicator lamps (ПФ-101) mounted ON TOP of the front fenders
    const pfX = (hoodX1 + hoodX2) * 0.52;
    [-fenderW / 2 + 1.8, fenderW / 2 - 1.8].forEach(pfY => {
      drawDeformedCircle(pfX, pfY, 1.3, '#0f172a');
      drawDeformedCircle(pfX, pfY, 1.0, '#cbd5e1');
      drawDeformedCircle(pfX, pfY, 0.75, '#f59e0b');
      drawDeformedCircle(pfX, pfY, 0.3, '#fef08a');
    });

    // Chrome hood hold-down latches (хромированные замки капота ЗИЛ)
    drawDeformedRect(hoodX1 + 1.2, -hoodW / 2 - 0.4, 1.2, 0.8, '#e2e8f0');
    drawDeformedRect(hoodX1 + 1.2, hoodW / 2 - 0.4, 1.2, 0.8, '#e2e8f0');

    // White radiator grille top edge & Hood Nose Leading Edge
    drawDeformedRect(hoodX2 - 0.8, -hoodW / 2 + 0.8, 0.8, hoodW - 1.6, '#f8fafc');
    drawDeformedLine(hoodX2, -fenderW / 2 + 0.8, hoodX2, fenderW / 2 - 0.8, 'rgba(0,0,0,0.38)', 0.8);

    // Stamped Heavy Channel Steel Front Bumper with curved wrap-around ends
    const bumperX = hoodX2 - 0.2;
    drawDeformedRect(bumperX, -halfW + 0.4, 1.8, halfW * 2 - 0.8, '#1e293b');
    drawDeformedLine(bumperX + 0.2, -halfW + 0.8, bumperX + 0.2, halfW - 0.8, '#475569', 0.8);
    drawDeformedLine(bumperX, -halfW + 0.4, bumperX - 1.2, -halfW + 0.8, '#1e293b', 1.6);
    drawDeformedLine(bumperX, halfW - 0.4, bumperX - 1.2, halfW - 0.8, '#1e293b', 1.6);
    drawDeformedRect(bumperX + 0.2, -halfW * 0.72, 1.2, halfW * 0.36, '#334155');
    drawDeformedRect(bumperX + 0.2, halfW * 0.36, 1.2, halfW * 0.36, '#334155');
    drawDeformedRect(bumperX + 1.3, -halfW * 0.38, 1.3, 1.5, '#cbd5e1');
    drawDeformedRect(bumperX + 1.3, halfW * 0.38 - 1.5, 1.3, 1.5, '#cbd5e1');
    drawDeformedRect(bumperX + 0.6, -1.5, 0.8, 3.0, '#0f172a');
    drawDeformedRect(bumperX + 1.2, -2.5, 0.5, 5.0, '#f8fafc');

    // Rounded Cabin Base & Iconic White Roof (Двухцветная кабина ЗИЛ-130)
    drawDeformedRect(cabinX - cabinL / 2, -cabinW / 2, cabinL, cabinW, '#0f172a');

    const roofL = cabinL * 0.66;
    const roofW = cabinW * 0.88;
    const roofX = cabinX + cabinL * 0.03;
    drawDeformedRect(roofX - roofL / 2, -roofW / 2, roofL, roofW, roofColor);

    // Three stamped transverse roof stiffener ribs
    [-roofW * 0.28, 0, roofW * 0.28].forEach(ry => {
      drawDeformedLine(roofX - roofL / 2 + 1.2, ry, roofX + roofL / 2 - 1.2, ry, 'rgba(0,0,0,0.18)', 0.8);
      drawDeformedLine(roofX - roofL / 2 + 1.2, ry + 0.5, roofX + roofL / 2 - 1.2, ry + 0.5, 'rgba(255,255,255,0.4)', 0.6);
    });

    // Rectangular roof ventilation hatch
    const hatchX = roofX - roofL * 0.08;
    drawDeformedRect(hatchX - 1.8, -2.4, 3.6, 4.8, 'rgba(0,0,0,0.12)');
    drawDeformedLine(hatchX - 1.8, -2.4, hatchX + 1.8, -2.4, 'rgba(0,0,0,0.25)', 0.8);
    drawDeformedLine(hatchX - 1.8, 2.4, hatchX + 1.8, 2.4, 'rgba(0,0,0,0.25)', 0.8);
    drawDeformedLine(hatchX + 1.8, -2.4, hatchX + 1.8, 2.4, 'rgba(0,0,0,0.25)', 0.8);


    // Road Train Marker Lights (3 оранжевых фонарика «автопоезд» на крыше ЗИЛ-130)
    const rtZil130 = getRoadTrainLightAnchors(car, cabinX, cabinL);
    if (rtZil130) {
      const markerX = rtZil130.x;
      const isTrainOn = Boolean(car.roadTrainLightsOn) && Boolean(car.engineState?.ignition || car.engineState?.engineRunning || car.positionLightsOn || car.headlightsOn);
      const mLens = isTrainOn ? '#f59e0b' : '#78350f';
      const mCore = isTrainOn ? '#fef08a' : '#451a03';
      rtZil130.offsetsY.forEach(my => {
        drawDeformedRect(markerX - 0.6, my - 0.45, 1.2, 0.9, '#0f172a');
        drawDeformedRect(markerX - 0.4, my - 0.3, 0.8, 0.6, mLens);
        if (isTrainOn) {
          drawDeformedCircle(markerX, my, 0.3, mCore);
        }
      });
    }

    // Roof lightbars & beacons are now rendered via independent roofLightbarId modifier

    // Panoramic Curved Wrap-Around Front Windshield
    const fWsX1 = roofX + roofL / 2;
    const fWsX2 = cabinX + cabinL / 2;
    drawDeformedRect(fWsX1, -cabinW / 2 + 0.6, fWsX2 - fWsX1, cabinW - 1.2, 'rgba(56, 189, 248, 0.24)');
    drawDeformedLine(fWsX1, -cabinW / 2 + 0.6, fWsX1, cabinW / 2 - 0.6, '#0f172a', 1.0);
    drawDeformedLine(fWsX2, -cabinW / 2 + 0.6, fWsX2, cabinW / 2 - 0.6, '#0f172a', 1.0);
    drawDeformedLine(fWsX1 + 0.8, -cabinW / 2 + 1.2, fWsX2 - 0.8, cabinW / 2 - 1.2, 'rgba(255, 255, 255, 0.35)', 1.2);
    drawDeformedLine(fWsX1 + 0.8, -cabinW * 0.26, fWsX2 - 0.6, -cabinW * 0.06, '#0f172a', 1.0);
    drawDeformedLine(fWsX1 + 0.8, cabinW * 0.06, fWsX2 - 0.6, cabinW * 0.26, '#0f172a', 1.0);

    // Side Door Windows, Quarter-Lights & Tubular Bracket Mirrors
    const sideWinH = (cabinW - roofW) / 2 - 0.4;
    drawDeformedRect(roofX - roofL / 2, -cabinW / 2 + 0.4, roofL, sideWinH, 'rgba(56, 189, 248, 0.14)');
    drawDeformedRect(roofX - roofL / 2, roofW / 2, roofL, sideWinH, 'rgba(56, 189, 248, 0.14)');
    drawDeformedLine(roofX + roofL * 0.18, -cabinW / 2 + 0.4, roofX + roofL * 0.18, -cabinW / 2 + 0.4 + sideWinH, '#0f172a', 0.8);
    drawDeformedLine(roofX + roofL * 0.18, roofW / 2, roofX + roofL * 0.18, roofW / 2 + sideWinH, '#0f172a', 0.8);

    drawDeformedRect(roofX - roofL * 0.22, -cabinW / 2 - 0.4, 2.0, 0.6, '#cbd5e1');
    drawDeformedRect(roofX - roofL * 0.22, cabinW / 2 - 0.2, 2.0, 0.6, '#cbd5e1');

    const mirrorX = roofX + roofL * 0.24;
    drawDeformedLine(mirrorX, -cabinW / 2, mirrorX - 1.2, -halfW - 2.6, '#1e293b', 1.1);
    drawDeformedLine(mirrorX - 1.8, -cabinW / 2, mirrorX - 1.2, -halfW - 2.6, '#1e293b', 0.8);
    drawDeformedRect(mirrorX - 2.5, -halfW - 3.4, 2.6, 1.5, '#0f172a');
    drawDeformedRect(mirrorX - 2.3, -halfW - 3.2, 2.2, 1.1, 'rgba(56, 189, 248, 0.2)');
    drawDeformedLine(mirrorX, cabinW / 2, mirrorX - 1.2, halfW + 2.6, '#1e293b', 1.1);
    drawDeformedLine(mirrorX - 1.8, cabinW / 2, mirrorX - 1.2, halfW + 2.6, '#1e293b', 0.8);
    drawDeformedRect(mirrorX - 2.5, halfW + 1.9, 2.6, 1.5, '#0f172a');
    drawDeformedRect(mirrorX - 2.3, halfW + 2.1, 2.2, 1.1, 'rgba(56, 189, 248, 0.2)');

    // Cab Entry Side Footsteps with perforated steel treads
    drawDeformedRect(cabinX - cabinL * 0.24, -halfW + 0.2, cabinL * 0.52, 1.5, '#334155');
    drawDeformedRect(cabinX - cabinL * 0.24, halfW - 1.7, cabinL * 0.52, 1.5, '#334155');
    for (let st = cabinX - cabinL * 0.20; st <= cabinX + cabinL * 0.20; st += 2.0) {
      drawDeformedLine(st, -halfW + 0.4, st, -halfW + 1.5, '#0f172a', 0.6);
      drawDeformedLine(st, halfW - 1.5, st, halfW - 0.4, '#0f172a', 0.6);
    }

    // Rear cab wall with small rectangular rear window
    const rWsX1 = cabinX - cabinL / 2;
    drawDeformedLine(rWsX1, -cabinW / 2 + 0.8, rWsX1, cabinW / 2 - 0.8, '#0f172a', 1.5);
    drawDeformedRect(rWsX1 + 0.4, -cabinW * 0.22, 0.8, cabinW * 0.44, 'rgba(56, 189, 248, 0.16)');
    drawDeformedLine(rWsX1 + 0.4, -cabinW * 0.22, rWsX1 + 0.4, cabinW * 0.22, '#0f172a', 0.8);

    return;
  }

  // =========================================================================
  // 5G. KAMAZ CAB-OVER TRUCK CABIN (КАМАЗ-5320 / 5511 / 5410 / 4310 / 6520)
  // =========================================================================
  const isKamazCabOver = resolvedTruckForCab ? resolvedTruckForCab.platform === 'kamaz' : (type === 'truck_semi');
  if (isKamazCabOver) {
    const bodyId = resolvedTruckForCab?.body.id;
    const isEmergency = bodyId === 'body_fire_pumper' || bodyId === 'body_fire_ladder' || bodyId === 'body_fire_rescue';
    const cabColor = isEmergency ? '#dc2626' : (car.color || '#d94e16');
    const hasSleeper = resolvedTruckForCab
      ? (resolvedTruckForCab.frame.id === 'frm_kamaz_5410_semi' || bodyId === 'body_fifth_wheel')
      : (type === 'truck_semi');

    // 1. Cab Base (Rectangular cab-over-engine shell)
    drawDeformedRect(cabinX - cabinL / 2, -cabinW / 2, cabinL, cabinW, '#0f172a');

    // 2. Roof Panel (Classic Kamaz ribbed roof, extended if sleeper cab)
    const roofL = cabinL * (hasSleeper ? 0.74 : 0.70);
    const roofW = cabinW * 0.90;
    const roofX = cabinX + cabinL * (hasSleeper ? 0.04 : 0.08);
    drawDeformedRect(roofX - roofL / 2, -roofW / 2, roofL, roofW, isEmergency ? '#dc2626' : (car.roofColor || cabColor));

    // Sleeper berth seam if sleeper cab is fitted
    if (hasSleeper) {
      const sleeperSeamX = roofX - roofL * 0.16;
      drawDeformedLine(sleeperSeamX, -roofW / 2 + 0.4, sleeperSeamX, roofW / 2 - 0.4, 'rgba(0,0,0,0.4)', 0.9);
      drawDeformedLine(sleeperSeamX + 0.5, -roofW / 2 + 0.4, sleeperSeamX + 0.5, roofW / 2 - 0.4, 'rgba(255,255,255,0.2)', 0.6);
    }

    // 3. Kamaz distinctive longitudinal ribbed roof stamps
    [-roofW * 0.35, -roofW * 0.12, roofW * 0.12, roofW * 0.35].forEach(ry => {
      drawDeformedLine(roofX - roofL / 2 + 1, ry, roofX + roofL / 2 - 1, ry, 'rgba(0,0,0,0.26)', 1.0);
      drawDeformedLine(roofX - roofL / 2 + 1, ry + 0.45, roofX + roofL / 2 - 1, ry + 0.45, 'rgba(255,255,255,0.2)', 0.6);
    });

    // 4. Dual square roof ventilation hatches (Лючки вентиляции крыши КАМАЗ)
    const ventX = roofX + roofL * 0.12;
    drawDeformedRect(ventX - 1.4, -roofW * 0.30, 2.6, 2.8, 'rgba(0,0,0,0.16)');
    drawDeformedRect(ventX - 1.4, roofW * 0.30 - 2.8, 2.6, 2.8, 'rgba(0,0,0,0.16)');

    // Roof lightbars & beacons are now rendered via independent roofLightbarId modifier

    // 5. Flat steep 2-piece windshield with center divider bar
    const fWsX1 = roofX + roofL / 2;
    const fWsX2 = cabinX + cabinL / 2;
    drawDeformedRect(fWsX1, -cabinW / 2 + 0.8, fWsX2 - fWsX1, cabinW - 1.6, 'rgba(56, 189, 248, 0.22)');
    drawDeformedLine(fWsX1, 0, fWsX2, 0, '#0f172a', 1.3);
    drawDeformedLine(fWsX1 + 1.0, -cabinW * 0.30, fWsX2 - 0.4, -cabinW * 0.05, '#0f172a', 1.1);
    drawDeformedLine(fWsX1 + 1.0, cabinW * 0.30, fWsX2 - 0.4, cabinW * 0.05, '#0f172a', 1.1);

    // 6. External Front Sun Visor & Cab Front Grab Handles
    drawDeformedRect(fWsX1 - 0.9, -cabinW / 2 + 0.4, 1.1, cabinW - 0.8, '#1e293b');

    // 7. Side Windows
    const sideWinH = (cabinW - roofW) / 2 - 0.4;
    const winLen = hasSleeper ? roofL * 0.68 : roofL;
    const winStartX = roofX + roofL / 2 - winLen;
    drawDeformedRect(winStartX, -cabinW / 2 + 0.4, winLen, sideWinH, 'rgba(56, 189, 248, 0.14)');
    drawDeformedRect(winStartX, roofW / 2, winLen, sideWinH, 'rgba(56, 189, 248, 0.14)');

    // 8. Extended Kamaz Bracket Mirrors
    const mirrorX = fWsX1 - 1.2;
    drawDeformedLine(mirrorX, -cabinW / 2, mirrorX, -halfW - 3.2, '#0f172a', 1.2);
    drawDeformedRect(mirrorX - 1.4, -halfW - 4.2, 2.8, 1.8, '#1e293b');
    drawDeformedLine(mirrorX, cabinW / 2, mirrorX, halfW + 3.2, '#0f172a', 1.2);
    drawDeformedRect(mirrorX - 1.4, halfW + 2.4, 2.8, 1.8, '#1e293b');

    // 9. Authentic Kamaz Front Nose, Radiator Grille & Corner Wind Deflectors
    const grilleX = fWsX2 - 0.2;
    const grilleW = cabinW * 0.64;
    drawDeformedRect(grilleX - 1.1, -grilleW / 2, 1.3, grilleW, isEmergency ? '#f8fafc' : '#f1f5f9');
    drawDeformedLine(grilleX - 0.7, -grilleW * 0.42, grilleX - 0.7, grilleW * 0.42, '#0f172a', 0.8);
    drawDeformedLine(grilleX - 0.2, -grilleW * 0.38, grilleX - 0.2, grilleW * 0.38, '#0f172a', 0.8);
    drawDeformedRect(grilleX - 0.8, -1.8, 0.9, 3.6, '#0f172a');

    // Aerodynamic corner wind deflectors (боковые щитки-дефлекторы КАМАЗ)
    drawDeformedRect(grilleX - 1.5, -cabinW / 2 + 0.4, 1.5, 2.0, cabColor);
    drawDeformedLine(grilleX - 1.5, -cabinW / 2 + 0.4, grilleX, -cabinW / 2 + 0.4, '#0f172a', 0.8);
    drawDeformedRect(grilleX - 1.5, cabinW / 2 - 2.4, 1.5, 2.0, cabColor);
    drawDeformedLine(grilleX - 1.5, cabinW / 2 - 0.4, grilleX, cabinW / 2 - 0.4, '#0f172a', 0.8);

    // 10. Heavy stamped steel front bumper with headlights & towing shackles
    const bumperX = fWsX2 + 0.8;
    drawDeformedRect(bumperX - 0.8, -halfW * 0.92, 1.9, halfW * 1.84, isEmergency ? '#dc2626' : '#1e293b');
    drawDeformedRect(bumperX + 0.3, -halfW * 0.78, 0.8, 3.0, '#fef08a');
    drawDeformedRect(bumperX + 0.3, halfW * 0.78 - 3.0, 0.8, 3.0, '#fef08a');
    drawDeformedRect(bumperX + 0.3, -halfW * 0.90, 0.8, 1.6, '#f59e0b');
    drawDeformedRect(bumperX + 0.3, halfW * 0.90 - 1.6, 0.8, 1.6, '#f59e0b');
    drawDeformedRect(bumperX + 0.4, -3.8, 0.9, 1.5, '#cbd5e1');
    drawDeformedRect(bumperX + 0.4, 2.3, 0.9, 1.5, '#cbd5e1');

    // 11. Road Train Marker Lights (3 оранжевых фонарика «автопоезд» на крыше)
    const rtKamaz = getRoadTrainLightAnchors(car, cabinX, cabinL);
    if (rtKamaz) {
      const markerX = rtKamaz.x;
      const isTrainOn = Boolean(car.roadTrainLightsOn) && Boolean(car.engineState?.ignition || car.engineState?.engineRunning || car.positionLightsOn || car.headlightsOn);
      const mBody = '#1c1917';
      const mLens = isTrainOn ? '#f59e0b' : '#78350f';
      const mCore = isTrainOn ? '#fef08a' : '#451a03';
      rtKamaz.offsetsY.forEach(my => {
        drawDeformedRect(markerX - 0.7, my - 0.5, 1.4, 1.0, mBody);
        drawDeformedRect(markerX - 0.5, my - 0.35, 1.0, 0.7, mLens);
        if (isTrainOn) {
          drawDeformedCircle(markerX, my, 0.3, mCore);
        }
      });
    }

    // 12. Right-side behind-cab air intake snorkel stack (воздухозаборник КАМАЗ за кабиной)
    const snorkelX = cabinX - cabinL / 2 - 1.0;
    const snorkelY = cabinW / 2 - 2.2;
    drawDeformedRect(snorkelX - 0.9, snorkelY - 1.4, 1.8, 2.8, '#1e293b');
    drawDeformedCircle(snorkelX, snorkelY, 1.1, '#0f172a');
    drawDeformedCircle(snorkelX, snorkelY, 0.5, '#475569');

    // Rear cab wall shutline
    const rWsX1 = cabinX - cabinL / 2;
    drawDeformedLine(rWsX1, -cabinW / 2 + 0.6, rWsX1, cabinW / 2 - 0.6, '#0f172a', 1.4);

    return;
  }

  // =========================================================================
  // 6. DEFAULT / SUVS / HATCHBACKS / CROSSOVERS / SPORTS
  // =========================================================================
  drawDeformedRect(cabinX - cabinL / 2, -cabinW / 2, cabinL, cabinW, '#0f172a');

  const isHatch = type === 'hatchback' || type === 'hatch_hot' || type === 'compact_matiz' || 
                  type === 'liftback_tavria' || type === 'hatch_samara' || type === 'micro_car' || type === 'retro_bubble';
  const isSUV = type === 'suv' || type === 'suv_luxury' || type === 'suv_classic_box' || type === 'crossover_compact' || type === 'offroad_hardcore';

  const roofL = isSUV ? cabinL * 0.74 : (type === 'compact_matiz' ? cabinL * 0.68 : (isHatch ? cabinL * 0.62 : cabinL * 0.66));
  const roofW = cabinW * 0.82;
  const roofX = isSUV ? (cabinX - cabinL * 0.02) : (cabinX + cabinL * 0.02);

  drawDeformedRect(roofX - roofL / 2, -roofW / 2, roofL, roofW, car.roofColor || car.color);

  // Matiz black roof rails
  if (type === 'compact_matiz') {
    drawDeformedLine(roofX - roofL / 2 + 1, -roofW / 2 + 0.6, roofX + roofL / 2 - 1, -roofW / 2 + 0.6, '#0f172a', 1.2);
    drawDeformedLine(roofX - roofL / 2 + 1, roofW / 2 - 0.6, roofX + roofL / 2 - 1, roofW / 2 - 0.6, '#0f172a', 1.2);
  }

  // Front Windshield
  const fWsX1 = roofX + roofL / 2;
  const fWsX2 = cabinX + cabinL / 2;
  drawDeformedRect(fWsX1, -cabinW / 2 + 1, fWsX2 - fWsX1, cabinW - 2, 'rgba(56, 189, 248, 0.16)');
  drawDeformedLine(fWsX1 + 1, -cabinW / 2 + 2, fWsX2 - 1, cabinW / 2 - 2, 'rgba(255, 255, 255, 0.25)', 1.2);

  // Single center wiper for Tavria (iconic design detail)
  if (type === 'liftback_tavria') {
    drawDeformedLine(fWsX1 + 0.5, 0, fWsX2 - 0.5, 2.0, '#0f172a', 1.2);
  }

  // Rear Windshield
  const rWsX1 = cabinX - cabinL / 2;
  const rWsX2 = roofX - roofL / 2;
  drawDeformedRect(rWsX1, -cabinW / 2 + 1, rWsX2 - rWsX1, cabinW - 2, 'rgba(56, 189, 248, 0.14)');
  drawDeformedLine(rWsX1 + 1, -cabinW / 4, rWsX2 - 1, cabinW / 4, 'rgba(255, 255, 255, 0.15)', 1.2);

  // Rear spoiler & wiper for Samara and Tavria
  if (type === 'hatch_samara') {
    // Aerodynamic black roof spoiler on rear tailgate
    drawDeformedRect(roofX - roofL / 2 - 1.2, -roofW / 2, 1.4, roofW, '#1e293b');
    // Rear wiper
    drawDeformedLine(rWsX1 + 0.5, 0, rWsX2 - 0.5, -2.5, '#0f172a', 0.8);
    // Side body protection rub-strips
    drawDeformedLine(cabinX - cabinL * 0.4, -halfW + 0.4, cabinX + cabinL * 0.4, -halfW + 0.4, '#0f172a', 1.0);
    drawDeformedLine(cabinX - cabinL * 0.4, halfW - 0.4, cabinX + cabinL * 0.4, halfW - 0.4, '#0f172a', 1.0);
  } else if (type === 'liftback_tavria') {
    // Small black rubber lip spoiler on liftback edge
    drawDeformedRect(rWsX1 - 1.0, -roofW * 0.44, 1.0, roofW * 0.88, '#1e293b');
  } else if (type === 'compact_matiz') {
    // Rear wiper and high brake light
    drawDeformedLine(rWsX1 + 0.5, 0, rWsX2 - 0.5, 1.8, '#0f172a', 0.8);
    drawDeformedRect(roofX - roofL / 2 - 0.4, -1.2, 0.8, 2.4, '#ef4444');
  }

  // Side Windows
  const sideWinH = (cabinW - roofW) / 2 - 0.5;
  drawDeformedRect(roofX - roofL / 2, -cabinW / 2 + 0.5, roofL, sideWinH, 'rgba(56, 189, 248, 0.08)');
  drawDeformedRect(roofX - roofL / 2, roofW / 2, roofL, sideWinH, 'rgba(56, 189, 248, 0.08)');
}

function makeDeformedPrimitives(ctx: CanvasRenderingContext2D, deform: DeformFn) {
  const rect = (x: number, y: number, w: number, h: number, fill: string | CanvasGradient) => {
    const p1 = deform(x, y);
    const p2 = deform(x + w, y);
    const p3 = deform(x + w, y + h);
    const p4 = deform(x, y + h);
    ctx.beginPath();
    ctx.moveTo(p1[0], p1[1]);
    ctx.lineTo(p2[0], p2[1]);
    ctx.lineTo(p3[0], p3[1]);
    ctx.lineTo(p4[0], p4[1]);
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  const line = (x1: number, y1: number, x2: number, y2: number, stroke: string, width = 1.0) => {
    const p1 = deform(x1, y1);
    const p2 = deform(x2, y2);
    ctx.beginPath();
    ctx.moveTo(p1[0], p1[1]);
    ctx.lineTo(p2[0], p2[1]);
    ctx.strokeStyle = stroke;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  const circle = (cx: number, cy: number, r: number, fill: string) => {
    const [px, py] = deform(cx, cy);
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
  };
  return { rect, line, circle };
}

/**
 * Renders the native articulated hood layer for legacy / configurable truck archetypes
 * (GAZ-53, ZIL-4331, ZIL-130, KAMAZ cab-over, and fallback archetypes) — and dispatches
 * cleanly to bespoke redrawn model hood renderers when called via unified pipeline.
 */
export function renderVehicleNativeHoodLayer(vCtx: VehicleRenderContext): void {
  const { car } = vCtx;
  if (isNewFictionalVehicle(car.type)) {
    renderNewVehicleHood(vCtx);
    return;
  }
  if (isRedrawnMotorcycle(car.type)) return;
  if (isRedrawnGazelle(car.type)) {
    renderGazelleHoodLayer(vCtx);
    return;
  }
  if (isRedrawnPassengerCar(car.type)) {
    renderPassengerCarHoodLayer(vCtx);
    return;
  }
  if (isRedrawnVanBus(car.type)) {
    renderVanBusHoodLayer(vCtx);
    return;
  }
  if (isRedrawnHeavyEquipment(car.type)) {
    renderHeavyEquipmentHoodLayer(vCtx);
    return;
  }
  renderArchetypeHoodLayer(vCtx);
}

/**
 * Renders the native articulated hood for configurable legacy truck platforms (GAZ-53,
 * ZIL-4331, ZIL-130, KAMAZ cabover) and any non-redrawn fallback archetypes.
 */
export function renderArchetypeHoodLayer(vCtx: VehicleRenderContext): void {
  const { ctx, car, halfL, halfW, fc, rc, cabinX, cabinL, cabinW, deform } = vCtx;
  const type = car.type || 'sedan';
  const resolvedTruckForCab = resolveVehicleTruckFrameAndBody(car);

  // 1. GAZ-53 HOODED TRUCK
  const isGaz53TruckCab = resolvedTruckForCab ? resolvedTruckForCab.platform === 'gaz53' : (type === 'truck_flatbed');
  if (isGaz53TruckCab) {
    const hoodX1 = cabinX + cabinL / 2;
    const hoodX2 = halfL - fc - 0.5;
    const hoodW = halfW * 1.32;
    const bodyId = resolvedTruckForCab?.body.id;
    const isEmergency = bodyId === 'body_fire_pumper' || bodyId === 'body_fire_ladder' || bodyId === 'body_fire_rescue';
    const cabColor = isEmergency ? '#dc2626' : (car.color || '#0284c7');

    if (car.damage?.hoodDetached) {
      drawDetachedHoodHingeStubs(ctx, deform, hoodX1, hoodW * 0.5);
      return;
    }

    const hoodDeform = createArticulatedHoodDeform(car, deform, hoodX1, hoodX2);
    const { rect, line } = makeDeformedPrimitives(ctx, hoodDeform);
    drawNativeHoodUnderEffects(ctx, car, deform, hoodDeform, hoodX1, hoodX2, hoodW * 0.5, hoodW * 0.5);

    rect(hoodX1, -hoodW / 2, hoodX2 - hoodX1, hoodW, cabColor);
    line(hoodX1 + 0.5, 0, hoodX2 - 0.6, 0, 'rgba(255,255,255,0.34)', 1.2);
    line(hoodX1 + 0.5, 0.6, hoodX2 - 0.6, 0.6, 'rgba(0,0,0,0.28)', 0.8);
    line(hoodX1, -hoodW / 2 + 0.5, hoodX1, hoodW / 2 - 0.5, 'rgba(0,0,0,0.55)', 1.0);
    const louverX1 = hoodX1 + 2.4;
    const louverX2 = hoodX2 - 3.2;
    [-hoodW / 2 + 1.2, hoodW / 2 - 1.2].forEach((ly) => {
      line(louverX1, ly, louverX2, ly, 'rgba(0,0,0,0.38)', 0.9);
      line(louverX1, ly + 0.7, louverX2, ly + 0.7, 'rgba(255,255,255,0.2)', 0.6);
    });

    drawNativeHoodOverEffects(ctx, car, hoodDeform, hoodX1, hoodX2, hoodW * 0.5, hoodW * 0.5, cabColor);
    return;
  }

  // 2. ZIL-4331 ANGULAR HOODED TRUCK
  const isZil4331TruckCab = resolvedTruckForCab ? resolvedTruckForCab.platform === 'zil4331' : (type === 'truck_water');
  if (isZil4331TruckCab) {
    const hoodX1 = cabinX + cabinL / 2;
    const hoodX2 = halfL - fc - 0.5;
    const hoodW = halfW * 1.48;
    const bodyId = resolvedTruckForCab?.body.id;
    const isEmergency = bodyId === 'body_fire_pumper' || bodyId === 'body_fire_ladder' || bodyId === 'body_fire_rescue';
    const cabColor = isEmergency ? '#dc2626' : (car.color || '#0284c7');

    if (car.damage?.hoodDetached) {
      drawDetachedHoodHingeStubs(ctx, deform, hoodX1, hoodW * 0.5);
      return;
    }

    const hoodDeform = createArticulatedHoodDeform(car, deform, hoodX1, hoodX2);
    const { rect, line } = makeDeformedPrimitives(ctx, hoodDeform);
    drawNativeHoodUnderEffects(ctx, car, deform, hoodDeform, hoodX1, hoodX2, hoodW * 0.5, hoodW * 0.5);

    rect(hoodX1, -hoodW / 2, hoodX2 - hoodX1, hoodW, cabColor);
    line(hoodX1, 0, hoodX2 - 1.2, 0, 'rgba(0,0,0,0.35)', 1.0);
    line(hoodX1, 0.5, hoodX2 - 1.2, 0.5, 'rgba(255,255,255,0.22)', 0.7);
    rect(hoodX1 + 2.0, hoodW * 0.16, 3.4, 2.2, '#1e293b');
    line(hoodX1, -hoodW / 2 + 0.4, hoodX1, hoodW / 2 - 0.4, 'rgba(0,0,0,0.55)', 1.1);

    drawNativeHoodOverEffects(ctx, car, hoodDeform, hoodX1, hoodX2, hoodW * 0.5, hoodW * 0.5, cabColor);
    return;
  }

  // 3. ZIL-130 HOODED TRUCK
  const isZil130TruckCab = resolvedTruckForCab ? resolvedTruckForCab.platform === 'zil130' : (type === 'truck_zil_dump');
  if (isZil130TruckCab) {
    const hoodX1 = cabinX + cabinL / 2;
    const hoodX2 = halfL - fc - 0.4;
    const hoodW = halfW * 1.34;
    const bodyId = resolvedTruckForCab?.body.id;
    const isEmergency = bodyId === 'body_fire_pumper' || bodyId === 'body_fire_ladder' || bodyId === 'body_fire_rescue';
    const cabColor = isEmergency ? '#dc2626' : (car.color || '#0284c7');

    if (car.damage?.hoodDetached) {
      drawDetachedHoodHingeStubs(ctx, deform, hoodX1, hoodW * 0.5);
      return;
    }

    const hoodDeform = createArticulatedHoodDeform(car, deform, hoodX1, hoodX2);
    const { rect, line } = makeDeformedPrimitives(ctx, hoodDeform);
    drawNativeHoodUnderEffects(ctx, car, deform, hoodDeform, hoodX1, hoodX2, hoodW * 0.5, hoodW * 0.5);

    rect(hoodX1, -hoodW / 2, hoodX2 - hoodX1, hoodW, cabColor);
    line(hoodX1 + 0.5, 0, hoodX2 - 0.6, 0, 'rgba(255,255,255,0.4)', 1.2);
    line(hoodX1 + 0.5, 0.6, hoodX2 - 0.6, 0.6, 'rgba(0,0,0,0.25)', 0.8);
    line(hoodX1, -hoodW / 2 + 0.4, hoodX1, hoodW / 2 - 0.4, 'rgba(0,0,0,0.55)', 1.0);
    const louverX1 = hoodX1 + 2.2;
    const louverX2 = hoodX2 - 2.8;
    [-hoodW / 2 + 1.1, hoodW / 2 - 1.1].forEach((ly) => {
      line(louverX1, ly, louverX2, ly, 'rgba(0,0,0,0.38)', 0.9);
      line(louverX1, ly + 0.7, louverX2, ly + 0.7, 'rgba(255,255,255,0.22)', 0.7);
    });

    drawNativeHoodOverEffects(ctx, car, hoodDeform, hoodX1, hoodX2, hoodW * 0.5, hoodW * 0.5, cabColor);
    return;
  }

  // 4. KAMAZ CAB-OVER TRUCK (tilting front cab service panel when open/detached)
  const isKamazCabOver = resolvedTruckForCab ? resolvedTruckForCab.platform === 'kamaz' : (type === 'truck_semi');
  if (isKamazCabOver) {
    if (!isVehicleHoodVisualOpenOrBuckled(car)) return;
    const bay = getEngineBayLayout(car, halfL, halfW, fc, rc, cabinX, cabinL, cabinW);
    const bodyId = resolvedTruckForCab?.body.id;
    const isEmergency = bodyId === 'body_fire_pumper' || bodyId === 'body_fire_ladder' || bodyId === 'body_fire_rescue';
    const cabColor = isEmergency ? '#dc2626' : (car.color || '#d94e16');
    const hingeX = bay.hoodX2;
    const leadX = bay.hoodX1;
    const hw = bay.hoodHalfW;

    if (car.damage?.hoodDetached) {
      drawDetachedHoodHingeStubs(ctx, deform, hingeX, hw);
      return;
    }

    const hoodDeform = createArticulatedHoodDeform(car, deform, hingeX, leadX, { isCabOver: true });
    const { rect, line } = makeDeformedPrimitives(ctx, hoodDeform);
    drawNativeHoodUnderEffects(ctx, car, deform, hoodDeform, hingeX, leadX, hw, hw, { isCabOver: true });

    // KAMAZ ribbed cab deck + front white radiator mask tilting forward on front cab hinges
    rect(leadX, -hw, hingeX - leadX, hw * 2, cabColor);
    [-hw * 0.65, -hw * 0.22, hw * 0.22, hw * 0.65].forEach((ry) => {
      line(leadX + 1.0, ry, hingeX - 1.2, ry, 'rgba(0,0,0,0.28)', 0.9);
      line(leadX + 1.0, ry + 0.45, hingeX - 1.2, ry + 0.45, 'rgba(255,255,255,0.2)', 0.55);
    });
    rect(hingeX - 1.4, -hw * 0.68, 1.3, hw * 1.36, isEmergency ? '#f8fafc' : '#f1f5f9');

    drawNativeHoodOverEffects(ctx, car, hoodDeform, hingeX, leadX, hw, hw, cabColor, { isCabOver: true });
    return;
  }

  // 5. LEGACY FALLBACK ARCHETYPES (non-redrawn tractor / muscle / generic front-engine)
  const bay = getEngineBayLayout(car, halfL, halfW, fc, rc, cabinX, cabinL, cabinW);
  if (bay.zone === 'none') return;
  const isRearHinge = bay.hingeSide === 'rear';
  const hingeX = isRearHinge ? bay.hoodX1 : bay.hoodX2;
  const leadX = isRearHinge ? bay.hoodX2 : bay.hoodX1;
  const hw = bay.hoodHalfW;

  if (car.damage?.hoodDetached) {
    drawDetachedHoodHingeStubs(ctx, deform, hingeX, hw);
    return;
  }

  const hoodDeform = createArticulatedHoodDeform(car, deform, hingeX, leadX);
  const { rect, line, circle } = makeDeformedPrimitives(ctx, hoodDeform);
  const paintCol = car.color || '#64748b';
  const isArticulated = isVehicleHoodVisualOpenOrBuckled(car);

  drawNativeHoodUnderEffects(ctx, car, deform, hoodDeform, hingeX, leadX, hw, hw);

  if (type === 'tractor_mtz82' || type === 'tractor_mtz80' || type === 'tractor_mtz80_old') {
    const hoodX1 = cabinX + cabinL / 2;
    const hoodX2 = halfL - fc - 0.5;
    const hoodW = halfW * 0.70;
    rect(hoodX1, -hoodW / 2, hoodX2 - hoodX1, hoodW, paintCol);
    line(hoodX1, 0, hoodX2 - 1.5, 0, 'rgba(0,0,0,0.3)', 1.0);
    circle(hoodX2 - 2.8, 0, 1.1, '#1e293b');
    circle(hoodX2 - 2.8, 0, 0.5, '#cbd5e1');
  } else {
    if (isArticulated) {
      rect(bay.hoodX1, -hw, bay.hoodX2 - bay.hoodX1, hw * 2, paintCol);
    }
    if (type === 'muscle' || type === 'muscle_classic') {
      line(bay.hoodX1, -2.6, bay.hoodX2 - 1, -2.6, '#ffffff', 2.4);
      line(bay.hoodX1, 2.6, bay.hoodX2 - 1, 2.6, '#ffffff', 2.4);
      renderMuscleBlowerScoop(vCtx, hoodDeform);
    }
    // Crisp panel shutline
    const p1 = hoodDeform(bay.hoodX1, -hw);
    const p2 = hoodDeform(bay.hoodX2, -hw * 0.94);
    const p3 = hoodDeform(bay.hoodX2, hw * 0.94);
    const p4 = hoodDeform(bay.hoodX1, hw);
    ctx.strokeStyle = 'rgba(0,0,0,0.34)';
    ctx.lineWidth = 0.72;
    ctx.beginPath();
    ctx.moveTo(p1[0], p1[1]);
    ctx.lineTo(p2[0], p2[1]);
    ctx.lineTo(p3[0], p3[1]);
    ctx.lineTo(p4[0], p4[1]);
    ctx.stroke();
  }

  drawNativeHoodOverEffects(ctx, car, hoodDeform, hingeX, leadX, hw, hw, paintCol);
}

export function getVehicleBasePolygon(car: Vehicle, halfL: number, halfW: number, fc: number, rc: number, ld: number, rd: number, fld: number, frd: number, rld: number, rrd: number): { x: number; y: number }[] {
  return getVehicleBasePolygonRaw(car, halfL, halfW, fc, rc, ld, rd, fld, frd, rld, rrd);
}

export function isTrailerVehicle(car: Vehicle | { type?: string; isTrailer?: boolean } | null | undefined): boolean {
  if (!car) return false;
  if (car.isTrailer) return true;
  const t = car.type;
  if (!t) return false;
  return t.startsWith('trailer_') || t === 'trailer_barrel' || t === 'trailer_flatbed_2axle';
}

export function isRoadMachinery(type?: string): boolean {
  if (!type) return false;
  return (
    type === 'paver_asphalt_wheeled' ||
    type === 'roller_heavy_tandem' ||
    type === 'roller_compact_sidewalk' ||
    type === 'roller_pneumatic' ||
    type === 'excavator_ek12'
  );
}

export function isMotorcycle(type?: string): boolean {
  if (!type) return false;
  return type.startsWith('moto_') || type === 'moped_soviet';
}

export function isTractorVehicle(type?: string): boolean {
  if (!type) return false;
  return type.startsWith('tractor_');
}

