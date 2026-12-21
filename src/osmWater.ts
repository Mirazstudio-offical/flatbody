/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// Вода из импортированных карт (OSM/Overture): озёра, пруды, реки, каналы, ручьи.
//
// Раньше такая вода была только синим полигоном `mapAreas` и для физики оставалась обычной землёй:
// машина и человек проезжали по ней, а встроенная река «Быстрица» работает через `getRiverWaterAt`.
// Теперь `getRiverWaterAt` сначала спрашивает этот модуль, поэтому физика, звук, шлейфы на воде,
// насос водяного шланга и мусор видят импортированную воду так же, как встроенную реку.

import type { MapPolygonArea, Vector2D } from './types';
import type { RiverWaterInfo } from './riverSystem';

interface WaterCrossing {
  points: Vector2D[];
  halfWidth: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

interface WaterBody {
  id: string;
  poly: Vector2D[];
  holes: Vector2D[][];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  maxDepth: number;
  rampPx: number;
  centerline: Vector2D[] | null;
  halfWidthPx: number;
  flowSpeed: number;
  crossings: WaterCrossing[];
}

const CELL = 256;
const GRID_OFFSET = 64;
const GRID_STRIDE = 4096;

let bodies: WaterBody[] = [];
let grid = new Map<number, WaterBody[]>();
let registeredSource: MapPolygonArea[] | null = null;

const NOT_WATER: RiverWaterInfo = {
  inWater: false,
  depth: 0,
  distToCenter: 9999,
  signedLateral: 0,
  halfWidth: 0,
  currentVx: 0,
  currentVy: 0,
  isFord: false,
  isBridge: false,
  surfaceType: 'land',
  turbulence: 0,
  bottomSlopeX: 0,
  bottomSlopeY: 0,
};

function cellKey(cx: number, cy: number): number {
  return (cx + GRID_OFFSET) * GRID_STRIDE + (cy + GRID_OFFSET);
}

function pointInRing(px: number, py: number, ring: Vector2D[]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i];
    const b = ring[j];
    if (a.y > py !== b.y > py && px < ((b.x - a.x) * (py - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Расстояние от точки до ближайшего ребра кольца и точка на этом ребре. */
function nearestOnRing(
  px: number,
  py: number,
  ring: Vector2D[],
  best: { d2: number; x: number; y: number }
): void {
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j];
    const b = ring[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    let t = l2 > 1e-9 ? ((px - a.x) * dx + (py - a.y) * dy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = a.x + dx * t;
    const qy = a.y + dy * t;
    const d2 = (px - qx) * (px - qx) + (py - qy) * (py - qy);
    if (d2 < best.d2) {
      best.d2 = d2;
      best.x = qx;
      best.y = qy;
    }
  }
}

function distToPolyline(px: number, py: number, pts: Vector2D[]): number {
  let best = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    let t = l2 > 1e-9 ? ((px - a.x) * dx + (py - a.y) * dy) / l2 : 0;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const qx = a.x + dx * t;
    const qy = a.y + dy * t;
    const d2 = (px - qx) * (px - qx) + (py - qy) * (py - qy);
    if (d2 < best) best = d2;
  }
  return Math.sqrt(best);
}

function defaultDepthM(id: string): number {
  // id собирается генератором: osm_wt_* (площадная вода), osm_wln_* (река, канал, ручей как лента)
  return id.startsWith('osm_wln_') ? 1.6 : 3.2;
}

/**
 * Запоминает водоёмы активного мира. Вызывается при каждой загрузке мира (normalizeWorld).
 * Повторный вызов с тем же массивом ничего не пересчитывает.
 */
export function setWorldWaterAreas(areas: MapPolygonArea[] | undefined | null): void {
  if (areas === registeredSource) return;
  registeredSource = areas ?? null;
  bodies = [];
  grid = new Map();
  if (!areas || areas.length === 0) return;

  const ribbonOrder: WaterBody[] = [];
  for (const a of areas) {
    if (a.kind !== 'water' || !a.polygon || a.polygon.length < 3) continue;
    const crossings: WaterCrossing[] = [];
    const rawCrossings = a.crossings;
    if (Array.isArray(rawCrossings)) {
      for (const c of rawCrossings) {
        if (!c || !Array.isArray(c.points) || c.points.length < 2) continue;
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const p of c.points) {
          if (p.x < minX) minX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.x > maxX) maxX = p.x;
          if (p.y > maxY) maxY = p.y;
        }
        const hw = c.halfWidth;
        crossings.push({ points: c.points, halfWidth: hw, minX: minX - hw, minY: minY - hw, maxX: maxX + hw, maxY: maxY + hw });
      }
    }
    const maxDepth = Math.max(0.3, a.depthM ?? defaultDepthM(a.id));
    const centerline = Array.isArray(a.centerline) && a.centerline.length >= 2 ? a.centerline : null;
    const halfWidthPx = centerline && typeof a.halfWidthPx === 'number' && a.halfWidthPx > 0 ? a.halfWidthPx : 0;
    const isRibbon = centerline !== null && halfWidthPx > 0;
    const body: WaterBody = {
      id: a.id,
      poly: a.polygon,
      holes: Array.isArray(a.holes) ? a.holes.filter((h) => Array.isArray(h) && h.length >= 3) : [],
      minX: a.minX - (isRibbon ? halfWidthPx : 0),
      minY: a.minY - (isRibbon ? halfWidthPx : 0),
      maxX: a.maxX + (isRibbon ? halfWidthPx : 0),
      maxY: a.maxY + (isRibbon ? halfWidthPx : 0),
      maxDepth,
      // Чем глубже водоём, тем длиннее пологий берег (в пикселях карты, 10 px на метр). У русла берег не шире самого русла.
      rampPx: isRibbon ? Math.max(8, halfWidthPx) : Math.max(30, Math.min(140, maxDepth * 38)),
      centerline: isRibbon ? centerline : null,
      halfWidthPx,
      flowSpeed: a.flowSpeed ?? 0,
      crossings,
    };
    ribbonOrder.push(body);
  }

  // Русла (с течением) идут первыми: на широкой реке, нарисованной и берегами, и осевой линией, течение должно работать.
  bodies = [...ribbonOrder.filter((b) => b.centerline), ...ribbonOrder.filter((b) => !b.centerline)];
  for (const body of bodies) {
    const cx0 = Math.floor(body.minX / CELL);
    const cx1 = Math.floor(body.maxX / CELL);
    const cy0 = Math.floor(body.minY / CELL);
    const cy1 = Math.floor(body.maxY / CELL);
    for (let cx = cx0; cx <= cx1; cx++) {
      for (let cy = cy0; cy <= cy1; cy++) {
        const k = cellKey(cx, cy);
        const list = grid.get(k);
        if (list) list.push(body);
        else grid.set(k, [body]);
      }
    }
  }
}

export function hasWorldWater(): boolean {
  return bodies.length > 0;
}

/**
 * Состояние воды импортированного водоёма в точке или null, если здесь воды нет.
 * Формат совпадает с `getRiverWaterAt`.
 */
export function getImportedWaterAt(x: number, y: number): RiverWaterInfo | null {
  if (bodies.length === 0) return null;
  const list = grid.get(cellKey(Math.floor(x / CELL), Math.floor(y / CELL)));
  if (!list) return null;

  for (let bi = 0; bi < list.length; bi++) {
    const b = list[bi];
    if (x < b.minX || x > b.maxX || y < b.minY || y > b.maxY) continue;
    const isRibbon = b.centerline !== null;
    let ribbonDist = 0;
    if (isRibbon) {
      ribbonDist = distToPolyline(x, y, b.centerline as Vector2D[]);
      if (ribbonDist > b.halfWidthPx) continue;
    } else {
      if (!pointInRing(x, y, b.poly)) continue;
      let inHole = false;
      for (let hi = 0; hi < b.holes.length; hi++) {
        if (pointInRing(x, y, b.holes[hi])) {
          inHole = true;
          break;
        }
      }
      if (inHole) continue;
    }

    // Мост, дорога или рельсы поверх воды: под ними вода есть, но ехать по ним можно.
    for (let ci = 0; ci < b.crossings.length; ci++) {
      const c = b.crossings[ci];
      if (x < c.minX || x > c.maxX || y < c.minY || y > c.maxY) continue;
      if (distToPolyline(x, y, c.points) <= c.halfWidth) {
        return { ...NOT_WATER, isBridge: true, distToCenter: 0 };
      }
    }

    const edge = { d2: Infinity, x, y };
    let edgeDist: number;
    if (isRibbon) {
      // У русла расстояние до берега это остаток радиуса. Направление к центру берём из положения точки.
      edgeDist = Math.max(0, b.halfWidthPx - ribbonDist);
      edge.x = x;
      edge.y = y;
    } else {
      nearestOnRing(x, y, b.poly, edge);
      for (let hi = 0; hi < b.holes.length; hi++) nearestOnRing(x, y, b.holes[hi], edge);
      edgeDist = Math.sqrt(edge.d2);
    }

    // Пологий берег: у кромки по колено, к середине полная глубина.
    const ramp = Math.min(1, edgeDist / b.rampPx);
    const smooth = ramp * ramp * (3 - 2 * ramp);
    const depth = Math.max(0.05, 0.08 + (b.maxDepth - 0.08) * smooth);

    let curVx = 0;
    let curVy = 0;
    if (b.centerline && b.flowSpeed > 0) {
      let bestD = Infinity;
      let fx = 0;
      let fy = 0;
      for (let i = 1; i < b.centerline.length; i++) {
        const a = b.centerline[i - 1];
        const c = b.centerline[i];
        const dx = c.x - a.x;
        const dy = c.y - a.y;
        const l2 = dx * dx + dy * dy;
        if (l2 < 1e-6) continue;
        let t = ((x - a.x) * dx + (y - a.y) * dy) / l2;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = a.x + dx * t;
        const qy = a.y + dy * t;
        const d2 = (x - qx) * (x - qx) + (y - qy) * (y - qy);
        if (d2 < bestD) {
          bestD = d2;
          const inv = 1 / Math.sqrt(l2);
          fx = dx * inv;
          fy = dy * inv;
        }
      }
      // У берега течение слабее, в стрежне сильнее.
      const speed = b.flowSpeed * (0.3 + 0.7 * smooth);
      curVx = fx * speed;
      curVy = fy * speed;
    }

    const inv = edgeDist > 1e-3 ? 1 / edgeDist : 0;
    // Вектор дна смотрит в сторону глубины, то есть от ближайшего берега.
    const slopeMag = 0.05 * (1 - ramp);
    return {
      inWater: true,
      depth,
      distToCenter: Math.max(0, b.rampPx - edgeDist),
      signedLateral: 0,
      halfWidth: b.rampPx,
      currentVx: curVx,
      currentVy: curVy,
      isFord: depth < 0.4,
      isBridge: false,
      surfaceType: 'water',
      turbulence: b.flowSpeed > 0 ? Math.min(0.5, 0.12 + b.flowSpeed * 0.004) : 0.05,
      bottomSlopeX: (x - edge.x) * inv * slopeMag,
      bottomSlopeY: (y - edge.y) * inv * slopeMag,
    };
  }
  return null;
}
