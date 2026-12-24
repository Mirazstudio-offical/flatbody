/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Геометрия ворот из OSM: проём в заборе вокруг каждых ворот.
 */
import type { Vector2D } from './types';

export interface GateGap {
  x: number;
  y: number;
  /** Ширина проёма, px. */
  width: number;
}

/** Расстояние от ворот до линии забора, при котором они считаются стоящими в нём. */
export const GATE_SNAP_PX = 12;

/** Режет ломаную забора, убирая по половине ширины ворот в обе стороны вдоль линии. */
export function cutGateGaps(pts: Vector2D[], gates: GateGap[]): Vector2D[][] {
  if (pts.length < 2 || gates.length === 0) return [pts];
  const along: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    along.push(along[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  }
  const total = along[along.length - 1];

  const cuts: Array<[number, number]> = [];
  for (const g of gates) {
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const dx = pts[i].x - a.x;
      const dy = pts[i].y - a.y;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((g.x - a.x) * dx + (g.y - a.y) * dy) / lenSq));
      if (Math.hypot(g.x - a.x - dx * t, g.y - a.y - dy * t) > GATE_SNAP_PX) continue;
      const s = along[i - 1] + Math.sqrt(lenSq) * t;
      cuts.push([s - g.width / 2, s + g.width / 2]);
    }
  }
  if (cuts.length === 0) return [pts];
  cuts.sort((p, q) => p[0] - q[0]);

  const at = (s: number): Vector2D => {
    let i = 1;
    while (i < pts.length - 1 && along[i] < s) i++;
    const len = along[i] - along[i - 1] || 1;
    const t = (s - along[i - 1]) / len;
    return { x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * t, y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * t };
  };
  const slice = (from: number, to: number): Vector2D[] => [
    at(from),
    ...pts.filter((_, i) => along[i] > from && along[i] < to),
    at(to)
  ];

  const pieces: Vector2D[][] = [];
  let start = 0;
  for (const [from, to] of cuts) {
    if (from - start > 1) pieces.push(slice(start, Math.min(from, total)));
    start = Math.max(start, to);
  }
  if (total - start > 1) pieces.push(slice(start, total));
  return pieces;
}
