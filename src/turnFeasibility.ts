/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// Can a vehicle physically take a given intersection connection?
// A vehicle's tightest turn is set by its wheelbase and maximum steering lock:
//   R_min = wheelBase / tan(lock).
// Connections are curves whose radius is measured from their path. Long vehicles
// (buses, long trucks) are checked against them; short cars keep the previous behaviour.
import { CAR_CONFIGS } from './vehicleHelpers';
import type { Vector2D } from './types';

/** Same steering cap the AI uses for heavy vehicles (aiTraffic: maxSteerLimit). */
const HEAVY_LOCK_CAP = 0.66;
/** Vehicles with a tighter minimum radius than this are not restricted. */
const RESTRICT_FROM_RADIUS_PX = 50;
/** Safety factor: the path must allow at least this share of the vehicle's minimum radius. */
const RADIUS_SAFETY = 0.85;

const pathRadiusCache = new WeakMap<Vector2D[], number>();

export function vehicleMinTurnRadius(type: string): number {
  const cfg = CAR_CONFIGS[type] || CAR_CONFIGS.sedan;
  const lock = Math.min(cfg.maxSteerAngle || 0.65, HEAVY_LOCK_CAP);
  return cfg.wheelBase / Math.tan(lock);
}

/** Median local radius along a path. Median rather than minimum: sampling noise produces tiny outliers. */
export function pathTurnRadius(pts: Vector2D[]): number {
  const cached = pathRadiusCache.get(pts);
  if (cached !== undefined) return cached;
  const radii: number[] = [];
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1];
    const area2 = Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x));
    if (area2 < 1e-6) continue;
    const ab = Math.hypot(b.x - a.x, b.y - a.y);
    const bc = Math.hypot(c.x - b.x, c.y - b.y);
    const ca = Math.hypot(c.x - a.x, c.y - a.y);
    radii.push((ab * bc * ca) / (2 * area2));
  }
  radii.sort((x, y) => x - y);
  const result = radii.length ? radii[Math.floor(radii.length / 2)] : Infinity;
  pathRadiusCache.set(pts, result);
  return result;
}

export function canVehicleTakeConnection(
  car: { type: string },
  conn: { turnType?: string; pathWaypoints?: Vector2D[] }
): boolean {
  if (!conn.turnType || conn.turnType === 'straight' || conn.turnType === 'turnaround') return true;
  const rMin = vehicleMinTurnRadius(car.type);
  if (rMin < RESTRICT_FROM_RADIUS_PX) return true;
  if (!conn.pathWaypoints || conn.pathWaypoints.length < 3) return true;
  return pathTurnRadius(conn.pathWaypoints) >= rMin * RADIUS_SAFETY;
}
