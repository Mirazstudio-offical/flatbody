/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { DeformVertex, Vehicle } from '../types';
import type { VehicleRenderContext } from '../vehicleArchetypes';
import { CLASSIC_AND_SEDAN_MODELS } from './classicAndSedans';
import { WAGON_HATCH_SPORT_MODELS } from './wagonsHatchesSport';
import {
  BespokeModelDef,
  getBespokeOptics,
  renderBespokeWheels,
} from './utils';

export const BESPOKE_MODELS: BespokeModelDef[] = [
  ...CLASSIC_AND_SEDAN_MODELS,
  ...WAGON_HATCH_SPORT_MODELS,
];

export const BESPOKE_MODEL_MAP: ReadonlyMap<string, BespokeModelDef> = new Map(
  BESPOKE_MODELS.map((m) => [m.type, m])
);

export function isBespokeModel(type: string | undefined | null): boolean {
  if (!type) return false;
  return BESPOKE_MODEL_MAP.has(type);
}

export function getBespokeModelPolygon(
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
): { x: number; y: number }[] | null {
  const def = BESPOKE_MODEL_MAP.get(car.type);
  if (!def) return null;
  return def.buildPolygon(halfL, halfW, fc, rc, ld, rd, fld, frd, rld, rrd);
}

export function renderBespokeModelWheels(vCtx: VehicleRenderContext): boolean {
  const def = BESPOKE_MODEL_MAP.get(vCtx.car.type);
  if (!def) return false;
  renderBespokeWheels(vCtx, def.wheel);
  return true;
}

export function renderBespokeModelChassis(
  vCtx: VehicleRenderContext,
  poly: { x: number; y: number }[],
  polyDvs?: DeformVertex[]
): boolean {
  const def = BESPOKE_MODEL_MAP.get(vCtx.car.type);
  if (!def) return false;
  def.renderChassis(vCtx, poly, polyDvs, getBespokeOptics(vCtx.car, vCtx.nightAlpha));
  return true;
}

export function renderBespokeModelUpper(vCtx: VehicleRenderContext): boolean {
  const def = BESPOKE_MODEL_MAP.get(vCtx.car.type);
  if (!def) return false;
  def.renderUpper(vCtx, getBespokeOptics(vCtx.car, vCtx.nightAlpha));
  return true;
}

export function renderBespokeModelHood(vCtx: VehicleRenderContext): boolean {
  const def = BESPOKE_MODEL_MAP.get(vCtx.car.type);
  if (!def) return false;
  def.renderHood(vCtx, getBespokeOptics(vCtx.car, vCtx.nightAlpha));
  return true;
}
