import type { GameWorld } from './types';

/** Flatbody-sized worlds extend into the northern wilderness at negative coordinates. */
const LARGE_WORLD_W = 52000;
const LARGE_WORLD_H = 30000;

/** True for Flatbody-sized worlds, which own the hardcoded Flatbody statics (gas station lot, yards, lakes). */
export function isLargeWorld(world: { width?: number; height?: number } | null | undefined): boolean {
  return (world?.width || LARGE_WORLD_W) >= LARGE_WORLD_W && (world?.height || LARGE_WORLD_H) >= LARGE_WORLD_H;
}

export interface WorldBounds { minX: number; maxX: number; minY: number; maxY: number }

/**
 * Playable area of a world. Large open worlds (Flatbody) keep their legacy margin around the
 * origin; every smaller map is limited to exactly [0, width] x [0, height].
 */
export function getWorldBounds(world: { width?: number; height?: number } | null | undefined, margin = 0): WorldBounds {
  const w = world?.width || LARGE_WORLD_W;
  const h = world?.height || LARGE_WORLD_H;
  const large = isLargeWorld(world);
  return {
    minX: large ? -4000 : 0,
    maxX: w - margin,
    minY: large ? -5000 : 0,
    maxY: h - margin,
  };
}

export const clampToWorld = (world: GameWorld | null | undefined, x: number, y: number, margin = 0) => {
  const b = getWorldBounds(world, margin);
  return { x: Math.max(b.minX, Math.min(b.maxX, x)), y: Math.max(b.minY, Math.min(b.maxY, y)) };
};
