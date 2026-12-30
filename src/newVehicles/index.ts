/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { DeformVertex } from '../types';
import type { VehicleRenderContext } from '../vehicleArchetypes';
import { getNewVehicleEntry } from './registryData';
import {
  isNewPassengerHoodOpen,
  renderNewPassengerChassis,
  renderNewPassengerHood,
  renderNewPassengerUpper,
  renderNewPassengerWheels,
} from './passengerRenderer';
import {
  renderBespokeModelChassis,
  renderBespokeModelHood,
  renderBespokeModelUpper,
  renderBespokeModelWheels,
} from '../bespokeModels';

export {
  ALL_NEW_FICTIONAL_VEHICLES,
  NEW_VEHICLE_MAP,
  NEW_FICTIONAL_VEHICLE_CONFIGS,
  NEW_FICTIONAL_CAR_TYPES,
  buildNewPassengerBodyPolygon,
  getNewVehicleEntry,
  isNewFictionalVehicle,
  isNewPassengerVehicle,
  hasNewVehicleEngineBay,
  getNewVehicleEngineBayLayoutPure as getNewVehicleEngineBayLayout,
  computeNewVehicleOpticsMountsPure as computeNewVehicleOpticsMounts,
} from './registryData';
export { isNewPassengerHoodOpen };
export type { NewVehicleEntry } from './types';

export function renderNewVehicleWheels(vCtx: VehicleRenderContext): boolean {
  if (renderBespokeModelWheels(vCtx)) return true;
  const entry = getNewVehicleEntry(vCtx.car.type);
  if (!entry || entry.family !== 'passenger') return false;
  renderNewPassengerWheels(vCtx, entry);
  return true;
}

export function renderNewVehicleChassis(
  vCtx: VehicleRenderContext,
  bodyPoly?: { x: number; y: number }[],
  polyDvs?: DeformVertex[]
): boolean {
  if (bodyPoly && renderBespokeModelChassis(vCtx, bodyPoly, polyDvs)) return true;
  const entry = getNewVehicleEntry(vCtx.car.type);
  if (!entry || entry.family !== 'passenger') return false;
  renderNewPassengerChassis(vCtx, entry, bodyPoly, polyDvs);
  return true;
}

export function renderNewVehicleUpper(vCtx: VehicleRenderContext): boolean {
  if (renderBespokeModelUpper(vCtx)) return true;
  const entry = getNewVehicleEntry(vCtx.car.type);
  if (!entry || entry.family !== 'passenger') return false;
  renderNewPassengerUpper(vCtx, entry);
  return true;
}

export function renderNewVehicleHood(vCtx: VehicleRenderContext): boolean {
  if (renderBespokeModelHood(vCtx)) return true;
  const entry = getNewVehicleEntry(vCtx.car.type);
  if (!entry || entry.family !== 'passenger') return false;
  renderNewPassengerHood(vCtx, entry);
  return true;
}
