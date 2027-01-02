import type { Intersection, RoadSegment, Vector2D } from './types';

/**
 * Shape of junctions where at least one road arrives at an angle or along a curve.
 *
 * An Intersection in the map is an axis-aligned box, which only fits roads that meet at 90 degrees. For the
 * others the real outline is derived here from the roads themselves: the edges of neighbouring arms are joined
 * by curb returns. Renderer, tyre grip and grass all use this one outline, so they cannot disagree.
 * Nothing is added to the map. Junctions with only axis-aligned arms keep their box (no shape is returned).
 * Coordinates are world pixels.
 */
export interface JunctionShape {
  id: string;
  surface: 'asphalt' | 'gravel' | 'dirt';
  /** Closed outline, flat [x0, y0, x1, y1, ...]. */
  outline: number[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  /** Curb returns between neighbouring arms, on the asphalt edge, with the two roads they join. */
  curbs: Array<{ line: number[]; roads: [RoadSegment, RoadSegment] }>;
  roads: RoadSegment[];
  x: number;
  y: number;
  /**
   * The part of every arm that the outline replaces, as closed strips including the road end behind the centre.
   * The surface strips are one step shorter, so that road and outline overlap instead of leaving a seam.
   */
  surfaceStrips: number[][];
  paintStrips: number[][];
  /** Edge lines that continue the paint of the arms along the curb returns. */
  edgeLines: number[][];
  /** Approach centerlines (1.1 single white for 2-lane). */
  centerLines: number[][];
  /** Double white centerlines (1.3) for 4+ lane angled arms. */
  doubleCenterLines: number[][];
  /** Dashed 1.7 guide lines across a 3+ arm T-junction mouth. */
  guideLines: number[][];
  /** Lane dividers of multi-lane arms. */
  laneDividers: number[][];
}

type JunctionWorld = { roads?: RoadSegment[]; intersections?: Intersection[] };

interface Arm {
  road: RoadSegment;
  /** Axis points every STEP px, running away from the junction centre. */
  axis: Vector2D[];
  normals: Vector2D[];
  half: number;
  paved: boolean;
  /** Sort angles near the centre and far from it (the far one separates arms that leave side by side). */
  near: number;
  far: number;
  /** Distance from the centre at which the road itself begins. */
  start: number;
  /** Distance at which the arm has fully separated from its neighbours. */
  split: number;
  /** Distance at which the outline is cut across the arm. */
  end: number;
  /** Where a zebra lies across the arm: distances of its near and far side. */
  zebra: [number, number] | null;
}

interface Corner {
  curve: Vector2D[];
  sA: number;
  sB: number;
}

const STEP = 6;
const REACH = 480;
const CURVE_STEPS = 16;
const EDGE_INSET = 1.5;
const CURB_RADIUS = 34;
/** Bends are eased over at least this distance on each side of the centre. */
const BEND_EASE = 72;
const MAX_SETBACK = 110;
const OFF_AXIS = (2 * Math.PI) / 180;

const KEEP_BOX = new Set<string>();

const cache = new WeakMap<RoadSegment[], { count: number; inters: Intersection[]; interCount: number; shapes: Map<string, JunctionShape> }>();

export function getJunctionShapes(world: JunctionWorld): Map<string, JunctionShape> {
  const roads = world.roads || [];
  const inters = world.intersections || [];
  const hit = cache.get(roads);
  if (hit && hit.count === roads.length && hit.inters === inters && hit.interCount === inters.length) return hit.shapes;
  const shapes = new Map<string, JunctionShape>();
  for (const inter of inters) {
    const shape = computeJunctionShape(inter, roads);
    if (shape) shapes.set(inter.id, shape);
  }
  cache.set(roads, { count: roads.length, inters, interCount: inters.length, shapes });
  return shapes;
}

export function isInsideJunction(shape: JunctionShape, x: number, y: number): boolean {
  if (x < shape.minX || x > shape.maxX || y < shape.minY || y > shape.maxY) return false;
  const p = shape.outline;
  let inside = false;
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) {
    const yi = p[i + 1];
    const yj = p[j + 1];
    if (yi > y !== yj > y && x < ((p[j] - p[i]) * (y - yi)) / (yj - yi) + p[i]) inside = !inside;
  }
  return inside;
}

export function computeJunctionShape(inter: Intersection, roads: RoadSegment[]): JunctionShape | null {
  if (inter.type === 'turnaround' || inter.shape === 'circle' || KEEP_BOX.has(inter.id)) return null;
  const arms = collectArms(inter, roads);
  if (arms.length < 2 || !arms.some(isOffAxis)) return null;
  arms.sort((a, b) => (Math.abs(a.near - b.near) > 0.05 ? a.near - b.near : a.far - b.far));

  const n = arms.length;
  const corners: Corner[] = [];
  for (let i = 0; i < n; i++) corners.push(joinArms(arms[i], arms[(i + 1) % n], 0));

  const boxHalf = Math.max(inter.width, inter.height) / 2;
  const zebraReach = inter.crosswalks && inter.crosswalks.length > 0 ? boxHalf + 24 : 0;
  for (const arm of arms) arm.zebra = findZebra(arm, inter);
  const widest = Math.max(...arms.map((a) => a.half));
  for (let i = 0; i < n; i++) {
    arms[i].end = Math.max(widest + STEP, arms[i].end, corners[i].sA, corners[(i + n - 1) % n].sB, arms[i].split, arms[i].start, zebraReach, arms[i].zebra ? arms[i].zebra[1] : 0) + STEP;
  }

  const outline: number[] = [];
  const curbs: JunctionShape['curbs'] = [];
  const edgeLines: number[][] = [];
  for (let i = 0; i < n; i++) {
    const a = arms[i];
    const b = arms[(i + 1) % n];
    pushAll(outline, sideRun(a, a.half, a.end, corners[i].sA));
    pushAll(outline, corners[i].curve);
    pushAll(outline, sideRun(b, -b.half, corners[i].sB, b.end));
    curbs.push({ line: flat(corners[i].curve), roads: [a.road, b.road] });
    if (a.paved && b.paved) {
      const line = joinArms(a, b, EDGE_INSET);
      edgeLines.push(flat([
        ...sideRun(a, a.half - EDGE_INSET, a.end, line.sA),
        ...line.curve,
        ...sideRun(b, -(b.half - EDGE_INSET), line.sB, b.end)
      ]));
    } else {
      if (a.paved) edgeLines.push(flat(sideRun(a, a.half - EDGE_INSET, a.end, corners[i].sA)));
      if (b.paved) edgeLines.push(flat(sideRun(b, -(b.half - EDGE_INSET), corners[i].sB, b.end)));
    }
  }

  const centerLines: number[][] = [];
  const doubleCenterLines: number[][] = [];
  const guideLines: number[][] = [];
  const laneDividers: number[][] = [];
  const through = findThroughPair(arms);
  if (through) {
    const [a, b] = through;
    const isFourLane = a.road.lanes >= 4 || b.road.lanes >= 4;
    if (hasCenterLine(a) && hasCenterLine(b)) {
      if (arms.length <= 2) {
        const ease = Math.min(BEND_EASE, a.end, b.end);
        const pa = sideRun(a, 0, a.end, ease);
        const pb = sideRun(b, 0, ease, b.end);
        const line = [...pa, ...easeCurve(at(a, ease), dirAt(a, ease), at(b, ease), dirAt(b, ease)), ...pb];
        const target = isFourLane ? doubleCenterLines : centerLines;
        target.push(...cutAtZebras(line, [a, b]).map(flat));
      } else {
        const fromA = Math.max(a.split, a.zebra ? a.zebra[1] : 0);
        const fromB = Math.max(b.split, b.zebra ? b.zebra[1] : 0);
        if (a.end > fromA) (a.road.lanes >= 4 ? doubleCenterLines : centerLines).push(flat(sideRun(a, 0, a.end, fromA)));
        if (b.end > fromB) (b.road.lanes >= 4 ? doubleCenterLines : centerLines).push(flat(sideRun(b, 0, b.end, fromB)));
        const easeA = Math.min(BEND_EASE, a.split > 0 ? a.split : a.end);
        const easeB = Math.min(BEND_EASE, b.split > 0 ? b.split : b.end);
        const guidePts = [
          ...sideRun(a, 0, fromA, easeA),
          ...easeCurve(at(a, easeA), dirAt(a, easeA), at(b, easeB), dirAt(b, easeB)),
          ...sideRun(b, 0, easeB, fromB)
        ];
        guideLines.push(...cutAtZebras(guidePts, [a, b]).map(flat));
      }
    }
  }
  for (const arm of arms) {
    const isThrough = through !== null && (through[0] === arm || through[1] === arm);
    const from = Math.max(arm.split, arm.zebra ? arm.zebra[1] : 0);
    if (!isThrough && hasCenterLine(arm) && arm.end > from) {
      (arm.road.lanes >= 4 ? doubleCenterLines : centerLines).push(flat(sideRun(arm, 0, arm.end, from)));
    }
    if (arm.paved && arm.road.lanes >= 4 && arm.end > from) {
      const lane = (arm.half * 2) / arm.road.lanes;
      for (let k = 1; k < arm.road.lanes; k++) {
        const lat = -arm.half + k * lane;
        if (!arm.road.isOneWay && Math.abs(lat) < 0.01) continue;
        laneDividers.push(flat(sideRun(arm, lat, arm.end, from)));
      }
    }
  }

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i < outline.length; i += 2) {
    minX = Math.min(minX, outline[i]);
    maxX = Math.max(maxX, outline[i]);
    minY = Math.min(minY, outline[i + 1]);
    maxY = Math.max(maxY, outline[i + 1]);
  }
  const surface = arms.some((a) => a.paved) ? 'asphalt' : arms.some((a) => a.road.isGravel) ? 'gravel' : 'dirt';
  return { id: inter.id, x: inter.x, y: inter.y, surfaceStrips: arms.map((a) => armStrip(a, a.end - STEP)), paintStrips: arms.map((a) => armStrip(a, a.end)), surface, outline, minX, minY, maxX, maxY, curbs, roads: arms.map((a) => a.road), edgeLines, centerLines, doubleCenterLines, guideLines, laneDividers };
}

function collectArms(inter: Intersection, roads: RoadSegment[]): Arm[] {
  const arms: Arm[] = [];
  const reach = Math.max(inter.width, inter.height) * 0.75;
  for (const road of roads) {
    if (road.isRoundabout || road.isBridge || (road.layer ?? 0) > 0 || !(road.width > 8)) continue;
    const pts = road.curvePoints && road.curvePoints.length > 1
      ? road.curvePoints
      : [{ x: road.x1, y: road.y1 }, { x: road.x2, y: road.y2 }];
    const last = pts.length - 1;
    const startsHere = Math.hypot(pts[0].x - inter.x, pts[0].y - inter.y) <= reach;
    const endsHere = Math.hypot(pts[last].x - inter.x, pts[last].y - inter.y) <= reach;
    if (startsHere) addArm(arms, inter, road, pts);
    if (endsHere) addArm(arms, inter, road, pts.slice().reverse());
    if (startsHere || endsHere) continue;
    for (let i = 0; i < last; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len2 = dx * dx + dy * dy;
      if (len2 < 1) continue;
      const t = ((inter.x - a.x) * dx + (inter.y - a.y) * dy) / len2;
      if (t < 0 || t > 1) continue;
      const c = { x: a.x + dx * t, y: a.y + dy * t };
      if (Math.hypot(c.x - inter.x, c.y - inter.y) > road.width * 0.3) continue;
      addArm(arms, inter, road, [c, ...pts.slice(i + 1)]);
      addArm(arms, inter, road, [c, ...pts.slice(0, i + 1).reverse()]);
      break;
    }
  }
  return arms;
}

function addArm(arms: Arm[], inter: Intersection, road: RoadSegment, source: Vector2D[]) {
  const pts = source.filter((p, i) => i === 0 || Math.hypot(p.x - source[i - 1].x, p.y - source[i - 1].y) > 0.5);
  if (pts.length < 2) return;
  const len = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
  const ux = (pts[1].x - pts[0].x) / len;
  const uy = (pts[1].y - pts[0].y) / len;
  // Roads may stop short of the centre or run past it: start every arm level with the centre.
  const start = Math.max(0, (pts[0].x - inter.x) * ux + (pts[0].y - inter.y) * uy);
  let skip = (inter.x - pts[0].x) * ux + (inter.y - pts[0].y) * uy;
  if (skip < 0) {
    pts.unshift({ x: pts[0].x + ux * skip, y: pts[0].y + uy * skip });
    skip = 0;
  }
  const axis = resample(pts, skip);
  const normals = axis.map((_, i) => {
    const a = axis[Math.max(0, i - 1)];
    const b = axis[Math.min(axis.length - 1, i + 1)];
    const l = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    return { x: -(b.y - a.y) / l, y: (b.x - a.x) / l };
  });
  const angleAt = (s: number) => {
    const p = axis[Math.round(s / STEP)];
    return Math.atan2(p.y - axis[0].y, p.x - axis[0].x);
  };
  const near = angleAt(96);
  let far = angleAt(300);
  while (far - near > Math.PI) far -= Math.PI * 2;
  while (far - near < -Math.PI) far += Math.PI * 2;
  arms.push({ road, axis, normals, half: road.width / 2, paved: !road.isDirt && !road.isGravel, near, far, start, split: 0, end: 0, zebra: null });
}

/** Points every STEP px over REACH px; past the end of the road the last direction is continued. */
function resample(pts: Vector2D[], skip: number): Vector2D[] {
  const out: Vector2D[] = [];
  let seg = 0;
  let segStart = 0;
  for (let d = 0; d <= REACH; d += STEP) {
    const target = d + skip;
    let len = Math.hypot(pts[seg + 1].x - pts[seg].x, pts[seg + 1].y - pts[seg].y);
    while (target > segStart + len && seg < pts.length - 2) {
      segStart += len;
      seg++;
      len = Math.hypot(pts[seg + 1].x - pts[seg].x, pts[seg + 1].y - pts[seg].y);
    }
    const t = (target - segStart) / len;
    out.push({ x: pts[seg].x + (pts[seg + 1].x - pts[seg].x) * t, y: pts[seg].y + (pts[seg + 1].y - pts[seg].y) * t });
  }
  return out;
}

/** Centre and depth of a zebra; `angle` runs across the road, along the walking direction. */
export function crosswalkFrame(cw: Intersection['crosswalks'][number]): { x: number; y: number; angle: number; length: number; depth: number } {
  if (cw.angle !== undefined && cw.cx !== undefined && cw.cy !== undefined && cw.length && cw.depth) {
    return { x: cw.cx, y: cw.cy, angle: cw.angle, length: cw.length, depth: cw.depth };
  }
  const horizontal = cw.width > cw.height;
  return {
    x: cw.x + cw.width / 2,
    y: cw.y + cw.height / 2,
    angle: horizontal ? 0 : Math.PI / 2,
    length: horizontal ? cw.width : cw.height,
    depth: horizontal ? cw.height : cw.width
  };
}

function findZebra(arm: Arm, inter: Intersection): [number, number] | null {
  for (const cw of inter.crosswalks || []) {
    const f = crosswalkFrame(cw);
    for (let i = 0; i < arm.axis.length; i++) {
      if (Math.hypot(arm.axis[i].x - f.x, arm.axis[i].y - f.y) > STEP) continue;
      const dir = dirAt(arm, i * STEP);
      if (Math.abs(dir.x * Math.cos(f.angle) + dir.y * Math.sin(f.angle)) > 0.2) break;
      const pad = f.depth / 2 + 3;
      return [i * STEP - pad, i * STEP + pad];
    }
  }
  return null;
}

/** Splits a line where it would run under the zebra of one of the arms. */
function cutAtZebras(line: Vector2D[], arms: Arm[]): Vector2D[][] {
  const parts: Vector2D[][] = [[]];
  for (const p of line) {
    const covered = arms.some((arm) => {
      if (!arm.zebra) return false;
      const mid = (arm.zebra[0] + arm.zebra[1]) / 2;
      const c = at(arm, mid);
      const dir = dirAt(arm, mid);
      return Math.abs((p.x - c.x) * dir.x + (p.y - c.y) * dir.y) < mid - arm.zebra[0] && Math.hypot(p.x - c.x, p.y - c.y) < arm.half;
    });
    if (!covered) parts[parts.length - 1].push(p);
    else if (parts[parts.length - 1].length > 0) parts.push([]);
  }
  return parts.filter((part) => part.length > 1);
}

function isOffAxis(arm: Arm): boolean {
  const quarter = Math.PI / 2;
  const off = Math.abs(arm.near - Math.round(arm.near / quarter) * quarter);
  return off > OFF_AXIS;
}

function at(arm: Arm, s: number, lat = 0): Vector2D {
  const f = Math.min(arm.axis.length - 1.001, Math.max(0, s / STEP));
  const i = Math.floor(f);
  const t = f - i;
  const p = arm.axis[i];
  const q = arm.axis[i + 1];
  const m = arm.normals[i];
  const k = arm.normals[i + 1];
  return {
    x: p.x + (q.x - p.x) * t + (m.x + (k.x - m.x) * t) * lat,
    y: p.y + (q.y - p.y) * t + (m.y + (k.y - m.y) * t) * lat
  };
}

/** Unit direction away from the junction. */
function dirAt(arm: Arm, s: number): Vector2D {
  const n = arm.normals[Math.min(arm.normals.length - 1, Math.max(0, Math.round(s / STEP)))];
  return { x: n.y, y: -n.x };
}

function sideRun(arm: Arm, lat: number, from: number, to: number): Vector2D[] {
  const count = Math.max(1, Math.ceil(Math.abs(to - from) / STEP));
  const out: Vector2D[] = [];
  for (let i = 0; i <= count; i++) out.push(at(arm, from + ((to - from) * i) / count, lat));
  return out;
}

function armStrip(arm: Arm, to: number): number[] {
  const lat = arm.half + 2;
  const dir = dirAt(arm, 0);
  const c = at(arm, 0);
  const cap: Vector2D[] = [];
  for (let i = 1; i < CURVE_STEPS; i++) {
    const t = (Math.PI * i) / CURVE_STEPS;
    const along = -Math.sin(t) * lat;
    const across = -Math.cos(t) * lat;
    cap.push({ x: c.x + dir.x * along - dir.y * across, y: c.y + dir.y * along + dir.x * across });
  }
  return flat([...sideRun(arm, lat, 0, to), ...sideRun(arm, -lat, to, 0), ...cap]);
}

/** Curb return from the clockwise side of `a` to the counter-clockwise side of `b`. */
function joinArms(a: Arm, b: Arm, inset: number): Corner {
  const la = a.half - inset;
  const lb = -(b.half - inset);
  const cross = lastCrossing(a, la, b, lb);
  let sA = 0;
  let sB = 0;
  let deflection = Math.PI;
  if (cross) {
    [sA, sB] = cross;
    const da = dirAt(a, sA);
    const db = dirAt(b, sB);
    deflection = Math.PI - Math.acos(Math.max(-1, Math.min(1, da.x * db.x + da.y * db.y)));
    if (inset === 0) {
      a.split = Math.max(a.split, sA);
      b.split = Math.max(b.split, sB);
    }
  }
  const isBend = !cross || deflection < Math.PI / 3;
  const setback = isBend
    ? 0
    : Math.min(MAX_SETBACK, (CURB_RADIUS + inset) * Math.tan(deflection / 2));
  const limit = (REACH - STEP * 4);
  sA = Math.min(limit, isBend ? Math.max(BEND_EASE, sA + STEP * 3) : sA + setback);
  sB = Math.min(limit, isBend ? Math.max(BEND_EASE, sB + STEP * 3) : sB + setback);
  return { curve: easeCurve(at(a, sA, la), dirAt(a, sA), at(b, sB, lb), dirAt(b, sB)), sA, sB };
}

function lastCrossing(a: Arm, la: number, b: Arm, lb: number): [number, number] | null {
  const pa = sideRun(a, la, 0, REACH - STEP);
  const pb = sideRun(b, lb, 0, REACH - STEP);
  for (let i = pa.length - 2; i >= 0; i--) {
    const p = pa[i];
    const rx = pa[i + 1].x - p.x;
    const ry = pa[i + 1].y - p.y;
    for (let j = pb.length - 2; j >= 0; j--) {
      const q = pb[j];
      if (Math.abs(q.x - p.x) > STEP * 4 || Math.abs(q.y - p.y) > STEP * 4) continue;
      const sx = pb[j + 1].x - q.x;
      const sy = pb[j + 1].y - q.y;
      const den = rx * sy - ry * sx;
      if (Math.abs(den) < 1e-6) continue;
      const t = ((q.x - p.x) * sy - (q.y - p.y) * sx) / den;
      const u = ((q.x - p.x) * ry - (q.y - p.y) * rx) / den;
      if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return [(i + t) * STEP, (j + u) * STEP];
    }
  }
  return null;
}

/** Smooth curve between two points, tangent to both arms (da, db point away from the junction). */
function easeCurve(p: Vector2D, da: Vector2D, q: Vector2D, db: Vector2D): Vector2D[] {
  const chord = Math.hypot(q.x - p.x, q.y - p.y);
  let ha = chord / 3;
  let hb = chord / 3;
  const den = da.x * db.y - da.y * db.x;
  if (Math.abs(den) > 0.05) {
    // Distances back along both tangents to the point where they meet.
    const wx = p.x - q.x;
    const wy = p.y - q.y;
    const ta = (wx * db.y - wy * db.x) / den;
    const tb = (wx * da.y - wy * da.x) / den;
    if (ta > 0 && tb > 0 && ta < chord * 3 && tb < chord * 3) {
      ha = (ta * 2) / 3;
      hb = (tb * 2) / 3;
    }
  }
  const c1 = { x: p.x - da.x * ha, y: p.y - da.y * ha };
  const c2 = { x: q.x - db.x * hb, y: q.y - db.y * hb };
  const out: Vector2D[] = [];
  for (let i = 0; i <= CURVE_STEPS; i++) {
    const t = i / CURVE_STEPS;
    const m = 1 - t;
    const k0 = m * m * m;
    const k1 = 3 * m * m * t;
    const k2 = 3 * m * t * t;
    const k3 = t * t * t;
    out.push({ x: p.x * k0 + c1.x * k1 + c2.x * k2 + q.x * k3, y: p.y * k0 + c1.y * k1 + c2.y * k2 + q.y * k3 });
  }
  return out;
}

function hasCenterLine(arm: Arm): boolean {
  return arm.paved && arm.road.lanes >= 2 && !arm.road.isOneWay && !arm.road.isService;
}

/** The main road of a bend or a T-junction. At four or more arms nobody's centre line crosses the junction. */
function findThroughPair(arms: Arm[]): [Arm, Arm] | null {
  const paved = arms.filter((a) => a.paved);
  if (paved.length < 2 || paved.length > 3) return null;
  let best: [Arm, Arm] | null = null;
  let bestScore = paved.length === 2 ? Infinity : Math.PI / 3;
  for (let i = 0; i < paved.length; i++) {
    for (let j = i + 1; j < paved.length; j++) {
      const cos = Math.cos(paved[i].near - paved[j].near);
      const bend = Math.PI - Math.acos(Math.max(-1, Math.min(1, cos)));
      if (bend < bestScore) {
        bestScore = bend;
        best = [paved[i], paved[j]];
      }
    }
  }
  return best;
}

function flat(points: Vector2D[]): number[] {
  const out: number[] = [];
  pushAll(out, points);
  return out;
}

function pushAll(out: number[], points: Vector2D[]) {
  for (const p of points) out.push(p.x, p.y);
}
