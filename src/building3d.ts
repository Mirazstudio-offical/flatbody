import { Building, BuildingBalcony, BuildingEntrance, Player } from './types';
import { performanceConfig } from './performanceConfig';
import {
  RoofMaterialId,
  WallMaterialId,
  applyRoofMaterialPattern,
  fillTexturedWallQuad,
} from './buildingMaterials';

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
// LIT WINDOW GEOMETRY (single source for facade paint and night glow)
// ============================================================================

interface LitWall {
  side?: 'north' | 'south' | 'west' | 'east';
  wallIdx: number;
  b0x: number; b0y: number;
  b1x: number; b1y: number;
  r0x: number; r0y: number;
  r1x: number; r1y: number;
  length: number;
}

type LitKind = 'warm' | 'cool' | 'stair' | 'storefront';

function isPolygonRetailType(bld: Building): boolean {
  return (
    bld.type === 'shop' ||
    bld.type === 'shopping_mall' ||
    bld.type === 'supermarket_store' ||
    bld.type === 'commercial' ||
    bld.type === 'pharmacy_store' ||
    bld.type === 'coffee_bistro' ||
    bld.type === 'bakery_cafe' ||
    bld.type === 'fast_food_restaurant' ||
    bld.type === 'pizzeria_restaurant'
  );
}

/** Appends the lit window quads of one wall to the current path. Returns false if nothing was added. */
function traceLitWindows(
  ctx: CanvasRenderingContext2D,
  bld: Building,
  w: LitWall,
  floors: number,
  bldHash: number,
  kind: LitKind
): boolean {
  let any = false;
  const quad = (u0: number, u1: number, t0: number, t1: number) => {
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u0, u1, t0, t1);
    any = true;
  };
  const wallLen = Math.max(1, w.length);
  const hash = (f: number, b: number) => cellHash(bldHash, w.wallIdx, f, b) % 100;
  const grid = (
    numBays: number,
    lo: number,
    hi: number,
    startFloor: number,
    lit: (h: number, f: number) => boolean,
    span: (b: number) => [number, number]
  ) => {
    for (let f = startFloor; f < floors; f++) {
      const t0 = (f + lo) / floors;
      const t1 = (f + hi) / floors;
      for (let b = 0; b < numBays; b++) {
        if (!lit(hash(f, b), f)) continue;
        const [u0, u1] = span(b);
        if (u1 > u0) quad(u0, u1, t0, t1);
      }
    }
  };
  const stairs = (maxHalf: number, px: number, lo: number, hi: number) => {
    if (!bld.entrances) return;
    for (const ent of bld.entrances) {
      if (ent.side !== w.side) continue;
      const uc = Math.max(0.06, Math.min(0.94, ent.offsetRatio ?? 0.5));
      const hw = Math.min(maxHalf, px / wallLen);
      for (let f = 0; f < floors - 1; f++) quad(uc - hw, uc + hw, (f + lo) / floors, (f + hi) / floors);
    }
  };

  // Real footprint buildings (OSM, rotated, concave)
  if (bld.polygon && bld.polygon.length >= 3) {
    const isIndustrial = bld.type === 'industrial' || bld.type === 'garage_box' || bld.type === 'garage_substation';
    if (isIndustrial || w.length < 20) return false;
    const isGlass = bld.type === 'business_center' || bld.type === 'modern_residential';
    const isRetail = isPolygonRetailType(bld);
    if (kind === 'storefront') {
      if (isRetail) quad(0.06, 0.94, 0.08, Math.min(0.82, 0.78 / floors));
    } else if (kind === 'warm') {
      const numBays = Math.max(1, Math.min(28, Math.floor(w.length / (isGlass ? 14 : 20))));
      const pad = isGlass ? 0.10 : 0.25;
      grid(numBays, 0.26, 0.74, isRetail ? 1 : 0, (h) => h < 22, (b) => [(b + pad) / numBays, (b + 1 - pad) / numBays]);
    }
    return any;
  }

  if (isGarageType(bld) || bld.type === 'industrial' || bld.type === 'railway_warehouse' || bld.type === 'railway_crossing_post') {
    return false;
  }
  const centered = (numBays: number, hw: number) => (b: number): [number, number] => {
    const uc = (b + 0.5) / numBays;
    return [uc - hw, uc + hw];
  };

  if (bld.type === 'suburban') {
    if (kind !== 'warm') return false;
    const numWins = Math.max(1, Math.min(6, Math.floor(wallLen / 22)));
    const hw = Math.min(0.05, 2.7 / wallLen);
    for (let f = 0; f < floors; f++) {
      for (let i = 1; i <= numWins; i++) {
        if (hash(f, i) < 42) {
          const uc = i / (numWins + 1);
          quad(uc - hw, uc + hw, (f + 0.33) / floors, (f + 0.65) / floors);
        }
      }
    }
  } else if (bld.type === 'railway_station') {
    if (kind !== 'warm') return false;
    const numBays = Math.max(3, Math.floor(wallLen / 18));
    grid(numBays, 0.22, 0.78, 0, () => true, centered(numBays, Math.min(0.028, 3.0 / wallLen)));
  } else if (bld.type === 'business_center') {
    if (kind !== 'warm' && kind !== 'cool') return false;
    const numBays = Math.max(3, Math.floor(wallLen / 13));
    grid(numBays, 0.24, 0.84, 0, (h) => (kind === 'warm' ? h < 28 : h >= 28 && h < 44), (b) => [
      0.02 + (b / numBays) * 0.96 + 0.004,
      0.02 + ((b + 1) / numBays) * 0.96 - 0.004,
    ]);
  } else if (bld.type === 'modern_residential') {
    if (kind !== 'warm' && kind !== 'cool') return false;
    const numBays = Math.max(2, Math.floor(wallLen / 16));
    const hw = Math.min(0.028, 3.1 / wallLen);
    grid(numBays, 0.26, 0.76, 0, (h) => (kind === 'warm' ? h < 32 : h >= 32 && h < 41), (b) => {
      const uc = 0.13 + ((b + 0.5) / numBays) * 0.74;
      return [uc - hw, uc + hw];
    });
  } else if (bld.type === 'panel_apartment') {
    const numBays = Math.max(2, Math.floor(wallLen / 18));
    if (kind === 'warm') grid(numBays, 0.30, 0.74, 0, (h) => h < 30, centered(numBays, Math.min(0.032, 3.5 / wallLen)));
    else if (kind === 'stair') stairs(0.018, 1.9, 0.76, 1.10);
  } else if (isCommercialRetailType(bld)) {
    if (kind !== 'warm') return false;
    if (floors === 1) {
      const panes = Math.max(2, Math.floor((wallLen * 0.88) / 22));
      for (let p = 0; p < panes; p++) {
        const u0 = 0.06 + (p / panes) * 0.88 + 0.01;
        const u1 = 0.06 + ((p + 1) / panes) * 0.88 - 0.01;
        if (u1 > u0) quad(u0, u1, 0.09, 0.49);
      }
    } else {
      const numBays = Math.max(3, Math.floor(wallLen / 20));
      grid(numBays, 0.19, 0.75, 0, (h, f) => f === 0 || h < 62, (b) => [
        0.04 + (b / numBays) * 0.92 + 0.014,
        0.04 + ((b + 1) / numBays) * 0.92 - 0.014,
      ]);
    }
  } else {
    if (kind !== 'warm') return false;
    const numBays = Math.max(2, Math.floor(wallLen / 17));
    const isOffice = bld.type === 'office' || bld.type === 'hospital' || bld.type === 'police_station' || bld.type === 'real_estate_agency';
    const startFloor = bld.type === 'fire_station' && w.side === (bld.entranceSide || 'south') ? 1 : 0;
    grid(numBays, 0.26, 0.74, startFloor, (h) => h < (isOffice ? 38 : 32), centered(numBays, Math.min(0.032, 3.3 / wallLen)));
  }
  return any;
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

interface PolyWall extends LitWall {
  nx: number;
  ny: number;
  distSq: number;
}

/** Camera-facing walls of a footprint polygon, sorted far to near. */
function collectPolygonWalls(poly: { x: number; y: number }[], proj: Building3DProjection): PolyWall[] {
  const n = poly.length;
  const { vx, vy, scale } = proj;
  const sign = getPolygonSignedArea(poly) >= 0 ? 1 : -1;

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
  walls.sort((a, b) => b.distSq - a.distSq);
  return walls;
}

// ============================================================================
// ARCHITECTURAL FACADE MICRO-DETAIL & PBR TEXTURE HELPERS
// ============================================================================

function wallLerpPt(
  w: { b0x: number; b0y: number; b1x: number; b1y: number; r0x: number; r0y: number; r1x: number; r1y: number },
  u: number,
  t: number
): [number, number] {
  const bx = w.b0x + (w.b1x - w.b0x) * u;
  const by = w.b0y + (w.b1y - w.b0y) * u;
  const rx = w.r0x + (w.r1x - w.r0x) * u;
  const ry = w.r0y + (w.r1y - w.r0y) * u;
  return [bx + (rx - bx) * t, by + (ry - by) * t];
}

function fillWallBaseWithAtmosphere(
  ctx: CanvasRenderingContext2D,
  w: { b0x: number; b0y: number; b1x: number; b1y: number; r0x: number; r0y: number; r1x: number; r1y: number },
  rawBaseColor: string,
  lightMult: number
): void {
  const [mxB, myB] = wallLerpPt(w, 0.5, 0);
  const [mxT, myT] = wallLerpPt(w, 0.5, 1);
  if (Math.hypot(mxT - mxB, myT - myB) > 2.5) {
    const grad = ctx.createLinearGradient(mxB, myB, mxT, myT);
    grad.addColorStop(0, shadeColor(rawBaseColor, lightMult * 0.80));
    grad.addColorStop(0.24, shadeColor(rawBaseColor, lightMult * 0.96));
    grad.addColorStop(0.85, shadeColor(rawBaseColor, lightMult));
    grad.addColorStop(1, shadeColor(rawBaseColor, Math.min(1.18, lightMult * 1.07)));
    ctx.fillStyle = grad;
  } else {
    ctx.fillStyle = shadeColor(rawBaseColor, lightMult);
  }
  ctx.beginPath();
  ctx.moveTo(w.b0x, w.b0y);
  ctx.lineTo(w.b1x, w.b1y);
  ctx.lineTo(w.r1x, w.r1y);
  ctx.lineTo(w.r0x, w.r0y);
  ctx.closePath();
  ctx.fill();
}

function applyWallMaterialTexture(
  ctx: CanvasRenderingContext2D,
  w: { b0x: number; b0y: number; b1x: number; b1y: number; r0x: number; r0y: number; r1x: number; r1y: number },
  materialId: WallMaterialId,
  wallLen: number,
  alpha: number,
  scaleU: number = 0.52,
  scaleV: number = 0.68
): void {
  if (performanceConfig.lowQualityRendering) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  fillTexturedWallQuad(
    ctx,
    materialId,
    w.b0x,
    w.b0y,
    w.b1x,
    w.b1y,
    w.r1x,
    w.r1y,
    w.r0x,
    w.r0y,
    wallLen,
    scaleU,
    scaleV
  );
  ctx.restore();
}

function renderWallPlinth3D(
  ctx: CanvasRenderingContext2D,
  w: { b0x: number; b0y: number; b1x: number; b1y: number; r0x: number; r0y: number; r1x: number; r1y: number },
  floors: number,
  rawBaseColor: string,
  lightMult: number,
  wallLen: number,
  style: 'stone' | 'concrete' | 'wood' | 'dark'
): void {
  const socleTopT = Math.min(0.18, 0.25 / floors);

  // Plinth stone/concrete band
  const plinthColor =
    style === 'wood'
      ? shadeColor('#291a10', lightMult)
      : style === 'dark'
      ? shadeColor('#1e293b', lightMult * 0.9)
      : style === 'stone'
      ? shadeColor('#475569', lightMult * 0.85)
      : shadeColor(rawBaseColor, lightMult * 0.62);

  ctx.fillStyle = plinthColor;
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 1, 0, socleTopT);
  ctx.fill();

  // Ground contact ambient occlusion gradient along sidewalk edge
  const [gbx, gby] = wallLerpPt(w, 0.5, 0);
  const [gtx, gty] = wallLerpPt(w, 0.5, socleTopT * 0.55);
  if (Math.hypot(gtx - gbx, gty - gby) > 1.2) {
    const ao = ctx.createLinearGradient(gbx, gby, gtx, gty);
    ao.addColorStop(0, 'rgba(2, 6, 23, 0.48)');
    ao.addColorStop(1, 'rgba(2, 6, 23, 0)');
    ctx.fillStyle = ao;
    ctx.beginPath();
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 1, 0, socleTopT * 0.55);
    ctx.fill();
  }

  // Water-table protruding bevel highlight along plinth top
  ctx.strokeStyle = style === 'wood' ? 'rgba(180, 120, 70, 0.25)' : 'rgba(241, 245, 249, 0.28)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, socleTopT, 1, socleTopT);
  ctx.stroke();

  if (performanceConfig.lowQualityRendering || wallLen < 22) return;

  // Stone ashlar seams & basement cellar grilles on urban plinths
  if (style === 'stone' || style === 'concrete') {
    const ashlarStep = Math.max(14 / wallLen, 0.045);
    ctx.strokeStyle = 'rgba(10, 15, 25, 0.35)';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (let u = ashlarStep; u < 1 - ashlarStep * 0.4; u += ashlarStep) {
      addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u, 0.01, u, socleTopT);
    }
    ctx.stroke();
  }

  if (floors >= 3 && wallLen >= 48 && style !== 'wood') {
    const grates = Math.max(1, Math.min(4, Math.floor(wallLen / 45)));
    const gw = Math.min(0.025, 4.5 / wallLen);
    ctx.fillStyle = '#090d16';
    ctx.beginPath();
    for (let g = 0; g < grates; g++) {
      const uc = (g + 0.5) / grates;
      addWallQuad(
        ctx,
        w.b0x,
        w.b0y,
        w.b1x,
        w.b1y,
        w.r0x,
        w.r0y,
        w.r1x,
        w.r1y,
        uc - gw,
        uc + gw,
        socleTopT * 0.25,
        socleTopT * 0.75
      );
    }
    ctx.fill();
  }
}

function renderWallCorniceAndDownspouts(
  ctx: CanvasRenderingContext2D,
  w: { b0x: number; b0y: number; b1x: number; b1y: number; r0x: number; r0y: number; r1x: number; r1y: number },
  bld: Building,
  floors: number,
  rawBaseColor: string,
  lightMult: number,
  wallLen: number,
  drawDownspouts: boolean
): void {
  // Deep shadow cast underneath projecting roof cornice/eave
  const eaveShadowT = Math.max(0.84, 1 - 0.16 / floors);
  const eaveRimT = Math.max(0.92, 1 - 0.06 / floors);

  ctx.fillStyle = 'rgba(2, 6, 23, 0.34)';
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 1, eaveShadowT, eaveRimT);
  ctx.fill();

  // Protruding top parapet/cornice fascia trim
  ctx.fillStyle = shadeColor(rawBaseColor, Math.min(1.24, lightMult * 1.15));
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 1, eaveRimT, 1);
  ctx.fill();

  // Crisp cornice lip line
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, eaveRimT, 1, eaveRimT);
  ctx.stroke();

  if (performanceConfig.lowQualityRendering) return;

  // Vertical galvanized rainwater downspouts near facade corners
  if (drawDownspouts && wallLen >= 28) {
    const pipePositions = wallLen >= 90 ? [0.024, 0.976] : [0.03];
    const pipeHalfU = Math.min(0.012, 1.3 / wallLen);

    for (const pu of pipePositions) {
      // Pipe drop shadow on wall
      ctx.fillStyle = 'rgba(2, 6, 23, 0.35)';
      ctx.beginPath();
      addWallQuad(
        ctx,
        w.b0x,
        w.b0y,
        w.b1x,
        w.b1y,
        w.r0x,
        w.r0y,
        w.r1x,
        w.r1y,
        pu + pipeHalfU * 0.4,
        pu + pipeHalfU * 2.1,
        0.04,
        0.96
      );
      ctx.fill();

      // Galvanized zinc downspout body
      ctx.fillStyle = shadeColor('#94a3b8', lightMult);
      ctx.beginPath();
      addWallQuad(
        ctx,
        w.b0x,
        w.b0y,
        w.b1x,
        w.b1y,
        w.r0x,
        w.r0y,
        w.r1x,
        w.r1y,
        pu - pipeHalfU,
        pu + pipeHalfU,
        0.04,
        0.97
      );
      ctx.fill();

      // Collector hopper funnel at cornice
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      addWallQuad(
        ctx,
        w.b0x,
        w.b0y,
        w.b1x,
        w.b1y,
        w.r0x,
        w.r0y,
        w.r1x,
        w.r1y,
        pu - pipeHalfU * 2.1,
        pu + pipeHalfU * 2.1,
        eaveShadowT,
        0.97
      );
      ctx.fill();

      // Wall bracket rings along vertical floors
      if (floors >= 2) {
        ctx.strokeStyle = '#1e293b';
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        for (let f = 1; f < floors; f++) {
          const ft = f / floors;
          addWallLine(
            ctx,
            w.b0x,
            w.b0y,
            w.b1x,
            w.b1y,
            w.r0x,
            w.r0y,
            w.r1x,
            w.r1y,
            pu - pipeHalfU * 1.4,
            ft,
            pu + pipeHalfU * 1.4,
            ft
          );
        }
        ctx.stroke();
      }
    }
  }

  // Subtle corner architectural pilasters on tall brick/institutional buildings
  if (
    wallLen >= 42 &&
    (bld.type === 'brick_residential' || bld.type === 'railway_station' || bld.type === 'cultural_center')
  ) {
    const pilU = Math.min(0.035, 3.5 / wallLen);
    ctx.fillStyle = shadeColor(rawBaseColor, lightMult * 1.1);
    ctx.beginPath();
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, pilU, 0, 1);
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 1 - pilU, 1, 0, 1);
    ctx.fill();
  }
}

interface RecessedWindowStyle {
  startFloor?: number;
  uMin?: number;
  uMax?: number;
  numBays: number;
  halfWidthFrac: number;
  tLo: number;
  tHi: number;
  frameColor: string;
  glassColor: string;
  lintelColor?: string;
  sillColor?: string;
  hasMullion?: boolean;
  hasTransom?: boolean;
}

function renderRecessedWindowsGrid(
  ctx: CanvasRenderingContext2D,
  w: { b0x: number; b0y: number; b1x: number; b1y: number; r0x: number; r0y: number; r1x: number; r1y: number },
  floors: number,
  wallLen: number,
  style: RecessedWindowStyle,
  bldHash: number,
  wallIdx: number
): void {
  const startFloor = style.startFloor ?? 0;
  const uMin = style.uMin ?? 0;
  const uMax = style.uMax ?? 1;
  const spanU = uMax - uMin;
  const numBays = style.numBays;
  const hw = style.halfWidthFrac;
  const revealPadU = Math.min(hw * 0.22, 1.4 / wallLen);
  const framePadU = Math.min(hw * 0.14, 0.85 / wallLen);
  const tSpan = style.tHi - style.tLo;
  const revealPadT = (tSpan * 0.09) / floors;
  const framePadT = (tSpan * 0.07) / floors;
  const lowQ = performanceConfig.lowQualityRendering;

  // 1. Stone / Concrete Upper Lintel Headers & Protruding Window Sills (batched)
  if (!lowQ && style.lintelColor) {
    ctx.fillStyle = style.lintelColor;
    ctx.beginPath();
    for (let f = startFloor; f < floors; f++) {
      const tTop = (f + style.tHi) / floors;
      const tLin = (f + style.tHi + tSpan * 0.12) / floors;
      for (let b = 0; b < numBays; b++) {
        const uc = uMin + ((b + 0.5) / numBays) * spanU;
        addWallQuad(
          ctx,
          w.b0x,
          w.b0y,
          w.b1x,
          w.b1y,
          w.r0x,
          w.r0y,
          w.r1x,
          w.r1y,
          uc - hw * 1.16,
          uc + hw * 1.16,
          tTop,
          tLin
        );
      }
    }
    ctx.fill();
  }

  // 2. Deep Outer Wall Reveal Shadow (gives physical wall thickness!)
  ctx.fillStyle = 'rgba(7, 11, 20, 0.82)';
  ctx.beginPath();
  for (let f = startFloor; f < floors; f++) {
    const t0 = (f + style.tLo) / floors;
    const t1 = (f + style.tHi) / floors;
    for (let b = 0; b < numBays; b++) {
      const uc = uMin + ((b + 0.5) / numBays) * spanU;
      addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, uc + hw, t0, t1);
    }
  }
  ctx.fill();

  // 3. Recessed Window Sash Frame (PVC white / carved timber / aluminum)
  ctx.fillStyle = style.frameColor;
  ctx.beginPath();
  for (let f = startFloor; f < floors; f++) {
    const t0 = (f + style.tLo) / floors + revealPadT * 0.45;
    const t1 = (f + style.tHi) / floors - revealPadT * 0.85;
    for (let b = 0; b < numBays; b++) {
      const uc = uMin + ((b + 0.5) / numBays) * spanU;
      addWallQuad(
        ctx,
        w.b0x,
        w.b0y,
        w.b1x,
        w.b1y,
        w.r0x,
        w.r0y,
        w.r1x,
        w.r1y,
        uc - hw + revealPadU,
        uc + hw - revealPadU,
        t0,
        t1
      );
    }
  }
  ctx.fill();

  // 4. Deep Reflective Glass Pane
  ctx.fillStyle = style.glassColor;
  ctx.beginPath();
  for (let f = startFloor; f < floors; f++) {
    const t0 = (f + style.tLo) / floors + revealPadT * 0.45 + framePadT;
    const t1 = (f + style.tHi) / floors - revealPadT * 0.85 - framePadT;
    for (let b = 0; b < numBays; b++) {
      const uc = uMin + ((b + 0.5) / numBays) * spanU;
      addWallQuad(
        ctx,
        w.b0x,
        w.b0y,
        w.b1x,
        w.b1y,
        w.r0x,
        w.r0y,
        w.r1x,
        w.r1y,
        uc - hw + revealPadU + framePadU,
        uc + hw - revealPadU - framePadU,
        t0,
        t1
      );
    }
  }
  ctx.fill();

  if (!lowQ) {
    // 5. Interior Venetian Blinds / Curtains variance + Sky Specular Reflection
    ctx.fillStyle = 'rgba(203, 213, 225, 0.24)';
    ctx.beginPath();
    for (let f = startFloor; f < floors; f++) {
      const tTop = (f + style.tHi) / floors - revealPadT * 0.9;
      for (let b = 0; b < numBays; b++) {
        const ch = cellHash(bldHash, wallIdx, f, b) % 10;
        if (ch < 4) {
          const uc = uMin + ((b + 0.5) / numBays) * spanU;
          const blindDepth = (tSpan * (0.28 + ch * 0.08)) / floors;
          addWallQuad(
            ctx,
            w.b0x,
            w.b0y,
            w.b1x,
            w.b1y,
            w.r0x,
            w.r0y,
            w.r1x,
            w.r1y,
            uc - hw + revealPadU + framePadU,
            uc + hw - revealPadU - framePadU,
            tTop - blindDepth,
            tTop
          );
        }
      }
    }
    ctx.fill();

    // Diagonal sky reflection gloss in upper sash corner
    ctx.fillStyle = 'rgba(186, 230, 253, 0.22)';
    ctx.beginPath();
    for (let f = startFloor; f < floors; f++) {
      const tMid = (f + style.tLo + tSpan * 0.52) / floors;
      const tTop = (f + style.tHi) / floors - revealPadT - framePadT;
      for (let b = 0; b < numBays; b++) {
        const uc = uMin + ((b + 0.5) / numBays) * spanU;
        const gL = uc - hw + revealPadU + framePadU;
        const gR = uc + hw - revealPadU - framePadU;
        const [p0x, p0y] = wallLerpPt(w, gL, tTop);
        const [p1x, p1y] = wallLerpPt(w, (gL + gR) * 0.55, tTop);
        const [p2x, p2y] = wallLerpPt(w, gL, tMid);
        ctx.moveTo(p0x, p0y);
        ctx.lineTo(p1x, p1y);
        ctx.lineTo(p2x, p2y);
        ctx.closePath();
      }
    }
    ctx.fill();

    // 6. Central Mullion & Upper Transom Dividers
    if (style.hasMullion || style.hasTransom) {
      ctx.strokeStyle = style.frameColor;
      ctx.lineWidth = 0.75;
      ctx.beginPath();
      for (let f = startFloor; f < floors; f++) {
        const t0 = (f + style.tLo) / floors + revealPadT * 0.5;
        const t1 = (f + style.tHi) / floors - revealPadT * 0.85;
        const tTransom = (f + style.tLo + tSpan * 0.65) / floors;
        for (let b = 0; b < numBays; b++) {
          const uc = uMin + ((b + 0.5) / numBays) * spanU;
          if (style.hasMullion) {
            addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc, t0, uc, t1);
          }
          if (style.hasTransom) {
            addWallLine(
              ctx,
              w.b0x,
              w.b0y,
              w.b1x,
              w.b1y,
              w.r0x,
              w.r0y,
              w.r1x,
              w.r1y,
              uc - hw + revealPadU,
              tTransom,
              uc + hw - revealPadU,
              tTransom
            );
          }
        }
      }
      ctx.stroke();
    }
  }

  // 7. Projecting Exterior Window Sill & Cast Shadow Below
  if (style.sillColor) {
    ctx.fillStyle = style.sillColor;
    ctx.beginPath();
    for (let f = startFloor; f < floors; f++) {
      const tSill0 = (f + style.tLo) / floors - (tSpan * 0.06) / floors;
      const tSill1 = (f + style.tLo) / floors + 0.004 / floors;
      for (let b = 0; b < numBays; b++) {
        const uc = uMin + ((b + 0.5) / numBays) * spanU;
        addWallQuad(
          ctx,
          w.b0x,
          w.b0y,
          w.b1x,
          w.b1y,
          w.r0x,
          w.r0y,
          w.r1x,
          w.r1y,
          uc - hw * 1.12,
          uc + hw * 1.12,
          tSill0,
          tSill1
        );
      }
    }
    ctx.fill();
  }
}

function renderWallAcSplitUnits(
  ctx: CanvasRenderingContext2D,
  w: { b0x: number; b0y: number; b1x: number; b1y: number; r0x: number; r0y: number; r1x: number; r1y: number },
  floors: number,
  wallLen: number,
  numBays: number,
  uMin: number,
  uMax: number,
  bldHash: number,
  wallIdx: number,
  lightMult: number
): void {
  if (performanceConfig.lowQualityRendering || wallLen < 28) return;
  const spanU = uMax - uMin;
  const acHw = Math.min(0.02, 2.2 / wallLen);
  const acColor = shadeColor('#e2e8f0', lightMult);

  ctx.fillStyle = acColor;
  ctx.beginPath();
  for (let f = 1; f < floors; f++) {
    for (let b = 0; b < numBays; b++) {
      const ch = cellHash(bldHash, wallIdx + 17, f, b) % 100;
      if (ch > 24) continue;
      const uc = uMin + ((b + 0.5) / numBays) * spanU + acHw * 2.1;
      if (uc + acHw > 0.96) continue;
      const t0 = (f + 0.14) / floors;
      const t1 = (f + 0.34) / floors;
      addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - acHw, uc + acHw, t0, t1);
    }
  }
  ctx.fill();

  // Dark exhaust fan grille dot on AC boxes
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  for (let f = 1; f < floors; f++) {
    for (let b = 0; b < numBays; b++) {
      const ch = cellHash(bldHash, wallIdx + 17, f, b) % 100;
      if (ch > 24) continue;
      const uc = uMin + ((b + 0.5) / numBays) * spanU + acHw * 2.1;
      if (uc + acHw > 0.96) continue;
      const t0 = (f + 0.17) / floors;
      const t1 = (f + 0.31) / floors;
      addWallQuad(
        ctx,
        w.b0x,
        w.b0y,
        w.b1x,
        w.b1y,
        w.r0x,
        w.r0y,
        w.r1x,
        w.r1y,
        uc - acHw * 0.65,
        uc + acHw * 0.15,
        t0,
        t1
      );
    }
  }
  ctx.fill();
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
  const walls = collectPolygonWalls(poly, proj);
  if (walls.length === 0) return;

  const floors = Math.max(1, proj.floors);
  const bldHash = fastStrHash(bld.id || 'osm');
  const rawBaseColor = bld.color || '#cbd5e1';
  const isGlass = bld.type === 'business_center' || bld.type === 'modern_residential';
  const isBrick = bld.type === 'brick_residential' || bld.type === 'school_kindergarten' || bld.type === 'fire_station';
  const isPanel = bld.type === 'panel_apartment';
  const isSubstation = bld.type === 'garage_substation';
  const isIndustrial = bld.type === 'industrial' || bld.type === 'garage_box' || isSubstation;
  const isRetail = isPolygonRetailType(bld);

  const wallMat: WallMaterialId =
    bld.type === 'business_center'
      ? 'curtain_glass'
      : bld.type === 'modern_residential'
      ? 'cassette_cladding'
      : isBrick
      ? 'brick_relief'
      : isPanel
      ? 'concrete_panel'
      : isIndustrial
      ? 'corrugated_metal'
      : bld.type === 'suburban'
      ? 'timber_log'
      : 'stucco_plaster';

  for (let wi = 0; wi < walls.length; wi++) {
    const w = walls[wi];
    const wallLen = Math.max(1, w.length);
    const sunDot = w.nx * sunState.sunDirX + w.ny * sunState.sunDirY;
    const dayMult = 0.64 + (sunDot * 0.5 + 0.5) * 0.44;
    const lightMult = dayMult * (1 - nightAlpha * 0.16) + 0.70 * (nightAlpha * 0.16);

    fillWallBaseWithAtmosphere(ctx, w, rawBaseColor, lightMult);
    applyWallMaterialTexture(
      ctx,
      w,
      wallMat,
      wallLen,
      wallMat === 'brick_relief' ? 0.48 : 0.56,
      wallMat === 'curtain_glass' ? 0.45 : 0.65
    );

    // 3D plinth with water-table lip & basement vents
    renderWallPlinth3D(
      ctx,
      w,
      floors,
      rawBaseColor,
      lightMult,
      wallLen,
      bld.type === 'suburban' ? 'wood' : isBrick ? 'stone' : isGlass ? 'dark' : 'concrete'
    );

    // Subtle floor bands for multi-story facades
    if (floors >= 2) {
      ctx.strokeStyle = isGlass
        ? 'rgba(15, 23, 42, 0.46)'
        : isBrick
        ? 'rgba(60, 32, 24, 0.30)'
        : 'rgba(15, 23, 42, 0.24)';
      ctx.lineWidth = 0.9;
      ctx.beginPath();
      for (let f = 1; f < floors; f++) {
        const t = f / floors;
        ctx.moveTo(w.b0x + (w.r0x - w.b0x) * t, w.b0y + (w.r0y - w.b0y) * t);
        ctx.lineTo(w.b1x + (w.r1x - w.b1x) * t, w.b1y + (w.r1y - w.b1y) * t);
      }
      ctx.stroke();
    }

    // Architectural recessed windows matching floor count and facade length
    if (!isIndustrial && wallLen >= 20) {
      const baySpacing = isGlass ? 14 : 20;
      const numBays = Math.max(1, Math.min(28, Math.floor(wallLen / baySpacing)));
      const hw = isGlass ? 0.42 / numBays : 0.26 / numBays;

      renderRecessedWindowsGrid(
        ctx,
        w,
        floors,
        wallLen,
        {
          startFloor: isRetail ? 1 : 0,
          numBays,
          halfWidthFrac: hw,
          tLo: 0.24,
          tHi: 0.76,
          frameColor: isGlass ? '#1e293b' : isBrick ? '#e2e8f0' : '#f1f5f9',
          glassColor: isGlass ? 'rgba(22, 48, 78, 0.85)' : 'rgba(15, 23, 42, 0.82)',
          lintelColor: isGlass ? undefined : shadeColor(rawBaseColor, lightMult * 0.72),
          sillColor: isGlass ? undefined : shadeColor('#e2e8f0', lightMult),
          hasMullion: !isGlass && wallLen / numBays >= 12,
          hasTransom: !isGlass && wallLen / numBays >= 14,
        },
        bldHash,
        w.wallIdx
      );

      if (isRetail) {
        ctx.fillStyle = '#090d16';
        ctx.beginPath();
        addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.05, 0.95, 0.06, Math.min(0.84, 0.80 / floors));
        ctx.fill();

        ctx.fillStyle =
          nightAlpha > 0.25
            ? `rgba(254, 240, 138, ${(0.28 + nightAlpha * 0.45).toFixed(2)})`
            : 'rgba(30, 58, 95, 0.76)';
        ctx.beginPath();
        traceLitWindows(ctx, bld, w, floors, bldHash, 'storefront');
        ctx.fill();
      }

      if (nightAlpha > 0.18) {
        ctx.fillStyle = `rgba(253, 224, 140, ${(0.35 + nightAlpha * 0.5).toFixed(2)})`;
        ctx.beginPath();
        if (traceLitWindows(ctx, bld, w, floors, bldHash, 'warm')) ctx.fill();
      }
    }

    if (isSubstation && wallLen >= 16) {
      ctx.fillStyle = '#1e293b';
      ctx.beginPath();
      addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.18, 0.42, 0.35, 0.72);
      ctx.fill();
      if (wallLen >= 26) {
        ctx.fillStyle = '#eab308';
        ctx.beginPath();
        addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.62, 0.74, 0.34, 0.66);
        ctx.fill();
      }
    }

    renderWallCorniceAndDownspouts(ctx, w, bld, floors, rawBaseColor, lightMult, wallLen, !isGlass && !isSubstation);

    // Wall vertical edge crease
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.45)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    ctx.moveTo(w.b0x, w.b0y);
    ctx.lineTo(w.r0x, w.r0y);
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

  const rs = bld.roofShape ? bld.roofShape.toLowerCase() : '';
  const roofMat: RoofMaterialId =
    rs === 'gabled' || rs === 'hipped' || rs === 'half-hipped' || rs === 'pyramidal'
      ? bld.type === 'suburban'
        ? 'roof_shifer'
        : 'roof_clay_tile'
      : bld.type === 'industrial' || bld.type === 'garage_substation'
      ? 'roof_metal_seam'
      : bld.type === 'business_center' || bld.type === 'modern_residential' || bld.type === 'commercial' || bld.type === 'shopping_mall'
      ? 'roof_pvc'
      : 'roof_bitumen';

  ctx.save();
  ctx.clip();

  const pat = applyRoofMaterialPattern(ctx, roofMat, bld.x, bld.y, 0, 0.65 * scale, 0.65 * scale);
  if (pat) {
    ctx.globalAlpha = 0.78;
    ctx.fillStyle = pat;
    ctx.fillRect(
      vx + (bld.x - 10 - vx) * scale,
      vy + (bld.y - 10 - vy) * scale,
      (bld.width + 20) * scale,
      (bld.height + 20) * scale
    );
    ctx.globalAlpha = 1.0;
  }

  // Parapet recessed interior shadow + coping frame
  if (!bld.isCanopy && rs !== 'dome' && rs !== 'round' && rs !== 'onion') {
    ctx.strokeStyle = 'rgba(10, 14, 22, 0.42)';
    ctx.lineWidth = 8 * scale;
    ctx.stroke();

    ctx.strokeStyle = shadeColor(roofColor, 0.72);
    ctx.lineWidth = 4.5 * scale;
    ctx.stroke();
  }

  const cx = bld.x + bld.width * 0.5;
  const cy = bld.y + bld.height * 0.5;
  const pcx = vx + (cx - vx) * scale;
  const pcy = vy + (cy - vy) * scale;

  if (bld.roofDetails && bld.roofDetails.length > 0 && bld.width > 55 && bld.height > 55) {
    const sUp = scale + 0.012;
    for (let i = 0; i < bld.roofDetails.length; i++) {
      const rd = bld.roofDetails[i];
      const wx = bld.x + rd.rx * bld.width;
      const wy = bld.y + rd.ry * bld.height;
      const bx = vx + (wx - vx) * scale;
      const by = vy + (wy - vy) * scale;
      const tx = vx + (wx - vx) * sUp;
      const ty = vy + (wy - vy) * sUp;
      const bw = rd.rw * scale;
      const bh = rd.rh * scale;
      const tw = rd.rw * sUp;
      const th = rd.rh * sUp;

      if (rd.type === 'ac') {
        ctx.fillStyle = '#475569';
        ctx.fillRect(bx - bw * 0.5, by - bh * 0.5, bw, bh);
        ctx.fillStyle = '#94a3b8';
        ctx.fillRect(tx - tw * 0.5, ty - th * 0.5, tw, th);
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 0.8;
        ctx.strokeRect(tx - tw * 0.5, ty - th * 0.5, tw, th);
        // Fan discharge circle
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.arc(tx, ty, Math.min(tw, th) * 0.3, 0, Math.PI * 2);
        ctx.fill();
      } else if (rd.type === 'skylight') {
        ctx.fillStyle = '#334155';
        ctx.fillRect(bx - bw * 0.5, by - bh * 0.5, bw, bh);
        ctx.fillStyle = 'rgba(125, 211, 252, 0.52)';
        ctx.fillRect(tx - tw * 0.5, ty - th * 0.5, tw, th);
        ctx.strokeStyle = 'rgba(226, 232, 240, 0.65)';
        ctx.lineWidth = 1;
        ctx.strokeRect(tx - tw * 0.5, ty - th * 0.5, tw, th);
      } else if (rd.type === 'antenna') {
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(vx + (wx - vx) * (scale + 0.025), vy + (wy - vy) * (scale + 0.025));
        ctx.stroke();
      }
    }
  } else if (rs) {
    const minDim = Math.min(bld.width, bld.height) * scale;
    const sPeak = scale + Math.min(0.026, Math.max(0.012, minDim * 0.00025));
    const peakCx = vx + (cx - vx) * sPeak;
    const peakCy = vy + (cy - vy) * sPeak;

    if (rs === 'gabled' || rs === 'hipped' || rs === 'half-hipped') {
      const horiz = bld.width >= bld.height;
      const dx = horiz ? bld.width * (rs === 'hipped' ? 0.31 : 0.49) : 0;
      const dy = horiz ? 0 : bld.height * (rs === 'hipped' ? 0.31 : 0.49);
      const rp0x = vx + (cx - dx - vx) * sPeak;
      const rp0y = vy + (cy - dy - vy) * sPeak;
      const rp1x = vx + (cx + dx - vx) * sPeak;
      const rp1y = vy + (cy + dy - vy) * sPeak;

      // Directional slope sun/shade overlay
      ctx.fillStyle = 'rgba(10, 15, 25, 0.24)';
      ctx.beginPath();
      if (horiz) {
        ctx.moveTo(vx + (bld.x - vx) * scale, vy + (bld.y - vy) * scale);
        ctx.lineTo(vx + (bld.x + bld.width - vx) * scale, vy + (bld.y - vy) * scale);
        ctx.lineTo(rp1x, rp1y);
        ctx.lineTo(rp0x, rp0y);
      } else {
        ctx.moveTo(vx + (bld.x - vx) * scale, vy + (bld.y - vy) * scale);
        ctx.lineTo(vx + (bld.x - vx) * scale, vy + (bld.y + bld.height - vy) * scale);
        ctx.lineTo(rp1x, rp1y);
        ctx.lineTo(rp0x, rp0y);
      }
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.beginPath();
      if (horiz) {
        ctx.moveTo(vx + (bld.x - vx) * scale, vy + (bld.y + bld.height - vy) * scale);
        ctx.lineTo(vx + (bld.x + bld.width - vx) * scale, vy + (bld.y + bld.height - vy) * scale);
        ctx.lineTo(rp1x, rp1y);
        ctx.lineTo(rp0x, rp0y);
      } else {
        ctx.moveTo(vx + (bld.x + bld.width - vx) * scale, vy + (bld.y - vy) * scale);
        ctx.lineTo(vx + (bld.x + bld.width - vx) * scale, vy + (bld.y + bld.height - vy) * scale);
        ctx.lineTo(rp1x, rp1y);
        ctx.lineTo(rp0x, rp0y);
      }
      ctx.closePath();
      ctx.fill();

      // Raised ridge cap beam
      ctx.strokeStyle = 'rgba(10, 14, 22, 0.5)';
      ctx.lineWidth = Math.max(2.0, Math.min(4.0, minDim * 0.055));
      ctx.beginPath();
      ctx.moveTo(rp0x, rp0y);
      ctx.lineTo(rp1x, rp1y);
      ctx.stroke();

      ctx.strokeStyle = shadeColor(roofColor, 1.38);
      ctx.lineWidth = Math.max(1.2, Math.min(2.4, minDim * 0.036));
      ctx.beginPath();
      ctx.moveTo(rp0x, rp0y);
      ctx.lineTo(rp1x, rp1y);
      ctx.stroke();
    } else if (rs === 'pyramidal') {
      for (let i = 0; i < n; i++) {
        const p0x = vx + (poly[i].x - vx) * scale;
        const p0y = vy + (poly[i].y - vy) * scale;
        const p1x = vx + (poly[(i + 1) % n].x - vx) * scale;
        const p1y = vy + (poly[(i + 1) % n].y - vy) * scale;
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 255, 255, 0.10)' : 'rgba(10, 14, 22, 0.22)';
        ctx.beginPath();
        ctx.moveTo(p0x, p0y);
        ctx.lineTo(p1x, p1y);
        ctx.lineTo(peakCx, peakCy);
        ctx.closePath();
        ctx.fill();
      }
      ctx.strokeStyle = shadeColor(roofColor, 1.32);
      ctx.lineWidth = 1.4;
      for (let i = 0; i < n; i++) {
        ctx.beginPath();
        ctx.moveTo(peakCx, peakCy);
        ctx.lineTo(vx + (poly[i].x - vx) * scale, vy + (poly[i].y - vy) * scale);
        ctx.stroke();
      }
    } else if (rs === 'dome' || rs === 'round' || rs === 'onion') {
      const r = Math.max(6, minDim * 0.45);
      const grad = ctx.createRadialGradient(peakCx - r * 0.25, peakCy - r * 0.25, r * 0.08, pcx, pcy, r);
      grad.addColorStop(0, shadeColor(roofColor, 1.45));
      grad.addColorStop(0.6, roofColor);
      grad.addColorStop(1, shadeColor(roofColor, 0.65));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(pcx, pcy, r, 0, Math.PI * 2);
      ctx.fill();
    } else if (rs === 'skillion' || rs === 'shed') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
      ctx.fillRect(pcx - bld.width * 0.6 * scale, pcy - bld.height * 0.6 * scale, bld.width * 1.2 * scale, bld.height * 0.55 * scale);
    }
  } else if (bld.type === 'garage_substation' && bld.width > 18 && bld.height > 18) {
    ctx.fillStyle = '#475569';
    ctx.fillRect(pcx - bld.width * 0.24 * scale, pcy - bld.height * 0.18 * scale, bld.width * 0.48 * scale, bld.height * 0.36 * scale);
    for (const dx of [-0.14, 0, 0.14]) {
      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.arc(pcx + bld.width * dx * scale, pcy, Math.max(1.8, 2.4 * scale), 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (bld.type === 'suburban' && bld.width > 36 && bld.height > 36) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.fillRect(pcx - bld.width * 0.6 * scale, pcy - bld.height * 0.6 * scale, bld.width * 1.2 * scale, bld.height * 0.6 * scale);
  }
  ctx.restore();

  // Outer parapet coping highlight
  ctx.strokeStyle = bld.isCanopy ? shadeColor(roofColor, 1.45) : shadeColor(roofColor, 1.28);
  ctx.lineWidth = bld.isCanopy ? 2.2 : 1.5;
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
  if (
    bld.type === 'gas_station_canopy' ||
    bld.type === 'gas_station_island' ||
    bld.type === 'park_monument' ||
    bld.type === 'garage_ramp' ||
    bld.garageSubtype === 'ramp'
  ) {
    return;
  }

  if (bld.isCanopy && bld.polygon && bld.polygon.length >= 3) {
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

    const sunDot = w.nx * sunState.sunDirX + w.ny * sunState.sunDirY;
    const dayMult = 0.66 + (sunDot * 0.5 + 0.5) * 0.42;
    const lightMult = dayMult * (1 - nightAlpha * 0.14) + 0.72 * (nightAlpha * 0.14);

    let rawBaseColor = bld.color || '#94a3b8';
    let wallMat: WallMaterialId = 'stucco_plaster';

    if (isGarage) {
      const sub = bld.garageSubtype || 'brick';
      rawBaseColor =
        sub === 'silicate'
          ? bld.color || '#cbd5e1'
          : sub === 'concrete'
          ? bld.color || '#64748b'
          : sub === 'metal'
          ? bld.color || '#475569'
          : bld.color || '#854d0e';
      wallMat =
        sub === 'metal' ? 'corrugated_metal' : sub === 'concrete' ? 'concrete_panel' : 'brick_relief';
    } else if (isRetail && retailTheme) {
      rawBaseColor = retailTheme.wallColor;
      wallMat = floors >= 2 ? 'cassette_cladding' : 'stucco_plaster';
    } else if (bld.type === 'business_center') {
      rawBaseColor = '#1e293b';
      wallMat = 'curtain_glass';
    } else if (bld.type === 'real_estate_agency') {
      rawBaseColor = '#1e293b';
      wallMat = 'cassette_cladding';
    } else if (bld.type === 'suburban') {
      rawBaseColor = floors >= 2 ? bld.color || '#b45309' : bld.roofColor || '#5c3a21';
      wallMat = floors >= 2 ? 'stucco_plaster' : 'timber_log';
    } else if (bld.type === 'railway_station') {
      rawBaseColor = bld.color || '#cbd5e1';
      wallMat = 'stucco_plaster';
    } else if (bld.type === 'railway_warehouse') {
      rawBaseColor = '#475569';
      wallMat = 'corrugated_metal';
    } else if (bld.type === 'railway_crossing_post') {
      rawBaseColor = '#e2e8f0';
      wallMat = 'stucco_plaster';
    } else if (bld.type === 'industrial') {
      rawBaseColor = bld.color || '#334155';
      wallMat = 'corrugated_metal';
    } else if (bld.type === 'modern_residential') {
      wallMat = 'cassette_cladding';
    } else if (bld.type === 'panel_apartment') {
      wallMat = 'concrete_panel';
    } else if (
      bld.type === 'brick_residential' ||
      bld.type === 'school_kindergarten' ||
      bld.type === 'fire_station'
    ) {
      wallMat = 'brick_relief';
    }

    // 1. Atmospheric sun-to-ground gradient base + projected micro-texture
    fillWallBaseWithAtmosphere(ctx, w, rawBaseColor, lightMult);
    applyWallMaterialTexture(
      ctx,
      w,
      wallMat,
      wallLen,
      wallMat === 'timber_log' ? 0.56 : wallMat === 'brick_relief' ? 0.48 : 0.54,
      wallMat === 'timber_log' ? 0.62 : 0.68
    );

    // 2. Ground plinth / water-table ledge + basement grates
    renderWallPlinth3D(
      ctx,
      w,
      floors,
      rawBaseColor,
      lightMult,
      wallLen,
      bld.type === 'suburban' && floors === 1
        ? 'wood'
        : wallMat === 'brick_relief' || bld.type === 'railway_station'
        ? 'stone'
        : bld.type === 'business_center'
        ? 'dark'
        : 'concrete'
    );

    // 3. Archetype-specific 3D facade structure, windows & piping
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
      thisRenderPanelApartmentWall(ctx, bld, w, floors, lightMult, nightAlpha, bldHash);
    } else if (isRetail && retailTheme && floors === 1) {
      thisRenderSingleFloorRetailWall(ctx, bld, w, retailTheme, nightAlpha);
    } else if (isRetail && retailTheme && floors >= 2) {
      thisRenderMultiFloorCommercialWall(ctx, bld, w, floors, retailTheme, nightAlpha, bldHash);
    } else {
      thisRenderInstitutionalOrBrickWall(ctx, bld, w, floors, lightMult, nightAlpha, bldHash);
    }

    // 4. Cornice molding, soffit shadow & galvanized rainwater downspouts
    renderWallCorniceAndDownspouts(
      ctx,
      w,
      bld,
      floors,
      rawBaseColor,
      lightMult,
      wallLen,
      !isGarage && bld.type !== 'business_center' && bld.type !== 'suburban'
    );

    // 5. Crisp architectural corner & ground stroke
    ctx.strokeStyle = 'rgba(2, 6, 23, 0.56)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 0, 0, 1);
    addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 1, 0, 1, 1);
    addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 0, 1, 0);
    ctx.stroke();
  }
}

function thisRenderGarageWall(
  ctx: CanvasRenderingContext2D,
  bld: Building,
  w: WallSpec,
  lightMult: number,
  nightAlpha: number
): void {
  const sub = bld.garageSubtype || 'brick';
  const wallLen = Math.max(1, w.length);

  if (sub === 'concrete') {
    const step = Math.max(0.12, 18 / wallLen);
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.48)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    for (let u = step; u < 1 - step * 0.4; u += step) {
      addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u, 0.08, u, 0.94);
    }
    ctx.stroke();
  }

  const side = bld.entranceSide || 'south';
  if (w.side !== side) return;

  const isGatehouse = bld.type === 'garage_gatehouse' || sub === 'gatehouse';
  const isSubstation = bld.type === 'garage_substation' || sub === 'substation';

  if (isGatehouse) {
    ctx.fillStyle = '#090d16';
    ctx.beginPath();
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.33, 0.69, 0.26, 0.74);
    ctx.fill();
    ctx.fillStyle = '#cbd5e1';
    ctx.beginPath();
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.35, 0.67, 0.29, 0.71);
    ctx.fill();
    ctx.fillStyle = nightAlpha > 0.25 ? '#fef08a' : '#1e3a5f';
    ctx.beginPath();
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.37, 0.65, 0.32, 0.68);
    ctx.fill();
    return;
  }

  if (isSubstation) {
    ctx.fillStyle = '#1e293b';
    ctx.beginPath();
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.22, 0.78, 0.08, 0.80);
    ctx.fill();
    ctx.strokeStyle = 'rgba(10, 14, 22, 0.65)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    for (let lt = 0.16; lt < 0.74; lt += 0.08) {
      addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.26, lt, 0.74, lt);
    }
    ctx.stroke();
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.44, 0.56, 0.38, 0.58);
    ctx.fill();
    return;
  }

  // Standard steel double-swing garage gates with lintel frame, hinges, Z-ribs & padlock
  const gateW = Math.min(wallLen - 6, 30);
  const halfFrac = (gateW * 0.5) / wallLen;
  const u0 = Math.max(0.08, 0.5 - halfFrac);
  const u1 = Math.min(0.92, 0.5 + halfFrac);

  ctx.fillStyle = '#09090b';
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u0 - 0.025, u1 + 0.025, 0.04, 0.80);
  ctx.fill();

  const doorBase = bld.garageDoorColor || '#1e3a8a';
  ctx.fillStyle = shadeColor(doorBase, lightMult);
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u0, u1, 0.06, 0.74);
  ctx.fill();

  // Z-bracing, center leaf seam & wicket door outline
  ctx.strokeStyle = 'rgba(2, 6, 23, 0.72)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.5, 0.06, 0.5, 0.74);
  addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u0 + 0.02, 0.14, 0.48, 0.66);
  addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.52, 0.14, u1 - 0.02, 0.66);
  ctx.stroke();

  // Barrel hinges + brass padlock
  ctx.fillStyle = '#94a3b8';
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u0, u0 + 0.02, 0.18, 0.25);
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u0, u0 + 0.02, 0.55, 0.62);
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u1 - 0.02, u1, 0.18, 0.25);
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u1 - 0.02, u1, 0.55, 0.62);
  ctx.fill();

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
  lightMult: number,
  nightAlpha: number,
  bldHash: number
): void {
  const wallLen = Math.max(1, w.length);

  if (floors === 1) {
    // Corner log joint ends (переруб сруба)
    if (!performanceConfig.lowQualityRendering && wallLen >= 24) {
      const endU = Math.min(0.035, 3.0 / wallLen);
      ctx.fillStyle = 'rgba(20, 10, 4, 0.42)';
      ctx.beginPath();
      for (let t = 0.2; t < 0.9; t += 0.16) {
        addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, endU, t, t + 0.07);
        addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 1 - endU, 1, t, t + 0.07);
      }
      ctx.fill();
    }
  } else {
    // 2F cottage timber belt cornice
    ctx.fillStyle = shadeColor('#451a03', lightMult);
    ctx.beginPath();
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 1, 0.48, 0.53);
    ctx.fill();
  }

  const numWins = Math.max(1, Math.min(6, Math.floor(wallLen / 22)));
  const trimColor = shadeColor(bld.accentColor || '#f8fafc', lightMult);
  const hwOuter = Math.min(0.08, 4.5 / wallLen);
  const hwGlass = Math.min(0.055, 3.0 / wallLen);

  // Carved wooden nalichnik casings + kokoshnik upper pediment
  ctx.fillStyle = trimColor;
  ctx.beginPath();
  for (let f = 0; f < floors; f++) {
    const t0 = (f + 0.24) / floors;
    const t1 = (f + 0.74) / floors;
    for (let i = 1; i <= numWins; i++) {
      const uc = i / (numWins + 1);
      addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hwOuter, uc + hwOuter, t0, t1);
      addWallQuad(
        ctx,
        w.b0x,
        w.b0y,
        w.b1x,
        w.b1y,
        w.r0x,
        w.r0y,
        w.r1x,
        w.r1y,
        uc - hwOuter * 1.15,
        uc + hwOuter * 1.15,
        t1,
        t1 + 0.05 / floors
      );
    }
  }
  ctx.fill();

  // Recessed interior dark frame + glazing
  ctx.fillStyle = '#090d16';
  ctx.beginPath();
  for (let f = 0; f < floors; f++) {
    const t0 = (f + 0.30) / floors;
    const t1 = (f + 0.68) / floors;
    for (let i = 1; i <= numWins; i++) {
      const uc = i / (numWins + 1);
      addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hwGlass, uc + hwGlass, t0, t1);
    }
  }
  ctx.fill();

  // Traditional cross muntin dividers on window glass
  if (!performanceConfig.lowQualityRendering) {
    ctx.strokeStyle = trimColor;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    for (let f = 0; f < floors; f++) {
      const t0 = (f + 0.30) / floors;
      const t1 = (f + 0.68) / floors;
      const tMid = (t0 + t1) * 0.5;
      for (let i = 1; i <= numWins; i++) {
        const uc = i / (numWins + 1);
        addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc, t0, uc, t1);
        addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hwGlass, tMid, uc + hwGlass, tMid);
      }
    }
    ctx.stroke();
  }

  if (nightAlpha > 0.1) {
    ctx.fillStyle = '#fde047';
    ctx.globalAlpha = Math.min(1, nightAlpha * 1.1);
    ctx.beginPath();
    if (traceLitWindows(ctx, bld, w, floors, bldHash, 'warm')) ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function thisRenderIndustrialWall(
  ctx: CanvasRenderingContext2D,
  bld: Building,
  w: WallSpec,
  lightMult: number,
  nightAlpha: number
): void {
  const wallLen = Math.max(1, w.length);

  // Structural steel I-beam pilasters along wall length
  const numCols = Math.max(2, Math.floor(wallLen / 38));
  const pilHw = Math.min(0.016, 1.8 / wallLen);
  ctx.fillStyle = shadeColor('#1e293b', lightMult);
  ctx.beginPath();
  for (let c = 0; c <= numCols; c++) {
    const uc = Math.max(0.02, Math.min(0.98, c / numCols));
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - pilHw, uc + pilHw, 0.05, 0.94);
  }
  ctx.fill();

  // Horizontal steel truss girder band
  ctx.fillStyle = shadeColor('#0f172a', lightMult);
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 1, 0.54, 0.59);
  ctx.fill();

  // High industrial clerestory ribbon windows with recessed steel casing
  if (wallLen >= 40) {
    ctx.fillStyle = '#090d16';
    ctx.beginPath();
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.08, 0.92, 0.62, 0.81);
    ctx.fill();

    ctx.fillStyle = nightAlpha > 0.2 ? 'rgba(253, 224, 71, 0.72)' : 'rgba(14, 116, 144, 0.52)';
    ctx.beginPath();
    const bays = Math.max(2, Math.floor((wallLen * 0.84) / 18));
    for (let b = 0; b < bays; b++) {
      const u0 = 0.08 + (b / bays) * 0.84 + 0.008;
      const u1 = 0.08 + ((b + 1) / bays) * 0.84 - 0.008;
      if (u1 > u0) {
        addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u0, u1, 0.64, 0.79);
      }
    }
    ctx.fill();
  }

  // Loading dock roll-up doors with slatted steel laths & rubber dock bumpers
  const dockSide = bld.entranceSide || 'south';
  if (bld.type === 'industrial' && w.side === dockSide && wallLen >= 60) {
    const dockCount = Math.min(4, Math.max(1, Math.floor((wallLen - 20) / 30)));
    const dockFrac = Math.min(0.18, 20 / wallLen);

    ctx.fillStyle = '#090d16';
    ctx.beginPath();
    for (let i = 0; i < dockCount; i++) {
      const uc = (i + 1) / (dockCount + 1);
      addWallQuad(
        ctx,
        w.b0x,
        w.b0y,
        w.b1x,
        w.b1y,
        w.r0x,
        w.r0y,
        w.r1x,
        w.r1y,
        uc - dockFrac * 0.54,
        uc + dockFrac * 0.54,
        0.01,
        0.54
      );
    }
    ctx.fill();

    ctx.fillStyle = shadeColor('#475569', lightMult);
    ctx.beginPath();
    for (let i = 0; i < dockCount; i++) {
      const uc = (i + 1) / (dockCount + 1);
      addWallQuad(
        ctx,
        w.b0x,
        w.b0y,
        w.b1x,
        w.b1y,
        w.r0x,
        w.r0y,
        w.r1x,
        w.r1y,
        uc - dockFrac * 0.48,
        uc + dockFrac * 0.48,
        0.03,
        0.50
      );
    }
    ctx.fill();

    if (!performanceConfig.lowQualityRendering) {
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.55)';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      for (let i = 0; i < dockCount; i++) {
        const uc = (i + 1) / (dockCount + 1);
        for (let st = 0.09; st < 0.49; st += 0.07) {
          addWallLine(
            ctx,
            w.b0x,
            w.b0y,
            w.b1x,
            w.b1y,
            w.r0x,
            w.r0y,
            w.r1x,
            w.r1y,
            uc - dockFrac * 0.48,
            st,
            uc + dockFrac * 0.48,
            st
          );
        }
      }
      ctx.stroke();
    }

    // Yellow safety portal lintels
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    for (let i = 0; i < dockCount; i++) {
      const uc = (i + 1) / (dockCount + 1);
      addWallQuad(
        ctx,
        w.b0x,
        w.b0y,
        w.b1x,
        w.b1y,
        w.r0x,
        w.r0y,
        w.r1x,
        w.r1y,
        uc - dockFrac * 0.55,
        uc + dockFrac * 0.55,
        0.51,
        0.56
      );
    }
    ctx.fill();
  }
}

function thisRenderCrossingPostWall(
  ctx: CanvasRenderingContext2D,
  w: WallSpec,
  nightAlpha: number
): void {
  renderRecessedWindowsGrid(
    ctx,
    w,
    1,
    Math.max(1, w.length),
    {
      numBays: 1,
      halfWidthFrac: 0.25,
      tLo: 0.28,
      tHi: 0.76,
      frameColor: '#cbd5e1',
      glassColor: nightAlpha > 0.2 ? '#fef08a' : '#1e3a5f',
      lintelColor: '#64748b',
      sillColor: '#94a3b8',
      hasMullion: true,
    },
    1,
    w.wallIdx
  );
}

function thisRenderRailwayStationWall(
  ctx: CanvasRenderingContext2D,
  bld: Building,
  w: WallSpec,
  floors: number,
  lightMult: number,
  nightAlpha: number
): void {
  const wallLen = Math.max(1, w.length);

  // Neoclassical projecting stone belt cornice between floors
  ctx.fillStyle = shadeColor('#f1f5f9', lightMult);
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 1, 0.48, 0.53);
  ctx.fill();

  const numBays = Math.max(3, Math.floor(wallLen / 18));
  renderRecessedWindowsGrid(
    ctx,
    w,
    floors,
    wallLen,
    {
      numBays,
      halfWidthFrac: Math.min(0.036, 3.8 / wallLen),
      tLo: 0.18,
      tHi: 0.82,
      frameColor: '#e2e8f0',
      glassColor: nightAlpha > 0.2 ? 'rgba(253, 230, 138, 0.78)' : '#1e3a5f',
      lintelColor: shadeColor('#94a3b8', lightMult),
      sillColor: shadeColor('#cbd5e1', lightMult),
      hasMullion: true,
      hasTransom: true,
    },
    0,
    w.wallIdx
  );

  if (nightAlpha > 0.2) {
    ctx.fillStyle = '#fde68a';
    ctx.globalAlpha = Math.min(0.95, 0.45 + nightAlpha * 0.6);
    ctx.beginPath();
    traceLitWindows(ctx, bld, w, floors, 0, 'warm');
    ctx.fill();
    ctx.globalAlpha = 1;
  }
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

  // Spandrel aluminum panels between floors
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  for (let f = 0; f < floors; f++) {
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.015, 0.985, f / floors, (f + 0.22) / floors);
  }
  ctx.fill();

  // Deep tinted curtain-wall glazing bands
  ctx.fillStyle = 'rgba(14, 74, 108, 0.80)';
  ctx.beginPath();
  for (let f = 0; f < floors; f++) {
    addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.02, 0.98, (f + 0.22) / floors, (f + 0.90) / floors);
  }
  ctx.fill();

  // Daytime diagonal sky reflection & deterministic office blinds
  if (nightAlpha <= 0.12) {
    ctx.fillStyle = 'rgba(186, 230, 253, 0.24)';
    ctx.beginPath();
    for (let f = 1; f < floors; f += 2) {
      addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.04, 0.44, (f + 0.24) / floors, (f + 0.86) / floors);
    }
    ctx.fill();
  }

  if (nightAlpha > 0.08) {
    ctx.fillStyle = '#fde68a';
    ctx.beginPath();
    if (traceLitWindows(ctx, bld, w, floors, bldHash, 'warm')) {
      ctx.globalAlpha = Math.min(0.95, nightAlpha * 1.05);
      ctx.fill();
    }
    ctx.fillStyle = '#bae6fd';
    ctx.beginPath();
    if (traceLitWindows(ctx, bld, w, floors, bldHash, 'cool')) {
      ctx.globalAlpha = Math.min(0.85, nightAlpha * 0.95);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // Protruding vertical anodized aluminum curtain mullions
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.82)';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  for (let b = 1; b < numBays; b++) {
    const u = 0.02 + (b / numBays) * 0.96;
    addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u, 0.03, u, 0.98);
  }
  ctx.stroke();

  // Lobby cyan LED crown accent on 1st floor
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

  // Protruding vertical architectural cladding accent fins with edge shadow
  ctx.fillStyle = 'rgba(2, 6, 23, 0.34)';
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.11, 0.125, 1 / floors, 0.98);
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.95, 0.965, 1 / floors, 0.98);
  ctx.fill();

  ctx.fillStyle = shadeColor(bld.accentColor || '#ea580c', lightMult);
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.05, 0.11, 1 / floors, 0.98);
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.89, 0.95, 1 / floors, 0.98);
  ctx.fill();

  // Horizontal ventilated cassette seam lines
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.38)';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  for (let f = 1; f < floors; f++) {
    const t = f / floors;
    addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, t, 1, t);
  }
  ctx.stroke();

  renderRecessedWindowsGrid(
    ctx,
    w,
    floors,
    wallLen,
    {
      uMin: 0.13,
      uMax: 0.87,
      numBays,
      halfWidthFrac: Math.min(0.032, 3.6 / wallLen),
      tLo: 0.24,
      tHi: 0.78,
      frameColor: '#475569',
      glassColor: '#0f172a',
      sillColor: shadeColor('#94a3b8', lightMult),
      hasMullion: true,
    },
    bldHash,
    w.wallIdx
  );

  renderWallAcSplitUnits(ctx, w, floors, wallLen, numBays, 0.13, 0.87, bldHash, w.wallIdx, lightMult);

  if (nightAlpha > 0.1) {
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    if (traceLitWindows(ctx, bld, w, floors, bldHash, 'warm')) {
      ctx.globalAlpha = Math.min(0.95, nightAlpha * 1.1);
      ctx.fill();
    }
    ctx.fillStyle = '#93c5fd';
    ctx.beginPath();
    if (traceLitWindows(ctx, bld, w, floors, bldHash, 'cool')) {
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
  lightMult: number,
  nightAlpha: number,
  bldHash: number
): void {
  const wallLen = Math.max(1, w.length);
  const numBays = Math.max(2, Math.floor(wallLen / 18));

  // Beveled precast concrete panel seams (highlight + dark mastic joint)
  ctx.strokeStyle = 'rgba(10, 15, 25, 0.42)';
  ctx.lineWidth = 1.0;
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

  if (!performanceConfig.lowQualityRendering) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    for (let f = 1; f < floors; f++) {
      const t = f / floors - 0.008 / floors;
      addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, t, 1, t);
    }
    ctx.stroke();
  }

  // Deep recessed PVC apartment windows
  renderRecessedWindowsGrid(
    ctx,
    w,
    floors,
    wallLen,
    {
      numBays,
      halfWidthFrac: Math.min(0.036, 4.0 / wallLen),
      tLo: 0.28,
      tHi: 0.76,
      frameColor: '#f1f5f9',
      glassColor: '#0f172a',
      sillColor: shadeColor('#e2e8f0', lightMult),
      hasMullion: true,
      hasTransom: true,
    },
    bldHash,
    w.wallIdx
  );

  // Vertical stairwell half-floor glazed tower windows above entrances
  if (bld.entrances) {
    ctx.fillStyle = '#090d16';
    ctx.beginPath();
    for (const ent of bld.entrances) {
      if (ent.side !== w.side) continue;
      const uc = Math.max(0.06, Math.min(0.94, ent.offsetRatio ?? 0.5));
      const hw = Math.min(0.024, 2.4 / wallLen);
      for (let f = 0; f < floors - 1; f++) {
        addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, uc + hw, (f + 0.72) / floors, (f + 1.15) / floors);
      }
    }
    ctx.fill();
  }

  renderWallAcSplitUnits(ctx, w, floors, wallLen, numBays, 0, 1, bldHash, w.wallIdx, lightMult);

  if (nightAlpha > 0.1) {
    ctx.fillStyle = '#fde047';
    ctx.beginPath();
    if (traceLitWindows(ctx, bld, w, floors, bldHash, 'warm')) {
      ctx.globalAlpha = Math.min(0.95, nightAlpha * 1.1);
      ctx.fill();
    }
    ctx.fillStyle = '#fed7aa';
    ctx.beginPath();
    if (traceLitWindows(ctx, bld, w, floors, bldHash, 'stair')) {
      ctx.globalAlpha = Math.min(0.55, nightAlpha * 0.65);
      ctx.fill();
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
  const rawBaseColor = bld.color || '#94a3b8';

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
    const frontSide = bld.entranceSide || 'south';
    if (w.side === frontSide) {
      const bays = Math.min(3, Math.max(1, Math.floor(wallLen / 34)));
      const hw = Math.min(0.14, 10 / wallLen);
      ctx.fillStyle = '#090d16';
      ctx.beginPath();
      for (let i = 0; i < bays; i++) {
        const uc = (i + 0.5) / bays;
        addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw * 1.08, uc + hw * 1.08, 0.01, 0.48);
      }
      ctx.fill();
      ctx.fillStyle = '#b91c1c';
      ctx.beginPath();
      for (let i = 0; i < bays; i++) {
        const uc = (i + 0.5) / bays;
        addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw, uc + hw, 0.02, 0.46);
      }
      ctx.fill();
      // Glazed upper bay vision window slats
      ctx.fillStyle = '#bae6fd';
      ctx.beginPath();
      for (let i = 0; i < bays; i++) {
        const uc = (i + 0.5) / bays;
        addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, uc - hw * 0.78, uc + hw * 0.78, 0.28, 0.36);
      }
      ctx.fill();
    }
  } else if (bld.type === 'sports_stadium') {
    ctx.fillStyle = shadeColor('#475569', lightMult);
    ctx.beginPath();
    const ribs = Math.max(4, Math.floor(wallLen / 22));
    for (let r = 0; r <= ribs; r++) {
      const u = 0.02 + (r / ribs) * 0.96;
      addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u - 0.01, u + 0.01, 0, 1);
    }
    ctx.fill();
  }

  // Inter-floor stone belt moldings
  if (bld.type !== 'real_estate_agency') {
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.32)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    for (let f = 1; f < floors; f++) {
      const t = f / floors;
      addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, t, 1, t);
    }
    ctx.stroke();
  }

  const startFloor = bld.type === 'fire_station' && w.side === (bld.entranceSide || 'south') ? 1 : 0;
  renderRecessedWindowsGrid(
    ctx,
    w,
    floors,
    wallLen,
    {
      startFloor,
      numBays,
      halfWidthFrac: Math.min(0.036, 3.8 / wallLen),
      tLo: 0.24,
      tHi: 0.76,
      frameColor: bld.type === 'real_estate_agency' ? '#475569' : '#f1f5f9',
      glassColor: bld.type === 'real_estate_agency' ? 'rgba(56, 189, 248, 0.62)' : '#0f172a',
      lintelColor: shadeColor(rawBaseColor, lightMult * 0.72),
      sillColor: shadeColor('#e2e8f0', lightMult),
      hasMullion: true,
      hasTransom: true,
    },
    bldHash,
    w.wallIdx
  );

  if (bld.type === 'brick_residential' || bld.type === 'residential') {
    renderWallAcSplitUnits(ctx, w, floors, wallLen, numBays, 0, 1, bldHash, w.wallIdx, lightMult);
  }

  if (nightAlpha > 0.1) {
    ctx.fillStyle = bld.type === 'real_estate_agency' ? '#fef08a' : '#fde047';
    ctx.beginPath();
    if (traceLitWindows(ctx, bld, w, floors, bldHash, 'warm')) {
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

  // Cast shadow directly below projecting fascia board
  ctx.fillStyle = 'rgba(2, 6, 23, 0.42)';
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 1, 0.50, 0.57);
  ctx.fill();

  ctx.fillStyle = theme.fasciaColor;
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 1, 0.56, 0.94);
  ctx.fill();

  // Deep aluminum storefront window recess
  ctx.fillStyle = '#090d16';
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0.05, 0.95, 0.05, 0.52);
  ctx.fill();

  ctx.fillStyle = nightAlpha > 0.2 ? theme.litTint : theme.glassColor;
  ctx.globalAlpha = nightAlpha > 0.2 ? Math.min(0.85, 0.35 + nightAlpha * 0.55) : 1.0;
  ctx.beginPath();
  traceLitWindows(ctx, bld, w, 1, 0, 'warm');
  ctx.fill();
  ctx.globalAlpha = 1;

  // Vertical storefront mullions
  const panes = Math.max(2, Math.floor((wallLen * 0.88) / 22));
  ctx.strokeStyle = '#1e293b';
  ctx.lineWidth = 1.0;
  ctx.beginPath();
  for (let p = 1; p < panes; p++) {
    const u = 0.06 + (p / panes) * 0.88;
    addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u, 0.06, u, 0.51);
  }
  ctx.stroke();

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

  ctx.fillStyle = 'rgba(2, 6, 23, 0.36)';
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 1, 0.76 / floors, 0.84 / floors);
  ctx.fill();

  ctx.fillStyle = theme.fasciaColor;
  ctx.beginPath();
  addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, 1, 0.82 / floors, 1.06 / floors);
  ctx.fill();

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.38)';
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  for (let f = 1; f < floors; f++) {
    const t = f / floors;
    addWallLine(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, 0, t, 1, t);
  }
  ctx.stroke();

  // Deep window openings
  ctx.fillStyle = '#090d16';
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

  ctx.fillStyle = nightAlpha > 0.18 ? theme.litTint : theme.glassColor;
  ctx.beginPath();
  if (nightAlpha > 0.18) {
    traceLitWindows(ctx, bld, w, floors, bldHash, 'warm');
  } else {
    for (let f = 0; f < floors; f++) {
      const t0 = (f + 0.19) / floors;
      const t1 = (f + 0.75) / floors;
      for (let b = 0; b < numBays; b++) {
        const u0 = 0.04 + (b / numBays) * 0.92 + 0.014;
        const u1 = 0.04 + ((b + 1) / numBays) * 0.92 - 0.014;
        if (u1 > u0) addWallQuad(ctx, w.b0x, w.b0y, w.b1x, w.b1y, w.r0x, w.r0y, w.r1x, w.r1y, u0, u1, t0, t1);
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

    const maxFloor = bal.floorsCount ? Math.min(floors - 1, bal.floorsCount) : floors - 1;
    const startFloor = floors >= 2 ? 1 : 0;
    for (let f = startFloor; f <= maxFloor; f++) {
      const tBot = (f + 0.04) / floors;
      const tSlab = tBot + 0.16 / floors;
      const tTop = (f + 0.68) / floors;
      if (bal.isGlazed) {
        drawProjectedBox3D(
          ctx,
          r.x,
          r.y,
          r.w,
          r.h,
          proj,
          tBot,
          tSlab,
          '#475569',
          '#94a3b8',
          '#1e293b'
        );
        drawProjectedBox3D(
          ctx,
          r.x,
          r.y,
          r.w,
          r.h,
          proj,
          tSlab,
          tTop,
          'rgba(56, 189, 248, 0.58)',
          '#cbd5e1',
          '#f8fafc'
        );
      } else {
        // Cantilevered concrete slab base
        drawProjectedBox3D(
          ctx,
          r.x,
          r.y,
          r.w,
          r.h,
          proj,
          tBot,
          tSlab,
          '#475569',
          '#cbd5e1',
          '#1e293b'
        );
        // Wrought-iron railing top bar & vertical balusters
        const sTop = 1 + proj.k * tTop;
        const sSlab = 1 + proj.k * tSlab;
        const xT = proj.vx + (r.x - proj.vx) * sTop;
        const yT = proj.vy + (r.y - proj.vy) * sTop;
        const xB = proj.vx + (r.x - proj.vx) * sSlab;
        const yB = proj.vy + (r.y - proj.vy) * sSlab;
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = 1.0;
        ctx.strokeRect(xT, yT, r.w * sTop, r.h * sTop);
        if (!performanceConfig.lowQualityRendering) {
          ctx.strokeStyle = 'rgba(15, 23, 42, 0.68)';
          ctx.lineWidth = 0.7;
          ctx.beginPath();
          for (let rx = 0.2; rx <= 0.81; rx += 0.2) {
            ctx.moveTo(xB + r.w * sSlab * rx, yB + r.h * sSlab);
            ctx.lineTo(xT + r.w * sTop * rx, yT + r.h * sTop);
            ctx.moveTo(xB + r.w * sSlab * rx, yB);
            ctx.lineTo(xT + r.w * sTop * rx, yT);
          }
          ctx.stroke();
        }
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

    let fex = 0,
      fey = 0,
      few = 0,
      feh = 0;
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
      drawProjectedBox3D(
        ctx,
        fex,
        fey,
        few,
        feh,
        proj,
        Math.max(0, (floors - 1) / floors),
        0.96,
        '#1e293b',
        '#334155',
        '#64748b'
      );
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

    // Diagonal zig-zag stair flights & grated steel landings per floor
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

      if (f + 1 < floors) {
        const sNext = 1 + proj.k * ((f + 1.05) / floors);
        const nx = proj.vx + (fex - proj.vx) * sNext;
        const ny = proj.vy + (fey - proj.vy) * sNext;
        ctx.strokeStyle = '#94a3b8';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(lx + (f % 2 === 0 ? 0 : few * s), ly + feh * s * 0.5);
        ctx.lineTo(nx + (f % 2 === 0 ? few * sNext : 0), ny + feh * sNext * 0.5);
        ctx.stroke();
      }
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
  const isCommercial =
    bld.shopBrand !== undefined || bld.type === 'commercial' || bld.type === 'shop' || bld.type === 'shopping_mall';
  const entranceList: { side: 'north' | 'south' | 'east' | 'west'; offsetRatio: number; number?: number }[] = [];
  if (bld.entrances && bld.entrances.length > 0) {
    entranceList.push(...bld.entrances);
  } else if (bld.entranceSide) {
    entranceList.push({ side: bld.entranceSide, offsetRatio: 0.5, number: 1 });
  }
  if (entranceList.length === 0) return;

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

    let ex = 0,
      ey = 0,
      ew = 0,
      eh = 0;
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

    const isPlayerUnder =
      player && player.x >= ex - 4 && player.x <= ex + ew + 4 && player.y >= ey - 4 && player.y <= ey + eh + 4;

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
      ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
      ctx.fillRect(ex + 1.5, ey + 2.5, ew, eh);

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
          ctx.moveTo(sx, ey);
          ctx.lineTo(sx, ey + eh);
        }
      } else {
        for (let sy = ey + 4; sy < ey + eh; sy += 6) {
          ctx.moveTo(ex, sy);
          ctx.lineTo(ex + ew, sy);
        }
      }
      ctx.stroke();

      if (bld.shopBrand === 'pharmacy_36_6') {
        const cx = ex + (ent.side === 'east' ? ew + 6 : ent.side === 'west' ? -12 : ew + 4);
        const cy = ey + (ent.side === 'north' ? -4 : ent.side === 'south' ? eh + 4 : eh / 2 - 6);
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
      ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
      ctx.fillRect(ex + 1.5, ey + 2.5, ew, eh);
      ctx.fillStyle = '#475569';
      ctx.fillRect(ex, ey, ew, eh);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 1.1;
      ctx.strokeRect(ex, ey, ew, eh);
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
      ctx.lineWidth = 0.8;
      ctx.strokeRect(ex + 1.5, ey + 1.5, ew - 3, eh - 3);
    }
  }
  ctx.restore();
}

// ============================================================================
// NIGHTTIME ADDITIVE WINDOW ILLUMINATION PASS
// ============================================================================

let windowGlowLayer: HTMLCanvasElement | null = null;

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
  player?: Player | null,
  fadeAlphas?: ReadonlyMap<string, number>
): void {
  if (nightAlpha < 0.14 || typeof document === 'undefined') return;
  const sorted = sortBuildingsBackToFront(buildings, camX, camY, camAngle, minX, minY, maxX, maxY);
  if (sorted.length === 0) return;

  // Windows go into their own layer so that nearer buildings can erase the glow of the ones behind them
  const main = ctx.canvas;
  let layer = windowGlowLayer;
  if (!layer) layer = windowGlowLayer = document.createElement('canvas');
  if (layer.width !== main.width || layer.height !== main.height) {
    layer.width = main.width;
    layer.height = main.height;
  }
  const lc = layer.getContext('2d');
  if (!lc) return;
  lc.setTransform(1, 0, 0, 1, 0, 0);
  lc.clearRect(0, 0, layer.width, layer.height);
  lc.setTransform(ctx.getTransform());

  const warmAlpha = Math.min(0.38, nightAlpha * 0.36);
  const coolAlpha = Math.min(0.28, nightAlpha * 0.28);
  const layers: { kind: LitKind; fill: string }[] = [
    { kind: 'warm', fill: `rgba(253, 224, 71, ${warmAlpha.toFixed(3)})` },
    { kind: 'storefront', fill: `rgba(253, 224, 71, ${warmAlpha.toFixed(3)})` },
    { kind: 'stair', fill: `rgba(254, 215, 170, ${(warmAlpha * 0.6).toFixed(3)})` },
    { kind: 'cool', fill: `rgba(147, 197, 253, ${coolAlpha.toFixed(3)})` },
  ];

  for (let si = 0; si < sorted.length; si++) {
    const { bld, proj } = sorted[si];
    if (
      bld.type === 'gas_station_canopy' ||
      bld.type === 'gas_station_island' ||
      bld.type === 'park_monument' ||
      bld.type === 'garage_ramp' ||
      bld.garageSubtype === 'ramp' ||
      bld.isCanopy
    ) {
      continue;
    }
    // The building the player stands in is not drawn, so it neither glows nor hides anything
    if (player && (
      (player.isInsideBuilding && player.insideBuildingId === bld.id) ||
      isPointInBuildingFootprint(bld, player.x, player.y, 4)
    )) {
      continue;
    }

    const fade = fadeAlphas?.get(bld.id) ?? 1;
    lc.globalAlpha = fade;
    lc.globalCompositeOperation = 'destination-out';
    lc.fillStyle = '#000000';
    fillBuilding3DHull(lc, bld, proj);
    lc.globalCompositeOperation = 'source-over';

    const poly = bld.polygon && bld.polygon.length >= 3 ? bld.polygon : null;
    const walls: LitWall[] = poly ? collectPolygonWalls(poly, proj) : collectVisibleWalls(bld, proj);
    if (walls.length === 0) continue;

    const floors = Math.max(1, proj.floors);
    const bldHash = fastStrHash(bld.id || (poly ? 'osm' : 'bld'));

    for (let li = 0; li < layers.length; li++) {
      lc.fillStyle = layers[li].fill;
      lc.beginPath();
      let any = false;
      for (let wi = 0; wi < walls.length; wi++) {
        if (traceLitWindows(lc, bld, walls[wi], floors, bldHash, layers[li].kind)) any = true;
      }
      if (any) lc.fill();
    }
  }

  lc.globalAlpha = 1;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.drawImage(layer, 0, 0);
  ctx.restore();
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

