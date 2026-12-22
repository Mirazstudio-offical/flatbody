import { Building, BuildingBalcony, BuildingEntrance, Player } from './types';
import { performanceConfig } from './performanceConfig';

export const BUILDING_3D_PIVOT_DIST = 2300;
export const BUILDING_3D_ELEVATION_GAIN = 0.34;

export interface Building3DProjection {
  vx: number;
  vy: number;
  heightPx: number;
  floors: number;
  k: number;
  scale: number;
  rx: number;
  ry: number;
  rw: number;
  rh: number;
  showNorth: boolean;
  showSouth: boolean;
  showWest: boolean;
  showEast: boolean;
  hx0: number;
  hy0: number;
  hx1: number;
  hy1: number;
}

export interface SortedBuilding3D {
  bld: Building;
  proj: Building3DProjection;
  distSq: number;
}

export interface SunDirLike {
  sunDirX: number;
  sunDirY: number;
}

// ============================================================================
// AUTHORITATIVE HEIGHT & FLOOR COUNT
// ============================================================================

export function getBuildingVisualFloors(bld: Building, precomputedHeightPx?: number): number {
  if (bld.explicitFloors && typeof bld.floorsCount === 'number' && bld.floorsCount >= 1) {
    return Math.round(bld.floorsCount);
  }
  switch (bld.type) {
    case 'railway_platform':
    case 'gas_station_island':
    case 'gas_station_canopy':
    case 'park_monument':
    case 'garage_ramp':
    case 'garage_cooperative':
    case 'garage_box':
    case 'garage_workshop':
    case 'garage_gatehouse':
    case 'garage_substation':
    case 'railway_crossing_post':
    case 'railway_warehouse':
    case 'industrial':
      return 1;
    case 'suburban': {
      const hPx = precomputedHeightPx ?? getBuildingHeightPx(bld);
      return hPx >= 34 ? 2 : 1;
    }
  }

  const interiorFloors = bld.interiors ? Object.keys(bld.interiors).length : 0;
  let floors = typeof bld.floorsCount === 'number' && bld.floorsCount > 0 ? bld.floorsCount : interiorFloors;

  if (floors <= 1) {
    switch (bld.type) {
      case 'business_center':
        floors = 16;
        break;
      case 'modern_residential':
        floors = 12;
        break;
      case 'panel_apartment':
        floors = 9;
        break;
      case 'brick_residential':
      case 'office':
        floors = 5;
        break;
      case 'hospital':
      case 'police_station':
      case 'real_estate_agency':
      case 'sports_stadium':
        floors = 3;
        break;
      case 'school_kindergarten':
      case 'fire_station':
      case 'shopping_mall':
      case 'commercial':
      case 'commercial_gallery':
      case 'cultural_center':
      case 'transit_hub':
      case 'railway_station':
        floors = 2;
        break;
      default:
        floors = Math.max(1, floors);
        break;
    }
  }
  return floors;
}

export function getBuildingHeightPx(bld: Building): number {
  if (bld.explicitFloors && typeof bld.floorsCount === 'number' && bld.floorsCount >= 1) {
    const f = Math.round(bld.floorsCount);
    const pxPerFloor =
      bld.type === 'business_center' || bld.type === 'modern_residential'
        ? 27
        : bld.type === 'industrial' || bld.type === 'shopping_mall' || bld.type === 'cultural_center'
        ? 32
        : 26;
    return Math.max(22, f * pxPerFloor);
  }
  switch (bld.type) {
    case 'railway_platform':
    case 'gas_station_island':
      return 10;
    case 'garage_ramp':
      return 16;
    case 'garage_cooperative':
    case 'garage_box':
    case 'garage_workshop':
    case 'garage_gatehouse':
    case 'garage_substation':
    case 'railway_crossing_post':
      return 22;
    case 'park_monument':
      return 24;
    case 'gas_station_canopy':
      return 52;
    case 'industrial':
      return 76;
    case 'sports_stadium':
      return 92;
    case 'suburban': {
      const idLower = (bld.id || '').toLowerCase();
      const nameLower = (bld.nameRu || '').toLowerCase();
      const maxDim = Math.max(bld.width || 0, bld.height || 0);
      if (
        idLower.includes('banya') ||
        idLower.includes('bathhouse') ||
        idLower.includes('shed') ||
        idLower.includes('garage') ||
        idLower.includes('abandoned') ||
        nameLower.includes('баня') ||
        nameLower.includes('гараж') ||
        nameLower.includes('сарай') ||
        maxDim <= 74
      ) {
        return 18;
      }
      if (
        idLower.includes('izba') ||
        idLower.includes('village') ||
        idLower.includes('barn') ||
        idLower.includes('selpo') ||
        idLower.includes('club') ||
        maxDim <= 125
      ) {
        return 24;
      }
      return 38;
    }
  }

  const interiorFloors = bld.interiors ? Object.keys(bld.interiors).length : 0;
  let floors = typeof bld.floorsCount === 'number' && bld.floorsCount > 0 ? bld.floorsCount : interiorFloors;

  if (floors <= 1) {
    switch (bld.type) {
      case 'business_center':
        floors = 16;
        break;
      case 'modern_residential':
        floors = 12;
        break;
      case 'panel_apartment':
        floors = 9;
        break;
      case 'brick_residential':
      case 'office':
        floors = 5;
        break;
      case 'hospital':
      case 'police_station':
      case 'real_estate_agency':
        floors = 3;
        break;
      case 'school_kindergarten':
      case 'fire_station':
      case 'shopping_mall':
      case 'commercial':
      case 'commercial_gallery':
      case 'cultural_center':
      case 'transit_hub':
      case 'railway_station':
        floors = 2;
        break;
      default:
        floors = Math.max(1, floors);
        break;
    }
  }

  if (floors >= 2) {
    const pxPerFloor =
      bld.type === 'business_center' || bld.type === 'modern_residential'
        ? 27
        : bld.type === 'shopping_mall' ||
          bld.type === 'commercial' ||
          bld.type === 'commercial_gallery' ||
          bld.type === 'school_kindergarten' ||
          bld.type === 'fire_station' ||
          bld.type === 'transit_hub' ||
          bld.type === 'cultural_center'
        ? 33
        : bld.type === 'hospital' || bld.type === 'police_station' || bld.type === 'real_estate_agency'
        ? 29
        : 26;
    return floors * pxPerFloor;
  }

  switch (bld.type) {
    case 'gas_station_shop':
    case 'bakery_cafe':
    case 'coffee_bistro':
    case 'pharmacy_store':
    case 'tactical_store':
    case 'car_wash_station':
      return 36;
    case 'railway_warehouse':
    case 'auto_service_center':
    case 'car_dealership':
    case 'fast_food_restaurant':
    case 'pizzeria_restaurant':
    case 'supermarket_store':
    case 'electronics_store':
    case 'sports_store':
    case 'shop':
    default:
      return 44;
  }
}

// ============================================================================
// SINGLE-POINT 2.5D PERSPECTIVE PROJECTION & SORTING
// ============================================================================

export function computeBuilding3DProjection(
  bld: Building,
  camX: number,
  camY: number,
  camAngle: number,
  overrideHeightPx?: number
): Building3DProjection {
  const vx = camX - Math.cos(camAngle) * BUILDING_3D_PIVOT_DIST;
  const vy = camY - Math.sin(camAngle) * BUILDING_3D_PIVOT_DIST;
  const heightPx = overrideHeightPx ?? getBuildingHeightPx(bld);
  const floors = getBuildingVisualFloors(bld, heightPx);
  const k = Math.min(0.16, (heightPx * BUILDING_3D_ELEVATION_GAIN) / BUILDING_3D_PIVOT_DIST);
  const scale = 1 + k;
  const rx = vx + (bld.x - vx) * scale;
  const ry = vy + (bld.y - vy) * scale;
  const rw = bld.width * scale;
  const rh = bld.height * scale;

  return {
    vx,
    vy,
    heightPx,
    floors,
    k,
    scale,
    rx,
    ry,
    rw,
    rh,
    showNorth: vy < bld.y - 0.25,
    showSouth: vy > bld.y + bld.height + 0.25,
    showWest: vx < bld.x - 0.25,
    showEast: vx > bld.x + bld.width + 0.25,
    hx0: Math.min(bld.x, rx),
    hy0: Math.min(bld.y, ry),
    hx1: Math.max(bld.x + bld.width, rx + rw),
    hy1: Math.max(bld.y + bld.height, ry + rh)
  };
}

function getPolygonSignedArea(poly: { x: number; y: number }[]): number {
  let a = 0;
  for (let i = 0, n = poly.length; i < n; i++) {
    const p0 = poly[i];
    const p1 = poly[(i + 1) % n];
    a += p0.x * p1.y - p1.x * p0.y;
  }
  return a * 0.5;
}

export function isPointInBuildingPolygon(poly: { x: number; y: number }[], x: number, y: number): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersect = (yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-9) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function fillBuilding3DHull(
  ctx: CanvasRenderingContext2D,
  bld: Building,
  proj: Building3DProjection
): void {
  const poly = bld.polygon;
  if (poly && poly.length >= 3) {
    const n = poly.length;
    const { vx, vy, scale } = proj;
    const sign = getPolygonSignedArea(poly) >= 0 ? 1 : -1;
    // Draw visible wall quads
    for (let i = 0; i < n; i++) {
      const p0 = poly[i];
      const p1 = poly[(i + 1) % n];
      const dx = p1.x - p0.x;
      const dy = p1.y - p0.y;
      const nx = sign * dy;
      const ny = -sign * dx;
      const mx = (p0.x + p1.x) * 0.5;
      const my = (p0.y + p1.y) * 0.5;
      if (nx * (vx - mx) + ny * (vy - my) <= 0) continue;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.lineTo(vx + (p1.x - vx) * scale, vy + (p1.y - vy) * scale);
      ctx.lineTo(vx + (p0.x - vx) * scale, vy + (p0.y - vy) * scale);
      ctx.closePath();
      ctx.fill();
    }
    // Draw projected roof polygon
    ctx.beginPath();
    ctx.moveTo(vx + (poly[0].x - vx) * scale, vy + (poly[0].y - vy) * scale);
    for (let i = 1; i < n; i++) {
      ctx.lineTo(vx + (poly[i].x - vx) * scale, vy + (poly[i].y - vy) * scale);
    }
    ctx.closePath();
    ctx.fill();
    return;
  }

  const { rx, ry, rw, rh } = proj;
  ctx.fillRect(rx, ry, rw, rh);

  if (proj.showNorth) {
    ctx.beginPath();
    ctx.moveTo(bld.x, bld.y);
    ctx.lineTo(bld.x + bld.width, bld.y);
    ctx.lineTo(rx + rw, ry);
    ctx.lineTo(rx, ry);
    ctx.closePath();
    ctx.fill();
  }
  if (proj.showSouth) {
    ctx.beginPath();
    ctx.moveTo(bld.x, bld.y + bld.height);
    ctx.lineTo(bld.x + bld.width, bld.y + bld.height);
    ctx.lineTo(rx + rw, ry + rh);
    ctx.lineTo(rx, ry + rh);
    ctx.closePath();
    ctx.fill();
  }
  if (proj.showWest) {
    ctx.beginPath();
    ctx.moveTo(bld.x, bld.y);
    ctx.lineTo(bld.x, bld.y + bld.height);
    ctx.lineTo(rx, ry + rh);
    ctx.lineTo(rx, ry);
    ctx.closePath();
    ctx.fill();
  }
  if (proj.showEast) {
    ctx.beginPath();
    ctx.moveTo(bld.x + bld.width, bld.y);
    ctx.lineTo(bld.x + bld.width, bld.y + bld.height);
    ctx.lineTo(rx + rw, ry + rh);
    ctx.lineTo(rx + rw, ry);
    ctx.closePath();
    ctx.fill();
  }
}

/** Approximate height (px) of a street lamp / CCTV mast. Buildings taller than this hide lamps behind their leaning walls. */
export const STREET_LAMP_HEIGHT_PX = 72;

export interface Building3DHull {
  bld: Building;
  proj: Building3DProjection;
  /** Convex outline of footprint + projected roof, CCW in screen space: [x0, y0, x1, y1, ...] */
  poly: number[];
}

/** Convex hull (footprint U projected roof) of an extruded building: exactly the screen area its walls and roof cover. */
export function computeBuilding3DHull(bld: Building, proj: Building3DProjection): Building3DHull {
  const pts: number[][] = [];
  if (bld.polygon && bld.polygon.length >= 3) {
    const { vx, vy, scale } = proj;
    for (let i = 0; i < bld.polygon.length; i++) {
      const p = bld.polygon[i];
      pts.push([p.x, p.y], [vx + (p.x - vx) * scale, vy + (p.y - vy) * scale]);
    }
  } else {
    pts.push(
      [bld.x, bld.y], [bld.x + bld.width, bld.y], [bld.x + bld.width, bld.y + bld.height], [bld.x, bld.y + bld.height],
      [proj.rx, proj.ry], [proj.rx + proj.rw, proj.ry], [proj.rx + proj.rw, proj.ry + proj.rh], [proj.rx, proj.ry + proj.rh]
    );
  }
  pts.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
  const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: number[][] = [];
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop();
    lower.push(p);
  }
  const upper: number[][] = [];
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i];
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop();
    upper.push(p);
  }
  lower.pop();
  upper.pop();
  const poly: number[] = [];
  for (const p of lower.concat(upper)) poly.push(p[0], p[1]);
  return { bld, proj, poly };
}

/** Point test against a convex CCW hull, with an outward tolerance margin (px). */
export function isPointInBuilding3DHull(hull: Building3DHull, x: number, y: number, margin: number = 0): boolean {
  const poly = hull.poly;
  const n = poly.length / 2;
  for (let i = 0; i < n; i++) {
    const ax = poly[i * 2];
    const ay = poly[i * 2 + 1];
    const bx = poly[((i + 1) % n) * 2];
    const by = poly[((i + 1) % n) * 2 + 1];
    const ex = bx - ax;
    const ey = by - ay;
    const len = Math.hypot(ex, ey) || 1;
    if ((ex * (y - ay) - ey * (x - ax)) / len < -margin) return false;
  }
  return true;
}

export function isPointInBuildingFootprint(bld: Building, x: number, y: number, margin: number = 0): boolean {
  if (x < bld.x - margin || x > bld.x + bld.width + margin || y < bld.y - margin || y > bld.y + bld.height + margin) {
    return false;
  }
  if (bld.polygon && bld.polygon.length >= 3) {
    if (isPointInBuildingPolygon(bld.polygon, x, y)) return true;
    if (margin > 0) {
      for (let i = 0, n = bld.polygon.length; i < n; i++) {
        const a = bld.polygon[i];
        const b = bld.polygon[(i + 1) % n];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const lSq = dx * dx + dy * dy;
        const t = lSq > 1e-6 ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / lSq)) : 0;
        if (Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t)) <= margin) return true;
      }
    }
    return false;
  }
  return true;
}

const sortedScratch: SortedBuilding3D[] = [];
const resultScratch: SortedBuilding3D[] = [];
const inDegScratch: number[] = [];
const adjScratch: number[][] = [];
const queueScratch: number[] = [];

/**
 * Exact back-to-front painter's sort relative to perspective pivot (vx, vy).
 * Handles overlapping extruded building silhouettes via separating-axis occlusion DAG.
 */
export function sortBuildingsBackToFront(
  buildings: Building[],
  camX: number,
  camY: number,
  camAngle: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): SortedBuilding3D[] {
  sortedScratch.length = 0;
  const vx = camX - Math.cos(camAngle) * BUILDING_3D_PIVOT_DIST;
  const vy = camY - Math.sin(camAngle) * BUILDING_3D_PIVOT_DIST;
  const pad = 45;

  for (let i = 0; i < buildings.length; i++) {
    const bld = buildings[i];
    if (bld.type === 'gas_station_island') continue;
    const proj = computeBuilding3DProjection(bld, camX, camY, camAngle);
    if (
      proj.hx1 + pad < minX ||
      proj.hx0 - pad > maxX ||
      proj.hy1 + pad < minY ||
      proj.hy0 - pad > maxY
    ) {
      continue;
    }
    const cx = Math.max(bld.x, Math.min(vx, bld.x + bld.width));
    const cy = Math.max(bld.y, Math.min(vy, bld.y + bld.height));
    const dx = cx - vx;
    const dy = cy - vy;
    sortedScratch.push({ bld, proj, distSq: dx * dx + dy * dy });
  }

  const n = sortedScratch.length;
  if (n <= 1) return sortedScratch;

  sortedScratch.sort((a, b) => b.distSq - a.distSq);

  // Check if any projected hulls overlap; if none overlap, distSq order is already exact
  let hasAnyOverlap = false;
  for (let i = 0; i < n; i++) {
    const hi = sortedScratch[i].proj;
    for (let j = i + 1; j < n; j++) {
      const hj = sortedScratch[j].proj;
      if (hi.hx0 < hj.hx1 && hi.hx1 > hj.hx0 && hi.hy0 < hj.hy1 && hi.hy1 > hj.hy0) {
        hasAnyOverlap = true;
        break;
      }
    }
    if (hasAnyOverlap) break;
  }

  if (!hasAnyOverlap) return sortedScratch;

  // Build exact separating-axis occlusion DAG for overlapping pairs (draw behind -> front)
  inDegScratch.length = n;
  for (let i = 0; i < n; i++) {
    inDegScratch[i] = 0;
    if (!adjScratch[i]) adjScratch[i] = [];
    else adjScratch[i].length = 0;
  }

  for (let i = 0; i < n; i++) {
    const bi = sortedScratch[i].bld;
    const hi = sortedScratch[i].proj;
    for (let j = i + 1; j < n; j++) {
      const bj = sortedScratch[j].bld;
      const hj = sortedScratch[j].proj;
      if (hi.hx0 >= hj.hx1 || hi.hx1 <= hj.hx0 || hi.hy0 >= hj.hy1 || hi.hy1 <= hj.hy0) {
        continue;
      }

      // Check which building sits closer to V along any separating axis
      let iInFront = false;
      let jInFront = false;
      const eps = 0.5;
      if (bi.x + bi.width <= bj.x + eps && vx <= bj.x + eps) iInFront = true;
      else if (bj.x + bj.width <= bi.x + eps && vx <= bi.x + eps) jInFront = true;
      else if (bi.x >= bj.x + bj.width - eps && vx >= bj.x + bj.width - eps) iInFront = true;
      else if (bj.x >= bi.x + bi.width - eps && vx >= bi.x + bi.width - eps) jInFront = true;

      if (bi.y + bi.height <= bj.y + eps && vy <= bj.y + eps) iInFront = true;
      else if (bj.y + bj.height <= bi.y + eps && vy <= bi.y + eps) jInFront = true;
      else if (bi.y >= bj.y + bj.height - eps && vy >= bj.y + bj.height - eps) iInFront = true;
      else if (bj.y >= bi.y + bi.height - eps && vy >= bi.y + bi.height - eps) jInFront = true;

      if (iInFront && !jInFront) {
        // j behind i => draw j before i
        adjScratch[j].push(i);
        inDegScratch[i]++;
      } else if (jInFront && !iInFront) {
        // i behind j => draw i before j
        adjScratch[i].push(j);
        inDegScratch[j]++;
      }
    }
  }

  queueScratch.length = 0;
  for (let i = 0; i < n; i++) {
    if (inDegScratch[i] === 0) queueScratch.push(i);
  }

  resultScratch.length = 0;
  let head = 0;
  while (head < queueScratch.length) {
    const u = queueScratch[head++];
    resultScratch.push(sortedScratch[u]);
    const edges = adjScratch[u];
    for (let e = 0; e < edges.length; e++) {
      const v = edges[e];
      if (--inDegScratch[v] === 0) {
        queueScratch.push(v);
      }
    }
  }

  // Fallback append if degenerate overlapping footprints created a cycle
  if (resultScratch.length < n) {
    for (let i = 0; i < n; i++) {
      if (inDegScratch[i] > 0) resultScratch.push(sortedScratch[i]);
    }
  }

  return resultScratch;
}

// ============================================================================
// COLOR, HASH & GEOMETRY HELPERS (ZERO GC IN HOT LOOP)
// ============================================================================

const hexRgbCache = new Map<string, readonly [number, number, number]>();

function parseHexRgb(color: string | undefined, fallback: readonly [number, number, number]): readonly [number, number, number] {
  if (!color) return fallback;
  const cached = hexRgbCache.get(color);
  if (cached) return cached;

  let rgb: readonly [number, number, number] = fallback;
  if (color.startsWith('#')) {
    const clean = color.slice(1);
    if (clean.length === 3) {
      rgb = [
        parseInt(clean[0] + clean[0], 16) || fallback[0],
        parseInt(clean[1] + clean[1], 16) || fallback[1],
        parseInt(clean[2] + clean[2], 16) || fallback[2]
      ];
    } else if (clean.length >= 6) {
      rgb = [
        parseInt(clean.slice(0, 2), 16) || 0,
        parseInt(clean.slice(2, 4), 16) || 0,
        parseInt(clean.slice(4, 6), 16) || 0
      ];
    }
  }
  hexRgbCache.set(color, rgb);
  return rgb;
}

function shadeColor(color: string | undefined, mult: number, fallback: readonly [number, number, number] = [148, 163, 184]): string {
  const [r, g, b] = parseHexRgb(color, fallback);
  const coolShift = mult < 0.85 ? (0.85 - mult) * 14 : 0;
  const cr = Math.max(8, Math.min(255, Math.round(r * mult)));
  const cg = Math.max(10, Math.min(255, Math.round(g * mult + coolShift * 0.25)));
  const cb = Math.max(14, Math.min(255, Math.round(b * mult + coolShift)));
  return `rgb(${cr},${cg},${cb})`;
}

function fastStrHash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function cellHash(bldHash: number, wallIdx: number, floorIdx: number, bayIdx: number): number {
  let h = (bldHash ^ Math.imul(wallIdx + 1, 0x9e3779b1) ^ Math.imul(floorIdx + 3, 0x85ebca77) ^ Math.imul(bayIdx + 7, 0xc2b2ae3d)) >>> 0;
  h ^= h >>> 15;
  h = Math.imul(h, 0x2c1b3c6d) >>> 0;
  h ^= h >>> 12;
  return h >>> 0;
}

function addWallQuad(
  ctx: CanvasRenderingContext2D,
  b0x: number, b0y: number,
  b1x: number, b1y: number,
  r0x: number, r0y: number,
  r1x: number, r1y: number,
  u0: number, u1: number,
  t0: number, t1: number
): void {
  const bu0x = b0x + (b1x - b0x) * u0;
  const bu0y = b0y + (b1y - b0y) * u0;
  const ru0x = r0x + (r1x - r0x) * u0;
  const ru0y = r0y + (r1y - r0y) * u0;

  const bu1x = b0x + (b1x - b0x) * u1;
  const bu1y = b0y + (b1y - b0y) * u1;
  const ru1x = r0x + (r1x - r0x) * u1;
  const ru1y = r0y + (r1y - r0y) * u1;

  const p0x = bu0x + (ru0x - bu0x) * t0;
  const p0y = bu0y + (ru0y - bu0y) * t0;
  const p1x = bu1x + (ru1x - bu1x) * t0;
  const p1y = bu1y + (ru1y - bu1y) * t0;
  const p2x = bu1x + (ru1x - bu1x) * t1;
  const p2y = bu1y + (ru1y - bu1y) * t1;
  const p3x = bu0x + (ru0x - bu0x) * t1;
  const p3y = bu0y + (ru0y - bu0y) * t1;

  ctx.moveTo(p0x, p0y);
  ctx.lineTo(p1x, p1y);
  ctx.lineTo(p2x, p2y);
  ctx.lineTo(p3x, p3y);
  ctx.closePath();
}

function addWallLine(
  ctx: CanvasRenderingContext2D,
  b0x: number, b0y: number,
  b1x: number, b1y: number,
  r0x: number, r0y: number,
  r1x: number, r1y: number,
  u0: number, t0: number,
  u1: number, t1: number
): void {
  const bu0x = b0x + (b1x - b0x) * u0;
  const bu0y = b0y + (b1y - b0y) * u0;
  const ru0x = r0x + (r1x - r0x) * u0;
  const ru0y = r0y + (r1y - r0y) * u0;

  const bu1x = b0x + (b1x - b0x) * u1;
  const bu1y = b0y + (b1y - b0y) * u1;
  const ru1x = r0x + (r1x - r0x) * u1;
  const ru1y = r0y + (r1y - r0y) * u1;

  ctx.moveTo(bu0x + (ru0x - bu0x) * t0, bu0y + (ru0y - bu0y) * t0);
  ctx.lineTo(bu1x + (ru1x - bu1x) * t1, bu1y + (ru1y - bu1y) * t1);
}

// ============================================================================
// WALL SPECIFICATION & FACADE RENDERER
// ============================================================================

interface WallSpec {
  side: 'north' | 'south' | 'west' | 'east';
  wallIdx: number;
  b0x: number; b0y: number;
  b1x: number; b1y: number;
  r0x: number; r0y: number;
  r1x: number; r1y: number;
  nx: number; ny: number;
  length: number;
}

const wallsScratch: WallSpec[] = [];

function collectVisibleWalls(bld: Building, proj: Building3DProjection): WallSpec[] {
  wallsScratch.length = 0;
  const { rx, ry, rw, rh } = proj;
  if (proj.showNorth) {
    wallsScratch.push({
      side: 'north', wallIdx: 0,
      b0x: bld.x, b0y: bld.y,
      b1x: bld.x + bld.width, b1y: bld.y,
      r0x: rx, r0y: ry,
      r1x: rx + rw, r1y: ry,
      nx: 0, ny: -1, length: bld.width
    });
  }
  if (proj.showSouth) {
    wallsScratch.push({
      side: 'south', wallIdx: 1,
      b0x: bld.x, b0y: bld.y + bld.height,
      b1x: bld.x + bld.width, b1y: bld.y + bld.height,
      r0x: rx, r0y: ry + rh,
      r1x: rx + rw, r1y: ry + rh,
      nx: 0, ny: 1, length: bld.width
    });
  }
  if (proj.showWest) {
    wallsScratch.push({
      side: 'west', wallIdx: 2,
      b0x: bld.x, b0y: bld.y,
      b1x: bld.x, b1y: bld.y + bld.height,
      r0x: rx, r0y: ry,
      r1x: rx, r1y: ry + rh,
      nx: -1, ny: 0, length: bld.height
    });
  }
  if (proj.showEast) {
    wallsScratch.push({
      side: 'east', wallIdx: 3,
      b0x: bld.x + bld.width, b0y: bld.y,
      b1x: bld.x + bld.width, b1y: bld.y + bld.height,
      r0x: rx + rw, r0y: ry,
      r1x: rx + rw, r1y: ry + rh,
      nx: 1, ny: 0, length: bld.height
    });
  }
  return wallsScratch;
}

function getCommercialWallTheme(bld: Building): { wallColor: string; fasciaColor: string; glassColor: string; litTint: string } {
  if (bld.shopBrand === 'pharmacy_36_6' || bld.type === 'pharmacy_store') {
    return { wallColor: '#e2e8f0', fasciaColor: '#065f46', glassColor: 'rgba(16, 185, 129, 0.35)', litTint: '#a7f3d0' };
  }
  if (bld.shopBrand === 'pyaterochka') {
    return { wallColor: '#15803d', fasciaColor: '#dc2626', glassColor: 'rgba(254, 240, 138, 0.35)', litTint: '#fde68a' };
  }
  if (bld.shopBrand === 'perekrestok') {
    return { wallColor: '#14532d', fasciaColor: '#166534', glassColor: 'rgba(34, 197, 94, 0.30)', litTint: '#bbf7d0' };
  }
  if (bld.shopBrand === 'cofix_bakery') {
    return { wallColor: '#27272a', fasciaColor: '#ea580c', glassColor: 'rgba(251, 146, 60, 0.35)', litTint: '#fed7aa' };
  }
  if (bld.shopBrand === 'bean_bistro') {
    return { wallColor: '#451a03', fasciaColor: '#d97706', glassColor: 'rgba(251, 191, 36, 0.32)', litTint: '#fde68a' };
  }
  if (bld.shopBrand === 'dodo_pizza') {
    return { wallColor: '#7c2d12', fasciaColor: '#ea580c', glassColor: 'rgba(249, 115, 22, 0.34)', litTint: '#fed7aa' };
  }
  if (bld.shopBrand === 'vkusno_tochka') {
    return { wallColor: '#7f1d1d', fasciaColor: '#991b1b', glassColor: 'rgba(234, 179, 8, 0.32)', litTint: '#fef08a' };
  }
  if (bld.shopBrand === 'mvideo') {
    return { wallColor: '#1e3a8a', fasciaColor: '#dc2626', glassColor: 'rgba(56, 189, 248, 0.34)', litTint: '#bae6fd' };
  }
  if (bld.shopBrand === 'sportmaster') {
    return { wallColor: '#0369a1', fasciaColor: '#0284c7', glassColor: 'rgba(56, 189, 248, 0.32)', litTint: '#bae6fd' };
  }
  if (bld.shopBrand === 'splav_gear' || bld.type === 'tactical_store') {
    return { wallColor: '#365314', fasciaColor: '#1e293b', glassColor: 'rgba(132, 204, 22, 0.30)', litTint: '#bef264' };
  }
  if (bld.shopBrand === 'pitstop_service' || bld.type === 'auto_service_center' || bld.type === 'car_wash_station') {
    return { wallColor: '#334155', fasciaColor: '#0284c7', glassColor: 'rgba(56, 189, 248, 0.34)', litTint: '#bae6fd' };
  }
  if (bld.type === 'car_dealership') {
    return { wallColor: '#0f172a', fasciaColor: '#0284c7', glassColor: 'rgba(56, 189, 248, 0.42)', litTint: '#e0f2fe' };
  }
  return {
    wallColor: bld.color || '#64748b',
    fasciaColor: bld.accentColor || '#334155',
    glassColor: 'rgba(56, 189, 248, 0.30)',
    litTint: '#fde68a'
  };
}

function isGarageType(bld: Building): boolean {
  return (
    bld.type === 'garage_cooperative' ||
    bld.type === 'garage_box' ||
    bld.type === 'garage_workshop' ||
    bld.type === 'garage_gatehouse' ||
    bld.type === 'garage_substation' ||
    (!!bld.id && bld.id.startsWith('garage_gsk_'))
  );
}

function isCommercialRetailType(bld: Building): boolean {
  return (
    bld.shopBrand !== undefined ||
    bld.type === 'shop' ||
    bld.type === 'shopping_mall' ||
    bld.type === 'commercial' ||
    bld.type === 'commercial_gallery' ||
    bld.type === 'tactical_store' ||
    bld.type === 'auto_service_center' ||
    bld.type === 'car_wash_station' ||
    bld.type === 'pharmacy_store' ||
    bld.type === 'supermarket_store' ||
    bld.type === 'bakery_cafe' ||
    bld.type === 'coffee_bistro' ||
    bld.type === 'electronics_store' ||
    bld.type === 'sports_store' ||
    bld.type === 'fast_food_restaurant' ||
    bld.type === 'pizzeria_restaurant' ||
    bld.type === 'car_dealership' ||
    bld.type === 'gas_station_shop'
  );
}

function renderPolygonBuilding3DWalls(
  ctx: CanvasRenderingContext2D,
  bld: Building,
  proj: Building3DProjection,
  sunState: SunDirLike,
  nightAlpha: number
): void {
  const poly = bld.polygon;
  if (!poly || poly.length < 3) return;
  const n = poly.length;
  const { vx, vy, scale } = proj;
  const sign = getPolygonSignedArea(poly) >= 0 ? 1 : -1;

  interface PolyWall {
    wallIdx: number;
    b0x: number;
    b0y: number;
    b1x: number;
    b1y: number;
    r0x: number;
    r0y: number;
    r1x: number;
    r1y: number;
    length: number;
    nx: number;
    ny: number;
    distSq: number;
  }

  const walls: PolyWall[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = poly[i];
    const p1 = poly[(i + 1) % n];
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    const len = Math.hypot(dx, dy);
    if (len < 1.5) continue;
    const nx = (sign * dy) / len;
    const ny = (-sign * dx) / len;
    const mx = (p0.x + p1.x) * 0.5;
    const my = (p0.y + p1.y) * 0.5;
    if (nx * (vx - mx) + ny * (vy - my) <= 0.25) continue;
    const ddx = mx - vx;
    const ddy = my - vy;
    walls.push({
      wallIdx: i,
      b0x: p0.x,
      b0y: p0.y,
      b1x: p1.x,
      b1y: p1.y,
      r0x: vx + (p0.x - vx) * scale,
      r0y: vy + (p0.y - vy) * scale,
      r1x: vx + (p1.x - vx) * scale,
      r1y: vy + (p1.y - vy) * scale,
      length: len,
      nx,
      ny,
      distSq: ddx * ddx + ddy * ddy,
    });
  }
  if (walls.length === 0) return;
  walls.sort((a, b) => b.distSq - a.distSq);

  const floors = Math.max(1, proj.floors);
  const bldHash = fastStrHash(bld.id || 'osm');
  const rawBaseColor = bld.color || '#cbd5e1';
  const isGlass = bld.type === 'business_center' || bld.type === 'modern_residential';
  const isBrick = bld.type === 'brick_residential';
  const isSubstation = bld.type === 'garage_substation';
  const isIndustrial = bld.type === 'industrial' || bld.type === 'garage_box' || isSubstation;
  const isRetail =
    bld.type === 'shop' ||
    bld.type === 'shopping_mall' ||
    bld.type === 'supermarket_store' ||
    bld.type === 'commercial' ||
    bld.type === 'pharmacy_store' ||
    bld.type === 'coffee_bistro' ||
    bld.type === 'bakery_cafe' ||
    bld.type === 'fast_food_restaurant' ||
    bld.type === 'pizzeria_restaurant';

  const drawQuad = (w: PolyWall, u0: number, u1: number, t0: number, t1: number) => {
    const b0x = w.b0x + (w.b1x - w.b0x) * u0;
    const b0y = w.b0y + (w.b1y - w.b0y) * u0;
    const b1x = w.b0x + (w.b1x - w.b0x) * u1;
    const b1y = w.b0y + (w.b1y - w.b0y) * u1;
    const r0x = w.r0x + (w.r1x - w.r0x) * u0;
    const r0y = w.r0y + (w.r1y - w.r0y) * u0;
    const r1x = w.r0x + (w.r1x - w.r0x) * u1;
    const r1y = w.r0y + (w.r1y - w.r0y) * u1;
    const q00x = b0x + (r0x - b0x) * t0;
    const q00y = b0y + (r0y - b0y) * t0;
    const q10x = b1x + (r1x - b1x) * t0;
    const q10y = b1y + (r1y - b1y) * t0;
    const q11x = b1x + (r1x - b1x) * t1;
    const q11y = b1y + (r1y - b1y) * t1;
    const q01x = b0x + (r0x - b0x) * t1;
    const q01y = b0y + (r0y - b0y) * t1;
    ctx.moveTo(q00x, q00y);
    ctx.lineTo(q10x, q10y);
    ctx.lineTo(q11x, q11y);
    ctx.lineTo(q01x, q01y);
    ctx.closePath();
  };

  for (let wi = 0; wi < walls.length; wi++) {
    const w = walls[wi];
    const sunDot = w.nx * sunState.sunDirX + w.ny * sunState.sunDirY;
    const dayMult = 0.64 + (sunDot * 0.5 + 0.5) * 0.44;
    const lightMult = dayMult * (1 - nightAlpha * 0.16) + 0.70 * (nightAlpha * 0.16);

    ctx.fillStyle = shadeColor(rawBaseColor, lightMult);
    ctx.beginPath();
    ctx.moveTo(w.b0x, w.b0y);
    ctx.lineTo(w.b1x, w.b1y);
    ctx.lineTo(w.r1x, w.r1y);
    ctx.lineTo(w.r0x, w.r0y);
    ctx.closePath();
    ctx.fill();

    // Ground plinth strip
    ctx.fillStyle = shadeColor(rawBaseColor, lightMult * 0.62);
    ctx.beginPath();
    drawQuad(w, 0, 1, 0, Math.min(0.18, 0.45 / floors));
    ctx.fill();

    // Subtle floor bands for multi-story facades
    if (floors >= 2) {
      ctx.strokeStyle = isGlass
        ? `rgba(15, 23, 42, ${0.42.toFixed(2)})`
        : isBrick
        ? `rgba(60, 32, 24, ${0.28.toFixed(2)})`
        : `rgba(15, 23, 42, ${0.22.toFixed(2)})`;
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      for (let f = 1; f < floors; f++) {
        const t = f / floors;
        ctx.moveTo(w.b0x + (w.r0x - w.b0x) * t, w.b0y + (w.r0y - w.b0y) * t);
        ctx.lineTo(w.b1x + (w.r1x - w.b1x) * t, w.b1y + (w.r1y - w.b1y) * t);
      }
      ctx.stroke();
    }

    // Architectural windows matching floor count and facade length
    if (!isIndustrial && w.length >= 20) {
      const baySpacing = isGlass ? 14 : 20;
      const numBays = Math.max(1, Math.min(28, Math.floor(w.length / baySpacing)));
      const glassColor = isGlass ? 'rgba(30, 58, 95, 0.72)' : 'rgba(22, 34, 52, 0.62)';
      ctx.fillStyle = glassColor;
      ctx.beginPath();
      for (let f = 0; f < floors; f++) {
        if (f === 0 && isRetail) continue;
        const t0 = (f + 0.24) / floors;
        const t1 = (f + 0.76) / floors;
        for (let b = 0; b < numBays; b++) {
          const pad = isGlass ? 0.08 : 0.24;
          const u0 = (b + pad) / numBays;
          const u1 = (b + 1 - pad) / numBays;
          drawQuad(w, u0, u1, t0, t1);
        }
      }
      ctx.fill();

      // Storefront glazing on ground floor of retail buildings
      if (isRetail) {
        ctx.fillStyle = nightAlpha > 0.25 ? `rgba(254, 240, 138, ${(0.28 + nightAlpha * 0.45).toFixed(2)})` : 'rgba(30, 58, 95, 0.68)';
        ctx.beginPath();
        drawQuad(w, 0.06, 0.94, 0.08, Math.min(0.82, 0.78 / floors));
        ctx.fill();
      }

      // Warm lit windows at dusk/night
      if (nightAlpha > 0.18) {
        ctx.fillStyle = `rgba(253, 224, 140, ${(0.35 + nightAlpha * 0.50).toFixed(2)})`;
        ctx.beginPath();
        let anyLit = false;
        for (let f = 0; f < floors; f++) {
          if (f === 0 && isRetail) continue;
          const t0 = (f + 0.26) / floors;
          const t1 = (f + 0.74) / floors;
          for (let b = 0; b < numBays; b++) {
            const h = cellHash(bldHash, w.wallIdx, f, b) % 100;
            if (h < 22) {
              const pad = isGlass ? 0.10 : 0.25;
              drawQuad(w, (b + pad) / numBays, (b + 1 - pad) / numBays, t0, t1);
              anyLit = true;
            }
          }
        }
        if (anyLit) ctx.fill();
      }
    }

    // Industrial / Substation exterior detail (louvered vents & HV hazard sign)
    if (isSubstation && w.length >= 16) {
      ctx.fillStyle = 'rgba(30, 41, 59, 0.72)';
      ctx.beginPath();
      drawQuad(w, 0.18, 0.42, 0.35, 0.72);
      ctx.fill();
      if (w.length >= 26) {
        ctx.fillStyle = '#eab308';
        ctx.beginPath();
        drawQuad(w, 0.62, 0.74, 0.34, 0.66);
        ctx.fill();
      }
    }

    // Wall edge crease
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.34)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(w.b0x, w.b0y);
    ctx.lineTo(w.r0x, w.r0y);
    ctx.stroke();

    // Subtle cornice / roof lip
    ctx.strokeStyle = shadeColor(rawBaseColor, Math.min(1.2, lightMult * 1.12));
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(w.r0x, w.r0y);
    ctx.lineTo(w.r1x, w.r1y);
    ctx.stroke();
  }
}

export function renderPolygonBuildingRoof(
  ctx: CanvasRenderingContext2D,
  bld: Building,
  proj: Building3DProjection,
  _nightAlpha: number
): void {
  const poly = bld.polygon;
  if (!poly || poly.length < 3) return;
  const { vx, vy, scale } = proj;
  const n = poly.length;

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(vx + (poly[0].x - vx) * scale, vy + (poly[0].y - vy) * scale);
  for (let i = 1; i < n; i++) {
    ctx.lineTo(vx + (poly[i].x - vx) * scale, vy + (poly[i].y - vy) * scale);
  }
  ctx.closePath();

  const roofColor = bld.roofColor || '#334155';
  ctx.fillStyle = roofColor;
  ctx.fill();

  // Inner parapet membrane
  ctx.save();
  ctx.clip();
  ctx.strokeStyle = shadeColor(roofColor, 0.72);
  ctx.lineWidth = 6 * scale;
  ctx.stroke();

  // Subtle roof ridge/panel detail for larger roofs
  const cx = bld.x + bld.width * 0.5;
  const cy = bld.y + bld.height * 0.5;
  const pcx = vx + (cx - vx) * scale;
  const pcy = vy + (cy - vy) * scale;
  if (bld.roofDetails && bld.roofDetails.length > 0 && bld.width > 55 && bld.height > 55) {
    for (let i = 0; i < bld.roofDetails.length; i++) {
      const rd = bld.roofDetails[i];
      const rx = vx + (bld.x + rd.rx * bld.width - vx) * scale;
      const ry = vy + (bld.y + rd.ry * bld.height - vy) * scale;
      const rw = rd.rw * scale;
      const rh = rd.rh * scale;
      if (rd.type === 'ac') {
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(rx - rw * 0.5, ry - rh * 0.5, rw, rh);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(rx - rw * 0.5, ry - rh * 0.5, rw, rh);
      } else if (rd.type === 'skylight') {
        ctx.fillStyle = 'rgba(125, 211, 252, 0.42)';
        ctx.fillRect(rx - rw * 0.5, ry - rh * 0.5, rw, rh);
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.55)';
        ctx.lineWidth = 1;
        ctx.strokeRect(rx - rw * 0.5, ry - rh * 0.5, rw, rh);
      } else if (rd.type === 'antenna') {
        ctx.strokeStyle = '#64748b';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(rx - 4, ry);
        ctx.lineTo(rx + 4, ry);
        ctx.moveTo(rx, ry - 4);
        ctx.lineTo(rx, ry + 4);
        ctx.stroke();
      }
    }
  } else if (bld.roofShape) {
    const rs = bld.roofShape.toLowerCase();
    const minDim = Math.min(bld.width, bld.height) * scale;
    if (rs === 'gabled' || rs === 'hipped' || rs === 'half-hipped') {
      const horiz = bld.width >= bld.height;
      const dx = horiz ? (bld.width * 0.5) * scale : 0;
      const dy = horiz ? 0 : (bld.height * 0.5) * scale;
      const inset = rs === 'hipped' ? 0.62 : 1.0;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
      ctx.beginPath();
      if (horiz) {
        ctx.moveTo(pcx - bld.width * 0.6 * scale, pcy);
        ctx.lineTo(pcx + bld.width * 0.6 * scale, pcy);
        ctx.lineTo(pcx + bld.width * 0.6 * scale, pcy + bld.height * 0.6 * scale);
        ctx.lineTo(pcx - bld.width * 0.6 * scale, pcy + bld.height * 0.6 * scale);
      } else {
        ctx.moveTo(pcx, pcy - bld.height * 0.6 * scale);
        ctx.lineTo(pcx + bld.width * 0.6 * scale, pcy - bld.height * 0.6 * scale);
        ctx.lineTo(pcx + bld.width * 0.6 * scale, pcy + bld.height * 0.6 * scale);
        ctx.lineTo(pcx, pcy + bld.height * 0.6 * scale);
      }
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = shadeColor(roofColor, 1.32);
      ctx.lineWidth = Math.max(1.2, Math.min(2.6, minDim * 0.04));
      ctx.beginPath();
      ctx.moveTo(pcx - dx * inset, pcy - dy * inset);
      ctx.lineTo(pcx + dx * inset, pcy + dy * inset);
      ctx.stroke();
    } else if (rs === 'pyramidal') {
      ctx.strokeStyle = shadeColor(roofColor, 1.28);
      ctx.lineWidth = 1.4;
      for (let i = 0; i < n; i++) {
        ctx.beginPath();
        ctx.moveTo(pcx, pcy);
        ctx.lineTo(vx + (poly[i].x - vx) * scale, vy + (poly[i].y - vy) * scale);
        ctx.stroke();
      }
    } else if (rs === 'dome' || rs === 'round' || rs === 'onion') {
      const r = Math.max(6, minDim * 0.45);
      const grad = ctx.createRadialGradient(pcx - r * 0.25, pcy - r * 0.25, r * 0.08, pcx, pcy, r);
      grad.addColorStop(0, shadeColor(roofColor, 1.38));
      grad.addColorStop(0.65, roofColor);
      grad.addColorStop(1, shadeColor(roofColor, 0.7));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(pcx, pcy, r, 0, Math.PI * 2);
      ctx.fill();
    } else if (rs === 'skillion' || rs === 'shed') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
      ctx.fillRect(pcx - bld.width * 0.6 * scale, pcy - bld.height * 0.6 * scale, bld.width * 1.2 * scale, bld.height * 0.55 * scale);
    }
  } else if (bld.type === 'garage_substation' && bld.width > 18 && bld.height > 18) {
    // Substation roof equipment: cooling radiator fins, oil tank & 3 HV porcelain bushings
    ctx.fillStyle = '#475569';
    ctx.fillRect(pcx - bld.width * 0.24 * scale, pcy - bld.height * 0.18 * scale, bld.width * 0.48 * scale, bld.height * 0.36 * scale);
    for (const dx of [-0.14, 0, 0.14]) {
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.arc(pcx + bld.width * dx * scale, pcy, Math.max(1.8, 2.4 * scale), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (bld.type === 'suburban' && bld.width > 36 && bld.height > 36) {
    // Soft highlight sheen on small pitched roof
    ctx.fillStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.fillRect(pcx - bld.width * 0.6 * scale, pcy - bld.height * 0.6 * scale, bld.width * 1.2 * scale, bld.height * 0.6 * scale);
  }
  ctx.restore();

  // Crisp parapet rim (canopies get a subtle fascia edge)
  ctx.strokeStyle = bld.isCanopy ? shadeColor(roofColor, 1.45) : shadeColor(roofColor, 1.25);
  ctx.lineWidth = bld.isCanopy ? 2.2 : 1.4;
  ctx.stroke();
  ctx.restore();
}

export function renderBuilding3DWalls(
  ctx: CanvasRenderingContext2D,
  bld: Building,
  proj: Building3DProjection,
  sunState: SunDirLike,
  nightAlpha: number
): void {
  if (bld.type === 'gas_station_canopy' || bld.type === 'gas_station_island' || bld.type === 'park_monument' || bld.type === 'garage_ramp' || bld.garageSubtype === 'ramp') {
    return;
  }

  if (bld.isCanopy && bld.polygon && bld.polygon.length >= 3) {
    // Open-air canopy: slim steel columns instead of solid walls
    const poly = bld.polygon;
    const step = Math.max(1, Math.floor(poly.length / 4));
    ctx.save();
    ctx.fillStyle = '#64748b';
    for (let i = 0; i < poly.length; i += step) {
      const p = poly[i];
      ctx.fillRect(p.x - 2.5, p.y - 2.5, 5, 5);
    }
    ctx.restore();
    return;
  }

  if (bld.polygon && bld.polygon.length >= 3) {
    renderPolygonBuilding3DWalls(ctx, bld, proj, sunState, nightAlpha);
    return;
  }

  const walls = collectVisibleWalls(bld, proj);
  if (walls.length === 0) return;

  const floors = proj.floors;
  const bldHash = fastStrHash(bld.id || 'bld');
  const isGarage = isGarageType(bld);
  const isRetail = !isGarage && isCommercialRetailType(bld);
  const retailTheme = isRetail ? getCommercialWallTheme(bld) : null;

  for (let wi = 0; wi < walls.length; wi++) {
    const w = walls[wi];
    const wallLen = Math.max(1, w.length);

    // Sun-based directional lighting (strong readable 3D contrast between sunlit & shaded walls)
    const sunDot = w.nx * sunState.sunDirX + w.ny * sunState.sunDirY; // -1 .. +1
    const dayMult = 0.66 + (sunDot * 0.5 + 0.5) * 0.42; // 0.66 .. 1.08
    const lightMult = dayMult * (1 - nightAlpha * 0.14) + 0.72 * (nightAlpha * 0.14);

    // Base facade color
    let rawBaseColor = bld.color || '#94a3b8';
    if (isGarage) {
      const sub = bld.garageSubtype || 'brick';
      rawBaseColor =
        sub === 'silicate' ? (bld.color || '#cbd5e1') :
        sub === 'concrete' ? (bld.color || '#64748b') :
        sub === 'metal' ? (bld.color || '#475569') :
        (bld.color || '#854d0e');
    } else if (isRetail && retailTheme) {
      rawBaseColor = retailTheme.wallColor;
    } else if (bld.type === 'business_center') {
      rawBaseColor = '#1e293b';
    } else if (bld.type === 'real_estate_agency') {
      rawBaseColor = '#1e293b';
    } else if (bld.type === 'suburban') {
      rawBaseColor = floors >= 2 ? (bld.color || '#b45309') : (bld.roofColor || '#5c3a21');
    } else if (bld.type === 'railway_station') {
      rawBaseColor = bld.color || '#cbd5e1';
    } else if (bld.type === 'railway_warehouse') {
      rawBaseColor = '#475569';
    } else if (bld.type === 'railway_crossing_post') {
      rawBaseColor = '#e2e8f0';
    } else if (bld.type === 'industrial') {
      rawBaseColor = bld.color || '#334155';
    }

    // 1. Main wall quad fill
    ctx.fillStyle = shadeColor(rawBaseColor, lightMult);
    ctx.beginPath();
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 1, 0, 1);
    ctx.fill();

    // 2. Ground plinth / socle band (цоколь) & Roof eave / cornice shadow
    const socleTopT = Math.min(0.18, 0.24 / floors);
    ctx.fillStyle = bld.type === 'suburban' && floors === 1 ? 'rgba(20, 12, 6, 0.45)' : 'rgba(15, 23, 42, 0.42)';
    ctx.beginPath();
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, r1yFix(w), 0, 1, 0, socleTopT);
    ctx.fill();

    // Subtle upper parapet shadow right below the roof line
    const eaveT = Math.max(0.84, 1 - 0.18 / floors);
    ctx.fillStyle = 'rgba(2, 6, 23, 0.28)';
    ctx.beginPath();
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 1, eaveT, 1);
    ctx.fill();

    // 3. Archetype-specific 3D facade structure & floor details
    if (isGarage) {
      thisRenderGarageWall(ctx, bld, w, lightMult, nightAlpha);
    } else if (bld.type === 'suburban') {
      thisRenderSuburbanWall(ctx, bld, w, floors, lightMult, nightAlpha, bldHash);
    } else if (bld.type === 'industrial' || bld.type === 'railway_warehouse') {
      thisRenderIndustrialWall(ctx, bld, w, lightMult, nightAlpha);
    } else if (bld.type === 'railway_crossing_post') {
      thisRenderCrossingPostWall(ctx, w, nightAlpha);
    } else if (bld.type === 'railway_station') {
      thisRenderRailwayStationWall(ctx, bld, w, floors, lightMult, nightAlpha);
    } else if (bld.type === 'business_center') {
      thisRenderBusinessCenterWall(ctx, bld, w, floors, nightAlpha, bldHash);
    } else if (bld.type === 'modern_residential') {
      thisRenderModernResidentialWall(ctx, bld, w, floors, lightMult, nightAlpha, bldHash);
    } else if (bld.type === 'panel_apartment') {
      thisRenderPanelApartmentWall(ctx, bld, w, floors, nightAlpha, bldHash);
    } else if (isRetail && retailTheme && floors === 1) {
      thisRenderSingleFloorRetailWall(ctx, bld, w, retailTheme, nightAlpha);
    } else if (isRetail && retailTheme && floors >= 2) {
      thisRenderMultiFloorCommercialWall(ctx, bld, w, floors, retailTheme, nightAlpha, bldHash);
    } else {
      // Multi-story brick_residential, office, residential, hospital, police_station,
      // school_kindergarten, fire_station, real_estate_agency, cultural_center, transit_hub, sports_stadium
      thisRenderInstitutionalOrBrickWall(ctx, bld, w, floors, lightMult, nightAlpha, bldHash);
    }

    // 4. Crisp corner & roofline architectural stroke
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 0, 0, 1);
    addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 1, 0, 1, 1);
    addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 0, 1, 0);
    ctx.stroke();
  }
}

// Helper just to keep arg list clean inside inline calls
function r1yFix(w: WallSpec): number {
  return w.r1y;
}

function thisRenderGarageWall(
  ctx: CanvasRenderingContext2D,
  bld: Building,
  w: WallSpec,
  _lightMult: number,
  nightAlpha: number
): void {
  const sub = bld.garageSubtype || 'brick';
  const wallLen = Math.max(1, w.length);

  // Wall surface seams (mortar / panel joints / corrugated metal)
  ctx.strokeStyle = sub === 'concrete' ? 'rgba(15, 23, 42, 0.45)' : 'rgba(15, 23, 42, 0.28)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  if (sub === 'metal') {
    const step = 4 / wallLen;
    for (let u = step; u < 1 - step * 0.5; u += step) {
      addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u, 0.1, u, 0.95);
    }
  } else if (sub === 'concrete') {
    const step = 16 / wallLen;
    for (let u = step; u < 1 - step * 0.5; u += step) {
      addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u, 0.1, u, 0.95);
    }
  } else {
    for (let t = 0.3; t < 0.9; t += 0.22) {
      addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, t, 1, t);
    }
  }
  ctx.stroke();

  const side = bld.entranceSide || 'south';
  if (w.side !== side) return;

  const isGatehouse = bld.type === 'garage_gatehouse' || sub === 'gatehouse';
  const isSubstation = bld.type === 'garage_substation' || sub === 'substation';

  if (isGatehouse) {
    // Guardhouse window + doorway
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.34, 0.68, 0.28, 0.72);
    ctx.fill();
    ctx.fillStyle = nightAlpha > 0.25 ? '#fef08a' : '#38bdf8';
    ctx.beginPath();
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.37, 0.65, 0.34, 0.66);
    ctx.fill();
    return;
  }

  if (isSubstation) {
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.24, 0.76, 0.08, 0.78);
    ctx.fill();
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.45, 0.55, 0.38, 0.58);
    ctx.fill();
    return;
  }

  // Standard steel double swing garage gates on the front wall
  const gateW = Math.min(wallLen - 6, 30);
  const halfFrac = (gateW * 0.5) / wallLen;
  const u0 = Math.max(0.08, 0.5 - halfFrac);
  const u1 = Math.min(0.92, 0.5 + halfFrac);

  // Dark frame
  ctx.fillStyle = '#09090b';
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u0 - 0.02, u1 + 0.02, 0.05, 0.78);
  ctx.fill();

  // Painted steel doors
  ctx.fillStyle = bld.garageDoorColor || '#1e3a8a';
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u0, u1, 0.06, 0.74);
  ctx.fill();

  // Center leaf seam + wicket outline
  ctx.strokeStyle = '#020617';
  ctx.lineWidth = 1;
  ctx.beginPath();
  addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.5, 0.06, 0.5, 0.74);
  ctx.stroke();

  // Padlock
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.48, 0.52, 0.34, 0.44);
  ctx.fill();
}

function thisRenderSuburbanWall(
  ctx: CanvasRenderingContext2D,
  bld: Building,
  w: WallSpec,
  floors: number,
  _lightMult: number,
  nightAlpha: number,
  bldHash: number
): void {
  const wallLen = Math.max(1, w.length);

  if (floors === 1) {
    // Log courses along 1F izba wall
    ctx.strokeStyle = 'rgba(20, 10, 5, 0.45)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let t = 0.25; t < 0.85; t += 0.2) {
      addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, t, 1, t);
    }
    ctx.stroke();
  } else {
    // 2F cottage floor separation cornice
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.38)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 0.5, 1, 0.5);
    ctx.stroke();
  }

  // Windows with carved wooden frames (наличники) on each floor
  const numWins = Math.max(1, Math.min(6, Math.floor(wallLen / 22)));
  const trimColor = bld.accentColor || '#f8fafc';
  const glassDark = '#0f172a';
  const glassLit = '#fde047';

  // Frames batch
  ctx.fillStyle = trimColor;
  ctx.beginPath();
  for (let f = 0; f < floors; f++) {
    const t0 = (f + 0.26) / floors;
    const t1 = (f + 0.72) / floors;
    for (let i = 1; i <= numWins; i++) {
      const uc = i / (numWins + 1);
      const hw = Math.min(0.08, 4.5 / wallLen);
      addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, uc + hw, t0, t1);
    }
  }
  ctx.fill();

  // Dark glass batch
  ctx.fillStyle = glassDark;
  ctx.beginPath();
  for (let f = 0; f < floors; f++) {
    const t0 = (f + 0.32) / floors;
    const t1 = (f + 0.66) / floors;
    for (let i = 1; i <= numWins; i++) {
      const uc = i / (numWins + 1);
      const hw = Math.min(0.055, 3.0 / wallLen);
      addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, uc + hw, t0, t1);
    }
  }
  ctx.fill();

  if (nightAlpha > 0.1) {
    ctx.fillStyle = glassLit;
    ctx.globalAlpha = Math.min(1, nightAlpha * 1.1);
    ctx.beginPath();
    let anyLit = false;
    for (let f = 0; f < floors; f++) {
      const t0 = (f + 0.33) / floors;
      const t1 = (f + 0.65) / floors;
      for (let i = 1; i <= numWins; i++) {
        if ((cellHash(bldHash, w.wallIdx, f, i) % 100) < 42) {
          const uc = i / (numWins + 1);
          const hw = Math.min(0.05, 2.7 / wallLen);
          addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, uc + hw, t0, t1);
          anyLit = true;
        }
      }
    }
    if (anyLit) ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function thisRenderIndustrialWall(
  ctx: CanvasRenderingContext2D,
  bld: Building,
  w: WallSpec,
  _lightMult: number,
  nightAlpha: number
): void {
  const wallLen = Math.max(1, w.length);

  // Corrugated steel vertical sheet ribs
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  const ribStep = Math.max(8 / wallLen, 0.025);
  for (let u = ribStep; u < 1 - ribStep * 0.5; u += ribStep) {
    addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u, 0.1, u, 0.94);
  }
  ctx.stroke();

  // Horizontal structural steel girder line
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 0.56, 1, 0.56);
  ctx.stroke();

  // High industrial clerestory ribbon windows (фонарное остекление под крышей)
  if (wallLen >= 40) {
    const winColor = nightAlpha > 0.2 ? 'rgba(253, 224, 71, 0.72)' : 'rgba(14, 165, 233, 0.38)';
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.08, 0.92, 0.62, 0.80);
    ctx.fill();

    ctx.fillStyle = winColor;
    ctx.beginPath();
    const bays = Math.max(2, Math.floor((wallLen * 0.84) / 18));
    for (let b = 0; b < bays; b++) {
      const u0 = 0.08 + (b / bays) * 0.84 + 0.01;
      const u1 = 0.08 + ((b + 1) / bays) * 0.84 - 0.01;
      if (u1 > u0) {
        addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u0, u1, 0.64, 0.78);
      }
    }
    ctx.fill();
  }

  // Loading dock bay roll-up doors on South wall or entrance side (matching renderBuildingBases)
  const dockSide = bld.entranceSide || 'south';
  if (bld.type === 'industrial' && w.side === dockSide && wallLen >= 60) {
    const dockCount = Math.min(4, Math.max(1, Math.floor((wallLen - 20) / 30)));
    const dockFrac = Math.min(0.18, 20 / wallLen);
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    for (let i = 0; i < dockCount; i++) {
      const uc = (i + 1) / (dockCount + 1);
      addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - dockFrac * 0.5, uc + dockFrac * 0.5, 0.02, 0.52);
    }
    ctx.fill();

    // Yellow safety portal lintels
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    for (let i = 0; i < dockCount; i++) {
      const uc = (i + 1) / (dockCount + 1);
      addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - dockFrac * 0.54, uc + dockFrac * 0.54, 0.50, 0.55);
    }
    ctx.fill();
  }
}

function thisRenderCrossingPostWall(
  ctx: CanvasRenderingContext2D,
  w: WallSpec,
  nightAlpha: number
): void {
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.25, 0.75, 0.28, 0.76);
  ctx.fill();
  ctx.fillStyle = nightAlpha > 0.2 ? '#fef08a' : '#38bdf8';
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.29, 0.71, 0.33, 0.71);
  ctx.fill();
}

function thisRenderRailwayStationWall(
  ctx: CanvasRenderingContext2D,
  _bld: Building,
  w: WallSpec,
  floors: number,
  _lightMult: number,
  nightAlpha: number
): void {
  const wallLen = Math.max(1, w.length);

  // Neoclassical stone cornice between 1st and 2nd floor
  ctx.strokeStyle = 'rgba(30, 41, 59, 0.45)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 0.5, 1, 0.5);
  ctx.stroke();

  // Tall neoclassical windows across 2 floors
  const numBays = Math.max(3, Math.floor(wallLen / 18));
  ctx.fillStyle = '#1e293b';
  ctx.beginPath();
  for (let f = 0; f < floors; f++) {
    const t0 = (f + 0.18) / floors;
    const t1 = (f + 0.82) / floors;
    for (let b = 0; b < numBays; b++) {
      const uc = (b + 0.5) / numBays;
      const hw = Math.min(0.035, 3.8 / wallLen);
      addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, uc + hw, t0, t1);
    }
  }
  ctx.fill();

  ctx.fillStyle = nightAlpha > 0.2 ? '#fde68a' : '#38bdf8';
  ctx.globalAlpha = nightAlpha > 0.2 ? Math.min(0.95, 0.45 + nightAlpha * 0.6) : 0.48;
  ctx.beginPath();
  for (let f = 0; f < floors; f++) {
    const t0 = (f + 0.22) / floors;
    const t1 = (f + 0.78) / floors;
    for (let b = 0; b < numBays; b++) {
      const uc = (b + 0.5) / numBays;
      const hw = Math.min(0.028, 3.0 / wallLen);
      addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, uc + hw, t0, t1);
    }
  }
  ctx.fill();
  ctx.globalAlpha = 1;
}

function thisRenderBusinessCenterWall(
  ctx: CanvasRenderingContext2D,
  bld: Building,
  w: WallSpec,
  floors: number,
  nightAlpha: number,
  bldHash: number
): void {
  const wallLen = Math.max(1, w.length);
  const numBays = Math.max(3, Math.floor(wallLen / 13));

  // Glass curtain-wall ribbon for each of the 16 floors (leaves crisp dark aluminum spandrel band between floors!)
  ctx.fillStyle = 'rgba(14, 116, 144, 0.52)';
  ctx.beginPath();
  for (let f = 0; f < floors; f++) {
    const t0 = (f + 0.22) / floors;
    const t1 = (f + 0.88) / floors;
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.02, 0.98, t0, t1);
  }
  ctx.fill();

  // Lit office window bays (subtle during dusk/day on deep interiors, bright at night)
  if (nightAlpha > 0.08) {
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    let hasWarm = false;
    for (let f = 0; f < floors; f++) {
      const t0 = (f + 0.24) / floors;
      const t1 = (f + 0.84) / floors;
      for (let b = 0; b < numBays; b++) {
        const h = cellHash(bldHash, w.wallIdx, f, b) % 100;
        if (h < 28) {
          const u0 = 0.02 + (b / numBays) * 0.96 + 0.004;
          const u1 = 0.02 + ((b + 1) / numBays) * 0.96 - 0.004;
          addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u0, u1, t0, t1);
          hasWarm = true;
        }
      }
    }
    if (hasWarm) {
      ctx.globalAlpha = Math.min(0.95, nightAlpha * 1.05);
      ctx.fill();
    }

    ctx.fillStyle = '#bae6fd';
    ctx.beginPath();
    let hasCool = false;
    for (let f = 0; f < floors; f++) {
      const t0 = (f + 0.24) / floors;
      const t1 = (f + 0.84) / floors;
      for (let b = 0; b < numBays; b++) {
        const h = cellHash(bldHash, w.wallIdx, f, b) % 100;
        if (h >= 28 && h < 44) {
          const u0 = 0.02 + (b / numBays) * 0.96 + 0.004;
          const u1 = 0.02 + ((b + 1) / numBays) * 0.96 - 0.004;
          addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u0, u1, t0, t1);
          hasCool = true;
        }
      }
    }
    if (hasCool) {
      ctx.globalAlpha = Math.min(0.85, nightAlpha * 0.95);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  } else {
    // Daytime crisp sky specular reflections across glass floors
    ctx.fillStyle = 'rgba(186, 230, 253, 0.22)';
    ctx.beginPath();
    for (let f = 1; f < floors; f += 2) {
      const t0 = (f + 0.24) / floors;
      const t1 = (f + 0.84) / floors;
      addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.06, 0.42, t0, t1);
    }
    ctx.fill();
  }

  // Vertical curtain mullions & crisp floor spandrel lines
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (let b = 1; b < numBays; b++) {
    const u = 0.02 + (b / numBays) * 0.96;
    addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u, 0.04, u, 0.98);
  }
  ctx.stroke();

  // Lobby cyan LED crown accent on ground floor
  ctx.fillStyle = bld.accentColor || '#38bdf8';
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.02, 0.98, 1 / floors - 0.015, 1 / floors + 0.006);
  ctx.fill();
}

function thisRenderModernResidentialWall(
  ctx: CanvasRenderingContext2D,
  bld: Building,
  w: WallSpec,
  floors: number,
  lightMult: number,
  nightAlpha: number,
  bldHash: number
): void {
  const wallLen = Math.max(1, w.length);
  const numBays = Math.max(2, Math.floor(wallLen / 16));

  // Signature vertical architectural accent cladding stripes
  ctx.fillStyle = shadeColor(bld.accentColor || '#ea580c', lightMult);
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.05, 0.11, 1 / floors, 0.98);
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.89, 0.95, 1 / floors, 0.98);
  ctx.fill();

  // Podium ground floor dark granite base
  ctx.fillStyle = shadeColor('#334155', lightMult);
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 1, 0, 0.94 / floors);
  ctx.fill();

  // Horizontal floor bands (clear floor-by-floor divisions across all 12 stories)
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.34)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let f = 1; f < floors; f++) {
    const t = f / floors;
    addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, t, 1, t);
  }
  ctx.stroke();

  // Windows per floor (batched dark glass)
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  for (let f = 0; f < floors; f++) {
    const t0 = (f + 0.24) / floors;
    const t1 = (f + 0.78) / floors;
    for (let b = 0; b < numBays; b++) {
      const uc = 0.13 + ((b + 0.5) / numBays) * 0.74;
      const hw = Math.min(0.032, 3.6 / wallLen);
      addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, uc + hw, t0, t1);
    }
  }
  ctx.fill();

  if (nightAlpha > 0.1) {
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    let anyWarm = false;
    for (let f = 0; f < floors; f++) {
      const t0 = (f + 0.26) / floors;
      const t1 = (f + 0.76) / floors;
      for (let b = 0; b < numBays; b++) {
        const h = cellHash(bldHash, w.wallIdx, f, b) % 100;
        if (h < 32) {
          const uc = 0.13 + ((b + 0.5) / numBays) * 0.74;
          const hw = Math.min(0.028, 3.1 / wallLen);
          addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, uc + hw, t0, t1);
          anyWarm = true;
        }
      }
    }
    if (anyWarm) {
      ctx.globalAlpha = Math.min(0.95, nightAlpha * 1.1);
      ctx.fill();
    }

    ctx.fillStyle = '#93c5fd';
    ctx.beginPath();
    let anyCool = false;
    for (let f = 0; f < floors; f++) {
      const t0 = (f + 0.26) / floors;
      const t1 = (f + 0.76) / floors;
      for (let b = 0; b < numBays; b++) {
        const h = cellHash(bldHash, w.wallIdx, f, b) % 100;
        if (h >= 32 && h < 41) {
          const uc = 0.13 + ((b + 0.5) / numBays) * 0.74;
          const hw = Math.min(0.028, 3.1 / wallLen);
          addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, uc + hw, t0, t1);
          anyCool = true;
        }
      }
    }
    if (anyCool) {
      ctx.globalAlpha = Math.min(0.85, nightAlpha * 0.9);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

function thisRenderPanelApartmentWall(
  ctx: CanvasRenderingContext2D,
  bld: Building,
  w: WallSpec,
  floors: number,
  nightAlpha: number,
  bldHash: number
): void {
  const wallLen = Math.max(1, w.length);
  const numBays = Math.max(2, Math.floor(wallLen / 18));

  // Concrete panel horizontal & vertical expansion joint seams (швы между ж/б панелями)
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.30)';
  ctx.lineWidth = 0.8;
  ctx.beginPath();
  for (let f = 1; f < floors; f++) {
    const t = f / floors;
    addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, t, 1, t);
  }
  const panelStep = Math.max(0.06, 22 / wallLen);
  for (let u = panelStep; u < 1 - panelStep * 0.4; u += panelStep) {
    addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u, 0.04, u, 0.98);
  }
  ctx.stroke();

  // Apartment windows across every floor
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  for (let f = 0; f < floors; f++) {
    const t0 = (f + 0.28) / floors;
    const t1 = (f + 0.76) / floors;
    for (let b = 0; b < numBays; b++) {
      const uc = (b + 0.5) / numBays;
      const hw = Math.min(0.036, 4.0 / wallLen);
      addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, uc + hw, t0, t1);
    }
  }
  // Stairwell landing half-floor windows above entrances on this wall
  if (bld.entrances) {
    for (const ent of bld.entrances) {
      if (ent.side !== w.side) continue;
      const uc = Math.max(0.06, Math.min(0.94, ent.offsetRatio ?? 0.5));
      const hw = Math.min(0.024, 2.4 / wallLen);
      for (let f = 0; f < floors - 1; f++) {
        const t0 = (f + 0.72) / floors;
        const t1 = (f + 1.15) / floors;
        addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, uc + hw, t0, t1);
      }
    }
  }
  ctx.fill();

  // White PVC / light-gray window sills
  ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  for (let f = 0; f < floors; f++) {
    const tSill = (f + 0.27) / floors;
    for (let b = 0; b < numBays; b++) {
      const uc = (b + 0.5) / numBays;
      const hw = Math.min(0.038, 4.2 / wallLen);
      addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, tSill, uc + hw, tSill);
    }
  }
  ctx.stroke();

  if (nightAlpha > 0.1) {
    // Warm lit apartment windows
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    let anyWarm = false;
    for (let f = 0; f < floors; f++) {
      const t0 = (f + 0.30) / floors;
      const t1 = (f + 0.74) / floors;
      for (let b = 0; b < numBays; b++) {
        const h = cellHash(bldHash, w.wallIdx, f, b) % 100;
        if (h < 30) {
          const uc = (b + 0.5) / numBays;
          const hw = Math.min(0.032, 3.5 / wallLen);
          addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, uc + hw, t0, t1);
          anyWarm = true;
        }
      }
    }
    if (anyWarm) {
      ctx.globalAlpha = Math.min(0.95, nightAlpha * 1.1);
      ctx.fill();
    }

    // Dim stairwell night lamps
    if (bld.entrances) {
      ctx.fillStyle = '#fed7aa';
      ctx.beginPath();
      let anyStair = false;
      for (const ent of bld.entrances) {
        if (ent.side !== w.side) continue;
        const uc = Math.max(0.06, Math.min(0.94, ent.offsetRatio ?? 0.5));
        const hw = Math.min(0.018, 1.9 / wallLen);
        for (let f = 0; f < floors - 1; f++) {
          const t0 = (f + 0.76) / floors;
          const t1 = (f + 1.10) / floors;
          addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, uc + hw, t0, t1);
          anyStair = true;
        }
      }
      if (anyStair) {
        ctx.globalAlpha = Math.min(0.55, nightAlpha * 0.65);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
}

function thisRenderInstitutionalOrBrickWall(
  ctx: CanvasRenderingContext2D,
  bld: Building,
  w: WallSpec,
  floors: number,
  lightMult: number,
  nightAlpha: number,
  bldHash: number
): void {
  const wallLen = Math.max(1, w.length);
  const numBays = Math.max(2, Math.floor(wallLen / 17));

  // Archetype bands
  if (bld.type === 'police_station' && floors >= 2) {
    ctx.fillStyle = '#1d4ed8';
    ctx.beginPath();
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 1, 0.88 / floors, 1.06 / floors);
    ctx.fill();
  } else if (bld.type === 'hospital' && floors >= 2) {
    ctx.fillStyle = '#dc2626';
    ctx.beginPath();
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 1, 0.90 / floors, 1.04 / floors);
    ctx.fill();
  } else if (bld.type === 'real_estate_agency') {
    ctx.strokeStyle = '#ca8a04';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let f = 1; f < floors; f++) {
      const t = f / floors;
      addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, t, 1, t);
    }
    ctx.stroke();
  } else if (bld.type === 'fire_station') {
    // Ground-floor red engine bay doors on entrance / south wall
    const frontSide = bld.entranceSide || 'south';
    if (w.side === frontSide) {
      const bays = Math.min(3, Math.max(1, Math.floor(wallLen / 34)));
      ctx.fillStyle = '#b91c1c';
      ctx.beginPath();
      for (let i = 0; i < bays; i++) {
        const uc = (i + 0.5) / bays;
        const hw = Math.min(0.14, 10 / wallLen);
        addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, uc + hw, 0.02, 0.46);
      }
      ctx.fill();
    }
  } else if (bld.type === 'sports_stadium') {
    // Structural stadium buttresses
    ctx.fillStyle = shadeColor('#475569', lightMult);
    ctx.beginPath();
    const ribs = Math.max(4, Math.floor(wallLen / 22));
    for (let r = 0; r <= ribs; r++) {
      const u = 0.02 + (r / ribs) * 0.96;
      addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u - 0.01, u + 0.01, 0, 1);
    }
    ctx.fill();
  }

  // Inter-floor horizontal stone cornices
  if (bld.type !== 'real_estate_agency') {
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let f = 1; f < floors; f++) {
      const t = f / floors;
      addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, t, 1, t);
    }
    ctx.stroke();
  }

  // Brick/stone windows across all floors
  const startFloor = (bld.type === 'fire_station' && w.side === (bld.entranceSide || 'south')) ? 1 : 0;
  ctx.fillStyle = bld.type === 'real_estate_agency' ? 'rgba(56, 189, 248, 0.45)' : '#0f172a';
  ctx.beginPath();
  for (let f = startFloor; f < floors; f++) {
    const t0 = (f + 0.24) / floors;
    const t1 = (f + 0.76) / floors;
    for (let b = 0; b < numBays; b++) {
      const uc = (b + 0.5) / numBays;
      const hw = Math.min(0.036, 3.8 / wallLen);
      addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, uc + hw, t0, t1);
    }
  }
  ctx.fill();

  // Window sills
  ctx.strokeStyle = 'rgba(241, 245, 249, 0.42)';
  ctx.lineWidth = 0.7;
  ctx.beginPath();
  for (let f = startFloor; f < floors; f++) {
    const tSill = (f + 0.23) / floors;
    for (let b = 0; b < numBays; b++) {
      const uc = (b + 0.5) / numBays;
      const hw = Math.min(0.04, 4.1 / wallLen);
      addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, tSill, uc + hw, tSill);
    }
  }
  ctx.stroke();

  if (nightAlpha > 0.1) {
    const isOffice = bld.type === 'office' || bld.type === 'hospital' || bld.type === 'police_station' || bld.type === 'real_estate_agency';
    const litChance = isOffice ? 38 : 32;
    ctx.fillStyle = bld.type === 'real_estate_agency' ? '#fef08a' : '#fde047';
    ctx.beginPath();
    let anyLit = false;
    for (let f = startFloor; f < floors; f++) {
      const t0 = (f + 0.26) / floors;
      const t1 = (f + 0.74) / floors;
      for (let b = 0; b < numBays; b++) {
        if ((cellHash(bldHash, w.wallIdx, f, b) % 100) < litChance) {
          const uc = (b + 0.5) / numBays;
          const hw = Math.min(0.032, 3.3 / wallLen);
          addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, uc + hw, t0, t1);
          anyLit = true;
        }
      }
    }
    if (anyLit) {
      ctx.globalAlpha = Math.min(0.95, nightAlpha * 1.1);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

function thisRenderSingleFloorRetailWall(
  ctx: CanvasRenderingContext2D,
  bld: Building,
  w: WallSpec,
  theme: { wallColor: string; fasciaColor: string; glassColor: string; litTint: string },
  nightAlpha: number
): void {
  const wallLen = Math.max(1, w.length);

  // Upper brand fascia frieze
  ctx.fillStyle = theme.fasciaColor;
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 1, 0.56, 0.94);
  ctx.fill();

  // Lower illuminated glass storefront glazing
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.06, 0.94, 0.06, 0.52);
  ctx.fill();

  ctx.fillStyle = nightAlpha > 0.2 ? theme.litTint : theme.glassColor;
  ctx.globalAlpha = nightAlpha > 0.2 ? Math.min(0.85, 0.35 + nightAlpha * 0.55) : 1.0;
  ctx.beginPath();
  const panes = Math.max(2, Math.floor((wallLen * 0.88) / 22));
  for (let p = 0; p < panes; p++) {
    const u0 = 0.06 + (p / panes) * 0.88 + 0.01;
    const u1 = 0.06 + ((p + 1) / panes) * 0.88 - 0.01;
    if (u1 > u0) {
      addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u0, u1, 0.09, 0.49);
    }
  }
  ctx.fill();
  ctx.globalAlpha = 1;

  // Cyan LED trim on car_dealership crown
  if (bld.type === 'car_dealership') {
    ctx.fillStyle = '#38bdf8';
    ctx.beginPath();
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 1, 0.92, 0.98);
    ctx.fill();
  }
}

function thisRenderMultiFloorCommercialWall(
  ctx: CanvasRenderingContext2D,
  bld: Building,
  w: WallSpec,
  floors: number,
  theme: { wallColor: string; fasciaColor: string; glassColor: string; litTint: string },
  nightAlpha: number,
  bldHash: number
): void {
  const wallLen = Math.max(1, w.length);
  const numBays = Math.max(3, Math.floor(wallLen / 20));

  // Brand fascia band separating floor 1 and upper mall floors
  ctx.fillStyle = theme.fasciaColor;
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 1, 0.82 / floors, 1.06 / floors);
  ctx.fill();

  // Floor separation seams
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (let f = 1; f < floors; f++) {
    const t = f / floors;
    addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, t, 1, t);
  }
  ctx.stroke();

  // Dark window openings on every floor
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  for (let f = 0; f < floors; f++) {
    const t0 = (f + 0.16) / floors;
    const t1 = (f + 0.78) / floors;
    for (let b = 0; b < numBays; b++) {
      const u0 = 0.04 + (b / numBays) * 0.92 + 0.01;
      const u1 = 0.04 + ((b + 1) / numBays) * 0.92 - 0.01;
      if (u1 > u0) {
        addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u0, u1, t0, t1);
      }
    }
  }
  ctx.fill();

  // Lit storefront + mall upper glass
  ctx.fillStyle = nightAlpha > 0.18 ? theme.litTint : theme.glassColor;
  ctx.beginPath();
  for (let f = 0; f < floors; f++) {
    const t0 = (f + 0.19) / floors;
    const t1 = (f + 0.75) / floors;
    for (let b = 0; b < numBays; b++) {
      if (f === 0 || nightAlpha <= 0.18 || (cellHash(bldHash, w.wallIdx, f, b) % 100) < 62) {
        const u0 = 0.04 + (b / numBays) * 0.92 + 0.014;
        const u1 = 0.04 + ((b + 1) / numBays) * 0.92 - 0.014;
        if (u1 > u0) {
          addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u0, u1, t0, t1);
        }
      }
    }
  }
  ctx.globalAlpha = nightAlpha > 0.18 ? Math.min(0.90, 0.35 + nightAlpha * 0.55) : 0.85;
  ctx.fill();
  ctx.globalAlpha = 1;
}

// ============================================================================
// 3D BALCONIES, FIRE ESCAPES & FIRST-FLOOR ENTRANCE CANOPIES
// ============================================================================

function getBalconyBaseRect(bld: Building, bal: BuildingBalcony): { x: number; y: number; w: number; h: number } {
  if (bal.side === 'north') {
    return { x: bld.x + bld.width * bal.offset - bal.length / 2, y: bld.y - bal.depth, w: bal.length, h: bal.depth };
  }
  if (bal.side === 'south') {
    return { x: bld.x + bld.width * bal.offset - bal.length / 2, y: bld.y + bld.height, w: bal.length, h: bal.depth };
  }
  if (bal.side === 'west') {
    return { x: bld.x - bal.depth, y: bld.y + bld.height * bal.offset - bal.length / 2, w: bal.depth, h: bal.length };
  }
  return { x: bld.x + bld.width, y: bld.y + bld.height * bal.offset - bal.length / 2, w: bal.depth, h: bal.length };
}

function isSideVisible(side: 'north' | 'south' | 'west' | 'east', proj: Building3DProjection): boolean {
  return (
    (side === 'north' && proj.showNorth) ||
    (side === 'south' && proj.showSouth) ||
    (side === 'west' && proj.showWest) ||
    (side === 'east' && proj.showEast)
  );
}

function drawProjectedBox3D(
  ctx: CanvasRenderingContext2D,
  bx: number, by: number, bw: number, bh: number,
  proj: Building3DProjection,
  tBot: number,
  tTop: number,
  wallColor: string,
  topColor: string,
  borderColor?: string
): void {
  const sB = 1 + proj.k * tBot;
  const sT = 1 + proj.k * tTop;
  const xB = proj.vx + (bx - proj.vx) * sB;
  const yB = proj.vy + (by - proj.vy) * sB;
  const wB = bw * sB;
  const hB = bh * sB;

  const xT = proj.vx + (bx - proj.vx) * sT;
  const yT = proj.vy + (by - proj.vy) * sT;
  const wT = bw * sT;
  const hT = bh * sT;

  // Front/side vertical faces facing pivot
  ctx.fillStyle = wallColor;
  if (proj.vy < by) {
    ctx.beginPath();
    ctx.moveTo(xB, yB); ctx.lineTo(xB + wB, yB);
    ctx.lineTo(xT + wT, yT); ctx.lineTo(xT, yT);
    ctx.closePath(); ctx.fill();
  } else if (proj.vy > by + bh) {
    ctx.beginPath();
    ctx.moveTo(xB, yB + hB); ctx.lineTo(xB + wB, yB + hB);
    ctx.lineTo(xT + wT, yT + hT); ctx.lineTo(xT, yT + hT);
    ctx.closePath(); ctx.fill();
  }
  if (proj.vx < bx) {
    ctx.beginPath();
    ctx.moveTo(xB, yB); ctx.lineTo(xB, yB + hB);
    ctx.lineTo(xT, yT + hT); ctx.lineTo(xT, yT);
    ctx.closePath(); ctx.fill();
  } else if (proj.vx > bx + bw) {
    ctx.beginPath();
    ctx.moveTo(xB + wB, yB); ctx.lineTo(xB + wB, yB + hB);
    ctx.lineTo(xT + wT, yT + hT); ctx.lineTo(xT + wT, yT);
    ctx.closePath(); ctx.fill();
  }

  // Top surface
  ctx.fillStyle = topColor;
  ctx.fillRect(xT, yT, wT, hT);
  if (borderColor) {
    ctx.strokeStyle = borderColor;
    ctx.lineWidth = 0.8;
    ctx.strokeRect(xT, yT, wT, hT);
  }
}

export function renderBuilding3DBalconies(
  ctx: CanvasRenderingContext2D,
  bld: Building,
  proj: Building3DProjection,
  visibleWallsOnly: boolean
): void {
  if (!bld.balconies || !performanceConfig.enableBalconyDetails) return;
  const floors = proj.floors;

  for (let i = 0; i < bld.balconies.length; i++) {
    const bal = bld.balconies[i];
    const onVisibleWall = isSideVisible(bal.side, proj);
    if (onVisibleWall !== visibleWallsOnly) continue;

    const r = getBalconyBaseRect(bld, bal);

    if (!onVisibleWall) {
      // Hidden wall: draw only the top floor protruding balcony behind the roof edge
      const tBot = Math.max(0, (floors - 1) / floors);
      const tTop = 0.98;
      drawProjectedBox3D(
        ctx, r.x, r.y, r.w, r.h, proj, tBot, tTop,
        bal.isGlazed ? '#334155' : '#94a3b8',
        bal.isGlazed ? '#bae6fd' : '#cbd5e1',
        bal.isGlazed ? '#f8fafc' : '#334155'
      );
      continue;
    }

    // Visible wall: stack 3D balconies cleanly from 2nd floor upward
    const maxFloor = bal.floorsCount ? Math.min(floors - 1, bal.floorsCount) : floors - 1;
    const startFloor = floors >= 2 ? 1 : 0;
    for (let f = startFloor; f <= maxFloor; f++) {
      const tBot = (f + 0.05) / floors;
      const tTop = (f + 0.68) / floors;
      if (bal.isGlazed) {
        drawProjectedBox3D(
          ctx, r.x, r.y, r.w, r.h, proj, tBot, tTop,
          'rgba(56, 189, 248, 0.65)',
          '#cbd5e1',
          '#f8fafc'
        );
      } else {
        drawProjectedBox3D(
          ctx, r.x, r.y, r.w, r.h, proj, tBot, tBot + 0.22 / floors,
          '#64748b',
          '#cbd5e1',
          '#1e293b'
        );
        // Thin iron railing top bar
        const sTop = 1 + proj.k * tTop;
        const xT = proj.vx + (r.x - proj.vx) * sTop;
        const yT = proj.vy + (r.y - proj.vy) * sTop;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 0.9;
        ctx.strokeRect(xT, yT, r.w * sTop, r.h * sTop);
      }
    }
  }
}

export function renderBuilding3DFireEscapes(
  ctx: CanvasRenderingContext2D,
  bld: Building,
  proj: Building3DProjection,
  visibleWallsOnly: boolean
): void {
  if (!bld.fireEscapes || bld.fireEscapes.length === 0) return;
  const floors = proj.floors;

  for (let i = 0; i < bld.fireEscapes.length; i++) {
    const fe = bld.fireEscapes[i];
    const onVisibleWall = isSideVisible(fe.side, proj);
    if (onVisibleWall !== visibleWallsOnly) continue;

    let fex = 0, fey = 0, few = 0, feh = 0;
    if (fe.side === 'north') {
      fex = bld.x + bld.width * fe.offset - fe.length / 2;
      fey = bld.y - fe.depth;
      few = fe.length;
      feh = fe.depth;
    } else if (fe.side === 'south') {
      fex = bld.x + bld.width * fe.offset - fe.length / 2;
      fey = bld.y + bld.height;
      few = fe.length;
      feh = fe.depth;
    } else if (fe.side === 'west') {
      fex = bld.x - fe.depth;
      fey = bld.y + bld.height * fe.offset - fe.length / 2;
      few = fe.depth;
      feh = fe.length;
    } else {
      fex = bld.x + bld.width;
      fey = bld.y + bld.height * fe.offset - fe.length / 2;
      few = fe.depth;
      feh = fe.length;
    }

    if (!onVisibleWall) {
      drawProjectedBox3D(ctx, fex, fey, few, feh, proj, Math.max(0, (floors - 1) / floors), 0.96, '#1e293b', '#334155', '#64748b');
      continue;
    }

    // Vertical steel stringers climbing the visible wall
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    const sTop = proj.scale;
    ctx.moveTo(fex, fey);
    ctx.lineTo(proj.vx + (fex - proj.vx) * sTop, proj.vy + (fey - proj.vy) * sTop);
    ctx.moveTo(fex + few, fey + feh);
    ctx.lineTo(proj.vx + (fex + few - proj.vx) * sTop, proj.vy + (fey + feh - proj.vy) * sTop);
    ctx.stroke();

    // Landings per floor
    for (let f = 1; f < floors; f++) {
      const t = (f + 0.05) / floors;
      const s = 1 + proj.k * t;
      const lx = proj.vx + (fex - proj.vx) * s;
      const ly = proj.vy + (fey - proj.vy) * s;
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(lx, ly, few * s, feh * s);
      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(lx, ly, few * s, feh * s);
    }
  }
}

export function renderBuilding3DEntranceCanopies(
  ctx: CanvasRenderingContext2D,
  bld: Building,
  proj: Building3DProjection,
  player: Player | undefined,
  visibleWallsOnly: boolean
): void {
  const isCommercial = bld.shopBrand !== undefined || bld.type === 'commercial' || bld.type === 'shop' || bld.type === 'shopping_mall';
  const entranceList: { side: 'north' | 'south' | 'east' | 'west'; offsetRatio: number; number?: number }[] = [];
  if (bld.entrances && bld.entrances.length > 0) {
    entranceList.push(...bld.entrances);
  } else if (bld.entranceSide) {
    entranceList.push({ side: bld.entranceSide, offsetRatio: 0.5, number: 1 });
  }
  if (entranceList.length === 0) return;

  // Canopies sit above 1st-floor doorway, never floating up on the 16th floor
  const zCanopy = Math.min(proj.heightPx * 0.72, 23);
  const tCanopy = proj.heightPx > 0 ? zCanopy / proj.heightPx : 0.72;
  const sCanopy = 1 + proj.k * tCanopy;

  ctx.save();
  ctx.translate(proj.vx, proj.vy);
  ctx.scale(sCanopy, sCanopy);
  ctx.translate(-proj.vx, -proj.vy);

  for (let idx = 0; idx < entranceList.length; idx++) {
    const ent = entranceList[idx];
    const onVisibleWall = isSideVisible(ent.side, proj);
    if (onVisibleWall !== visibleWallsOnly) continue;

    let ex = 0, ey = 0, ew = 0, eh = 0;
    const canopyDepth = isCommercial ? 18 : 14;
    const canopyWidth = isCommercial ? 44 : 28;
    const ratio = ent.offsetRatio ?? 0.5;

    if (ent.side === 'north') {
      ex = bld.x + bld.width * ratio - canopyWidth / 2;
      ey = bld.y - canopyDepth;
      ew = canopyWidth;
      eh = canopyDepth;
    } else if (ent.side === 'south') {
      ex = bld.x + bld.width * ratio - canopyWidth / 2;
      ey = bld.y + bld.height;
      ew = canopyWidth;
      eh = canopyDepth;
    } else if (ent.side === 'west') {
      ex = bld.x - canopyDepth;
      ey = bld.y + bld.height * ratio - canopyWidth / 2;
      ew = canopyDepth;
      eh = canopyWidth;
    } else {
      ex = bld.x + bld.width;
      ey = bld.y + bld.height * ratio - canopyWidth / 2;
      ew = canopyDepth;
      eh = canopyWidth;
    }

    const isPlayerUnder = player && (
      player.x >= ex - 4 && player.x <= ex + ew + 4 &&
      player.y >= ey - 4 && player.y <= ey + eh + 4
    );

    if (isCommercial) {
      let marqueeColor = bld.accentColor || '#f97316';
      let marqueeBorder = '#ffffff';
      if (bld.shopBrand === 'cofix_bakery') { marqueeColor = '#ea580c'; marqueeBorder = '#fed7aa'; }
      else if (bld.shopBrand === 'bean_bistro') { marqueeColor = '#d97706'; marqueeBorder = '#fef3c7'; }
      else if (bld.shopBrand === 'pharmacy_36_6') { marqueeColor = '#059669'; marqueeBorder = '#a7f3d0'; }
      else if (bld.shopBrand === 'pyaterochka') { marqueeColor = '#dc2626'; marqueeBorder = '#fef08a'; }
      else if (bld.shopBrand === 'perekrestok') { marqueeColor = '#16a34a'; marqueeBorder = '#bbf7d0'; }
      else if (bld.shopBrand === 'dodo_pizza') { marqueeColor = '#f97316'; marqueeBorder = '#ffedd5'; }
      else if (bld.shopBrand === 'vkusno_tochka') { marqueeColor = '#991b1b'; marqueeBorder = '#fef08a'; }
      else if (bld.shopBrand === 'mvideo') { marqueeColor = '#2563eb'; marqueeBorder = '#fca5a5'; }
      else if (bld.shopBrand === 'sportmaster') { marqueeColor = '#0284c7'; marqueeBorder = '#bae6fd'; }
      else if (bld.shopBrand === 'pitstop_service') { marqueeColor = '#0369a1'; marqueeBorder = '#38bdf8'; }
      else if (bld.shopBrand === 'splav_gear') { marqueeColor = '#4d7c0f'; marqueeBorder = '#bef264'; }
      else if (bld.type === 'car_dealership') { marqueeColor = '#0f172a'; marqueeBorder = '#38bdf8'; }

      ctx.globalAlpha = isPlayerUnder ? 0.25 : 1.0;
      ctx.fillStyle = marqueeColor;
      ctx.fillRect(ex, ey, ew, eh);
      ctx.strokeStyle = marqueeBorder;
      ctx.lineWidth = 1.4;
      ctx.strokeRect(ex, ey, ew, eh);

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      if (ent.side === 'north' || ent.side === 'south') {
        for (let sx = ex + 4; sx < ex + ew; sx += 6) {
          ctx.moveTo(sx, ey); ctx.lineTo(sx, ey + eh);
        }
      } else {
        for (let sy = ey + 4; sy < ey + eh; sy += 6) {
          ctx.moveTo(ex, sy); ctx.lineTo(ex + ew, sy);
        }
      }
      ctx.stroke();

      // Pharmacy mounted illuminated green cross bracket
      if (bld.shopBrand === 'pharmacy_36_6') {
        const cx = ex + (ent.side === 'east' ? ew + 6 : (ent.side === 'west' ? -12 : ew + 4));
        const cy = ey + (ent.side === 'north' ? -4 : (ent.side === 'south' ? eh + 4 : eh / 2 - 6));
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(ex + ew / 2, ey + eh / 2);
        ctx.lineTo(cx + 6, cy + 6);
        ctx.stroke();
        ctx.fillStyle = '#059669';
        ctx.fillRect(cx + 4, cy + 1, 4, 10);
        ctx.fillRect(cx + 1, cy + 4, 10, 4);
        ctx.fillStyle = '#34d399';
        ctx.fillRect(cx + 5, cy + 2, 2, 8);
        ctx.fillRect(cx + 2, cy + 5, 8, 2);
      }
    } else {
      ctx.globalAlpha = isPlayerUnder ? 0.25 : 1.0;
      ctx.fillStyle = '#475569';
      ctx.fillRect(ex, ey, ew, eh);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(ex, ey, ew, eh);
    }
  }
  ctx.restore();
}

// ============================================================================
// NIGHTTIME ADDITIVE WINDOW ILLUMINATION PASS
// ============================================================================

export function renderBuildingNightWindowGlow(
  ctx: CanvasRenderingContext2D,
  buildings: Building[],
  camX: number,
  camY: number,
  camAngle: number,
  nightAlpha: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  player?: Player | null
): void {
  if (nightAlpha < 0.14) return;
  const sorted = sortBuildingsBackToFront(buildings, camX, camY, camAngle, minX, minY, maxX, maxY);
  const warmAlpha = Math.min(0.38, nightAlpha * 0.36);
  const coolAlpha = Math.min(0.28, nightAlpha * 0.28);

  for (let si = 0; si < sorted.length; si++) {
    const { bld, proj } = sorted[si];
    if (
      bld.type === 'gas_station_canopy' ||
      bld.type === 'gas_station_island' ||
      bld.type === 'park_monument' ||
      isGarageType(bld)
    ) {
      continue;
    }
    if (player && player.isInsideBuilding && player.insideBuildingId === bld.id) continue;

    const walls = collectVisibleWalls(bld, proj);
    if (walls.length === 0) continue;

    const floors = proj.floors;
    const bldHash = fastStrHash(bld.id || 'bld');
    const isBusiness = bld.type === 'business_center';
    const isModern = bld.type === 'modern_residential';
    const isPanel = bld.type === 'panel_apartment';

    if (floors < 2 && !isCommercialRetailType(bld) && bld.type !== 'suburban') continue;

    ctx.fillStyle = `rgba(253, 224, 71, ${warmAlpha.toFixed(3)})`;
    ctx.beginPath();
    let anyWarm = false;

    for (let wi = 0; wi < walls.length; wi++) {
      const w = walls[wi];
      const wallLen = Math.max(1, w.length);
      if (isBusiness) {
        const numBays = Math.max(3, Math.floor(wallLen / 13));
        for (let f = 0; f < floors; f++) {
          const t0 = (f + 0.24) / floors;
          const t1 = (f + 0.84) / floors;
          for (let b = 0; b < numBays; b++) {
            if ((cellHash(bldHash, w.wallIdx, f, b) % 100) < 28) {
              const u0 = 0.02 + (b / numBays) * 0.96 + 0.004;
              const u1 = 0.02 + ((b + 1) / numBays) * 0.96 - 0.004;
              addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u0, u1, t0, t1);
              anyWarm = true;
            }
          }
        }
      } else if (isModern) {
        const numBays = Math.max(2, Math.floor(wallLen / 16));
        for (let f = 0; f < floors; f++) {
          const t0 = (f + 0.26) / floors;
          const t1 = (f + 0.76) / floors;
          for (let b = 0; b < numBays; b++) {
            if ((cellHash(bldHash, w.wallIdx, f, b) % 100) < 32) {
              const uc = 0.13 + ((b + 0.5) / numBays) * 0.74;
              const hw = Math.min(0.028, 3.1 / wallLen);
              addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, uc + hw, t0, t1);
              anyWarm = true;
            }
          }
        }
      } else if (isPanel || floors >= 2) {
        const numBays = Math.max(2, Math.floor(wallLen / (isPanel ? 18 : 17)));
        for (let f = 0; f < floors; f++) {
          const t0 = (f + 0.28) / floors;
          const t1 = (f + 0.74) / floors;
          for (let b = 0; b < numBays; b++) {
            if ((cellHash(bldHash, w.wallIdx, f, b) % 100) < 30) {
              const uc = (b + 0.5) / numBays;
              const hw = Math.min(0.032, 3.4 / wallLen);
              addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, uc + hw, t0, t1);
              anyWarm = true;
            }
          }
        }
      } else if (isCommercialRetailType(bld)) {
        addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.08, 0.92, 0.09, 0.49);
        anyWarm = true;
      }
    }
    if (anyWarm) ctx.fill();

    if (isBusiness || isModern) {
      ctx.fillStyle = `rgba(147, 197, 253, ${coolAlpha.toFixed(3)})`;
      ctx.beginPath();
      let anyCool = false;
      for (let wi = 0; wi < walls.length; wi++) {
        const w = walls[wi];
        const wallLen = Math.max(1, w.length);
        const numBays = Math.max(2, Math.floor(wallLen / (isBusiness ? 13 : 16)));
        for (let f = 0; f < floors; f++) {
          const t0 = (f + 0.25) / floors;
          const t1 = (f + 0.80) / floors;
          for (let b = 0; b < numBays; b++) {
            const h = cellHash(bldHash, w.wallIdx, f, b) % 100;
            if (isBusiness ? (h >= 28 && h < 44) : (h >= 32 && h < 41)) {
              if (isBusiness) {
                const u0 = 0.02 + (b / numBays) * 0.96 + 0.004;
                const u1 = 0.02 + ((b + 1) / numBays) * 0.96 - 0.004;
                addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u0, u1, t0, t1);
              } else {
                const uc = 0.13 + ((b + 0.5) / numBays) * 0.74;
                const hw = Math.min(0.028, 3.1 / wallLen);
                addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, uc + hw, t0, t1);
              }
              anyCool = true;
            }
          }
        }
      }
      if (anyCool) ctx.fill();
    }
  }
}

/**
 * Renders ground-level porches, doors, night glow, and 1st-floor canopies
 * directly on rotated/polygonal OSM building walls using exact (x, y) and outward normal (nx, ny).
 */
export function renderPolygonBuildingEntrances(
  ctx: CanvasRenderingContext2D,
  bld: Building,
  proj: Building3DProjection,
  player: Player | undefined,
  nightAlpha: number,
  visibleWallsOnly: boolean
): void {
  const ents = bld.entrances;
  if (!ents || ents.length === 0) return;
  if (bld.isCanopy) return;

  const isCommercial =
    bld.shopBrand !== undefined ||
    bld.type === 'commercial' ||
    bld.type === 'shop' ||
    bld.type === 'shopping_mall' ||
    bld.type === 'supermarket_store' ||
    bld.type === 'pharmacy_store' ||
    bld.type === 'coffee_bistro' ||
    bld.type === 'bakery_cafe' ||
    bld.type === 'fast_food_restaurant' ||
    bld.type === 'pizzeria_restaurant' ||
    bld.type === 'electronics_store' ||
    bld.type === 'sports_store' ||
    bld.type === 'car_dealership';

  const isPublic =
    bld.type === 'hospital' ||
    bld.type === 'police_station' ||
    bld.type === 'fire_station' ||
    bld.type === 'school_kindergarten' ||
    bld.type === 'cultural_center' ||
    bld.type === 'railway_station' ||
    bld.type === 'transit_hub' ||
    bld.type === 'office' ||
    bld.type === 'business_center';

  const zCanopy = Math.min(proj.heightPx * 0.72, 23);
  const tCanopy = proj.heightPx > 0 ? zCanopy / proj.heightPx : 0.72;
  const sCanopy = 1 + proj.k * tCanopy;

  const wallQuad = (
    x: number,
    y: number,
    tx: number,
    ty: number,
    nx: number,
    ny: number,
    halfW: number,
    d0: number,
    d1: number
  ) => {
    ctx.beginPath();
    ctx.moveTo(x - tx * halfW + nx * d0, y - ty * halfW + ny * d0);
    ctx.lineTo(x + tx * halfW + nx * d0, y + ty * halfW + ny * d0);
    ctx.lineTo(x + tx * halfW + nx * d1, y + ty * halfW + ny * d1);
    ctx.lineTo(x - tx * halfW + nx * d1, y - ty * halfW + ny * d1);
    ctx.closePath();
  };

  for (let i = 0; i < ents.length; i++) {
    const ent = ents[i];
    let x = typeof ent.x === 'number' && Number.isFinite(ent.x) ? ent.x : NaN;
    let y = typeof ent.y === 'number' && Number.isFinite(ent.y) ? ent.y : NaN;
    let nx = typeof ent.nx === 'number' && Number.isFinite(ent.nx) ? ent.nx : NaN;
    let ny = typeof ent.ny === 'number' && Number.isFinite(ent.ny) ? ent.ny : NaN;

    if (!Number.isFinite(x) || !Number.isFinite(y)) {
      const ratio = Number.isFinite(ent.offsetRatio) ? ent.offsetRatio : 0.5;
      if (ent.side === 'north') { x = bld.x + bld.width * ratio; y = bld.y; }
      else if (ent.side === 'west') { x = bld.x; y = bld.y + bld.height * ratio; }
      else if (ent.side === 'east') { x = bld.x + bld.width; y = bld.y + bld.height * ratio; }
      else { x = bld.x + bld.width * ratio; y = bld.y + bld.height; }
    }
    if (!Number.isFinite(nx) || !Number.isFinite(ny) || Math.hypot(nx, ny) < 0.01) {
      if (ent.side === 'north') { nx = 0; ny = -1; }
      else if (ent.side === 'west') { nx = -1; ny = 0; }
      else if (ent.side === 'east') { nx = 1; ny = 0; }
      else { nx = 0; ny = 1; }
    } else {
      const len = Math.hypot(nx, ny);
      nx /= len;
      ny /= len;
    }

    const onVisibleWall = nx * (proj.vx - x) + ny * (proj.vy - y) > 0.25;
    if (onVisibleWall !== visibleWallsOnly) continue;

    const tx = -ny;
    const ty = nx;
    const isMain = ent.kind === 'main';
    const isService = ent.kind === 'service';
    const halfW = isCommercial && !isService ? 16 : isMain || isPublic ? 13 : isService ? 8 : 11;
    const porchDepth = isCommercial && !isService ? 15 : isMain || isPublic ? 13 : isService ? 8 : 11;

    // 1. Concrete porch slab & ground step
    wallQuad(x, y, tx, ty, nx, ny, halfW + 1, 0, porchDepth);
    ctx.fillStyle = isService ? '#94a3b8' : '#cbd5e1';
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // 2. Outer paved apron extending toward sidewalk
    wallQuad(x, y, tx, ty, nx, ny, halfW - 1, porchDepth, porchDepth + 6);
    ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
    ctx.fill();

    // 3. Entrance night lamp glow
    if (ent.hasCanopyLight !== false && nightAlpha > 0.12) {
      const gx = x + nx * (porchDepth * 0.55);
      const gy = y + ny * (porchDepth * 0.55);
      const r = isMain || isCommercial ? 26 : 19;
      const glow = ctx.createRadialGradient(gx, gy, 1, gx, gy, r);
      const a = Math.min(0.55, 0.2 + nightAlpha * 0.38);
      glow.addColorStop(0, `rgba(254, 240, 138, ${a.toFixed(2)})`);
      glow.addColorStop(0.55, `rgba(254, 240, 138, ${(a * 0.32).toFixed(2)})`);
      glow.addColorStop(1, 'rgba(254, 240, 138, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(gx, gy, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Metal door frame & glass panel flush against the wall
    const doorHalfW = Math.max(5, halfW - 4);
    wallQuad(x, y, tx, ty, nx, ny, doorHalfW, -1.5, 2.5);
    ctx.fillStyle = '#1e293b';
    ctx.fill();
    wallQuad(x, y, tx, ty, nx, ny, Math.max(3, doorHalfW - 1.5), -0.5, 1.8);
    ctx.fillStyle = isService ? '#475569' : '#38bdf8';
    ctx.fill();

    // Red intercom LED on residential entrances
    if (!isCommercial && !isService) {
      const lx = x + tx * (doorHalfW + 2) + nx * 1.6;
      const ly = y + ty * (doorHalfW + 2) + ny * 1.6;
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(lx, ly, 1.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Elevated canopy awning above doorway (fades when player stands underneath)
    const distPlayer = player ? Math.hypot(player.x - (x + nx * porchDepth * 0.5), player.y - (y + ny * porchDepth * 0.5)) : Infinity;
    ctx.save();
    ctx.translate(proj.vx, proj.vy);
    ctx.scale(sCanopy, sCanopy);
    ctx.translate(-proj.vx, -proj.vy);
    ctx.globalAlpha = distPlayer < halfW + 10 ? 0.3 : 1;

    const canopyDepth = isService ? 7 : isCommercial ? 14 : 11;
    wallQuad(x, y, tx, ty, nx, ny, halfW, -0.5, canopyDepth);
    const canopyColor = isCommercial
      ? bld.accentColor || '#d97706'
      : isMain
        ? '#334155'
        : isService
          ? '#475569'
          : '#3b4a5e';
    ctx.fillStyle = canopyColor;
    ctx.fill();
    ctx.strokeStyle = isCommercial ? 'rgba(255,255,255,0.55)' : '#1e293b';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Optional entrance ref / stairwell number badge on canopy
    const badge = ent.ref || (ent.number !== undefined ? String(ent.number) : '');
    if (badge && badge.length <= 4 && !isService) {
      const bx = x + nx * (canopyDepth * 0.52);
      const by = y + ny * (canopyDepth * 0.52);
      ctx.fillStyle = isMain ? '#e0ab45' : '#0f172a';
      ctx.beginPath();
      ctx.arc(bx, by, 4.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = isMain ? '#1a1409' : '#e2e8f0';
      ctx.font = 'bold 5.5px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badge, bx, by + 0.3);
    }

    ctx.restore();
  }
}

