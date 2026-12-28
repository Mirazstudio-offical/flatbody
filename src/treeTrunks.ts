/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Solid tree trunks for walkers (player and animals). The crown is passable;
 * the trunk matches the collar drawn by the renderer (0.16..0.22 of the crown).
 */
import type { Tree } from './types';

export function treeTrunkRadius(t: Tree): number {
  return Math.max(2.5, (t.radius || 16) * 0.18);
}

/** Displacement that moves a circle out of a trunk, or null when they do not touch. */
export function circleTrunkPush(t: Tree, x: number, y: number, radius: number): { x: number; y: number } | null {
  const minD = radius + treeTrunkRadius(t);
  const dx = x - t.x;
  const dy = y - t.y;
  const d2 = dx * dx + dy * dy;
  if (d2 >= minD * minD || d2 <= 0.0001) return null;
  const dist = Math.sqrt(d2);
  return { x: (dx / dist) * (minD - dist), y: (dy / dist) * (minD - dist) };
}
