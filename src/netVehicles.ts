/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { Vehicle } from './types';

export interface NetParkedVehicle {
  id: string;
  type?: Vehicle['type'];
  x: number;
  y: number;
  angle: number;
  vx?: number;
  vy?: number;
  speed?: number;
  steerAngle?: number;
  color?: string;
  roofColor?: string;
  roofLightbarId?: Vehicle['roofLightbarId'];
  liveryId?: Vehicle['liveryId'];
  frontAttachmentId?: Vehicle['frontAttachmentId'];
  rearAttachmentId?: Vehicle['rearAttachmentId'];
  tractorBladePos?: number;
  tractorBladeAngle?: number;
  tractorBladeFloat?: boolean;
  tractorBrushPos?: number;
  isPtoActive?: boolean;
  hoodOpen?: boolean;
  isParked?: boolean;
  isTrailer?: boolean;
  trailerId?: string | null;
  towedById?: string | null;
  damage?: Vehicle['damage'];
}

export function applyParkedStates(
  vehicles: Vehicle[],
  parked: NetParkedVehicle[],
  skipIds?: Set<string>
): void {
  if (!Array.isArray(vehicles) || !Array.isArray(parked) || parked.length === 0) return;
  const byId = new Map<string, Vehicle>();
  for (let i = 0; i < vehicles.length; i++) {
    byId.set(vehicles[i].id, vehicles[i]);
  }
  for (let i = 0; i < parked.length; i++) {
    const src = parked[i];
    if (!src || !src.id || skipIds?.has(src.id)) continue;
    const dst = byId.get(src.id);
    if (!dst) continue;
    dst.x = src.x;
    dst.y = src.y;
    dst.angle = src.angle;
    if (src.vx !== undefined) dst.vx = src.vx;
    if (src.vy !== undefined) dst.vy = src.vy;
    if (src.speed !== undefined) dst.speed = src.speed;
    if (src.steerAngle !== undefined) dst.steerAngle = src.steerAngle;
    if (src.color !== undefined) dst.color = src.color;
    if (src.roofColor !== undefined) dst.roofColor = src.roofColor;
    if (src.roofLightbarId !== undefined) dst.roofLightbarId = src.roofLightbarId;
    if (src.liveryId !== undefined) dst.liveryId = src.liveryId;
    if (src.frontAttachmentId !== undefined) dst.frontAttachmentId = src.frontAttachmentId;
    if (src.rearAttachmentId !== undefined) dst.rearAttachmentId = src.rearAttachmentId;
    if (src.tractorBladePos !== undefined) dst.tractorBladePos = src.tractorBladePos;
    if (src.tractorBladeAngle !== undefined) dst.tractorBladeAngle = src.tractorBladeAngle;
    if (src.tractorBladeFloat !== undefined) dst.tractorBladeFloat = src.tractorBladeFloat;
    if (src.tractorBrushPos !== undefined) dst.tractorBrushPos = src.tractorBrushPos;
    if (src.isPtoActive !== undefined) dst.isPtoActive = src.isPtoActive;
    if (src.hoodOpen !== undefined && dst.engineState) dst.engineState.hoodOpen = src.hoodOpen;
    if (src.isParked !== undefined) dst.isParked = src.isParked;
    if (src.isTrailer !== undefined) dst.isTrailer = src.isTrailer;
    if (src.trailerId !== undefined) dst.trailerId = src.trailerId;
    if (src.towedById !== undefined) dst.towedById = src.towedById;
    // Merge: the wire damage is the light subset (no node-beam), so never wipe the local soft body
    if (src.damage !== undefined) dst.damage = dst.damage ? Object.assign(dst.damage, src.damage) : src.damage;
  }
}
