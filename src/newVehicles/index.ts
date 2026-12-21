/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { VehicleRenderContext } from '../vehicleArchetypes';
import {
  getNewVehicleEntry,
} from './registryData';
import {
  isNewPassengerHoodOpen,
  renderNewPassengerChassis,
  renderNewPassengerHood,
  renderNewPassengerUpper,
  renderNewPassengerWheels,
} from './passengerRenderer';
import {
  renderNewCommercialChassis,
  renderNewCommercialHood,
  renderNewCommercialUpper,
  renderNewCommercialWheels,
} from './commercialRenderer';
import {
  renderNewHeavyChassis,
  renderNewHeavyHood,
  renderNewHeavyUpper,
  renderNewHeavyWheels,
} from './trailersAndHeavyRenderer';
import { renderNewMotoChassis, renderNewMotoUpper } from './motoRenderer';

export {
  ALL_NEW_FICTIONAL_VEHICLES,
  NEW_VEHICLE_MAP,
  NEW_FICTIONAL_VEHICLE_CONFIGS,
  NEW_FICTIONAL_CAR_TYPES,
  getNewVehicleEntry,
  isNewFictionalVehicle,
  isNewPassengerVehicle,
  isNewCommercialVehicle,
  isNewHeavyTrailerVehicle,
  isNewMotoVehicle,
  isNewTractorVehicle,
  isNewTrailerVehicle,
  isNewRoadMachineryVehicle,
  isNewExcavatorVehicle,
  hasNewVehicleEngineBay,
  getNewVehicleEngineBayLayoutPure as getNewVehicleEngineBayLayout,
  computeNewVehicleOpticsMountsPure as computeNewVehicleOpticsMounts,
} from './registryData';
export { isNewPassengerHoodOpen };
export type { NewVehicleEntry } from './types';

export function renderNewVehicleWheels(vCtx: VehicleRenderContext): boolean {
  const entry = getNewVehicleEntry(vCtx.car.type);
  if (!entry) return false;
  if (entry.family === 'passenger') {
    renderNewPassengerWheels(vCtx, entry);
    return true;
  }
  if (entry.family === 'commercial') {
    renderNewCommercialWheels(vCtx, entry);
    return true;
  }
  if (entry.family === 'heavy_trailer') {
    renderNewHeavyWheels(vCtx, entry);
    return true;
  }
  return true;
}

export function renderNewVehicleChassis(vCtx: VehicleRenderContext): boolean {
  const entry = getNewVehicleEntry(vCtx.car.type);
  if (!entry) return false;
  if (entry.family === 'passenger') {
    renderNewPassengerChassis(vCtx, entry);
    return true;
  }
  if (entry.family === 'commercial') {
    renderNewCommercialChassis(vCtx, entry);
    return true;
  }
  if (entry.family === 'heavy_trailer') {
    renderNewHeavyChassis(vCtx, entry);
    return true;
  }
  if (entry.family === 'moto') {
    renderNewMotoChassis(vCtx, entry);
    return true;
  }
  return false;
}

export function renderNewVehicleUpper(vCtx: VehicleRenderContext): boolean {
  const entry = getNewVehicleEntry(vCtx.car.type);
  if (!entry) return false;
  if (entry.family === 'passenger') {
    renderNewPassengerUpper(vCtx, entry);
    return true;
  }
  if (entry.family === 'commercial') {
    renderNewCommercialUpper(vCtx, entry);
    return true;
  }
  if (entry.family === 'heavy_trailer') {
    renderNewHeavyUpper(vCtx, entry);
    return true;
  }
  if (entry.family === 'moto') {
    renderNewMotoUpper(vCtx, entry);
    return true;
  }
  return false;
}

export function renderNewVehicleHood(vCtx: VehicleRenderContext): boolean {
  const entry = getNewVehicleEntry(vCtx.car.type);
  if (!entry) return false;
  if (entry.family === 'passenger') {
    renderNewPassengerHood(vCtx, entry);
    return true;
  }
  if (entry.family === 'commercial') {
    renderNewCommercialHood(vCtx, entry);
    return true;
  }
  if (entry.family === 'heavy_trailer') {
    renderNewHeavyHood(vCtx, entry);
    return true;
  }
  return true;
}
