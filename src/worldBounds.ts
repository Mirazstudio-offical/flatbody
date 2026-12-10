/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { GameWorld } from './types';
import { FLATBODY_FEATURES, type MapFeatures } from './mapFeatures';

type SizedWorld = { width?: number; height?: number; features?: MapFeatures } | null | undefined;

/** The map's feature switches. Worlds that were not loaded through the map loader keep the legacy (Flatbody) ones. */
export const getMapFeatures = (world: { features?: MapFeatures } | null | undefined): MapFeatures =>
  world?.features ?? FLATBODY_FEATURES;

export const hasFlatbodyStatics = (world: { features?: MapFeatures } | null | undefined) => getMapFeatures(world).flatbodyStatics;

export interface WorldBounds { minX: number; maxX: number; minY: number; maxY: number }

/** Playable area of a world: the map's own `bounds` origin up to its width/height (minus `margin`). */
export function getWorldBounds(world: SizedWorld, margin = 0): WorldBounds {
  const b = getMapFeatures(world).bounds;
  return {
    minX: b.minX,
    maxX: (world?.width || 52000) - margin,
    minY: b.minY,
    maxY: (world?.height || 30000) - margin,
  };
}

export const clampToWorld = (world: GameWorld | null | undefined, x: number, y: number, margin = 0) => {
  const b = getWorldBounds(world, margin);
  return { x: Math.max(b.minX, Math.min(b.maxX, x)), y: Math.max(b.minY, Math.min(b.maxY, y)) };
};
