import type { Roundabout, RoadSegment } from './types';

/**
 * Road surface that closes the gap between a straight road arm and the circular roundabout disc.
 *
 * Arms end with a flat edge while the disc is round, so without this the arm corners leave grass wedges
 * and a visible seam. Everything here is derived from existing map data (roundabout + road ends), nothing is
 * added to the map. Coordinates are world pixels.
 */
export interface RoundaboutArmMouth {
  ux: number;
  uy: number;
  hw: number;
  e: number;
  lanes: number;
}

export interface RoundaboutMouthGeometry {
  /** Asphalt polygons (flat [x0, y0, x1, y1, ...]) that join each arm to the disc, with rounded curb returns. */
  fills: number[][];
  /** Outer edge lines of each arm, continued along the curb return. */
  edgeLines: number[][];
  /** Angular ranges [from, to] (radians, may wrap) of the ring that are covered by an arm mouth. */
  mouthRanges: Array<[number, number]>;
  /** Road arm mouths entering this roundabout. */
  armMouths: RoundaboutArmMouth[];
}

const CURB_RETURN_RADIUS = 30;
const OVERLAP = 0.8;
const ARC_STEPS = 12;

const cache = new Map<string, RoundaboutMouthGeometry>();

export function getRoundaboutMouthGeometry(rb: Roundabout, roads: RoadSegment[]): RoundaboutMouthGeometry {
  const key = `${rb.id}:${roads.length}`;
  let g = cache.get(key);
  if (!g) {
    g = computeRoundaboutMouthGeometry(rb, roads);
    cache.set(key, g);
  }
  return g;
}

export function computeRoundaboutMouthGeometry(rb: Roundabout, roads: RoadSegment[]): RoundaboutMouthGeometry {
  const result: RoundaboutMouthGeometry = { fills: [], edgeLines: [], mouthRanges: [], armMouths: [] };
  const R = rb.radius;
  if (!(R > 0)) return result;

  for (let i = 0; i < roads.length; i++) {
    const road = roads[i];
    if (road.isRoundabout || (road.curvePoints && road.curvePoints.length > 1)) continue;
    const hw = road.width / 2;
    if (!(hw > 4) || hw > R * 0.97) continue;

    const ends: Array<[number, number, number, number]> = [
      [road.x1, road.y1, road.x2, road.y2],
      [road.x2, road.y2, road.x1, road.y1]
    ];
    for (const [ex, ey, ox, oy] of ends) {
      const dx = ex - rb.x;
      const dy = ey - rb.y;
      let ux = 0;
      let uy = 0;
      let e = 0;
      let farther = 0;
      if (road.direction === 'horizontal' && Math.abs(dy) < 4) {
        ux = dx >= 0 ? 1 : -1;
        e = Math.abs(dx);
        farther = Math.abs(ox - rb.x);
      } else if (road.direction === 'vertical' && Math.abs(dx) < 4) {
        uy = dy >= 0 ? 1 : -1;
        e = Math.abs(dy);
        farther = Math.abs(oy - rb.y);
      } else {
        continue;
      }
      // Only the end that actually meets this disc, with the road running away from it.
      if (e < R - 14 || e > R + 14 || farther <= e) continue;
      const crossU = Math.sqrt(R * R - hw * hw);
      if (e <= crossU + 0.5) continue;
      appendArm(result, rb, ux, uy, hw, e);
      result.armMouths.push({ ux, uy, hw, e, lanes: road.lanes || 2 });
    }
  }
  return result;
}

function appendArm(out: RoundaboutMouthGeometry, rb: Roundabout, ux: number, uy: number, hw: number, e: number) {
  const R = rb.radius;
  const crossU = Math.sqrt(R * R - hw * hw);
  const vx = -uy;
  const vy = ux;
  const toWorld = (a: number, b: number): [number, number] => [rb.x + ux * a + vx * b, rb.y + uy * a + vy * b];
  const push = (arr: number[], a: number, b: number) => {
    const p = toWorld(a, b);
    arr.push(p[0], p[1]);
  };

  // 1. Lens between the flat arm end and the disc.
  const lens: number[] = [];
  push(lens, e + OVERLAP, -hw);
  push(lens, e + OVERLAP, hw);
  const rIn = R - OVERLAP;
  const th = Math.asin(Math.min(0.999, hw / rIn));
  for (let k = 0; k <= ARC_STEPS; k++) {
    const phi = th - (2 * th * k) / ARC_STEPS;
    push(lens, rIn * Math.cos(phi), rIn * Math.sin(phi));
  }
  out.fills.push(lens);

  // 2. Curb returns on both sides of the mouth.
  const rf = Math.min(CURB_RETURN_RADIUS, Math.max(8, (R - hw) * 0.8));
  const uc = Math.sqrt((R + rf) * (R + rf) - (hw + rf) * (hw + rf));
  let maxHalf = Math.asin(Math.min(0.999, hw / R));

  for (const s of [-1, 1]) {
    const fa = uc;
    const fb = s * (hw + rf);
    const a1 = -s * Math.PI / 2;
    let a2 = Math.atan2(-fb, -fa);
    let delta = a2 - a1;
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    a2 = a1 + delta;

    const t2a = fa * (R / (R + rf));
    const t2b = fb * (R / (R + rf));
    const t2Angle = Math.atan2(t2b, t2a);
    maxHalf = Math.max(maxHalf, Math.abs(t2Angle));

    const corner: number[] = [];
    const innerB = s * (hw - OVERLAP);
    push(corner, crossU, innerB);
    push(corner, uc, innerB);
    for (let k = 0; k <= ARC_STEPS; k++) {
      const t = a1 + (delta * k) / ARC_STEPS;
      push(corner, fa + rf * Math.cos(t), fb + rf * Math.sin(t));
    }
    const xAngle = s * Math.asin(Math.min(0.999, hw / rIn));
    for (let k = 0; k <= ARC_STEPS; k++) {
      const t = t2Angle + ((xAngle - t2Angle) * k) / ARC_STEPS;
      push(corner, rIn * Math.cos(t), rIn * Math.sin(t));
    }
    out.fills.push(corner);

    // 3. Outer edge line follows the road edge and then the curb return.
    const line: number[] = [];
    push(line, e, s * (hw - 1));
    push(line, uc, s * (hw - 1));
    for (let k = 1; k <= ARC_STEPS; k++) {
      const t = a1 + (delta * k) / ARC_STEPS;
      push(line, fa + (rf + 1) * Math.cos(t), fb + (rf + 1) * Math.sin(t));
    }
    out.edgeLines.push(line);
  }

  const center = Math.atan2(uy, ux);
  out.mouthRanges.push([center - maxHalf, center + maxHalf]);
}

/** Angular arcs of the full circle that are NOT covered by any arm mouth, in [0, 2PI). */
export function getRimArcsOutsideMouths(mouthRanges: Array<[number, number]>): Array<[number, number]> {
  const TAU = Math.PI * 2;
  if (mouthRanges.length === 0) return [[0, TAU]];
  const norm = (a: number) => ((a % TAU) + TAU) % TAU;
  const covered: Array<[number, number]> = [];
  for (const [from, to] of mouthRanges) {
    const f = norm(from);
    const t = f + (to - from);
    if (t > TAU) {
      covered.push([f, TAU], [0, t - TAU]);
    } else {
      covered.push([f, t]);
    }
  }
  covered.sort((a, b) => a[0] - b[0]);
  const free: Array<[number, number]> = [];
  let cursor = 0;
  for (const [f, t] of covered) {
    if (f > cursor + 0.01) free.push([cursor, f]);
    if (t > cursor) cursor = t;
  }
  if (cursor < TAU - 0.01) free.push([cursor, TAU]);
  return free;
}
