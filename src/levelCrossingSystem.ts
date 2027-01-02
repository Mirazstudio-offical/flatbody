/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Level Crossing Discovery & Intersection Management System
 * Automatically computes exact mathematical intersections between railway tracks and roads (including curved / Bezier roads).
 */

import { GameWorld, RoadSegment, RailwayTrackSegment } from './types';

export interface LevelCrossingTrackIntersection {
  trackId: string;
  trackName: string;
  x: number;
  y: number;
  angle: number;
  trackAngle?: number;
}

export interface LevelCrossingInfo {
  id: string;
  name: string;
  centerX: number;
  centerY: number;
  roadId: string;
  roadName: string;
  roadWidth: number;
  roadAngle: number;
  tracks: LevelCrossingTrackIntersection[];
  tracksY: number[];
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  yMin: number;
  yMax: number;
  approachMinX: number;
  approachMaxX: number;
  barrierNorthY: number;
  barrierSouthY: number;
  signalNorthId: string;
  signalSouthId: string;
}

let cachedCrossings: LevelCrossingInfo[] | null = null;
let cachedWorldRef: GameWorld | null = null;

/**
 * Robust line-line intersection algorithm
 */
function lineLineIntersection(
  x1: number, y1: number, x2: number, y2: number,
  x3: number, y3: number, x4: number, y4: number
): { x: number; y: number } | null {
  const denom = (y4 - y3) * (x2 - x1) - (x4 - x3) * (y2 - y1);
  if (Math.abs(denom) < 1e-6) return null;

  const ua = ((x4 - x3) * (y1 - y3) - (y4 - y3) * (x1 - x3)) / denom;
  const ub = ((x2 - x1) * (y1 - y3) - (y2 - y1) * (x1 - x3)) / denom;

  if (ua >= 0 && ua <= 1 && ub >= 0 && ub <= 1) {
    return {
      x: x1 + ua * (x2 - x1),
      y: y1 + ua * (y2 - y1)
    };
  }
  return null;
}

/**
 * Discovers and computes all level crossings between railway tracks and roads in the world.
 */
export function getLevelCrossings(world: GameWorld): LevelCrossingInfo[] {
  if (cachedCrossings && cachedWorldRef === world) {
    return cachedCrossings;
  }

  const roads = world.roads || [];
  const tracks = world.railwayTracks || [];
  const foundPoints: {
    x: number;
    y: number;
    road: RoadSegment;
    track: RailwayTrackSegment;
    angle: number;
    trackAngle: number;
  }[] = [];

  for (const road of roads) {
    const segments: { x1: number; y1: number; x2: number; y2: number }[] = [];
    if (road.curvePoints && road.curvePoints.length > 1) {
      for (let i = 0; i < road.curvePoints.length - 1; i++) {
        segments.push({
          x1: road.curvePoints[i].x,
          y1: road.curvePoints[i].y,
          x2: road.curvePoints[i + 1].x,
          y2: road.curvePoints[i + 1].y,
        });
      }
    } else {
      segments.push({ x1: road.x1, y1: road.y1, x2: road.x2, y2: road.y2 });
    }

    for (const seg of segments) {
      const segAngle = Math.atan2(seg.y2 - seg.y1, seg.x2 - seg.x1);
      for (const track of tracks) {
        const trackPts = track.curvePoints && track.curvePoints.length > 1
          ? track.curvePoints
          : [{ x: track.x1, y: track.y1 }, { x: track.x2, y: track.y2 }];
        for (let ti = 0; ti < trackPts.length - 1; ti++) {
          const tp1 = trackPts[ti];
          const tp2 = trackPts[ti + 1];
          const pt = lineLineIntersection(
            seg.x1, seg.y1, seg.x2, seg.y2,
            tp1.x, tp1.y, tp2.x, tp2.y
          );
          if (pt) {
            const trackAngle = Math.atan2(tp2.y - tp1.y, tp2.x - tp1.x);
            foundPoints.push({
              x: Math.round(pt.x),
              y: Math.round(pt.y),
              road,
              track,
              angle: segAngle,
              trackAngle,
            });
          }
        }
      }
    }
  }

  // Cluster crossings by proximity (within 350px)
  const clusters: LevelCrossingInfo[] = [];

  for (const pt of foundPoints) {
    let cluster = clusters.find(c => Math.hypot(c.centerX - pt.x, c.centerY - pt.y) < 350);
    if (!cluster) {
      let id = `crossing_${Math.round(pt.x)}_${Math.round(pt.y)}`;
      let name = `Железнодорожный переезд (${pt.road.name || 'Автодорога'})`;
      let sigNorthId = '';
      let sigSouthId = '';

      if (Math.abs(pt.x - 12600) < 400) {
        id = 'crossing_station_42';
        name = 'Степной переезд №42 (Станция Степная)';
        sigNorthId = 'sig_cross_north';
        sigSouthId = 'sig_cross_south';
      } else if (Math.abs(pt.x - 18321) < 500) {
        id = 'crossing_canyon_west';
        name = 'Степной переезд 18 км (Каньонное шоссе, Запад)';
        sigNorthId = 'sig_cross_canyon_w_n';
        sigSouthId = 'sig_cross_canyon_w_s';
      } else if (Math.abs(pt.x - 24149) < 500) {
        id = 'crossing_quarry';
        name = 'Переезд 24 км (Спуск в карьер)';
        sigNorthId = 'sig_cross_quarry_n';
        sigSouthId = 'sig_cross_quarry_s';
      } else if (Math.abs(pt.x - 29958) < 500) {
        id = 'crossing_canyon_east';
        name = 'Степной переезд 30 км (Каньонное шоссе, Восток)';
        sigNorthId = 'sig_cross_canyon_e_n';
        sigSouthId = 'sig_cross_canyon_e_s';
      } else if (Math.abs(pt.x - 47140) < 500) {
        id = 'crossing_dunes';
        name = 'Барханный переезд 47 км (Трасса «Золотые Пески»)';
        sigNorthId = 'sig_cross_dunes_n';
        sigSouthId = 'sig_cross_dunes_s';
      } else if (Math.abs(pt.x - 50592) < 500) {
        id = 'crossing_border';
        name = 'Переезд 51 км (М-12, Восточный рубеж)';
        sigNorthId = 'sig_cross_border_n';
        sigSouthId = 'sig_cross_border_s';
      }

      cluster = {
        id,
        name,
        centerX: pt.x,
        centerY: pt.y,
        roadId: pt.road.id,
        roadName: pt.road.name,
        roadWidth: pt.road.width || 72,
        roadAngle: pt.angle,
        tracks: [],
        tracksY: [],
        minX: pt.x,
        maxX: pt.x,
        minY: pt.y,
        maxY: pt.y,
        yMin: pt.y,
        yMax: pt.y,
        approachMinX: pt.x - 1400,
        approachMaxX: pt.x + 1400,
        barrierNorthY: pt.y - 80,
        barrierSouthY: pt.y + 80,
        signalNorthId: sigNorthId,
        signalSouthId: sigSouthId,
      };
      clusters.push(cluster);
    }

    const isDuplicateTrackPt = cluster.tracks.some(
      (t) => Math.hypot(t.x - pt.x, t.y - pt.y) < 18
    );
    if (!isDuplicateTrackPt) {
      if (!cluster.tracksY.includes(pt.y)) cluster.tracksY.push(pt.y);
      cluster.tracks.push({
        trackId: pt.track.id,
        trackName: pt.track.name,
        x: pt.x,
        y: pt.y,
        angle: pt.angle,
        trackAngle: pt.trackAngle,
      });
    }
  }

  for (const c of clusters) {
    c.tracksY.sort((a, b) => a - b);
    c.tracks.sort((a, b) => a.y - b.y);
    const minTrackY = Math.min(...c.tracksY);
    const maxTrackY = Math.max(...c.tracksY);
    const avgX = c.tracks.reduce((acc, t) => acc + t.x, 0) / Math.max(1, c.tracks.length);
    c.centerX = Math.round(avgX);
    c.centerY = Math.round((minTrackY + maxTrackY) / 2);
    c.minY = minTrackY - 110;
    c.maxY = maxTrackY + 110;
    c.yMin = c.minY;
    c.yMax = c.maxY;
    c.minX = c.centerX - 120;
    c.maxX = c.centerX + 120;
    c.barrierNorthY = minTrackY - 60;
    c.barrierSouthY = maxTrackY + 60;
    c.approachMinX = c.centerX - 1400;
    c.approachMaxX = c.centerX + 1400;
  }

  cachedCrossings = clusters;
  cachedWorldRef = world;
  return clusters;
}

/** Road centreline of a crossing, addressed by arc length from the crossing centre (negative = road start side). */
export interface CrossingRoadAxis {
  at: (s: number) => { x: number; y: number; tx: number; ty: number };
  project: (x: number, y: number) => number;
}

const axisCache = new WeakMap<LevelCrossingInfo, CrossingRoadAxis>();

export function getCrossingRoadAxis(crossing: LevelCrossingInfo, world: GameWorld): CrossingRoadAxis | null {
  const cached = axisCache.get(crossing);
  if (cached) return cached;
  const road = world.roads?.find((r) => r.id === crossing.roadId);
  if (!road) return null;
  const pts = road.curvePoints && road.curvePoints.length > 1
    ? road.curvePoints
    : [{ x: road.x1, y: road.y1 }, { x: road.x2, y: road.y2 }];
  const cum = [0];
  for (let i = 1; i < pts.length; i++) {
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  }
  const rawProject = (x: number, y: number): number => {
    let best = Infinity;
    let bestS = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const dx = pts[i + 1].x - pts[i].x;
      const dy = pts[i + 1].y - pts[i].y;
      const len = cum[i + 1] - cum[i];
      if (len < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((x - pts[i].x) * dx + (y - pts[i].y) * dy) / (len * len)));
      const d = Math.hypot(x - pts[i].x - t * dx, y - pts[i].y - t * dy);
      if (d < best) {
        best = d;
        bestS = cum[i] + t * len;
      }
    }
    return bestS;
  };
  const zero = rawProject(crossing.centerX, crossing.centerY);
  const axis: CrossingRoadAxis = {
    at: (s) => {
      const target = zero + s;
      let lo = 0;
      let hi = pts.length - 2;
      while (lo < hi) {
        const mid = (lo + hi + 1) >> 1;
        if (cum[mid] <= target) lo = mid;
        else hi = mid - 1;
      }
      const len = cum[lo + 1] - cum[lo] || 1;
      const tx = (pts[lo + 1].x - pts[lo].x) / len;
      const ty = (pts[lo + 1].y - pts[lo].y) / len;
      const k = target - cum[lo];
      return { x: pts[lo].x + tx * k, y: pts[lo].y + ty * k, tx, ty };
    },
    project: (x, y) => rawProject(x, y) - zero,
  };
  axisCache.set(crossing, axis);
  return axis;
}

/** Arc positions of the two barriers: [road start side (<0), road end side (>0)]. */
export function getCrossingBarrierOffsets(crossing: LevelCrossingInfo, world: GameWorld, axis: CrossingRoadAxis): [number, number] {
  const offsets = (world.railwaySignals || [])
    .filter((s) => s.id === crossing.signalNorthId || s.id === crossing.signalSouthId)
    .map((s) => axis.project(s.x, s.y));
  const rails = crossing.tracks.map((t) => axis.project(t.x, t.y));
  // Without signals: 8 m outside the outer rails (10 px = 1 m)
  const before = offsets.find((s) => s < 0) ?? Math.min(...rails) - 90;
  const after = offsets.find((s) => s > 0) ?? Math.max(...rails) + 90;
  return [before, after];
}

/**
 * Checks if a given train car or consist occupies or approaches a level crossing across any tracks and directions.
 */
export function isCrossingApproachOccupied(crossing: LevelCrossingInfo, world: GameWorld): boolean {
  const rollingStock = world.rollingStock || [];
  if (rollingStock.length === 0 || !crossing.tracksY || crossing.tracksY.length === 0) return false;

  const minTrackY = Math.min(...crossing.tracksY) - 55;
  const maxTrackY = Math.max(...crossing.tracksY) + 55;

  for (const car of rollingStock) {
    // Check if car Y is within vertical span of the crossing tracks
    if (car.y >= minTrackY && car.y <= maxTrackY) {
      const halfLen = (car.length || 220) / 2;
      const carMinX = car.x - halfLen;
      const carMaxX = car.x + halfLen;

      // 1. Directly on or occupying the crossing deck (within +/- 35px of crossing road edges)
      if (carMaxX >= crossing.minX - 35 && carMinX <= crossing.maxX + 35) {
        return true;
      }

      // 2. Stationary or slow-moving train directly at crossing threshold (< 220px)
      if (carMaxX >= crossing.minX - 220 && carMinX <= crossing.maxX + 220) {
        return true;
      }

      // Compute physical velocity along X axis
      const rawSpeed = typeof car.speed === 'number' ? Math.abs(car.speed) : 0;
      const dir = car.direction !== undefined ? car.direction : (Math.cos(car.angle) >= 0 ? 1 : -1);
      const vx = dir * rawSpeed;

      // Warning time, not distance: lights, 8 s delay and 8 s of boom travel need a fast train to be seen early
      const reach = Math.max(1400, rawSpeed * 30);

      // 3. Eastbound train approaching from the west (x < crossing.minX)
      if (carMaxX >= crossing.centerX - reach && carMinX < crossing.minX) {
        if (vx > 5 || (car.x >= crossing.minX - 450 && rawSpeed >= 0.1)) {
          return true;
        }
      }

      // 4. Westbound train approaching from the east (x > crossing.maxX)
      if (carMinX <= crossing.centerX + reach && carMaxX > crossing.maxX) {
        if (vx < -5 || (car.x <= crossing.maxX + 450 && rawSpeed >= 0.1)) {
          return true;
        }
      }
    }
  }

  return false;
}
