/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { Building, CarType, DriverArchetype, DriverProfile, GameWorld, Intersection, Pedestrian, PedestrianPath, RoadSegment, RoofLightbarId, Vector2D, Vehicle, VehicleLiveryId, StreetProp } from './types';
import { CAR_CONFIGS, CAR_PALETTE, createDefaultVehicleDamage, createDefaultFuelSystem, createDefaultEngineState, ensureVehicleFluidTank, getVehicleAxleGeometry, PX_S_TO_SPEED_KMH, SPEED_KMH_TO_PX_S } from './vehicleHelpers';
import { applyPowertrain, buildPowertrainPick } from './powertrainVariants';
import { sound } from './audio';
import { getPropHitbox } from './physics';
import { SpatialGrid } from './spatialGrid';
import { performanceConfig } from './performanceConfig';
import { isRoadSegmentBlocked, calculateGpsRoute } from './navigation';
import { getLevelCrossings, isCrossingApproachOccupied } from './levelCrossingSystem';
import { onlineManager } from './onlineSystem';
import { spawnWeatherAwarePedestrianNear, updatePedestriansSystem } from './pedestrianSystem';
import { geminiTrafficController, GeminiVehiclePerception } from './geminiTrafficDecisions';
import { doesRoofLightbarPlaySirenAudio } from './vehicleAppearanceModifiers';
import { hasFlatbodyStatics } from './worldBounds';
import { getEffectiveWeatherWeights } from './weatherTransition';
import { CRASH_TEST_KAMAZ_ID } from './crashTestIntercept';
import { getJunctionShapes, isInsideJunction, type JunctionShape } from './junctionGeometry';

// Helper: angle difference normalized to [-PI, PI]
export function angleDiff(a: number, b: number): number {
  let diff = a - b;
  while (diff < -Math.PI) diff += Math.PI * 2;
  while (diff > Math.PI) diff -= Math.PI * 2;
  return diff;
}

// Distance helper
function distSq(x1: number, y1: number, x2: number, y2: number): number {
  const dx = x1 - x2;
  const dy = y1 - y2;
  return dx * dx + dy * dy;
}

interface OBB {
  x: number;
  y: number;
  hl: number; // half length
  hw: number; // half width
  cos: number;
  sin: number;
}

function getOBB(car: Vehicle, safetyMargin: number = 0): OBB {
  return {
    x: car.x,
    y: car.y,
    hl: (car.length / 2) + safetyMargin,
    hw: (car.width / 2) + safetyMargin,
    cos: Math.cos(car.angle),
    sin: Math.sin(car.angle)
  };
}

function getOBBCorners(obb: OBB) {
  const { x, y, hl, hw, cos, sin } = obb;
  return [
    { x: x + cos * hl - sin * hw, y: y + sin * hl + cos * hw },
    { x: x + cos * hl + sin * hw, y: y + sin * hl - cos * hw },
    { x: x - cos * hl + sin * hw, y: y - sin * hl - cos * hw },
    { x: x - cos * hl - sin * hw, y: y - sin * hl + cos * hw }
  ];
}

// High-performance Separating Axis Theorem (SAT) with zero allocations and O(1) early exit
function isOBBOverlapping(obb1: OBB, obb2: OBB): boolean {
  const dx = obb2.x - obb1.x;
  const dy = obb2.y - obb1.y;

  // Dot products between orientation axes
  const c = obb1.cos * obb2.cos + obb1.sin * obb2.sin;
  const s = -obb1.sin * obb2.cos + obb1.cos * obb2.sin;
  const absC = Math.abs(c);
  const absS = Math.abs(s);

  // Axis 1: obb1 forward
  const d1 = Math.abs(dx * obb1.cos + dy * obb1.sin);
  if (d1 > obb1.hl + obb2.hl * absC + obb2.hw * absS) return false;

  // Axis 2: obb1 lateral
  const d2 = Math.abs(-dx * obb1.sin + dy * obb1.cos);
  if (d2 > obb1.hw + obb2.hl * absS + obb2.hw * absC) return false;

  // Axis 3: obb2 forward
  const d3 = Math.abs(dx * obb2.cos + dy * obb2.sin);
  if (d3 > obb2.hl + obb1.hl * absC + obb1.hw * absS) return false;

  // Axis 4: obb2 lateral
  const d4 = Math.abs(-dx * obb2.sin + dy * obb2.cos);
  if (d4 > obb2.hw + obb1.hl * absS + obb1.hw * absC) return false;

  return true;
}

function isLineSegmentIntersecting(p1: {x: number, y: number}, p2: {x: number, y: number}, q1: {x: number, y: number}, q2: {x: number, y: number}): boolean {
  const det = (p2.x - p1.x) * (q2.y - q1.y) - (q2.x - q1.x) * (p2.y - p1.y);
  if (Math.abs(det) < 0.0001) return false;
  
  const lambda = ((q2.y - q1.y) * (q2.x - p1.x) + (q1.x - q2.x) * (q2.y - p1.y)) / det;
  const gamma = ((p1.y - p2.y) * (q2.x - p1.x) + (p2.x - p1.x) * (q2.y - p1.y)) / det;
  
  return (0 <= lambda && lambda <= 1) && (0 <= gamma && gamma <= 1);
}

function isPointInsideOBB(pt: {x: number, y: number}, obb: OBB): boolean {
  const dx = pt.x - obb.x;
  const dy = pt.y - obb.y;
  const localX = dx * obb.cos + dy * obb.sin;
  const localY = -dx * obb.sin + dy * obb.cos;
  return Math.abs(localX) <= obb.hl && Math.abs(localY) <= obb.hw;
}

// Zero-allocation ray-OBB test via local coordinate frame and slab clipping
function isRayIntersectingOBB(rayStart: {x: number, y: number}, rayEnd: {x: number, y: number}, obb: OBB): boolean {
  const dx0 = rayStart.x - obb.x;
  const dy0 = rayStart.y - obb.y;
  const lx0 = dx0 * obb.cos + dy0 * obb.sin;
  const ly0 = -dx0 * obb.sin + dy0 * obb.cos;

  const hl = obb.hl;
  const hw = obb.hw;

  // Fast check: start point inside OBB
  if (Math.abs(lx0) <= hl && Math.abs(ly0) <= hw) {
    return true;
  }

  const dx1 = rayEnd.x - obb.x;
  const dy1 = rayEnd.y - obb.y;
  const lx1 = dx1 * obb.cos + dy1 * obb.sin;
  const ly1 = -dx1 * obb.sin + dy1 * obb.cos;

  const rx = lx1 - lx0;
  const ry = ly1 - ly0;

  let tEnter = 0;
  let tExit = 1;

  // Slab X
  if (Math.abs(rx) < 1e-7) {
    if (Math.abs(lx0) > hl) return false;
  } else {
    const invRx = 1 / rx;
    let t1 = (-hl - lx0) * invRx;
    let t2 = (hl - lx0) * invRx;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tEnter) tEnter = t1;
    if (t2 < tExit) tExit = t2;
    if (tEnter > tExit) return false;
  }

  // Slab Y
  if (Math.abs(ry) < 1e-7) {
    if (Math.abs(ly0) > hw) return false;
  } else {
    const invRy = 1 / ry;
    let t1 = (-hw - ly0) * invRy;
    let t2 = (hw - ly0) * invRy;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tEnter) tEnter = t1;
    if (t2 < tExit) tExit = t2;
    if (tEnter > tExit) return false;
  }

  return true;
}

// --- TELEMETRY & DIAGNOSTICS LOG BUFFER ---
export interface TrafficLogEntry {
  id: number;
  timestamp: string;
  type: 'info'| 'yield'| 'deadlock'| 'light'| 'reverse';
  message: string;
  vehicleId?: string;
  intersectionId?: string;
}

class TrafficDiagnostics {
  public logs: TrafficLogEntry[] = [];
  private nextLogId: number = 1;
  public totalPassedThrough: number = 0;
  public gridlockCount: number = 0;
  public averageSpeed: number = 0;
  public debugOverlayEnabled: boolean = false;
  
  // Advanced Predictive AI Telemetry Metrics
  public predictedGridlocksPrevented: number = 0;
  public cyclesDissolved: number = 0;
  public boxBlocksAvoided: number = 0;
  public activeWavePasses: number = 0;
  public adaptivePhaseSwitches: number = 0;

  public log(type: TrafficLogEntry['type'], message: string, vehicleId?: string, intersectionId?: string) {
    const d = new Date();
    const ts = `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}:${d.getSeconds().toString().padStart(2, '0')}`;
    this.logs.unshift({
      id: this.nextLogId++,
      timestamp: ts,
      type,
      message,
      vehicleId,
      intersectionId
    });
    if (this.logs.length > 250) {
      this.logs.pop();
    }
  }

  public clearLogs() {
    this.logs = [];
  }
}

export const trafficDiagnostics = new TrafficDiagnostics();

export interface IntersectionReservation {
  tokenId: string;
  vehicleId: string;
  intersectionId: string;
  fromLaneId?: string; // lane the holder approaches on
  targetLaneId: string; // exit lane the pass was granted for
  entryTime: number;
  windowStart: number;
  windowEnd: number;
  pathWaypoints: Vector2D[];
  turnType: 'straight' | 'left' | 'right' | 'turnaround';
  stopLineDirection?: 'north' | 'south' | 'east' | 'west';
  estimatedSpeed: number;
  estimatedDuration: number;
  isWaveLeader?: boolean;
  exclusivePriority: boolean;
}

export interface WaitingQueueEntry {
  vehicleId: string;
  intersectionId: string;
  stopLineDirection?: 'north' | 'south' | 'east' | 'west';
  turnType: 'straight' | 'left' | 'right' | 'turnaround';
  pathWaypoints: Vector2D[];
  targetLaneId: string;
  waitTime: number;
  spillbackBlocked?: boolean;
  priorityScore?: number;
}

export interface DeadlockCycle {
  intersectionId: string;
  cycleVehicles: string[];
  leadBreakerId: string;
  detectedTime: number;
}

// 2D Line Segment Intersection Test
export function getLineSegmentIntersection(
  p1: Vector2D,
  p2: Vector2D,
  p3: Vector2D,
  p4: Vector2D
): { intersects: boolean; point?: Vector2D; s?: number; t?: number } {
  const dX12 = p2.x - p1.x;
  const dY12 = p2.y - p1.y;
  const dX34 = p4.x - p3.x;
  const dY34 = p4.y - p3.y;

  const denom = dX12 * dY34 - dY12 * dX34;
  if (Math.abs(denom) < 1e-6) {
    return { intersects: false };
  }

  const dX13 = p1.x - p3.x;
  const dY13 = p1.y - p3.y;

  const s = (dX12 * dY13 - dY12 * dX13) / denom;
  const t = (dX34 * dY13 - dY34 * dX13) / denom;

  if (s >= 0 && s <= 1 && t >= 0 && t <= 1) {
    return {
      intersects: true,
      point: {
        x: p1.x + t * dX12,
        y: p1.y + t * dY12
      },
      s,
      t
    };
  }
  return { intersects: false };
}

// Distance from 2D point P to line segment AB
export function distancePointToSegment(
  p: Vector2D,
  a: Vector2D,
  b: Vector2D
): { distanceSq: number; distance: number; projectionT: number; closestPoint: Vector2D } {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) {
    const dSq = distSq(p.x, p.y, a.x, a.y);
    return { distanceSq: dSq, distance: Math.sqrt(dSq), projectionT: 0, closestPoint: a };
  }

  let t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  const cx = a.x + t * dx;
  const cy = a.y + t * dy;
  const dSq = distSq(p.x, p.y, cx, cy);
  return { distanceSq: dSq, distance: Math.sqrt(dSq), projectionT: t, closestPoint: { x: cx, y: cy } };
}

// Minimum distance between two 2D line segments AB and CD
export function distanceSegmentToSegment(
  a: Vector2D,
  b: Vector2D,
  c: Vector2D,
  d: Vector2D
): { minDistanceSq: number; distAlongAB: number; distAlongCD: number; hasIntersection: boolean } {
  const isect = getLineSegmentIntersection(a, b, c, d);
  const lenAB = Math.hypot(b.x - a.x, b.y - a.y);
  const lenCD = Math.hypot(d.x - c.x, d.y - c.y);

  if (isect.intersects && isect.t !== undefined && isect.s !== undefined) {
    return {
      minDistanceSq: 0,
      distAlongAB: isect.t * lenAB,
      distAlongCD: isect.s * lenCD,
      hasIntersection: true
    };
  }

  // Check 4 endpoints
  const d1 = distancePointToSegment(a, c, d);
  const d2 = distancePointToSegment(b, c, d);
  const d3 = distancePointToSegment(c, a, b);
  const d4 = distancePointToSegment(d, a, b);

  let bestDistSq = d1.distanceSq;
  let distAlongAB = 0;
  let distAlongCD = d1.projectionT * lenCD;

  if (d2.distanceSq < bestDistSq) {
    bestDistSq = d2.distanceSq;
    distAlongAB = lenAB;
    distAlongCD = d2.projectionT * lenCD;
  }
  if (d3.distanceSq < bestDistSq) {
    bestDistSq = d3.distanceSq;
    distAlongAB = d3.projectionT * lenAB;
    distAlongCD = 0;
  }
  if (d4.distanceSq < bestDistSq) {
    bestDistSq = d4.distanceSq;
    distAlongAB = d4.projectionT * lenAB;
    distAlongCD = lenCD;
  }

  return {
    minDistanceSq: bestDistSq,
    distAlongAB,
    distAlongCD,
    hasIntersection: false
  };
}

// Geometric collision detection between two 2D trajectory paths
export function doPathsIntersectOrConflict(pathA: Vector2D[], pathB: Vector2D[], safeMargin: number = 28): boolean {
  if (!pathA || !pathB || pathA.length < 2 || pathB.length < 2) return false;
  const safeMarginSq = safeMargin * safeMargin;
  for (let i = 0; i < pathA.length - 1; i++) {
    const pA1 = pathA[i];
    const pA2 = pathA[i + 1];
    for (let j = 0; j < pathB.length - 1; j++) {
      const pB1 = pathB[j];
      const pB2 = pathB[j + 1];
      const segRes = distanceSegmentToSegment(pA1, pA2, pB1, pB2);
      if (segRes.hasIntersection || segRes.minDistanceSq < safeMarginSq) {
        return true;
      }
    }
  }
  return false;
}

// Spatiotemporal Trajectory Swept-Volume & Time-Window Conflict Predictor
export function predictSpatiotemporalConflict(
  carA: Vehicle,
  pathA: Vector2D[],
  speedA: number,
  carB: Vehicle,
  pathB: Vector2D[],
  speedB: number,
  customMargin: number = 28
): { hasConflict: boolean; timeOverlap: boolean; conflictDistance: number; tArrivalA: number; tArrivalB: number; tClearA: number; tClearB: number } {
  if (!pathA || !pathB || pathA.length < 2 || pathB.length < 2) {
    return { hasConflict: false, timeOverlap: false, conflictDistance: Infinity, tArrivalA: 0, tArrivalB: 0, tClearA: 0, tClearB: 0 };
  }

  const marginSq = customMargin * customMargin;
  let minConflictDistSq = Infinity;
  let bestDistAlongA = 0;
  let bestDistAlongB = 0;
  let hasGeometricConflict = false;

  let cumLenA = 0;
  for (let i = 0; i < pathA.length - 1; i++) {
    const pA1 = pathA[i];
    const pA2 = pathA[i + 1];
    const segLenA = Math.hypot(pA2.x - pA1.x, pA2.y - pA1.y);
    if (segLenA < 0.1) continue;

    let cumLenB = 0;
    for (let j = 0; j < pathB.length - 1; j++) {
      const pB1 = pathB[j];
      const pB2 = pathB[j + 1];
      const segLenB = Math.hypot(pB2.x - pB1.x, pB2.y - pB1.y);
      if (segLenB < 0.1) continue;

      const segRes = distanceSegmentToSegment(pA1, pA2, pB1, pB2);

      if (segRes.hasIntersection || segRes.minDistanceSq < marginSq) {
        if (segRes.minDistanceSq < minConflictDistSq) {
          minConflictDistSq = segRes.minDistanceSq;
          bestDistAlongA = cumLenA + segRes.distAlongAB;
          bestDistAlongB = cumLenB + segRes.distAlongCD;
          hasGeometricConflict = true;
        }
      }

      cumLenB += segLenB;
    }
    cumLenA += segLenA;
  }

  if (!hasGeometricConflict) {
    return { hasConflict: false, timeOverlap: false, conflictDistance: Infinity, tArrivalA: 0, tArrivalB: 0, tClearA: 0, tClearB: 0 };
  }

  // 2. Compute predicted arrival time windows at the critical conflict zone.
  // If a vehicle is ALREADY inside the intersection and stopped/crawling (< 8 px/s),
  // do NOT assume it clears at 32 px/s; treat it as actively occupying the zone right now.
  const isStalledInBoxA = (carA.inIntersection || !!carA.currentConnection) && Math.abs(speedA) < 8;
  const isStalledInBoxB = (carB.inIntersection || !!carB.currentConnection) && Math.abs(speedB) < 8;

  const effSpeedA = isStalledInBoxA ? 6 : Math.max(14, Math.abs(speedA) > 2 ? Math.abs(speedA) : 32);
  const effSpeedB = isStalledInBoxB ? 6 : Math.max(14, Math.abs(speedB) > 2 ? Math.abs(speedB) : 32);

  // Time to reach and clear conflict zone for vehicle A (accounting for approach distance if not yet inside)
  const approachDistA = (!carA.inIntersection && !carA.currentConnection && pathA.length > 0) ? Math.hypot(pathA[0].x - carA.x, pathA[0].y - carA.y) : 0;
  const tArrivalA = isStalledInBoxA ? 0 : (approachDistA + bestDistAlongA) / effSpeedA;
  const tClearA = isStalledInBoxA ? 4.5 : (approachDistA + bestDistAlongA + carA.length + customMargin) / effSpeedA;

  // Time to reach and clear conflict zone for vehicle B (accounting for approach distance if not yet inside)
  const approachDistB = (!carB.inIntersection && !carB.currentConnection && pathB.length > 0) ? Math.hypot(pathB[0].x - carB.x, pathB[0].y - carB.y) : 0;
  const tArrivalB = isStalledInBoxB ? 0 : (approachDistB + bestDistAlongB) / effSpeedB;
  const tClearB = isStalledInBoxB ? 4.5 : (approachDistB + bestDistAlongB + carB.length + customMargin) / effSpeedB;

  // Check temporal overlap with safety headway buffer (0.75 seconds)
  const temporalBuffer = 0.75;
  const timeOverlap = (tArrivalA - temporalBuffer < tClearB) && (tArrivalB - temporalBuffer < tClearA);

  return {
    hasConflict: true,
    timeOverlap,
    conflictDistance: Math.sqrt(minConflictDistSq),
    tArrivalA,
    tArrivalB,
    tClearA,
    tClearB
  };
}


export interface FrenetCoordinates {
  s: number; // Longitudinal distance along lane polyline
  d: number; // Lateral offset from centerline (positive = left, negative = right)
  segmentIndex: number;
}

/**
 * Projects a 2D Cartesian point (px, py) onto a lane's polyline curve
 * and returns its Frenet coordinates (s, d).
 */
export function projectPointToFrenet(
  px: number,
  py: number,
  waypoints: Vector2D[],
  startWaypointIndex: number = 0
): FrenetCoordinates {
  if (!waypoints || waypoints.length === 0) {
    return { s: 0, d: 0, segmentIndex: 0 };
  }
  if (waypoints.length === 1) {
    return { s: 0, d: Math.hypot(px - waypoints[0].x, py - waypoints[0].y), segmentIndex: 0 };
  }

  let minDistanceSq = Infinity;
  let bestS = 0;
  let bestD = 0;
  let bestSeg = 0;
  let cumulativeS = 0;

  const searchStart = Math.max(0, startWaypointIndex - 3);
  const maxSegIndex = waypoints.length - 1;

  // Accumulate distance up to searchStart
  for (let i = 0; i < searchStart; i++) {
    cumulativeS += Math.hypot(waypoints[i + 1].x - waypoints[i].x, waypoints[i + 1].y - waypoints[i].y);
  }

  const startS = cumulativeS;

  for (let i = searchStart; i < maxSegIndex; i++) {
    const p1 = waypoints[i];
    const p2 = waypoints[i + 1];
    const dx = p2.x - p1.x;
    const dy = p2.y - p1.y;
    const segLen = Math.hypot(dx, dy);

    if (segLen < 0.001) continue;

    const tx = dx / segLen;
    const ty = dy / segLen;
    const nx = -ty;
    const ny = tx;

    const vx = px - p1.x;
    const vy = py - p1.y;

    const t = vx * tx + vy * ty;
    const clampedT = Math.max(0, Math.min(segLen, t));

    const projX = p1.x + tx * clampedT;
    const projY = p1.y + ty * clampedT;
    const distSq = (px - projX) * (px - projX) + (py - projY) * (py - projY);

    if (distSq < minDistanceSq) {
      minDistanceSq = distSq;
      bestS = cumulativeS + clampedT;
      bestD = (px - projX) * nx + (py - projY) * ny;
      bestSeg = i;
    }

    cumulativeS += segLen;
    // Ensure we scan at least 850px of forward road arc-length AND at least 24 segments
    if (i >= startWaypointIndex + 24 && (cumulativeS - startS) > 850) {
      break;
    }
  }

  return { s: bestS, d: bestD, segmentIndex: bestSeg };
}

export function isVehiclePenetratingDrivingCorridor(
  car: Vehicle,
  other: Vehicle,
  lookaheadDist: number = 75
): { isInCorridor: boolean; distLong: number; distLat: number; minDistToPath: number; deltaS?: number } {
  // If car has forward route waypoints, use strict Frenet Frame (S, D) along the lane curve
  if (car.routeWaypoints && car.routeWaypoints.length >= 2) {
    const carCos = Math.cos(car.angle);
    const carSin = Math.sin(car.angle);
    const fx = car.x + carCos * (car.length * 0.5);
    const fy = car.y + carSin * (car.length * 0.5);

    const carFrenet = projectPointToFrenet(fx, fy, car.routeWaypoints, car.targetWaypointIndex || 0);
    const otherFrenet = projectPointToFrenet(other.x, other.y, car.routeWaypoints, car.targetWaypointIndex || 0);

    const segIdx = Math.min(car.routeWaypoints.length - 2, Math.max(0, otherFrenet.segmentIndex));
    const wpA = car.routeWaypoints[segIdx];
    const wpB = car.routeWaypoints[segIdx + 1];
    const segAngle = Math.atan2(wpB.y - wpA.y, wpB.x - wpA.x);

    const aDiffSeg = Math.abs(angleDiff(other.angle, segAngle));
    const otherEffectiveHalfW = Math.abs(Math.sin(aDiffSeg)) * (other.length * 0.5) + Math.abs(Math.cos(aDiffSeg)) * (other.width * 0.5);
    const otherEffectiveHalfL = Math.abs(Math.cos(aDiffSeg)) * (other.length * 0.5) + Math.abs(Math.sin(aDiffSeg)) * (other.width * 0.5);

    // If 'other' is beyond the end of car.routeWaypoints (e.g. across the intersection past our stop line),
    // do not clamp it onto our lane endpoint as a corridor blocker (intersection arbiter handles junction crossings).
    if (otherFrenet.segmentIndex >= car.routeWaypoints.length - 2) {
      const endWp = car.routeWaypoints[car.routeWaypoints.length - 1];
      const prevWp = car.routeWaypoints[car.routeWaypoints.length - 2];
      const endLen = Math.hypot(endWp.x - prevWp.x, endWp.y - prevWp.y) || 1;
      const endTx = (endWp.x - prevWp.x) / endLen;
      const endTy = (endWp.y - prevWp.y) / endLen;
      const pastEndDist = (other.x - endWp.x) * endTx + (other.y - endWp.y) * endTy;
      if (pastEndDist > otherEffectiveHalfL + 5.0) {
        return { isInCorridor: false, distLong: otherFrenet.s - carFrenet.s, distLat: Math.abs(otherFrenet.d), minDistToPath: Math.abs(otherFrenet.d), deltaS: otherFrenet.s - carFrenet.s };
      }
    }

    const deltaS = otherFrenet.s - carFrenet.s;
    const lateralDist = Math.abs(otherFrenet.d - (car.avoidanceOffset || 0));
    const clearanceW = car.width * 0.5 + otherEffectiveHalfW + 2.5;

    // FRENET FRAME PRINCIPLE:
    // If deltaS <= 0, the obstacle is mathematically behind the car's front bumper along the lane curve!
    if (deltaS <= 0) {
      return { isInCorridor: false, distLong: deltaS, distLat: lateralDist, minDistToPath: lateralDist, deltaS };
    }

    const isInCorridor = deltaS > 0 && deltaS <= lookaheadDist + otherEffectiveHalfL && lateralDist < clearanceW;
    return { isInCorridor, distLong: deltaS, distLat: lateralDist, minDistToPath: lateralDist, deltaS };
  }

  // Fallback to local Cartesian frame
  const relX = other.x - car.x;
  const relY = other.y - car.y;
  const carCos = Math.cos(car.angle);
  const carSin = Math.sin(car.angle);
  const distLong = relX * carCos + relY * carSin;
  const distLat = Math.abs(relX * -carSin + relY * carCos);

  const aDiff = Math.abs(angleDiff(other.angle, car.angle));
  const otherEffectiveHalfW = Math.abs(Math.sin(aDiff)) * (other.length * 0.5) + Math.abs(Math.cos(aDiff)) * (other.width * 0.5);
  const clearanceThreshold = car.width * 0.5 + otherEffectiveHalfW + 2.5;

  if (distLong <= 0) {
    return { isInCorridor: false, distLong, distLat, minDistToPath: distLat, deltaS: distLong };
  }

  const isInCorridor = distLong > 0 && distLong <= lookaheadDist && distLat < clearanceThreshold;
  return { isInCorridor, distLong, distLat, minDistToPath: distLat, deltaS: distLong };
}

/**
 * Geometric Physical Path Clearance Check:
 * Tests whether 'car' can move forward along its heading without colliding with 'other'.
 * If 'other' intersects the forward corridor box in front of 'car's bumper, return true (blocked).
 * If 'other' is at the side, behind, or outside the forward trajectory, return false (clear path).
 */
export function isVehicleForwardPathBlocked(
  car: Vehicle,
  other: Vehicle,
  checkDist: number = 42
): boolean {
  if (other.id === car.id) return false;
  if (other.ghostingAlpha !== undefined && other.ghostingAlpha < 0.9) return false;

  const cosA = Math.cos(car.angle);
  const sinA = Math.sin(car.angle);
  const halfL = car.length * 0.5;
  const frontX = car.x + cosA * halfL;
  const frontY = car.y + sinA * halfL;

  // Vector from car's front bumper center to other's center
  const relX = other.x - frontX;
  const relY = other.y - frontY;

  // Longitudinal distance along car's forward axis from front bumper
  const distLong = relX * cosA + relY * sinA;
  const otherRadius = Math.hypot(other.length, other.width) * 0.5;

  // If other is behind car's front bumper (e.g. at car's side doors/trunk) or beyond checkDist
  if (distLong < -2.0 || distLong > checkDist + otherRadius) {
    return false;
  }

  // Build forward corridor box in front of car's bumper
  const corridorHalfDist = checkDist * 0.5;
  const corridorOBB: OBB = {
    x: frontX + cosA * corridorHalfDist,
    y: frontY + sinA * corridorHalfDist,
    hl: corridorHalfDist,
    hw: car.width * 0.5 + 1.2,
    cos: cosA,
    sin: sinA
  };

  const otherOBB = getOBB(other, 1.0);
  return isOBBOverlapping(corridorOBB, otherOBB);
}

/**
 * Geometric Rear Path Clearance Check:
 * Tests whether 'car' has open clearance behind its rear bumper to execute a reverse maneuver.
 */
export function isVehicleRearPathClear(
  car: Vehicle,
  world: GameWorld,
  nearbyVehicles?: Vehicle[],
  checkDist: number = 32
): boolean {
  const cosA = Math.cos(car.angle);
  const sinA = Math.sin(car.angle);
  const halfL = car.length * 0.5;
  const rearX = car.x - cosA * halfL;
  const rearY = car.y - sinA * halfL;

  const corridorHalfDist = checkDist * 0.5;
  const rearCorridorOBB: OBB = {
    x: rearX - cosA * corridorHalfDist,
    y: rearY - sinA * corridorHalfDist,
    hl: corridorHalfDist,
    hw: car.width * 0.5 + 1.5,
    cos: cosA,
    sin: sinA
  };

  const candidates = nearbyVehicles || world.vehicles;
  for (const other of candidates) {
    if (other.id === car.id) continue;
    const otherOBB = getOBB(other, 1.0);
    if (isOBBOverlapping(rearCorridorOBB, otherOBB)) {
      return false;
    }
  }

  // Check world buildings behind
  if (world.buildings) {
    const probeX = rearX - cosA * checkDist;
    const probeY = rearY - sinA * checkDist;
    for (const bld of world.buildings) {
      if (probeX >= bld.x - 4 && probeX <= bld.x + bld.width + 4 &&
          probeY >= bld.y - 4 && probeY <= bld.y + bld.height + 4) {
        return false;
      }
    }
  }

  return true;
}

export interface PairwiseYieldState {
  pairKey: string;
  vehicleAId: string;
  vehicleBId: string;
  lastEncounterTime: number;
  stoppedSinceA: number;
  stoppedSinceB: number;
  electedSovereignId?: string;
  sovereignExpiry?: number;
}

// Global Pairwise Mutual-Yield & Highway Angle Deadlock Arbiter
export class GlobalMutualYieldArbiter {
  public pairs: Map<string, PairwiseYieldState> = new Map();

  public getPairKey(id1: string, id2: string): string {
    return id1 < id2 ? `${id1}:${id2}` : `${id2}:${id1}`;
  }

  public registerEncounter(
    carA: Vehicle,
    carB: Vehicle,
    isYieldingA: boolean,
    now: number,
    world?: GameWorld,
    nearbyVehicles?: Vehicle[]
  ): { isSovereignLeader: boolean; shouldYield: boolean; sovereignId?: string } {
    const key = this.getPairKey(carA.id, carB.id);
    let pair = this.pairs.get(key);

    if (!pair) {
      pair = {
        pairKey: key,
        vehicleAId: carA.id,
        vehicleBId: carB.id,
        lastEncounterTime: now,
        stoppedSinceA: (carA.speed < 2.5 && isYieldingA) ? now : 0,
        stoppedSinceB: (carB.speed < 2.5) ? now : 0
      };
      this.pairs.set(key, pair);
    } else {
      pair.lastEncounterTime = now;
      if (carA.speed < 2.5 && isYieldingA) {
        if (!pair.stoppedSinceA) pair.stoppedSinceA = now;
      } else {
        pair.stoppedSinceA = 0;
      }
      if (carB.speed < 2.5) {
        if (!pair.stoppedSinceB) pair.stoppedSinceB = now;
      } else {
        pair.stoppedSinceB = 0;
      }
    }

    // Check active sovereign pass
    if (pair.electedSovereignId && pair.sovereignExpiry && now < pair.sovereignExpiry) {
      const isSovereign = pair.electedSovereignId === carA.id;
      return {
        isSovereignLeader: isSovereign,
        shouldYield: !isSovereign,
        sovereignId: pair.electedSovereignId
      };
    }

    // Detect Mutual Deadlock (both stopped for > 2.2s)
    const isBothStopped = pair.stoppedSinceA > 0 && pair.stoppedSinceB > 0 && 
      (now - pair.stoppedSinceA > 2.2 && now - pair.stoppedSinceB > 2.2);

    if (isBothStopped) {
      // First-Clear-Path Rule: Evaluate physical forward clearance for both vehicles
      const blockedA = isVehicleForwardPathBlocked(carA, carB, Math.max(36, carA.length * 0.85));
      const blockedB = isVehicleForwardPathBlocked(carB, carA, Math.max(36, carB.length * 0.85));

      let winnerId: string;
      if (!blockedA && blockedB) {
        // Car A has an open forward path, while Car B's front is physically blocked by Car A!
        // Car A MUST move forward to clear the deadlock; Car B holds brakes!
        winnerId = carA.id;
      } else if (blockedA && !blockedB) {
        // Car B has an open forward path, while Car A's front is physically blocked by Car B!
        // Car B MUST move forward to clear the deadlock; Car A holds brakes!
        winnerId = carB.id;
      } else if (!blockedA && !blockedB) {
        // Neither car is physically blocking the other's immediate nose
        winnerId = this.determinePriorityWinner(carA, carB);
      } else {
        // MUTUAL NOSE WEDGE: Do NOT reverse on roads/intersections; resolve physically by electing ONE leader
        // that has clearer lateral bypass/escape room or intersection priority, while the other yields cleanly.
        const escapeA = world ? findBestEscapeCorridor(carA, {
          id: carB.id, type: 'vehicle', x: carB.x, y: carB.y,
          distLong: 24, distLat: 0, signedLat: 0,
          minLatSpan: -carB.width * 0.5, maxLatSpan: carB.width * 0.5,
          width: carB.width, length: carB.length, speed: carB.speed, acceleration: 0,
          isStationary: true, isSlow: false, isHeadOnThreat: true,
          isParked: carB.isParked, isCrashed: isVehicleDisabledOrCrashed(carB)
        }, world) : null;
        const escapeB = world ? findBestEscapeCorridor(carB, {
          id: carA.id, type: 'vehicle', x: carA.x, y: carA.y,
          distLong: 24, distLat: 0, signedLat: 0,
          minLatSpan: -carA.width * 0.5, maxLatSpan: carA.width * 0.5,
          width: carA.width, length: carA.length, speed: carA.speed, acceleration: 0,
          isStationary: true, isSlow: false, isHeadOnThreat: true,
          isParked: carA.isParked, isCrashed: isVehicleDisabledOrCrashed(carA)
        }, world) : null;

        const aRing = Boolean(carA.currentLaneId?.includes('_ring_') || carA.currentConnection?.targetLaneId?.includes('_ring_'));
        const bRing = Boolean(carB.currentLaneId?.includes('_ring_') || carB.currentConnection?.targetLaneId?.includes('_ring_'));

        if (aRing && !bRing) {
          winnerId = carA.id;
        } else if (bRing && !aRing) {
          winnerId = carB.id;
        } else if (carA.inIntersection && !carB.inIntersection) {
          winnerId = carA.id;
        } else if (carB.inIntersection && !carA.inIntersection) {
          winnerId = carB.id;
        } else if (escapeA !== null && escapeB === null) {
          winnerId = carA.id;
        } else if (escapeB !== null && escapeA === null) {
          winnerId = carB.id;
        } else {
          winnerId = this.determinePriorityWinner(carA, carB);
        }

        const winnerCar = winnerId === carA.id ? carA : carB;
        const winnerEscape = winnerId === carA.id ? escapeA : escapeB;
        if (winnerEscape !== null && !winnerCar.inIntersection && !winnerCar.currentConnection && winnerCar.avoidancePhase === 'none') {
          winnerCar.avoidanceCooldown = 0;
          winnerCar.avoidancePhase = 'swerving';
          startLateralSpline(winnerCar, winnerEscape, 44);
          winnerCar.avoidanceObstacleId = winnerId === carA.id ? carB.id : carA.id;
          winnerCar.turnSignal = winnerEscape > 0 ? 'right' : 'left';
          winnerCar.aiState = 'avoiding_obstacle';
        }
      }

      pair.electedSovereignId = winnerId;
      pair.sovereignExpiry = now + 3.5;

      trafficDiagnostics.cyclesDissolved++;
      trafficDiagnostics.log(
        'deadlock',
        `Deadlock resolved physically (First-Clear-Path) between Car #${carA.id.slice(-4)} & Car #${carB.id.slice(-4)}. Leader: Car #${winnerId.slice(-4)}`,
        winnerId
      );

      const isSovereign = winnerId === carA.id;
      return {
        isSovereignLeader: isSovereign,
        shouldYield: !isSovereign,
        sovereignId: winnerId
      };
    }

    return {
      isSovereignLeader: false,
      shouldYield: isYieldingA
    };
  }

  public determinePriorityWinner(carA: Vehicle, carB: Vehicle): string {
    // 0. Roundabout Ring Right-of-Way (ПДД 13.11(1)): vehicle on ring always has priority over entering vehicle
    const aRing = Boolean(carA.currentLaneId?.includes('_ring_') || carA.currentConnection?.targetLaneId?.includes('_ring_'));
    const bRing = Boolean(carB.currentLaneId?.includes('_ring_') || carB.currentConnection?.targetLaneId?.includes('_ring_'));
    if (aRing && !bRing) return carA.id;
    if (bRing && !aRing) return carB.id;

    // 1. Momentum: moving vehicle has priority over already-stopped vehicle
    if (carA.speed > 8 && carB.speed < 4) return carA.id;
    if (carB.speed > 8 && carA.speed < 4) return carB.id;

    // 2. Maneuver simplicity: straight > right > left > turnaround
    const maneuverScore = (turn?: string) => {
      if (turn === 'straight') return 3;
      if (turn === 'right') return 2;
      if (turn === 'left') return 1;
      return 0;
    };
    const scoreA = maneuverScore(carA.plannedTurn);
    const scoreB = maneuverScore(carB.plannedTurn);
    if (scoreA !== scoreB) {
      return scoreA > scoreB ? carA.id : carB.id;
    }

    // 3. Progress: vehicle further along its route index
    if ((carA.targetWaypointIndex || 0) > (carB.targetWaypointIndex || 0) + 1) return carA.id;
    if ((carB.targetWaypointIndex || 0) > (carA.targetWaypointIndex || 0) + 1) return carB.id;

    // 4. Right-Hand Rule (ПДД):
    const angleToB = Math.atan2(carB.y - carA.y, carB.x - carA.x);
    const relBearingA = angleDiff(angleToB, carA.angle);
    if (relBearingA > 0.2 && relBearingA < Math.PI - 0.2) {
      // Car B is to Car A's right -> Car B has priority
      return carB.id;
    }
    const angleToA = Math.atan2(carA.y - carB.y, carA.x - carB.x);
    const relBearingB = angleDiff(angleToA, carB.angle);
    if (relBearingB > 0.2 && relBearingB < Math.PI - 0.2) {
      // Car A is to Car B's right -> Car A has priority
      return carA.id;
    }

    // 5. Deterministic tie-breaker
    return carA.id < carB.id ? carA.id : carB.id;
  }

  public update(now: number) {
    // Clean up stale pairs (older than 6.0s)
    for (const [key, pair] of this.pairs.entries()) {
      if (now - pair.lastEncounterTime > 6.0) {
        this.pairs.delete(key);
      }
    }
  }
}

export const globalMutualYieldArbiter = new GlobalMutualYieldArbiter();

// Predictive Downstream Spillback & Capacity Forecaster ("Don't Block the Box" Rule)
export function predictDownstreamSpillback(
  car: Vehicle,
  targetLaneId: string,
  world: GameWorld
): { willSpillback: boolean; freeDistance: number; queueSize: number } {
  const targetLane = findLaneById(world, targetLaneId);
  if (!targetLane || targetLane.waypoints.length < 2) {
    return { willSpillback: false, freeDistance: 999, queueSize: 0 };
  }

  const exitStart = targetLane.waypoints[0];
  let laneLen = 0;
  for (let i = 1; i < targetLane.waypoints.length; i++) {
    laneLen += Math.hypot(
      targetLane.waypoints[i].x - targetLane.waypoints[i - 1].x,
      targetLane.waypoints[i].y - targetLane.waypoints[i - 1].y
    );
  }
  const requiredClearance = laneLen < 120
    ? Math.min(Math.max(46, car.length + 10), laneLen * 0.65)
    : Math.max(50, car.length + 14);
  const scanRadius = Math.min(130, Math.max(70, laneLen * 0.85));

  // Find downstream vehicles blocking the exit throat
  let minDistanceToTail = Infinity;
  let queueCount = 0;

  for (const other of world.vehicles) {
    if (other.id === car.id || other.isParked) continue;
    if (other.currentLaneId === targetLaneId) {
      const d = Math.hypot(other.x - exitStart.x, other.y - exitStart.y);
      if (d < scanRadius) {
        queueCount++;
        if (other.speed < 4.5 && (other.aiState === 'stopping_light' || other.aiState === 'yielding' || (other.stuckTimer || 0) > 1.5)) {
          if (d < minDistanceToTail) {
            minDistanceToTail = d;
          }
        }
      }
    }
  }

  const willSpillback = minDistanceToTail < requiredClearance;
  return {
    willSpillback,
    freeDistance: minDistanceToTail === Infinity ? 999 : minDistanceToTail,
    queueSize: queueCount
  };
}

// Lanes of angled junctions start and end well inside the outline, so a connection is only the middle of the way
// through. This is the whole of it: the approach inside the outline, the connection, the exit up to the outline.
const boxPathCache = new WeakMap<Vector2D[], { shape: JunctionShape; fromLaneId: string; path: Vector2D[] }>();
function getBoxPath(world: GameWorld, shape: JunctionShape, fromLaneId: string, conn: { targetLaneId: string; pathWaypoints: Vector2D[] }): Vector2D[] {
  const hit = boxPathCache.get(conn.pathWaypoints);
  if (hit && hit.shape === shape && hit.fromLaneId === fromLaneId) return hit.path;
  const walk = (pts: Vector2D[]): Vector2D[] => {
    const out: Vector2D[] = [];
    for (let i = 1; i < pts.length; i++) {
      const steps = Math.max(1, Math.ceil(Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) / 16));
      for (let k = i === 1 ? 0 : 1; k <= steps; k++) {
        const x = pts[i - 1].x + ((pts[i].x - pts[i - 1].x) * k) / steps;
        const y = pts[i - 1].y + ((pts[i].y - pts[i - 1].y) * k) / steps;
        if (!isInsideJunction(shape, x, y)) return out;
        out.push({ x, y });
      }
    }
    return out;
  };
  const approach = walk([...(findLaneById(world, fromLaneId)?.waypoints || [])].reverse()).reverse();
  const path = [...approach, ...conn.pathWaypoints, ...walk(findLaneById(world, conn.targetLaneId)?.waypoints || [])];
  boxPathCache.set(conn.pathWaypoints, { shape, fromLaneId, path });
  return path;
}

/** The part of a path a car has not driven yet. */
function trimDrivenPath(path: Vector2D[], car: Vehicle): Vector2D[] {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < path.length; i++) {
    const d = (path[i].x - car.x) ** 2 + (path[i].y - car.y) ** 2;
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  }
  return path.slice(Math.min(best, Math.max(0, path.length - 2)));
}

// State-of-the-art Predictive Intersection AI & Gridlock Resolver
export class IntersectionReservationManager {
  public reservations: Map<string, IntersectionReservation[]> = new Map();
  public waitingMap: Map<string, WaitingQueueEntry[]> = new Map();
  public electedPriority: Map<string, { vehicleId: string; expiry: number; reason: string }> = new Map();
  public activeDeadlocks: Map<string, DeadlockCycle> = new Map();
  private cachedVehicleById: Map<string, Vehicle> = new Map();
  private cachedInterById: Map<string, Intersection> = new Map();
  private scratchReadyWait: WaitingQueueEntry[] = [];
  private scratchValidWaitIds: Set<string> = new Set();
  private scratchJunctionVehicles: Vehicle[] = [];
  private scratchWaitById: Map<string, WaitingQueueEntry> = new Map();
  private scratchActiveVehicles: Vehicle[] = [];

  public update(dt: number, world: GameWorld) {
    const now = performance.now() / 1000;
    const vehicleById = this.cachedVehicleById;
    vehicleById.clear();
    for (let i = 0, len = world.vehicles.length; i < len; i++) {
      const v = world.vehicles[i];
      vehicleById.set(v.id, v);
    }
    if (this.cachedInterById.size !== world.intersections.length) {
      this.cachedInterById.clear();
      for (let i = 0, len = world.intersections.length; i < len; i++) {
        const inter = world.intersections[i];
        this.cachedInterById.set(inter.id, inter);
      }
    }

    // 1. Clean up expired / stale active reservations (never let stalled or yielding cars lock an intersection)
    for (const [interId, resList] of this.reservations.entries()) {
      const valid = resList.filter((r) => {
        const v = vehicleById.get(r.vehicleId);
        if (!v) return false;
        const isStalledHolder = Math.abs(v.speed) < 2.5 && ((v.stuckTimer || 0) > 3.5 || (v.stoppedYieldTimer || 0) > 4.5);
        const expired =
          now - r.entryTime > (Math.abs(v.speed) > 8 ? 12 : 6.5) ||
          // A car still approaching on the lane it reserved from keeps its pass. Dropping it here used to hand
          // the junction to crossing cars on alternate frames, and both drove in.
          (!v.inIntersection && !v.currentConnection && v.currentLaneId !== r.fromLaneId) ||
          v.aiState === 'yielding' ||
          isStalledHolder;
        if (expired) {
          if (v.intersectionReservationId === interId) {
            v.intersectionReservationId = null;
            v.intersectionReservationToken = null;
            v.hasExclusiveIntersectionToken = false;
          }
          return false;
        }
        return true;
      });
      if (valid.length === 0) {
        this.reservations.delete(interId);
      } else {
        this.reservations.set(interId, valid);
      }
    }

    // 2. Update waiting entries, aging priority, and detect circular deadlocks
    for (const [interId, waitList] of this.waitingMap.entries()) {
      const validWait = waitList.filter((w) => vehicleById.has(w.vehicleId));
      for (const w of validWait) {
        w.waitTime += dt;
        const v = vehicleById.get(w.vehicleId);
        if (v) {
          v.intersectionWaitTimer = w.waitTime;
        }

        // Calculate dynamic priority score based on wait time, vehicle type, and maneuver simplicity
        let score = w.waitTime * 2.0;
        if (w.turnType === 'straight') score += 1.5;
        else if (w.turnType === 'right') score += 1.0;
        w.priorityScore = score;
      }

      this.waitingMap.set(interId, validWait);

      // 3. LIVE DIRECTED WAIT-FOR GRAPH & DEADLOCK CYCLE DETECTION
      this.detectAndResolveDeadlockCycles(interId, validWait, world, now, vehicleById);

      // 4. SYMMETRY BREAKER: If no cycle detected yet vehicles waiting > 1.5s, elect priority pass
      if (validWait.length > 0) {
        const elected = this.electedPriority.get(interId);
        if (!elected || now > elected.expiry || !vehicleById.has(elected.vehicleId)) {
          const readyWait = this.scratchReadyWait;
          readyWait.length = 0;
          for (let wi = 0; wi < validWait.length; wi++) {
            const w = validWait[wi];
            const v = vehicleById.get(w.vehicleId);
            if (v && v.aiState !== 'stopping_light' && !w.spillbackBlocked) {
              readyWait.push(w);
            }
          }

          if (readyWait.length > 0) {
            let topCandidate = readyWait[0];
            let topCandidateScore = -Infinity;

            const validWaitIds = this.scratchValidWaitIds;
            validWaitIds.clear();
            for (let wi = 0; wi < validWait.length; wi++) validWaitIds.add(validWait[wi].vehicleId);

            const junctionVehicles = this.scratchJunctionVehicles;
            junctionVehicles.length = 0;
            for (let vi = 0, vlen = world.vehicles.length; vi < vlen; vi++) {
              const v = world.vehicles[vi];
              if (v.isParked) continue;
              if ((v.inIntersection && v.intersectionReservationId === interId) || validWaitIds.has(v.id)) {
                junctionVehicles.push(v);
              }
            }

            for (let i = 0; i < readyWait.length; i++) {
              const candEntry = readyWait[i];
              const candCar = vehicleById.get(candEntry.vehicleId);
              let score = candEntry.priorityScore || 0;

              // Physical forward clearance check: does candCar have an open path ahead?
              if (candCar) {
                const fwdClearance = Math.max(35, candCar.length * 0.8);
                let isForwardBlocked = false;
                for (let j = 0, jlen = junctionVehicles.length; j < jlen; j++) {
                  const other = junctionVehicles[j];
                  if (other.id === candCar.id) continue;
                  if (isVehicleForwardPathBlocked(candCar, other, fwdClearance)) {
                    isForwardBlocked = true;
                    break;
                  }
                }
                if (!isForwardBlocked) {
                  score += 40.0; // Substantial bonus for having an open path to roll forward!
                } else {
                  score -= 25.0; // Penalty if front bumper is wedged into another car's chassis
                }
              }

              if (score > topCandidateScore) {
                topCandidateScore = score;
                topCandidate = candEntry;
              }
            }

            if (topCandidate && topCandidate.waitTime > 1.5) {
              this.electedPriority.set(interId, {
                vehicleId: topCandidate.vehicleId,
                expiry: now + 3.2,
                reason: 'symmetry_breaker'
              });
              trafficDiagnostics.predictedGridlocksPrevented++;
              trafficDiagnostics.log(
                'info',
                `Intersection #${interId.slice(-4)} AI elected wave leader Car #${topCandidate.vehicleId.slice(-4)} (waited ${topCandidate.waitTime.toFixed(1)}s, clear forward path)`,
                topCandidate.vehicleId,
                interId
              );
            }
          }
        }
      }
    }
  }

  // Directed Wait-For Dependency Graph Cycle Detection (Tarjan / DFS Cycle Search)
  private detectAndResolveDeadlockCycles(
    interId: string,
    waitList: WaitingQueueEntry[],
    world: GameWorld,
    now: number,
    vehicleById: Map<string, Vehicle>
  ) {
    if (waitList.length < 2) return;

    const waitById = this.scratchWaitById;
    waitById.clear();
    for (let i = 0; i < waitList.length; i++) {
      waitById.set(waitList[i].vehicleId, waitList[i]);
    }

    // Filter vehicles involved at this intersection (waiting + inside junction)
    const activeVehicles = this.scratchActiveVehicles;
    activeVehicles.length = 0;
    for (let vi = 0, vlen = world.vehicles.length; vi < vlen; vi++) {
      const v = world.vehicles[vi];
      if (v.isParked || v.isPlayerControlled) continue;
      if ((v.inIntersection && v.intersectionReservationId === interId) || waitById.has(v.id)) {
        activeVehicles.push(v);
      }
    }

    if (activeVehicles.length < 2) return;

    // Build Adjacency List for Directed Wait-For Graph: Edge A -> B means A is blocked by / waiting for B
    const adj = new Map<string, string[]>();
    for (const carA of activeVehicles) {
      adj.set(carA.id, []);
      const waitA = waitById.get(carA.id);
      const pathA = carA.currentConnection?.pathWaypoints || waitA?.pathWaypoints;
      if (!pathA) continue;

      for (const carB of activeVehicles) {
        if (carA.id === carB.id) continue;
        const waitB = waitById.get(carB.id);
        const pathB = carB.currentConnection?.pathWaypoints || waitB?.pathWaypoints;
        if (!pathB) continue;

        const conflict = predictSpatiotemporalConflict(
          carA, pathA, carA.speed,
          carB, pathB, carB.speed,
          36
        );

        if (conflict.hasConflict) {
          // Check if carA is waiting for carB due to right-of-way or physical obstacle
          const dLong = (carB.x - carA.x) * Math.cos(carA.angle) + (carB.y - carA.y) * Math.sin(carA.angle);
          if (carA.inIntersection && !carB.inIntersection) {
            // carB waits for carA
          } else if (!carA.inIntersection && carB.inIntersection) {
            adj.get(carA.id)!.push(carB.id);
          } else if (dLong > 0 && dLong < 65) {
            adj.get(carA.id)!.push(carB.id);
          } else if (waitA && waitB && (waitA.waitTime < waitB.waitTime)) {
            adj.get(carA.id)!.push(carB.id);
          }
        }
      }
    }

    // DFS Cycle Detection
    const visited = new Set<string>();
    const recStack = new Set<string>();
    const parentMap = new Map<string, string>();
    let detectedCycle: string[] | null = null;

    const dfs = (node: string): boolean => {
      visited.add(node);
      recStack.add(node);

      const neighbors = adj.get(node) || [];
      for (const neighbor of neighbors) {
        if (!visited.has(neighbor)) {
          parentMap.set(neighbor, node);
          if (dfs(neighbor)) return true;
        } else if (recStack.has(neighbor)) {
          // Cycle found! Reconstruct cycle path
          const cycle: string[] = [neighbor];
          let curr = node;
          while (curr && curr !== neighbor) {
            cycle.push(curr);
            curr = parentMap.get(curr) || '';
          }
          cycle.push(neighbor);
          detectedCycle = cycle.reverse();
          return true;
        }
      }

      recStack.delete(node);
      return false;
    };

    for (const car of activeVehicles) {
      if (!visited.has(car.id)) {
        if (dfs(car.id)) break;
      }
    }

    // 5. DETERMINISTIC WAVE DISSOLUTION FOR DETECTED CYCLES
    if (detectedCycle && detectedCycle.length >= 2) {
      const cycleIds = Array.from(new Set(detectedCycle));
      
      // Calculate Dissolution Score for each vehicle in cycle
      let bestLeaderId = cycleIds[0];
      let maxDissolutionScore = -Infinity;

      for (const cId of cycleIds) {
        const car = vehicleById.get(cId);
        if (!car) continue;

        // Check if car's immediate forward path is blocked by another cycle vehicle
        let isPathBlocked = false;
        for (const otherId of cycleIds) {
          if (otherId === cId) continue;
          const otherCar = vehicleById.get(otherId);
          if (otherCar && isVehicleForwardPathBlocked(car, otherCar, Math.max(35, car.length * 0.85))) {
            isPathBlocked = true;
            break;
          }
        }

        let score = 0;
        if (!isPathBlocked) score += 60.0; // Enormous priority boost for having an unblocked forward path!
        if (car.inIntersection) score += 12.0;
        score += (car.targetWaypointIndex || 0) * 1.5;
        if (car.plannedTurn === 'straight') score += 3.0;
        else if (car.plannedTurn === 'right') score += 2.0;
        score += Math.max(0, car.speed) * 0.1;

        if (score > maxDissolutionScore) {
          maxDissolutionScore = score;
          bestLeaderId = cId;
        }
      }

      // Grant exclusive Wave Leader pass to break circular dependency
      this.electedPriority.set(interId, {
        vehicleId: bestLeaderId,
        expiry: now + 3.8,
        reason: 'cycle_wave_dissolution'
      });

      this.activeDeadlocks.set(interId, {
        intersectionId: interId,
        cycleVehicles: cycleIds,
        leadBreakerId: bestLeaderId,
        detectedTime: now
      });

      trafficDiagnostics.cyclesDissolved++;
      trafficDiagnostics.log(
        'deadlock',
        `Predicted circular gridlock cycle [${cycleIds.length} cars] at #${interId.slice(-4)}. Dissolved via Lead Wave Pass for Car #${bestLeaderId.slice(-4)}`,
        bestLeaderId,
        interId
      );
    }
  }

  public hasReservation(vehicleId: string, intersectionId: string): boolean {
    const list = this.reservations.get(intersectionId);
    if (!list) return false;
    return list.some((r) => r.vehicleId === vehicleId);
  }

  /** The connection this car was cleared for, if it is still on the lane it reserved from. */
  public getReservedConnection<C extends { targetLaneId: string; intersectionId?: string }>(car: Vehicle, connections: C[]): C | undefined {
    const interId = car.intersectionReservationId;
    if (!interId) return undefined;
    const res = this.reservations.get(interId)?.find((r) => r.vehicleId === car.id && r.fromLaneId === car.currentLaneId);
    return res && connections.find((c) => c.intersectionId === interId && c.targetLaneId === res.targetLaneId);
  }

  public requestReservation(
    car: Vehicle,
    intersectionId: string,
    conn: {
      targetLaneId: string;
      turnType: 'straight' | 'left' | 'right' | 'turnaround';
      pathWaypoints: Vector2D[];
      stopLineDirection?: 'north' | 'south' | 'east' | 'west';
    },
    world: GameWorld
  ): { granted: boolean; reason: string } {
    const now = performance.now() / 1000;

    // 1. If car already holds reservation, grant
    const held = this.reservations.get(intersectionId)?.find((r) => r.vehicleId === car.id);
    if (held) {
      if (held.targetLaneId === conn.targetLaneId) return { granted: true, reason: 'existing' };
      // The pass covers one path only: a different exit has to be cleared again
      this.releaseReservation(car.id, intersectionId);
    }

    // 2. Predictive Spillback & "Don't Block the Box" Check
    const spillback = predictDownstreamSpillback(car, conn.targetLaneId, world);
    if (spillback.willSpillback) {
      this.registerWaiting(car, intersectionId, conn, true);
      trafficDiagnostics.boxBlocksAvoided++;
      return { granted: false, reason: 'spillback_imminent' };
    }

    // 3. Spatiotemporal & Swept-Volume Conflict Check with Active Reservations
    const activeRes = this.reservations.get(intersectionId) || [];
    const isCarHeavy = car.length > 52 || (car.wheelBase || 28) > 34;
    const shape = getJunctionShapes(world).get(intersectionId);
    const myPath = shape ? getBoxPath(world, shape, car.currentLaneId, conn) : conn.pathWaypoints;

    for (const otherRes of activeRes) {
      if (otherRes.vehicleId === car.id) continue;
      const otherCar = this.cachedVehicleById.get(otherRes.vehicleId);
      const isOtherHeavy = otherCar ? (otherCar.length > 52 || (otherCar.wheelBase || 28) > 34) : false;
      const customMargin = (isCarHeavy || isOtherHeavy) ? 34 : 21;

      if (shape && otherCar) {
        // A big angled junction takes many seconds to cross, too long to predict who is where: whoever holds the pass
        // keeps its remaining path to itself. Cars from the same lane simply follow each other.
        if (otherRes.fromLaneId === car.currentLaneId) continue;
        const holderBoxPath = getBoxPath(world, shape, otherRes.fromLaneId || otherCar.currentLaneId, otherRes);
        if (doPathsIntersectOrConflict(myPath, trimDrivenPath(holderBoxPath, otherCar), customMargin)) {
          this.registerWaiting(car, intersectionId, conn, false);
          return { granted: false, reason: 'crossing_path_held' };
        }
        continue;
      }

      // Judge the holder by where it is and how fast it goes now, not by its speed when the pass was granted
      const holderPath =
        otherCar?.currentConnection && otherCar.routeWaypoints && otherCar.routeWaypoints.length >= 2
          ? otherCar.routeWaypoints.slice(Math.max(0, Math.min(otherCar.routeWaypoints.length - 2, (otherCar.targetWaypointIndex || 1) - 1)))
          : otherRes.pathWaypoints;
      const conflict = predictSpatiotemporalConflict(
        car, conn.pathWaypoints, Math.max(24, car.speed),
        otherCar || car, holderPath, otherCar ? otherCar.speed : otherRes.estimatedSpeed,
        customMargin
      );

      // The holder goes first: a crossing car may only pass behind it, never slip in front
      if (conflict.hasConflict && conflict.tArrivalA < conflict.tClearB + 0.75) {
        this.registerWaiting(car, intersectionId, conn, false);
        return { granted: false, reason: 'spatiotemporal_conflict_active' };
      }
    }

    // 3b. Physical Junction Occupancy, Player Trajectory & Unprotected Left-Turn Oncoming Check
    const inter = this.cachedInterById.get(intersectionId) || world.intersections.find((i) => i.id === intersectionId);
    if (inter && conn.pathWaypoints && conn.pathWaypoints.length >= 2) {
      const isCircularHub = inter.shape === 'circle';
      const circleRadius = isCircularHub ? Math.min(Math.max(inter.width, inter.height) * 0.5 + 14, 360) : 0;
      const halfW = isCircularHub ? circleRadius : Math.min(inter.width * 0.5 + 10, 220);
      const halfH = isCircularHub ? circleRadius : Math.min(inter.height * 0.5 + 10, 220);
      const entryHeading = Math.atan2(
        conn.pathWaypoints[1].y - conn.pathWaypoints[0].y,
        conn.pathWaypoints[1].x - conn.pathWaypoints[0].x
      );
      // Angled junctions reach far beyond the width/height box: use their real outline
      const shapeReach = shape
        ? Math.max(shape.maxX - inter.x, inter.x - shape.minX, shape.maxY - inter.y, inter.y - shape.minY)
        : 0;
      const baseMaxScan = Math.min(Math.max(inter.width * 0.5, inter.height * 0.5, shapeReach), 340) + 220;

      for (const other of world.vehicles) {
        if (other.id === car.id || other.isParked) continue;
        if (other.ghostingAlpha !== undefined && other.ghostingAlpha < 0.9) continue;

        const dxInter = other.x - inter.x;
        const dyInter = other.y - inter.y;
        const maxScan = baseMaxScan + Math.abs(other.speed) * 1.4;
        if (Math.abs(dxInter) > maxScan || Math.abs(dyInter) > maxScan) continue;
        const distToInter = Math.hypot(dxInter, dyInter);
        if (distToInter > maxScan) continue;

        const withinHub = isCircularHub
          ? distToInter <= circleRadius
          : (Math.abs(dxInter) <= halfW && Math.abs(dyInter) <= halfH) ||
            (shape !== undefined && isInsideJunction(shape, other.x, other.y));
        const isActiveInBox = Boolean(
          other.inIntersection || other.currentConnection || other.isPlayerControlled || Math.abs(other.speed) > 8
        );
        // Exit lanes of angled junctions start inside the outline: a car stopped there has left its connection
        // but still blocks everyone whose path runs through it
        const isStrandedInBox = shape !== undefined && !isActiveInBox && other.currentLaneId !== car.currentLaneId;
        const isPhysicallyInsideBox = withinHub && (isActiveInBox || isStrandedInBox);

        // Build synthetic forward trajectory (use REMAINING waypoints when inside intersection so exited cars don't block behind!)
        const otherCos = Math.cos(other.angle);
        const otherSin = Math.sin(other.angle);
        const projDist = Math.max(95, Math.abs(other.speed) * 2.1 + other.length);
        let otherPath: Vector2D[];
        if (shape && other.currentConnection?.intersectionId === intersectionId) {
          otherPath = trimDrivenPath(getBoxPath(world, shape, other.currentLaneId, other.currentConnection), other);
        } else if (other.currentConnection && other.routeWaypoints && other.routeWaypoints.length >= 2) {
          const sliceStart = Math.max(0, Math.min(other.routeWaypoints.length - 2, (other.targetWaypointIndex || 1) - 1));
          otherPath = other.routeWaypoints.slice(sliceStart);
        } else if (other.currentConnection && other.currentConnection.pathWaypoints.length >= 2) {
          otherPath = other.currentConnection.pathWaypoints;
        } else {
          otherPath = [
            { x: other.x - otherCos * (other.length * 0.3), y: other.y - otherSin * (other.length * 0.3) },
            { x: other.x + otherCos * (projDist * 0.5), y: other.y + otherSin * (projDist * 0.5) },
            { x: other.x + otherCos * projDist, y: other.y + otherSin * projDist }
          ];
        }

        const isOtherHeavy = other.length > 52 || (other.wheelBase || 28) > 34;
        const margin = (isCarHeavy || isOtherHeavy) ? 32 : 21;

        // A. Vehicle already inside intersection box crossing our path (or physically sitting on our path)
        if (isPhysicallyInsideBox) {
          const isOtherSittingOnPath = doPathsIntersectOrConflict(
            myPath,
            [
              { x: other.x - otherCos * (other.length * 0.4), y: other.y - otherSin * (other.length * 0.4) },
              { x: other.x + otherCos * (other.length * 0.4), y: other.y + otherSin * (other.length * 0.4) }
            ],
            margin
          );
          if (isOtherSittingOnPath || (isActiveInBox && doPathsIntersectOrConflict(myPath, otherPath, margin))) {
            const relHeading = Math.abs(angleDiff(other.angle, car.angle));
            // Ignore same-lane leader directly ahead if it is smoothly exiting or rolling forward (allow curved turns up to ~71 deg)
            const isSameLaneAhead = relHeading < 1.25 && other.currentConnection?.targetLaneId === conn.targetLaneId && other.speed > 4;
            // At angled junctions a rolling car from our own lane, or already on our exit lane, is just a leader to follow
            const isLeaderInBox = shape !== undefined && !other.isPlayerControlled && other.speed > 4 &&
              (other.currentLaneId === car.currentLaneId || (!other.currentConnection && other.currentLaneId === conn.targetLaneId));
            if (!isSameLaneAhead && !isLeaderInBox) {
              this.registerWaiting(car, intersectionId, conn, false);
              return { granted: false, reason: 'junction_physically_occupied' };
            }
          }
        }

        // B. Unprotected Left Turn / Turnaround yielding to oncoming straight/right traffic (ПДД п. 13.4 / 13.12)
        if (conn.turnType === 'left' || conn.turnType === 'turnaround') {
          const headingRelToEntry = Math.abs(angleDiff(other.angle, entryHeading));
          // Oncoming vehicle faces opposite to our entry direction (~180 deg / > 2.15 rad)
          if (headingRelToEntry > 2.15 && (other.speed > 12 || other.inIntersection)) {
            const toInterLong = (-dxInter) * otherCos + (-dyInter) * otherSin;
            if (toInterLong > -35 && toInterLong < 240 + other.speed * 1.6) {
              const isOtherTurningLeft = !other.isPlayerControlled && (other.plannedTurn === 'left' || other.currentConnection?.turnType === 'left');
              if (!isOtherTurningLeft) {
                const conflict = predictSpatiotemporalConflict(
                  car, conn.pathWaypoints, Math.max(24, car.speed),
                  other, otherPath, Math.max(30, other.speed),
                  margin + 6
                );
                if (conflict.hasConflict && (conflict.timeOverlap || conflict.tArrivalB < conflict.tClearA + 0.7)) {
                  this.registerWaiting(car, intersectionId, conn, false);
                  return { granted: false, reason: 'yielding_left_turn_oncoming' };
                }
              }
            }
          }
        }

        // C. Fast-approaching cross-traffic (Player car or Yellow-Dilemma vehicle that cannot stop)
        if ((other.isPlayerControlled || other.speed > 130) && Math.abs(other.speed) > 45) {
          const toInterLong = (-dxInter) * otherCos + (-dyInter) * otherSin;
          if (toInterLong > -20 && toInterLong < Math.abs(other.speed) * 2.2) {
            const conflict = predictSpatiotemporalConflict(
              car, conn.pathWaypoints, Math.max(24, car.speed),
              other, otherPath, Math.abs(other.speed),
              margin + 8
            );
            if (conflict.hasConflict && conflict.timeOverlap && conflict.tArrivalB < 2.4) {
              this.registerWaiting(car, intersectionId, conn, false);
              return { granted: false, reason: 'yielding_fast_approaching_vehicle' };
            }
          }
        }
      }
    }

    // 4. Check Elected Priority / Deadlock Wave Leader
    const elected = this.electedPriority.get(intersectionId);
    if (elected && now < elected.expiry && elected.vehicleId !== car.id) {
      const electedCar = this.cachedVehicleById.get(elected.vehicleId);
      if (electedCar && electedCar.aiState !== 'stopping_light') {
        const waitingList = this.waitingMap.get(intersectionId) || [];
        const electedEntry = waitingList.find((w) => w.vehicleId === elected.vehicleId);
        if (electedEntry) {
          const isElectedHeavy = (electedCar.length > 52 || (electedCar.wheelBase || 28) > 34);
          const customMargin = (isCarHeavy || isElectedHeavy) ? 46 : 28;

          const conflict = predictSpatiotemporalConflict(
            car, conn.pathWaypoints, car.speed,
            electedCar, electedEntry.pathWaypoints, electedCar.speed,
            customMargin
          );

          if (conflict.hasConflict && conflict.timeOverlap) {
            this.registerWaiting(car, intersectionId, conn, false);
            return { granted: false, reason: 'yielding_to_wave_leader' };
          }
        }
      }
    }

    // 5. Grant reservation (supports parallel non-conflicting concurrent waves)
    const isWaveLeader = elected?.vehicleId === car.id;
    const estSpeed = Math.max(20, Math.abs(car.speed) > 5 ? car.speed : 35);
    const pathLen = conn.pathWaypoints.reduce((acc, pt, idx, arr) => {
      if (idx === 0) return 0;
      return acc + Math.hypot(pt.x - arr[idx - 1].x, pt.y - arr[idx - 1].y);
    }, 0);
    const estDuration = Math.max(1.5, pathLen / estSpeed);

    const tokenId = `token_${intersectionId}_${car.id}_${Math.floor(now * 100)}`;
    const windowStart = now;
    const windowEnd = now + estDuration + 0.6;

    const newRes: IntersectionReservation = {
      tokenId,
      vehicleId: car.id,
      intersectionId,
      fromLaneId: car.currentLaneId,
      targetLaneId: conn.targetLaneId,
      entryTime: now,
      windowStart,
      windowEnd,
      pathWaypoints: conn.pathWaypoints,
      turnType: conn.turnType,
      stopLineDirection: conn.stopLineDirection,
      estimatedSpeed: estSpeed,
      estimatedDuration: estDuration,
      isWaveLeader,
      exclusivePriority: true
    };

    if (!this.reservations.has(intersectionId)) {
      this.reservations.set(intersectionId, []);
    }
    this.reservations.get(intersectionId)!.push(newRes);
    car.intersectionReservationId = intersectionId;
    car.intersectionReservationToken = tokenId;
    car.hasExclusiveIntersectionToken = true;

    if (activeRes.length > 0) {
      trafficDiagnostics.activeWavePasses++;
    }

    this.removeWaiting(car.id, intersectionId);

    if (elected && elected.vehicleId === car.id) {
      this.electedPriority.delete(intersectionId);
    }

    return { granted: true, reason: 'granted' };
  }

  public registerWaiting(
    car: Vehicle,
    intersectionId: string,
    conn: {
      targetLaneId: string;
      turnType: 'straight' | 'left' | 'right' | 'turnaround';
      pathWaypoints: Vector2D[];
      stopLineDirection?: 'north' | 'south' | 'east' | 'west';
    },
    spillbackBlocked: boolean = false
  ) {
    let list = this.waitingMap.get(intersectionId);
    if (!list) {
      list = [];
      this.waitingMap.set(intersectionId, list);
    }
    const existing = list.find((w) => w.vehicleId === car.id);
    if (existing) {
      existing.pathWaypoints = conn.pathWaypoints;
      existing.turnType = conn.turnType;
      existing.targetLaneId = conn.targetLaneId;
      existing.spillbackBlocked = spillbackBlocked;
    } else {
      list.push({
        vehicleId: car.id,
        intersectionId,
        stopLineDirection: conn.stopLineDirection,
        turnType: conn.turnType,
        pathWaypoints: [...conn.pathWaypoints],
        targetLaneId: conn.targetLaneId,
        waitTime: 0,
        spillbackBlocked,
        priorityScore: 0
      });
    }
  }

  public removeWaiting(vehicleId: string, intersectionId?: string) {
    if (intersectionId) {
      const list = this.waitingMap.get(intersectionId);
      if (list) {
        this.waitingMap.set(
          intersectionId,
          list.filter((w) => w.vehicleId !== vehicleId)
        );
      }
    } else {
      for (const [id, list] of this.waitingMap.entries()) {
        this.waitingMap.set(
          id,
          list.filter((w) => w.vehicleId !== vehicleId)
        );
      }
    }
  }

  public releaseReservation(vehicleId: string, intersectionId?: string) {
    if (intersectionId) {
      const list = this.reservations.get(intersectionId);
      if (list) {
        this.reservations.set(
          intersectionId,
          list.filter((r) => r.vehicleId !== vehicleId)
        );
      }
    } else {
      for (const [id, list] of this.reservations.entries()) {
        this.reservations.set(
          id,
          list.filter((r) => r.vehicleId !== vehicleId)
        );
      }
    }
    this.removeWaiting(vehicleId, intersectionId);
  }
}

export const intersectionArbiter = new IntersectionReservationManager();

interface WorldRoadLaneIndex {
  roadCount: number;
  laneMap: Map<string, RoadSegment['lanePaths'][0]>;
  roadByLaneMap: Map<string, RoadSegment>;
  roadByIdMap: Map<string, RoadSegment>;
}

const worldRoadLaneIndexCache = new WeakMap<GameWorld, WorldRoadLaneIndex>();

function getWorldRoadLaneIndex(world: GameWorld): WorldRoadLaneIndex {
  let idx = worldRoadLaneIndexCache.get(world);
  if (!idx || idx.roadCount !== world.roads.length) {
    const laneMap = new Map<string, RoadSegment['lanePaths'][0]>();
    const roadByLaneMap = new Map<string, RoadSegment>();
    const roadByIdMap = new Map<string, RoadSegment>();
    for (let i = 0; i < world.roads.length; i++) {
      const road = world.roads[i];
      if (road.id) roadByIdMap.set(road.id, road);
      if (!road.lanePaths) continue;
      for (let j = 0; j < road.lanePaths.length; j++) {
        const lane = road.lanePaths[j];
        laneMap.set(lane.laneId, lane);
        roadByLaneMap.set(lane.laneId, road);
      }
    }
    idx = { roadCount: world.roads.length, laneMap, roadByLaneMap, roadByIdMap };
    worldRoadLaneIndexCache.set(world, idx);
  }
  return idx;
}

// Find lane object by ID in O(1)
export function findLaneById(world: GameWorld, laneId: string | null): RoadSegment['lanePaths'][0] | null {
  if (!laneId) return null;
  return getWorldRoadLaneIndex(world).laneMap.get(laneId) || null;
}

// Find RoadSegment by lane ID in O(1)
export function findRoadByLaneId(world: GameWorld, laneId: string | null): RoadSegment | null {
  if (!laneId) return null;
  return getWorldRoadLaneIndex(world).roadByLaneMap.get(laneId) || null;
}

/**
 * Calculates authentic speed limit (in km/h) based on road hierarchy, width, lanes and territory.
 */
export function getRoadSpeedLimitKmh(road: RoadSegment | null): number {
  if (!road) return 55;

  // Roundabouts always enforce low circulating speed
  if (road.isRoundabout) {
    return road.speedLimit && road.speedLimit > 0 ? Math.min(35, road.speedLimit) : 35;
  }

  // Respect explicit road speed limits set in the map data (e.g. M-12 90, rural passes/canyons 65..90, crossings 40)
  if (road.speedLimit && road.speedLimit > 0) {
    return Math.max(25, Math.min(110, road.speedLimit));
  }

  const name = road.name || '';
  const isHighSpeedRoad = road.isAvenue || (road.lanes || 2) >= 4 || (road.width || 96) >= 140 ||
    name.includes('Трасса') || name.includes('Шоссе') || name.includes('Highway') ||
    name.includes('Вектор') || name.includes('Boulevard') || name.includes('проспект');

  if (isHighSpeedRoad) {
    // Intercity highway (M-12, Pacific Highway, canyon / sand routes)
    if (name.includes('М-12') || name.includes('Pacific Highway') || name.includes('Каньонное Шоссе') || name.includes('Барханная Трасса')) {
      return 90;
    }
    // Urban wide avenues & boulevards (Grand Blvd, Central Ave, Silicon Hwy, Metro Ave, Station Ave)
    return 80;
  }

  // Narrow residential, garages, dacha and riverside alleys
  const isNarrowOrResidential = (road.width || 96) <= 96 ||
    name.includes('тупик') || name.includes('гараж') || name.includes('Дачн') ||
    name.includes('Садов') || name.includes('Луговой') || name.includes('Березов') ||
    name.includes('Кленов') || name.includes('Моторный') || name.includes('Автомобилистов') ||
    name.includes('пакгауз');

  if (isNarrowOrResidential) {
    return 38;
  }

  // Standard urban 2-lane avenues and city connectors (Broadway, Parkside, Commerce, Financial, etc.)
  return 60;
}

/**
 * Deterministic 32-bit FNV-1a string hash for assigning stable, organic driver personalities per vehicle ID.
 */
function hashStringDeterministic(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

/**
 * Ensures every AI vehicle has a distinct, realistic human DriverProfile governing its speed preference,
 * time headway, acceleration smoothness, MOBIL politeness, perception-reaction time, and emergency evasion skill.
 */
export function ensureDriverProfile(car: Vehicle): DriverProfile {
  if (car.driverProfile) return car.driverProfile;

  const h1 = hashStringDeterministic(car.id || 'veh_0');
  const h2 = hashStringDeterministic((car.id || 'veh_0') + '_salt');
  const u1 = (h1 % 10000) / 10000; // 0..1
  const u2 = (h2 % 10000) / 10000; // 0..1
  const u3 = ((h1 >>> 16) % 10000) / 10000; // 0..1

  const type = car.type || 'sedan';
  let archetype: DriverArchetype = 'normal';

  const isHeavyCommercial =
    type.startsWith('truck_') ||
    type === 'bus';
  const isTractorOrMoped = type.startsWith('tractor_') || type === 'moped_soviet';
  const isSportyOrFast =
    type === 'sports' ||
    type === 'supercar' ||
    type === 'coupe_gt' ||
    type === 'hatch_hot' ||
    type === 'moto_sport' ||
    type === 'muscle' ||
    type === 'suv_luxury' ||
    type === 'sedan_luxury';
  const isPatrolOrSecurity =
    car.liveryId === 'dps' ||
    car.liveryId === 'incassation' ||
    Boolean((car as any).isFireDispatch) ||
    (typeof car.bodyId === 'string' && car.bodyId.startsWith('body_fire_'));
  const isTaxiOrCourier =
    car.liveryId === 'taxi' ||
    type === 'delivery_truck' ||
    type === 'bus_minibus' ||
    type === 'gazelle_old' ||
    type === 'gazelle_business';
  const isVintageOrBudget =
    type === 'sedan_classic' ||
    type === 'wagon_classic' ||
    type === 'classic_compact' ||
    type === 'liftback_tavria' ||
    type === 'compact_matiz' ||
    type === 'van_cargo_old';

  if (isPatrolOrSecurity) {
    archetype = u1 < 0.72 ? 'professional' : 'confident';
  } else if (isHeavyCommercial) {
    archetype = u1 < 0.78 ? 'professional' : (u1 < 0.92 ? 'confident' : 'normal');
  } else if (isTractorOrMoped) {
    archetype = u1 < 0.45 ? 'cautious' : (u1 < 0.75 ? 'elderly' : 'normal');
  } else if (isSportyOrFast) {
    if (u1 < 0.28) archetype = 'aggressive';
    else if (u1 < 0.62) archetype = 'hurried';
    else if (u1 < 0.90) archetype = 'confident';
    else archetype = 'normal';
  } else if (isTaxiOrCourier) {
    if (u1 < 0.42) archetype = 'hurried';
    else if (u1 < 0.72) archetype = 'professional';
    else if (u1 < 0.88) archetype = 'confident';
    else archetype = 'aggressive';
  } else if (isVintageOrBudget) {
    if (u1 < 0.22) archetype = 'elderly';
    else if (u1 < 0.46) archetype = 'cautious';
    else if (u1 < 0.80) archetype = 'normal';
    else if (u1 < 0.93) archetype = 'hurried';
    else archetype = 'aggressive';
  } else {
    // General passenger cars (sedans, hatchbacks, crossovers, SUVs, wagons)
    if (u1 < 0.08) archetype = 'elderly';
    else if (u1 < 0.23) archetype = 'cautious';
    else if (u1 < 0.61) archetype = 'normal';
    else if (u1 < 0.80) archetype = 'confident';
    else if (u1 < 0.92) archetype = 'hurried';
    else archetype = 'aggressive';
  }

  // Continuous micro-variation jitter (-0.5 .. +0.5) so no two drivers are clones
  const j1 = u2 - 0.5;
  const j2 = u3 - 0.5;

  let profile: DriverProfile;
  switch (archetype) {
    case 'elderly':
      profile = {
        archetype,
        speedFactor: 0.78 + u2 * 0.09,            // 0.78 .. 0.87 of speed limit
        desiredTimeHeadway: 1.95 + u3 * 0.35,     // 1.95 .. 2.30s generous gap
        minGapFactor: 1.25 + u2 * 0.20,
        accelFactor: 0.68 + u3 * 0.14,            // Gentle throttle
        comfortBrakeFactor: 0.78 + u2 * 0.14,     // Early, gentle braking
        politeness: 0.75 + u3 * 0.18,
        laneChangeThreshold: 24 + u2 * 10,        // Rarely changes lanes unless blocked
        reactionTime: 0.55 + u3 * 0.24,           // 0.55 .. 0.79s slower reaction
        attentiveness: 0.56 + u2 * 0.18,          // More likely to freeze and brake in sudden emergency
        corneringFactor: 0.82 + u3 * 0.08,
        preferredLaneBias: -1
      };
      break;
    case 'cautious':
      profile = {
        archetype,
        speedFactor: 0.86 + u2 * 0.09,            // 0.86 .. 0.95
        desiredTimeHeadway: 1.65 + u3 * 0.28,     // 1.65 .. 1.93s
        minGapFactor: 1.15 + u2 * 0.16,
        accelFactor: 0.78 + u3 * 0.14,
        comfortBrakeFactor: 0.85 + u2 * 0.15,
        politeness: 0.68 + u3 * 0.18,
        laneChangeThreshold: 18 + u2 * 8,
        reactionTime: 0.38 + u3 * 0.18,
        attentiveness: 0.72 + u2 * 0.16,
        corneringFactor: 0.88 + u3 * 0.08,
        preferredLaneBias: -1
      };
      break;
    case 'professional':
      profile = {
        archetype,
        speedFactor: isHeavyCommercial ? (0.92 + u2 * 0.08) : (0.98 + u2 * 0.10),
        desiredTimeHeadway: isHeavyCommercial ? (1.65 + u3 * 0.25) : (1.22 + u3 * 0.20),
        minGapFactor: isHeavyCommercial ? (1.22 + u2 * 0.15) : (0.96 + u2 * 0.10),
        accelFactor: isHeavyCommercial ? (0.88 + u3 * 0.12) : (1.02 + u3 * 0.12),
        comfortBrakeFactor: 0.95 + u2 * 0.15,
        politeness: 0.52 + u3 * 0.20,
        laneChangeThreshold: 11 + u2 * 5,
        reactionTime: 0.18 + u3 * 0.12,           // Crisp, anticipatory reaction
        attentiveness: 0.88 + u2 * 0.11,          // Spots brake waves & escape corridors reliably
        corneringFactor: isHeavyCommercial ? (0.94 + u3 * 0.08) : (1.04 + u3 * 0.10),
        preferredLaneBias: isHeavyCommercial ? -1 : 0
      };
      break;
    case 'confident':
      profile = {
        archetype,
        speedFactor: 1.03 + u2 * 0.11,            // 1.03 .. 1.14
        desiredTimeHeadway: 1.12 + u3 * 0.18,     // 1.12 .. 1.30s
        minGapFactor: 0.92 + u2 * 0.12,
        accelFactor: 1.08 + u3 * 0.15,
        comfortBrakeFactor: 1.05 + u2 * 0.15,
        politeness: 0.38 + u3 * 0.18,
        laneChangeThreshold: 8 + u2 * 5,
        reactionTime: 0.22 + u3 * 0.12,
        attentiveness: 0.84 + u2 * 0.14,
        corneringFactor: 1.05 + u3 * 0.12,
        preferredLaneBias: u2 > 0.45 ? 1 : 0
      };
      break;
    case 'hurried':
      profile = {
        archetype,
        speedFactor: 1.10 + u2 * 0.13,            // 1.10 .. 1.23
        desiredTimeHeadway: 0.95 + u3 * 0.16,     // 0.95 .. 1.11s
        minGapFactor: 0.84 + u2 * 0.10,
        accelFactor: 1.16 + u3 * 0.16,
        comfortBrakeFactor: 1.14 + u2 * 0.16,
        politeness: 0.20 + u3 * 0.15,             // Impatient, overtakes proactively
        laneChangeThreshold: 5 + u2 * 4,
        reactionTime: 0.20 + u3 * 0.14,
        attentiveness: 0.80 + u2 * 0.16,
        corneringFactor: 1.10 + u3 * 0.12,
        preferredLaneBias: 1
      };
      break;
    case 'aggressive':
      profile = {
        archetype,
        speedFactor: 1.16 + u2 * 0.15,            // 1.16 .. 1.31 above speed limit
        desiredTimeHeadway: 0.82 + u3 * 0.15,     // Tailgates closer (0.82 .. 0.97s)
        minGapFactor: 0.78 + u2 * 0.10,
        accelFactor: 1.24 + u3 * 0.18,            // Brisk acceleration
        comfortBrakeFactor: 1.22 + u2 * 0.18,     // Late, harder braking
        politeness: 0.05 + u3 * 0.12,             // Asserts into gaps
        laneChangeThreshold: 3.5 + u2 * 3.0,      // Changes lanes at the slightest slowdown ahead
        reactionTime: 0.18 + u3 * 0.15,
        attentiveness: 0.78 + u2 * 0.18,          // High reflex for swerving, occasional overconfidence
        corneringFactor: 1.14 + u3 * 0.14,
        preferredLaneBias: 1
      };
      break;
    case 'normal':
    default:
      profile = {
        archetype: 'normal',
        speedFactor: 0.94 + u2 * 0.13 + j1 * 0.02, // 0.93 .. 1.08
        desiredTimeHeadway: 1.30 + u3 * 0.25,      // 1.30 .. 1.55s
        minGapFactor: 0.98 + u2 * 0.14,
        accelFactor: 0.92 + u3 * 0.18,
        comfortBrakeFactor: 0.94 + u2 * 0.16,
        politeness: 0.45 + u3 * 0.22,
        laneChangeThreshold: 11 + u2 * 6,
        reactionTime: 0.28 + u3 * 0.16,
        attentiveness: 0.76 + u2 * 0.18,
        corneringFactor: 0.96 + u3 * 0.12 + j2 * 0.02,
        preferredLaneBias: u2 > 0.65 ? 1 : (u2 < 0.35 ? -1 : 0)
      };
      break;
  }

  car.driverProfile = profile;
  return profile;
}

/**
 * Computes authentic cruising speed (in px/s) tailored to vehicle type, road speed limit, and individual DriverProfile.
 * First-principles simulation: heavy machinery & tractors maintain realistic low cruising speeds,
 * while passenger cars, taxis, and sports cars reflect their driver's unique personality (cautious, normal, hurried, aggressive).
 */
export function getVehicleCruiseSpeedPx(car: Vehicle, road: RoadSegment | null): number {
  const roadLimitKmh = getRoadSpeedLimitKmh(road);
  const type = car.type;
  const profile = ensureDriverProfile(car);
  let vehicleCruiseKmh = roadLimitKmh * profile.speedFactor;

  // Agricultural Tractors: strictly low working cruise (24 - 30 km/h)
  if (type.startsWith('tractor_')) {
    vehicleCruiseKmh = Math.min(29, roadLimitKmh * 0.50 * (0.92 + (profile.speedFactor - 0.85) * 0.4));
  }
  // Soviet Moped: ~34 - 41 km/h
  else if (type === 'moped_soviet') {
    vehicleCruiseKmh = Math.min(41, roadLimitKmh * 0.66 * (0.92 + (profile.speedFactor - 0.85) * 0.4));
  }
  // Heavy dump trucks, concrete mixers, cranes, heavy vacuum trucks, garbage trucks, ZIL-130 / ZIL-4331
  else if (
    ['truck_zil_dump', 'truck_water'].includes(type) ||
    car.bodyId === 'body_crane_ks3577' ||
    car.bodyId === 'body_vacuum_twin_ko505' ||
    car.bodyId === 'body_vacuum_sludge_ko505' ||
    (type === 'truck_semi' && (car.bodyId === 'body_dump_kamaz_5511' || car.bodyId === 'body_cement_mixer' || car.bodyId === 'body_garbage_compactor'))
  ) {
    vehicleCruiseKmh = Math.min(72, roadLimitKmh * 0.84 * profile.speedFactor);
  }
  // Long-haul semi trucks, delivery trucks, city buses, old cargo vans
  else if (['truck_semi', 'truck_flatbed', 'bus', 'bus_minibus', 'delivery_truck', 'van_cargo_old'].includes(type)) {
    vehicleCruiseKmh = Math.min(84, roadLimitKmh * 0.90 * profile.speedFactor);
  }
  // Gazelle light commercial vans / minibuses / trucks
  else if (type === 'gazelle_old' || type === 'gazelle_business') {
    vehicleCruiseKmh = Math.min(88, roadLimitKmh * 0.94 * profile.speedFactor);
  }
  // Sports cars & supercars & sport motorcycles
  else if (['sports', 'supercar', 'coupe_gt', 'moto_sport'].includes(type)) {
    vehicleCruiseKmh = (roadLimitKmh + 6) * profile.speedFactor;
  }
  // Standard civilian passenger cars, crossovers, wagons, pickups, vintage cars
  else {
    vehicleCruiseKmh = Math.max(28, roadLimitKmh * profile.speedFactor);
  }

  // Dispatched fire engine
  if ((car as any).isFireDispatch) {
    vehicleCruiseKmh = Math.max(85, roadLimitKmh + 15);
  }

  const cfgMaxSpeedKmh = CAR_CONFIGS[type]?.maxSpeed;
  const maxPhysicalPx = cfgMaxSpeedKmh ? cfgMaxSpeedKmh * SPEED_KMH_TO_PX_S : 480;
  return Math.min(maxPhysicalPx * 0.96, vehicleCruiseKmh * SPEED_KMH_TO_PX_S);
}

/**
 * Realistic turning speeds scaled by vehicle geometry and the driver's cornering confidence.
 */
export function getTurnSpeedPx(car: Vehicle, isRightTurn: boolean, isTurnaround: boolean): number {
  const isHeavy = car.length > 52 || (car.wheelBase || 28) > 34 || car.type.startsWith('truck_') || car.type.startsWith('tractor_') || car.type === 'bus';
  const isMoto = car.type.startsWith('moto_') || car.type === 'moped_soviet';
  const isSports = car.type === 'sports' || car.type === 'supercar' || car.type === 'coupe_gt';
  const profile = ensureDriverProfile(car);
  const cFactor = profile.corneringFactor || 1.0;

  if (isTurnaround) {
    return 13 * cFactor * SPEED_KMH_TO_PX_S;
  }

  if (isHeavy) {
    const turnKmh = (isRightTurn ? 12 : 17) * Math.min(1.06, cFactor);
    return turnKmh * SPEED_KMH_TO_PX_S;
  }

  if (isMoto) {
    const turnKmh = (isRightTurn ? 17 : 23) * cFactor;
    return turnKmh * SPEED_KMH_TO_PX_S;
  }

  if (isSports) {
    const turnKmh = (isRightTurn ? 19 : 25) * cFactor;
    return turnKmh * SPEED_KMH_TO_PX_S;
  }

  // Standard passenger car: calm controllable entry speed for square 90-deg and urban turns
  const turnKmh = (isRightTurn ? 16 : 22) * cFactor;
  return turnKmh * SPEED_KMH_TO_PX_S;
}

type TrafficTerritory = 'highway' | 'industrial' | 'residential' | 'city';

function classifyTrafficTerritory(road: RoadSegment | null, x: number, y: number): TrafficTerritory {
  const name = road?.name || '';
  const isAvenueOrHighway = road?.isAvenue || (road?.lanes || 2) >= 4 || (road?.width || 96) >= 140 ||
    (!road?.isDirt && (road?.speedLimit ?? 0) >= 70) ||
    name.includes('М-12') || name.includes('Трасса') || name.includes('Шоссе') || name.includes('Highway') ||
    name.includes('Вектор') || name.includes('Boulevard') || name.includes('проспект');

  if (isAvenueOrHighway) return 'highway';

  const isIndustrialOrCargo = name.includes('пакгауз') || name.includes('Карьер') ||
    name.includes('МТС') || name.includes('Грузов') || (x < 1600 && y < 1600);

  if (isIndustrialOrCargo) return 'industrial';

  const isResidentialOrGarages = (road?.width || 96) <= 96 ||
    name.includes('тупик') || name.includes('гараж') || name.includes('Дачн') ||
    name.includes('Садов') || name.includes('Луговой') || name.includes('Березов') ||
    name.includes('Кленов') || name.includes('Речн') || name.includes('Моторный') ||
    name.includes('Автомобилистов');

  if (isResidentialOrGarages) return 'residential';
  return 'city';
}

/**
 * Returns weighted vehicle archetype distribution tailored to the territory and road hierarchy.
 */
export function getTerritoryVehicleArchetypes(road: RoadSegment | null, x: number, y: number): { type: CarType; weight: number }[] {
  const territory = classifyTrafficTerritory(road, x, y);

  // 1. HIGHWAYS, EXPRESSWAYS & MAIN AVENUES (M-12, Pacific Hwy, Grand Blvd, Metro Ave)
  if (territory === 'highway') {
    return [
      { type: 'sedan', weight: 14 },
      { type: 'sedan_compact', weight: 10 },
      { type: 'sedan_polo', weight: 10 },
      { type: 'sedan_accent', weight: 8 },
      { type: 'wagon_modern', weight: 7 },
      { type: 'crossover_compact', weight: 8 },
      { type: 'suv', weight: 8 },
      { type: 'suv_luxury', weight: 4 },
      { type: 'truck_semi', weight: 9 },
      { type: 'truck_zil_dump', weight: 2 },
      { type: 'truck_water', weight: 3 },
      { type: 'truck_flatbed', weight: 5 },
      { type: 'gazelle_business', weight: 5 },
      { type: 'gazelle_old', weight: 3 },
      { type: 'pickup_heavy', weight: 3 },
      { type: 'bus', weight: 5 },
      { type: 'bus_minibus', weight: 2 },
      { type: 'sports', weight: 3 },
      { type: 'coupe_gt', weight: 2 },
      { type: 'supercar', weight: 1 },
      { type: 'moto_sport', weight: 1 }
    ];
  }

  // 2. INDUSTRIAL DEPOT, FREIGHT TERMINAL & QUARRY ACCESS
  if (territory === 'industrial') {
    return [
      { type: 'truck_zil_dump', weight: 14 },
      { type: 'truck_semi', weight: 18 },
      { type: 'truck_flatbed', weight: 14 },
      { type: 'truck_water', weight: 6 },
      { type: 'gazelle_business', weight: 7 },
      { type: 'gazelle_old', weight: 6 },
      { type: 'van_cargo_old', weight: 8 },
      { type: 'delivery_truck', weight: 7 },
      { type: 'pickup_heavy', weight: 4 },
      { type: 'van', weight: 3 },
      { type: 'sedan_logan', weight: 4 },
      { type: 'sedan_classic', weight: 4 },
      { type: 'wagon_classic', weight: 4 },
      { type: 'tractor_mtz82', weight: 5 },
      { type: 'tractor_mtz80', weight: 3 }
    ];
  }

  // 3. RESIDENTIAL LANES, DACHAS, GARAGES & OUTSKIRTS
  if (territory === 'residential') {
    return [
      { type: 'sedan_classic', weight: 10 },
      { type: 'wagon_classic', weight: 9 },
      { type: 'sedan_samara', weight: 8 },
      { type: 'hatch_samara', weight: 7 },
      { type: 'sedan_logan', weight: 7 },
      { type: 'sedan_nexia', weight: 6 },
      { type: 'liftback_tavria', weight: 5 },
      { type: 'compact_matiz', weight: 5 },
      { type: 'classic_compact', weight: 3 },
      { type: 'suv_classic_box', weight: 7 },
      { type: 'gazelle_old', weight: 6 },
      { type: 'gazelle_business', weight: 4 },
      { type: 'van_cargo_old', weight: 4 },
      { type: 'pickup', weight: 4 },
      { type: 'moto_izh_jupiter', weight: 5 },
      { type: 'moto_ural_sidecar', weight: 4 },
      { type: 'moto_jawa350', weight: 3 },
      { type: 'moped_soviet', weight: 4 },
      { type: 'tractor_mtz80_old', weight: 3 },
      { type: 'tractor_mtz80', weight: 2 },
      { type: 'truck_flatbed', weight: 3 }
    ];
  }

  // 4. CENTRAL CITY STREETS, SHOPPING DISTRICT & COMMERCIAL CORRIDORS (Broadway, Parkside, Commerce, Financial, etc.)
  return [
    { type: 'sedan', weight: 12 },
    { type: 'sedan_compact', weight: 10 },
    { type: 'sedan_accent', weight: 9 },
    { type: 'sedan_polo', weight: 9 },
    { type: 'sedan_logan', weight: 7 },
    { type: 'hatchback', weight: 7 },
    { type: 'hatch_hot', weight: 4 },
    { type: 'compact_matiz', weight: 5 },
    { type: 'crossover_compact', weight: 7 },
    { type: 'suv', weight: 6 },
    { type: 'wagon_modern', weight: 4 },
    { type: 'gazelle_business', weight: 7 },
    { type: 'gazelle_old', weight: 4 },
    { type: 'delivery_truck', weight: 5 },
    { type: 'van', weight: 4 },
    { type: 'bus', weight: 3 },
    { type: 'truck_water', weight: 2 },
    { type: 'truck_zil_dump', weight: 2 },
    { type: 'truck_semi', weight: 2 }
  ];
}

export function pickWeightedVehicleType(candidates: { type: CarType; weight: number }[]): CarType {
  const totalWeight = candidates.reduce((sum, item) => sum + item.weight, 0);
  let randomVal = Math.random() * totalWeight;
  for (const item of candidates) {
    if (randomVal < item.weight) {
      return item.type;
    }
    randomVal -= item.weight;
  }
  return candidates[0].type;
}

// Find adjacent lanes travelling in the same direction (for multi-lane roads: avenues, ring-roads, highways)
export function getAdjacentSameDirectionLanes(
  world: GameWorld,
  currentLaneId: string | null
): { leftLane: RoadSegment['lanePaths'][0] | null; rightLane: RoadSegment['lanePaths'][0] | null } {
  if (!currentLaneId) return { leftLane: null, rightLane: null };
  const road = findRoadByLaneId(world, currentLaneId);
  if (!road || !road.lanePaths) return { leftLane: null, rightLane: null };
  const currentLane = road.lanePaths.find((l) => l.laneId === currentLaneId);
  if (!currentLane || currentLane.waypoints.length < 2) return { leftLane: null, rightLane: null };

  const cStart = currentLane.waypoints[0];
  const cEnd = currentLane.waypoints[currentLane.waypoints.length - 1];
  const cDx = cEnd.x - cStart.x;
  const cDy = cEnd.y - cStart.y;
  const cLen = Math.hypot(cDx, cDy);
  if (cLen === 0) return { leftLane: null, rightLane: null };
  const cDirX = cDx / cLen;
  const cDirY = cDy / cLen;

  // Normal pointing to the RIGHT of lane heading (-sin, cos) in Canvas 2D (+Y down):
  const rightNormX = -cDirY;
  const rightNormY = cDirX;

  let leftCandidate: RoadSegment['lanePaths'][0] | null = null;
  let minLeftDist = Infinity;
  let rightCandidate: RoadSegment['lanePaths'][0] | null = null;
  let minRightDist = Infinity;

  for (const lane of road.lanePaths) {
    if (lane.laneId === currentLaneId || !lane.waypoints || lane.waypoints.length < 2) continue;
    // Same general direction check (within ~25 degrees / 0.45 rad)
    if (Math.abs(angleDiff(lane.direction, currentLane.direction)) > 0.45) continue;

    const lStart = lane.waypoints[0];
    // Signed lateral offset along (-sin, cos): positive = RIGHT, negative = LEFT
    const lateralOffset = (lStart.x - cStart.x) * rightNormX + (lStart.y - cStart.y) * rightNormY;

    // Normal adjacent lane spacing is 14 to 58 pixels
    if (lateralOffset < -10 && lateralOffset > -58) {
      const absOffset = Math.abs(lateralOffset);
      if (absOffset < minLeftDist) {
        minLeftDist = absOffset;
        leftCandidate = lane;
      }
    } else if (lateralOffset > 10 && lateralOffset < 58) {
      if (lateralOffset < minRightDist) {
        minRightDist = lateralOffset;
        rightCandidate = lane;
      }
    }
  }

  return { leftLane: leftCandidate, rightLane: rightCandidate };
}

// Safety check before changing lanes (ПДД: Безопасность при перестроении)
export function isLaneClearForMerge(
  car: Vehicle,
  targetLane: RoadSegment['lanePaths'][0],
  world: GameWorld,
  vehGrid?: SpatialGrid<Vehicle>,
  propGrid?: SpatialGrid<StreetProp>
): boolean {
  if (!targetLane || !targetLane.waypoints || targetLane.waypoints.length < 2) return false;

  // Check if target road segment is blocked by accident/traffic jam
  const wpFirst = targetLane.waypoints[0];
  const wpLast = targetLane.waypoints[targetLane.waypoints.length - 1];
  if (isRoadSegmentBlocked(world, wpFirst.x, wpFirst.y, wpLast.x, wpLast.y).isBlocked) {
    return false;
  }

  const profile = ensureDriverProfile(car);
  const laneCos = Math.cos(targetLane.direction);
  const laneSin = Math.sin(targetLane.direction);

  const scanDist = Math.max(340, 120 + car.speed * 1.8);
  const nearby = vehGrid ? vehGrid.queryRadius(car.x, car.y, scanDist) : world.vehicles;

  const p0 = targetLane.waypoints[0];
  const p1 = targetLane.waypoints[targetLane.waypoints.length - 1];
  const segDx = p1.x - p0.x;
  const segDy = p1.y - p0.y;
  const segLen = Math.hypot(segDx, segDy);
  if (segLen === 0) return false;

  // Politeness scales safety margins: cautious drivers demand larger gaps, assertive drivers accept tighter windows
  const politenessScale = 0.78 + profile.politeness * 0.45;

  for (const other of nearby) {
    if (other.id === car.id || other.isParked) continue;
    if (other.ghostingAlpha !== undefined && other.ghostingAlpha < 0.9) continue;

    // Check if other vehicle is also in active lane changing / overtaking into the same corridor
    if (other.aiState === 'lane_changing' || other.aiState === 'overtaking' || (other.avoidanceOffset && Math.abs(other.avoidanceOffset) > 5)) {
      const dToOther = Math.hypot(other.x - car.x, other.y - car.y);
      if (dToOther < 62) return false;
    }

    const otherPerpDist = Math.abs((other.x - p0.x) * segDy - (other.y - p0.y) * segDx) / segLen;
    if (otherPerpDist < 22) {
      const relX = other.x - car.x;
      const relY = other.y - car.y;
      const distLong = relX * laneCos + relY * laneSin;
      const combinedHalfL = (car.length + other.length) * 0.5;

      // 1. Blind spot / vehicle alongside in target lane
      if (Math.abs(distLong) < combinedHalfL + 16 * politenessScale) {
        return false;
      }
      // 2. Vehicle approaching from behind in target lane (time-to-collision & induced braking check)
      if (distLong < 0) {
        const rearGap = Math.max(1, -distLong - combinedHalfL);
        const closingVel = other.speed - car.speed;
        const minRearGap = (22 + Math.max(0, car.speed) * 0.35) * politenessScale;
        if (rearGap < minRearGap) return false;
        if (closingVel > 0) {
          const ttcRear = rearGap / closingVel;
          const inducedDecel = (closingVel * closingVel) / (2 * rearGap);
          const maxAcceptableFollowerBrake = 220 * (1.25 - profile.politeness * 0.5);
          if (ttcRear < 1.8 * politenessScale || inducedDecel > maxAcceptableFollowerBrake) {
            return false;
          }
        }
      }
      // 3. Vehicle immediately ahead in target lane too close
      if (distLong > 0) {
        const frontGap = distLong - combinedHalfL;
        const minFrontGap = (26 + Math.max(0, car.speed - other.speed) * 0.95) * politenessScale;
        if (frontGap < minFrontGap) {
          return false;
        }
        // 4. Stationary / crashed vehicle ahead in target lane
        if (frontGap < 155 && (Math.abs(other.speed) < 6 || isVehicleDisabledOrCrashed(other))) {
          return false;
        }
      }
    }
  }

  // Check solid props on target lane
  const propsToScan = propGrid ? propGrid.queryRadius(car.x, car.y, 130) : world.props;
  for (const prop of propsToScan) {
    const hitbox = getPropHitbox(prop);
    if (hitbox.shape === 'none' || (prop.isBroken && hitbox.isWalkableWhenBroken)) continue;
    if (hitbox.shape === 'box' && hitbox.subBoxes) {
      const cosP = Math.cos(prop.angle || 0);
      const sinP = Math.sin(prop.angle || 0);
      for (let si = 0; si < hitbox.subBoxes.length; si++) {
        const sub = hitbox.subBoxes[si];
        const sx = prop.x + cosP * sub.lx - sinP * sub.ly;
        const sy = prop.y + sinP * sub.lx + cosP * sub.ly;
        const sr = Math.max(sub.halfWidth, sub.halfHeight);
        const sPerp = Math.abs((sx - p0.x) * segDy - (sy - p0.y) * segDx) / segLen;
        if (sPerp < 10 + sr) {
          const relX = sx - car.x;
          const relY = sy - car.y;
          const distLong = relX * laneCos + relY * laneSin;
          if (distLong > -10 && distLong < 110) {
            return false;
          }
        }
      }
      continue;
    }
    const pPerp = Math.abs((prop.x - p0.x) * segDy - (prop.y - p0.y) * segDx) / segLen;
    if (pPerp < 16) {
      const relX = prop.x - car.x;
      const relY = prop.y - car.y;
      const distLong = relX * laneCos + relY * laneSin;
      if (distLong > -10 && distLong < 110) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Initializes a smooth minimum-jerk quintic polynomial S-curve lateral maneuver:
 * d(u) = d0 + (d1 - d0) * (10 u^3 - 15 u^4 + 6 u^5)
 */
export function startLateralSpline(car: Vehicle, targetOffset: number, longitudinalHorizon: number) {
  const currentOff = car.avoidanceOffset || 0;
  const deltaLat = Math.abs(targetOffset - currentOff);
  const tightCap = longitudinalHorizon < 46 ? 1.45 : 2.1;
  const minFloor = longitudinalHorizon < 46 ? 30 : 44;
  const smoothMinDist = Math.max(minFloor, deltaLat * tightCap);
  car.targetAvoidanceOffset = targetOffset;
  car.avoidanceSpline = {
    startOffset: currentOff,
    targetOffset,
    traveledDist: 0,
    totalDist: Math.max(smoothMinDist, longitudinalHorizon)
  };
}

/**
 * Evaluates lane change utility using the MOBIL (Minimizing Overall Braking Induced by Lane Changes) model,
 * combined with Keep-Right politeness (yielding fast lane to faster traffic behind) and Pre-Turn lane alignment.
 */
export function evaluateMobilLaneChange(
  car: Vehicle,
  targetLane: RoadSegment['lanePaths'][0],
  direction: 'left' | 'right',
  leadObstacle: DetectedTrafficObstacle | null,
  world: GameWorld,
  vehGrid?: SpatialGrid<Vehicle>,
  propGrid?: SpatialGrid<StreetProp>
): { shouldChange: boolean; utility: number; reason: 'overtake' | 'keep_right' | 'turn_align' | 'bypass' } {
  if (!isLaneClearForMerge(car, targetLane, world, vehGrid, propGrid)) {
    return { shouldChange: false, utility: -999, reason: 'overtake' };
  }

  const profile = ensureDriverProfile(car);
  const road = findRoadByLaneId(world, targetLane.laneId);
  const desiredSpeed = getVehicleCruiseSpeedPx(car, road);

  const laneCos = Math.cos(targetLane.direction);
  const laneSin = Math.sin(targetLane.direction);
  const p0 = targetLane.waypoints[0];
  const p1 = targetLane.waypoints[targetLane.waypoints.length - 1];
  const segDx = p1.x - p0.x;
  const segDy = p1.y - p0.y;
  const segLen = Math.hypot(segDx, segDy);
  if (segLen < 1) return { shouldChange: false, utility: -999, reason: 'overtake' };

  const scanDist = Math.max(360, 140 + car.speed * 1.8);
  const nearby = vehGrid ? vehGrid.queryRadius(car.x, car.y, scanDist) : world.vehicles;

  // Find closest leader in target lane and closest fast follower behind us in current lane
  let targetLeadDist = Infinity;
  let targetLeadSpeed = desiredSpeed;
  let fasterFollowerBehindInCurrentLane = false;
  let followerSpeedAdvantage = 0;

  for (const other of nearby) {
    if (other.id === car.id || other.isParked) continue;
    const relX = other.x - car.x;
    const relY = other.y - car.y;
    const distLong = relX * laneCos + relY * laneSin;

    // Check if 'other' is in the target lane ahead
    const targetPerp = Math.abs((other.x - p0.x) * segDy - (other.y - p0.y) * segDx) / segLen;
    if (targetPerp < 20 && distLong > 0 && distLong < targetLeadDist) {
      targetLeadDist = distLong;
      targetLeadSpeed = Math.max(0, other.speed);
    }

    // Check if 'other' is right behind us in our CURRENT lane wanting to go faster
    if (other.currentLaneId === car.currentLaneId && distLong < -12 && distLong > -210) {
      const otherDesired = other.isPlayerControlled ? Math.max(other.speed, car.speed + 35) : getVehicleCruiseSpeedPx(other, road);
      const speedAdv = Math.max(other.speed - car.speed, otherDesired - desiredSpeed);
      if (speedAdv > 16 || other.isHonking || other.sirenOn) {
        fasterFollowerBehindInCurrentLane = true;
        followerSpeedAdvantage = Math.max(followerSpeedAdvantage, speedAdv);
      }
    }
  }

  let utility = 0;
  let reason: 'overtake' | 'keep_right' | 'turn_align' | 'bypass' = 'overtake';

  // 1. Stationary or Slow Lead Obstacle in Current Lane -> Strong Overtake / Bypass Incentive
  if (leadObstacle) {
    if (leadObstacle.isStationary || leadObstacle.isCrashed || leadObstacle.isParked) {
      // Must change lanes if target lane is clearer than current blocked lane
      if (targetLeadDist > leadObstacle.distLong + 75) {
        utility += 140;
        reason = 'bypass';
      }
    } else if (leadObstacle.isSlow && leadObstacle.distLong < 320) {
      const mySpeedDeficit = Math.max(0, desiredSpeed - leadObstacle.speed);
      const targetSpeedGain = Math.min(desiredSpeed, targetLeadSpeed) - leadObstacle.speed;
      // Only overtake if the target lane actually flows faster and has room
      if (targetSpeedGain > 14 && targetLeadDist > leadObstacle.distLong + 55) {
        const proximityUrgency = Math.max(0.4, 1.3 - leadObstacle.distLong / 320);
        utility += (mySpeedDeficit * 0.45 + targetSpeedGain * 0.35) * proximityUrgency;
        // Left-hand overtaking preference (ПДД)
        if (direction === 'left') utility += 8;
        else utility -= 4 * profile.politeness;
        reason = 'overtake';
      }
    }
  }

  // 2. Keep-Right / Yield Fast Lane to Faster Follower Behind
  if (direction === 'right' && !leadObstacle && targetLeadDist > 240) {
    if (fasterFollowerBehindInCurrentLane && profile.politeness > 0.22) {
      utility += 32 * profile.politeness + followerSpeedAdvantage * 0.25;
      reason = 'keep_right';
    } else if (profile.preferredLaneBias < 0 && targetLeadDist > 320) {
      // Cautious / heavy / elderly drivers naturally prefer cruising in the right lane when clear
      utility += 16;
      reason = 'keep_right';
    }
  }

  // 3. Pre-Intersection Turn Lane Alignment
  const currentLane = findLaneById(world, car.currentLaneId);
  if (currentLane && currentLane.waypoints.length >= 2) {
    const endWp = currentLane.waypoints[currentLane.waypoints.length - 1];
    const distToEnd = Math.hypot(endWp.x - car.x, endWp.y - car.y);
    if (distToEnd > 70 && distToEnd < 380) {
      const hasLeftInCurr = currentLane.connections?.some((c) => c.turnType === 'left');
      const hasRightInCurr = currentLane.connections?.some((c) => c.turnType === 'right');
      const hasLeftInTarget = targetLane.connections?.some((c) => c.turnType === 'left');
      const hasRightInTarget = targetLane.connections?.some((c) => c.turnType === 'right');

      if (car.plannedTurn === 'left' && !hasLeftInCurr && hasLeftInTarget && direction === 'left') {
        utility += 85;
        reason = 'turn_align';
      } else if (car.plannedTurn === 'right' && !hasRightInCurr && hasRightInTarget && direction === 'right') {
        utility += 85;
        reason = 'turn_align';
      }
    }
  }

  const threshold = profile.laneChangeThreshold || 10;
  return {
    shouldChange: utility > threshold,
    utility,
    reason
  };
}

// Execute lane change maneuver using a smooth Quintic S-Curve in Frenet coordinates
export function executeLaneChange(
  car: Vehicle,
  targetLane: RoadSegment['lanePaths'][0],
  direction: 'left' | 'right'
) {
  const profile = ensureDriverProfile(car);
  car.turnSignal = direction;
  car.laneChangeCooldown = Math.max(2.6, 4.2 - (1.0 - profile.politeness) * 1.4);

  const smoothedTargetPts = getSmoothedLaneWaypoints(targetLane);

  // Compute current lateral position of the car relative to the NEW targetLane centerline
  // so that switching routeWaypoints to targetLane does NOT cause any discontinuity!
  const targetFrenet = projectPointToFrenet(car.x, car.y, smoothedTargetPts, 0);
  let initialOffsetFromTarget = direction === 'left' ? 24 : -24;
  if (smoothedTargetPts.length >= 2) {
    initialOffsetFromTarget = Math.max(-52, Math.min(52, targetFrenet.d));
  }

  car.currentLaneId = targetLane.laneId;
  car.routeWaypoints = smoothedTargetPts;
  car.targetWaypointIndex = Math.min(smoothedTargetPts.length - 1, targetFrenet.segmentIndex + 1);

  // Set current offset to exact current position relative to target lane, then smoothly S-curve to 0
  car.avoidanceOffset = initialOffsetFromTarget;
  const minSmoothHorizon = Math.max(95, Math.abs(initialOffsetFromTarget) * 3.8);
  const mergeHorizon = Math.max(minSmoothHorizon, Math.min(250, 60 + Math.max(35, car.speed) * (1.3 + profile.politeness * 0.35)));
  startLateralSpline(car, 0, mergeHorizon);

  car.laneChangeState = {
    targetLaneId: targetLane.laneId,
    direction,
    progress: 0,
    initialOffset: initialOffsetFromTarget,
    traveledDist: 0,
    totalDist: mergeHorizon,
    signalWarmup: 0.25 + profile.politeness * 0.25
  };
  car.aiState = 'lane_changing';
}

export interface DetectedTrafficObstacle {
  id: string;
  type: 'vehicle' | 'prop';
  x: number;
  y: number;
  distLong: number;
  distLat: number;
  signedLat: number;
  minLatSpan: number;   // Rightmost edge of obstacle (or obstacle cluster) in car's local lateral frame
  maxLatSpan: number;   // Leftmost edge of obstacle (or obstacle cluster) in car's local lateral frame
  width: number;
  length: number;
  speed: number;
  acceleration: number;
  isStationary: boolean;
  isSlow: boolean;
  isHeadOnThreat: boolean;
  isForwardCrashThreat?: boolean;
  ttc?: number;
  isParked: boolean;
  isCrashed: boolean;
  isBypassableStationary?: boolean;
}

// Scans for obstacles, stopped/slow vehicles, multi-car braking waves, solid props, and collision threats ahead
export function scanTrafficObstacles(
  car: Vehicle,
  world: GameWorld,
  vehGrid?: SpatialGrid<Vehicle>,
  propGrid?: SpatialGrid<StreetProp>
): {
  leadObstacle: DetectedTrafficObstacle | null;
  platoonBrakingObstacle: { distLong: number; speed: number; decel: number } | null;
  imminentHeadOnThreat: DetectedTrafficObstacle | null;
  imminentForwardThreat: DetectedTrafficObstacle | null;
  oncomingVehiclesInCloseProximity: boolean;
} {
  const carCos = Math.cos(car.angle);
  const carSin = Math.sin(car.angle);
  const profile = ensureDriverProfile(car);
  const road = findRoadByLaneId(world, car.currentLaneId);
  const desiredCruisePx = getVehicleCruiseSpeedPx(car, road);
  const lookaheadDist = Math.max(160, Math.min(880, 90 + car.speed * 2.1));
  const isRoundaboutRingLane = !!(car.currentLaneId && car.currentLaneId.includes('_ring_'));

  const hasRouteCurve = !!(car.routeWaypoints && car.routeWaypoints.length >= 2);
  const carFrontFrenet = hasRouteCurve
    ? projectPointToFrenet(
        car.x + carCos * (car.length * 0.5),
        car.y + carSin * (car.length * 0.5),
        car.routeWaypoints,
        car.targetWaypointIndex || 0
      )
    : null;
  let routeEndWp: Vector2D | null = null;
  let routeEndTx = carCos;
  let routeEndTy = carSin;
  if (hasRouteCurve) {
    routeEndWp = car.routeWaypoints[car.routeWaypoints.length - 1];
    const prevWp = car.routeWaypoints[car.routeWaypoints.length - 2];
    const eLen = Math.hypot(routeEndWp.x - prevWp.x, routeEndWp.y - prevWp.y) || 1;
    routeEndTx = (routeEndWp.x - prevWp.x) / eLen;
    routeEndTy = (routeEndWp.y - prevWp.y) / eLen;
  }

  let leadObstacle: DetectedTrafficObstacle | null = null;
  let minObsDist = Infinity;
  let platoonBrakingObstacle: { distLong: number; speed: number; decel: number } | null = null;
  let minPlatoonDist = Infinity;
  let imminentHeadOnThreat: DetectedTrafficObstacle | null = null;
  let imminentForwardThreat: DetectedTrafficObstacle | null = null;
  let minForwardThreatTTC = Infinity;
  let oncomingVehiclesInCloseProximity = false;

  const nearbyVehicles = vehGrid ? vehGrid.queryRadius(car.x, car.y, Math.max(420, lookaheadDist + 90)) : world.vehicles;

  const carIsGhosting = car.ghostingAlpha !== undefined && car.ghostingAlpha < 0.9;

  for (const other of nearbyVehicles) {
    if (other.id === car.id) continue;
    if (carIsGhosting) continue;
    if (other.ghostingAlpha !== undefined && other.ghostingAlpha < 0.9) continue;

    const relX = other.x - car.x;
    const relY = other.y - car.y;
    const distLong = relX * carCos + relY * carSin;
    // In Canvas 2D (+Y down), (-sin, cos) points RIGHT: signedLat > 0 is RIGHT, < 0 is LEFT
    const signedLat = relX * -carSin + relY * carCos;
    const distLat = Math.abs(signedLat);
    const aDiff = Math.abs(angleDiff(other.angle, car.angle));

    // Effective lateral half-width of 'other' accounting for its yaw angle relative to us
    const otherEffHalfW = Math.abs(Math.sin(aDiff)) * (other.length * 0.5) + Math.abs(Math.cos(aDiff)) * (other.width * 0.5);
    const otherEffHalfL = Math.abs(Math.cos(aDiff)) * (other.length * 0.5) + Math.abs(Math.sin(aDiff)) * (other.width * 0.5);

    // Curved Frenet projection for vehicles beyond immediate bumper range (prevents false blocks on bends/intersections)
    let otherFrenet: FrenetCoordinates | null = null;
    let isPastRouteEnd = false;
    let frenetLat = distLat;
    let segEffHalfW = otherEffHalfW;
    if (hasRouteCurve && carFrontFrenet) {
      otherFrenet = projectPointToFrenet(other.x, other.y, car.routeWaypoints, car.targetWaypointIndex || 0);
      const segIdx = Math.min(car.routeWaypoints.length - 2, Math.max(0, otherFrenet.segmentIndex));
      const wpA = car.routeWaypoints[segIdx];
      const wpB = car.routeWaypoints[segIdx + 1];
      const segAngle = Math.atan2(wpB.y - wpA.y, wpB.x - wpA.x);
      const aDiffSeg = Math.abs(angleDiff(other.angle, segAngle));
      segEffHalfW = Math.abs(Math.sin(aDiffSeg)) * (other.length * 0.5) + Math.abs(Math.cos(aDiffSeg)) * (other.width * 0.5);
      const segEffHalfL = Math.abs(Math.cos(aDiffSeg)) * (other.length * 0.5) + Math.abs(Math.sin(aDiffSeg)) * (other.width * 0.5);
      frenetLat = Math.abs(otherFrenet.d - (car.avoidanceOffset || 0));
      if (otherFrenet.segmentIndex >= car.routeWaypoints.length - 2 && routeEndWp) {
        const pastEndDist = (other.x - routeEndWp.x) * routeEndTx + (other.y - routeEndWp.y) * routeEndTy;
        if (pastEndDist > segEffHalfL + 8.0) {
          isPastRouteEnd = true;
        }
      }
    }

    // Check oncoming traffic on our LEFT side (-d) in close forward proximity (needed to verify if left bypass is safe)
    if (aDiff > 1.8) {
      if (hasRouteCurve && carFrontFrenet && otherFrenet) {
        const dS = otherFrenet.s - carFrontFrenet.s;
        if (!isPastRouteEnd && dS > -10 && dS < 190 + car.speed * 1.65 && otherFrenet.d < 15 && otherFrenet.d > -56) {
          oncomingVehiclesInCloseProximity = true;
        }
      } else if (distLong > -10 && distLong < 190 + car.speed * 1.65 && signedLat < 15 && signedLat > -56) {
        oncomingVehiclesInCloseProximity = true;
      }
    }

    // 1. Check imminent head-on collision threat (Уход от лобового столкновения)
    // Require actual closing motion (> 25 px/s) and actual corridor overlap along Frenet curve
    const rawHeadOnClosing = Math.max(0, car.speed) + Math.max(0, other.speed);
    const inHeadOnCorridor = (hasRouteCurve && carFrontFrenet && otherFrenet && distLong > 36)
      ? (otherFrenet.s > carFrontFrenet.s - 2 && !isPastRouteEnd && frenetLat < (car.width * 0.5 + segEffHalfW + 5.5))
      : distLat < (car.width * 0.5 + otherEffHalfW + 6.5);
    if (
      rawHeadOnClosing > 25 &&
      !(Math.abs(other.speed) < 3.0 && !other.inIntersection && (car.inIntersection || car.currentConnection)) &&
      aDiff > 1.8 && distLong > 4 && distLong < 185 && inHeadOnCorridor
    ) {
      const closingSpeed = rawHeadOnClosing;
      const netGap = Math.max(1, distLong - car.length * 0.5 - otherEffHalfL);
      const ttc = netGap / closingSpeed;
      if (ttc < 1.85) {
        imminentHeadOnThreat = {
          id: other.id,
          type: 'vehicle',
          x: other.x,
          y: other.y,
          distLong,
          distLat,
          signedLat,
          minLatSpan: signedLat - otherEffHalfW,
          maxLatSpan: signedLat + otherEffHalfW,
          width: otherEffHalfW * 2,
          length: other.length,
          speed: other.speed,
          acceleration: other.idmAcceleration || 0,
          isStationary: false,
          isSlow: false,
          isHeadOnThreat: true,
          ttc,
          isParked: false,
          isCrashed: false
        };
      }
    }

    // 2. Forward path corridor check (in our lane or directly ahead, checking curved Frenet lane beyond bumper range)
    const isDifferentLane = other.currentLaneId !== car.currentLaneId;
    const isOtherOnDifferentApproach = isRoundaboutRingLane && other.currentLaneId && !other.currentLaneId.includes('_ring_') && !other.currentConnection?.targetLaneId?.includes('_ring_');
    const pathHalfW = car.width * 0.5 + otherEffHalfW + 3.5;
    const useFrenetCorridor = hasRouteCurve && carFrontFrenet && otherFrenet && (distLong > 36 || isDifferentLane);
    const inForwardCorridor = !isOtherOnDifferentApproach && (
      useFrenetCorridor
        ? (otherFrenet!.s > carFrontFrenet!.s - 2 && !isPastRouteEnd && frenetLat < (car.width * 0.5 + segEffHalfW + 3.0))
        : distLat < pathHalfW
    );
    if (distLong > 2 && distLong < lookaheadDist && inForwardCorridor) {
      const isCrashed = isVehicleDisabledOrCrashed(other) || (other.spinoutTimer !== undefined && other.spinoutTimer > 0);
      const isHazard = other.turnSignal === 'hazard';
      const otherForwardVel = other.speed * Math.cos(aDiff);
      const isStationary = other.isParked || isCrashed || isHazard || Math.abs(other.speed) < 6;
      const isStoppedNonQueue =
        !other.inIntersection &&
        Math.abs(other.speed) < 4.0 &&
        other.aiState !== 'stopping_light' &&
        !(other as any).isQueuedForRedLight &&
        (other.stoppedYieldTimer || 0) > 2.0;
      const isBypassableStationary = other.isParked || isCrashed || isHazard || isStoppedNonQueue;
      // Fix: compare other's speed against our desired cruise speed, NOT "< 45 px/s (10 km/h)"!
      const isSlow =
        !isStationary &&
        aDiff < 0.85 &&
        other.speed < desiredCruisePx * 0.86 &&
        (car.speed - other.speed > 16 || desiredCruisePx - other.speed > 26);

      // Multi-car Platoon Brake-Wave Lookahead:
      // Detect any vehicle up to 680px ahead in our lane corridor that is braking hard, stopped, or wrecked!
      const isBrakingHardAhead =
        isStationary ||
        isCrashed ||
        (other.brakeLightsOn && (other.idmAcceleration || 0) < -95) ||
        (aDiff < 0.8 && otherForwardVel < car.speed - 55);
      if (isBrakingHardAhead && distLong < 680 && distLong < minPlatoonDist) {
        minPlatoonDist = distLong;
        platoonBrakingObstacle = {
          distLong: Math.max(1, distLong - car.length * 0.5 - otherEffHalfL),
          speed: Math.max(0, otherForwardVel),
          decel: other.idmAcceleration || (isStationary ? -300 : -150)
        };
      }

      // Check Imminent Rear-End or Cross-Obstacle Collision Threat (Уход от попутного/бокового столкновения)
      const netGap = Math.max(0.5, distLong - car.length * 0.5 - otherEffHalfL);
      const closingSpeed = car.speed - otherForwardVel;
      if (closingSpeed > 32 && netGap < 195) {
        const ttc = netGap / closingSpeed;
        const requiredDecel = (closingSpeed * closingSpeed) / (2 * netGap);
        // If stopping requires near-limit or impossible braking (> 370 px/s^2) and TTC is short
        if ((ttc < 1.75 && requiredDecel > 370) || (isStationary && ttc < 2.0 && car.speed > 95)) {
          if (ttc < minForwardThreatTTC) {
            minForwardThreatTTC = ttc;
            imminentForwardThreat = {
              id: other.id,
              type: 'vehicle',
              x: other.x,
              y: other.y,
              distLong,
              distLat,
              signedLat,
              minLatSpan: signedLat - otherEffHalfW,
              maxLatSpan: signedLat + otherEffHalfW,
              width: otherEffHalfW * 2,
              length: other.length,
              speed: Math.max(0, otherForwardVel),
              acceleration: other.idmAcceleration || 0,
              isStationary,
              isSlow,
              isHeadOnThreat: false,
              isForwardCrashThreat: true,
              ttc,
              isParked: other.isParked,
              isCrashed,
              isBypassableStationary
            };
          }
        }
      }

      if (isStationary || isSlow || other.isParked) {
        if (distLong < minObsDist) {
          minObsDist = distLong;
          leadObstacle = {
            id: other.id,
            type: 'vehicle',
            x: other.x,
            y: other.y,
            distLong,
            distLat,
            signedLat,
            minLatSpan: signedLat - otherEffHalfW,
            maxLatSpan: signedLat + otherEffHalfW,
            width: otherEffHalfW * 2,
            length: other.length,
            speed: Math.max(0, otherForwardVel),
            acceleration: other.idmAcceleration || 0,
            isStationary,
            isSlow,
            isHeadOnThreat: false,
            isParked: other.isParked,
            isCrashed,
            isBypassableStationary
          };
        }
      }
    }
  }

  // If we found a leadObstacle, expand its lateral span [minLatSpan, maxLatSpan] if there are other stationary/crashed
  // cars clustered within 90px behind/ahead of it, so the driver plans ONE clean wide bypass around the entire wreck!
  if (leadObstacle && leadObstacle.isStationary) {
    for (const other of nearbyVehicles) {
      if (other.id === car.id || other.id === leadObstacle.id) continue;
      if (Math.abs(other.speed) > 12 && !isVehicleDisabledOrCrashed(other)) continue;
      const dCluster = Math.hypot(other.x - leadObstacle.x, other.y - leadObstacle.y);
      if (dCluster < 95) {
        const relX = other.x - car.x;
        const relY = other.y - car.y;
        const sLat = relX * -carSin + relY * carCos;
        const aDiff = Math.abs(angleDiff(other.angle, car.angle));
        const effHW = Math.abs(Math.sin(aDiff)) * (other.length * 0.5) + Math.abs(Math.cos(aDiff)) * (other.width * 0.5);
        leadObstacle.minLatSpan = Math.min(leadObstacle.minLatSpan, sLat - effHW);
        leadObstacle.maxLatSpan = Math.max(leadObstacle.maxLatSpan, sLat + effHW);
      }
    }
  }

  // Also check solid street props on road (project onto curved route polyline using vehicle center so bus front overhang on curves/roundabouts never false-flags sidewalk lamps)
  const carCenterFrenet = hasRouteCurve
    ? projectPointToFrenet(car.x, car.y, car.routeWaypoints, car.targetWaypointIndex || 0)
    : null;
  const propsToCheck = propGrid ? propGrid.queryRadius(car.x, car.y, Math.min(lookaheadDist + 15, 240)) : world.props;
  for (const prop of propsToCheck) {
    const hitbox = getPropHitbox(prop);
    if (hitbox.shape === 'none' || (prop.isBroken && hitbox.isWalkableWhenBroken)) continue;

    if (hitbox.shape === 'box' && hitbox.subBoxes) {
      const cosP = Math.cos(prop.angle || 0);
      const sinP = Math.sin(prop.angle || 0);
      const propScanLimit = Math.min(lookaheadDist, 220);
      for (let si = 0; si < hitbox.subBoxes.length; si++) {
        const sub = hitbox.subBoxes[si];
        const ox = prop.x + cosP * sub.lx - sinP * sub.ly;
        const oy = prop.y + sinP * sub.lx + cosP * sub.ly;
        const pRadius = Math.max(sub.halfWidth, sub.halfHeight);
        const relX = ox - car.x;
        const relY = oy - car.y;
        const distLong = relX * carCos + relY * carSin;
        const signedLat = relX * -carSin + relY * carCos;
        const distLat = Math.abs(signedLat);
        if (distLong > 4 && distLong < propScanLimit && distLat < (car.width * 0.5 + pRadius + 3.0)) {
          if ((car.currentConnection || distLong > 24 || isRoundaboutRingLane) && hasRouteCurve && carCenterFrenet) {
            const propF = projectPointToFrenet(ox, oy, car.routeWaypoints, car.targetWaypointIndex || 0);
            if (propF.segmentIndex >= car.routeWaypoints.length - 2 && routeEndWp) {
              const pastEndDist = (ox - routeEndWp.x) * routeEndTx + (oy - routeEndWp.y) * routeEndTy;
              if (pastEndDist > pRadius + 4.0) {
                continue;
              }
            }
            const latFromTarget = Math.abs(propF.d - (car.avoidanceOffset || 0));
            const isCarOffLine = Math.abs(carCenterFrenet.d - (car.avoidanceOffset || 0)) > 10.0;
            const latFromCar = Math.abs(propF.d - carCenterFrenet.d);
            const effectiveFrenetLat = (car.currentConnection || !isCarOffLine) ? latFromTarget : Math.min(latFromTarget, latFromCar);
            if (propF.s <= carCenterFrenet.s + car.length * 0.35 || effectiveFrenetLat > (car.width * 0.5 + pRadius + 2.5)) {
              continue;
            }
          }
          if (distLong < minObsDist) {
            minObsDist = distLong;
            leadObstacle = {
              id: prop.id,
              type: 'prop',
              x: ox,
              y: oy,
              distLong,
              distLat,
              signedLat,
              minLatSpan: signedLat - pRadius,
              maxLatSpan: signedLat + pRadius,
              width: pRadius * 2,
              length: pRadius * 2,
              speed: 0,
              acceleration: 0,
              isStationary: true,
              isSlow: false,
              isHeadOnThreat: false,
              isParked: false,
              isCrashed: false
            };
          }
        }
      }
      continue;
    }

    const pRadius = hitbox.shape === 'circle' ? (hitbox.radius || 6) : Math.max(hitbox.halfWidth || 10, hitbox.halfHeight || 10);

    const relX = prop.x - car.x;
    const relY = prop.y - car.y;
    const distLong = relX * carCos + relY * carSin;
    const signedLat = relX * -carSin + relY * carCos;
    const distLat = Math.abs(signedLat);
    const propScanLimit = Math.min(lookaheadDist, 220);

    if (distLong > 4 && distLong < propScanLimit && distLat < (car.width * 0.5 + pRadius + 3.0)) {
      if ((car.currentConnection || distLong > 24 || isRoundaboutRingLane) && hasRouteCurve && carCenterFrenet) {
        const propF = projectPointToFrenet(prop.x, prop.y, car.routeWaypoints, car.targetWaypointIndex || 0);
        if (propF.segmentIndex >= car.routeWaypoints.length - 2 && routeEndWp) {
          const pastEndDist = (prop.x - routeEndWp.x) * routeEndTx + (prop.y - routeEndWp.y) * routeEndTy;
          if (pastEndDist > pRadius + 4.0) {
            continue;
          }
        }
        const latFromTarget = Math.abs(propF.d - (car.avoidanceOffset || 0));
        const isCarOffLine = Math.abs(carCenterFrenet.d - (car.avoidanceOffset || 0)) > 10.0;
        const latFromCar = Math.abs(propF.d - carCenterFrenet.d);
        const effectiveFrenetLat = (car.currentConnection || !isCarOffLine) ? latFromTarget : Math.min(latFromTarget, latFromCar);
        if (propF.s <= carCenterFrenet.s + car.length * 0.35 || effectiveFrenetLat > (car.width * 0.5 + pRadius + 2.5)) {
          continue;
        }
      }
      if (distLong < minObsDist) {
        minObsDist = distLong;
        leadObstacle = {
          id: prop.id,
          type: 'prop',
          x: prop.x,
          y: prop.y,
          distLong,
          distLat,
          signedLat,
          minLatSpan: signedLat - pRadius,
          maxLatSpan: signedLat + pRadius,
          width: pRadius * 2,
          length: pRadius * 2,
          speed: 0,
          acceleration: 0,
          isStationary: true,
          isSlow: false,
          isHeadOnThreat: false,
          isParked: false,
          isCrashed: false
        };
      }
    }
  }

  return {
    leadObstacle,
    platoonBrakingObstacle,
    imminentHeadOnThreat,
    imminentForwardThreat,
    oncomingVehiclesInCloseProximity
  };
}

// Checks if the planned lateral bypass path is clear of oncoming vehicles over the full passing horizon
// Note: lateralOffset < 0 = LEFT (into oncoming lane in Canvas 2D), lateralOffset > 0 = RIGHT (toward shoulder)
export function isOncomingConflictWithOffset(
  car: Vehicle,
  lateralOffset: number,
  world: GameWorld,
  vehGrid?: SpatialGrid<Vehicle>
): boolean {
  if (lateralOffset >= -2) return false; // Rightward or tiny shift stays inside own lane / shoulder
  const carCos = Math.cos(car.angle);
  const carSin = Math.sin(car.angle);
  const myPassSpeed = Math.max(45, car.speed);
  const scanRadius = Math.max(320, 180 + myPassSpeed * 1.8);
  const nearbyVehicles = vehGrid ? vehGrid.queryRadius(car.x, car.y, scanRadius) : world.vehicles;

  const hasRoute = !!(car.routeWaypoints && car.routeWaypoints.length >= 2);
  const carF = hasRoute ? projectPointToFrenet(car.x, car.y, car.routeWaypoints, car.targetWaypointIndex || 0) : null;

  for (const other of nearbyVehicles) {
    if (other.id === car.id || other.isParked) continue;
    if (other.ghostingAlpha !== undefined && other.ghostingAlpha < 0.9) continue;
    const aDiff = Math.abs(angleDiff(other.angle, car.angle));
    if (aDiff < 1.7) continue; // Not oncoming

    const relX = other.x - car.x;
    const relY = other.y - car.y;
    let distLong = relX * carCos + relY * carSin;
    let signedLat = relX * -carSin + relY * carCos;

    if (hasRoute && carF) {
      const otherF = projectPointToFrenet(other.x, other.y, car.routeWaypoints, car.targetWaypointIndex || 0);
      distLong = otherF.s - carF.s;
      signedLat = otherF.d;
    }

    const closingVel = myPassSpeed + Math.max(25, other.speed);
    // Required longitudinal clearance for a ~2.1s bypass maneuver
    const requiredClearLong = Math.max(150, closingVel * 2.1);
    if (distLong <= -15 || distLong > requiredClearLong) continue;

    const combinedHalfW = (car.width + other.width) * 0.5 + 5.0;

    // Oncoming traffic is on our LEFT (signedLat < 0); conflict if inside lateral strip [lateralOffset - combinedHalfW, combinedHalfW]
    if (signedLat < combinedHalfW && signedLat > (lateralOffset - combinedHalfW)) {
      return true;
    }
  }

  return false;
}

// Checks if the planned lateral bypass path is clear of buildings, solid props, and parallel vehicles
export function isBypassCorridorClear(
  car: Vehicle,
  lateralOffset: number,
  world: GameWorld,
  propGrid?: SpatialGrid<StreetProp>,
  vehGrid?: SpatialGrid<Vehicle>,
  ignoreObstacleId?: string | null
): boolean {
  const carCos = Math.cos(car.angle);
  const carSin = Math.sin(car.angle);
  const normX = -carSin;
  const normY = carCos;

  // Pre-filter buildings within probe envelope once instead of iterating all buildings 4 times
  const nearBuildings = [];
  if (world && world.buildings) {
    const envR = 125 + Math.abs(lateralOffset);
    const minBx = car.x - envR;
    const maxBx = car.x + envR;
    const minBy = car.y - envR;
    const maxBy = car.y + envR;
    for (let bi = 0; bi < world.buildings.length; bi++) {
      const bld = world.buildings[bi];
      if (bld.x + bld.width + 8 >= minBx && bld.x - 8 <= maxBx && bld.y + bld.height + 8 >= minBy && bld.y - 8 <= maxBy) {
        nearBuildings.push(bld);
      }
    }
  }

  const hasRoute = !!(car.routeWaypoints && car.routeWaypoints.length >= 2);
  const carF = hasRoute ? projectPointToFrenet(car.x, car.y, car.routeWaypoints, car.targetWaypointIndex || 0) : null;

  const samplePointAtForwardArc = (forwardArc: number): { x: number; y: number } => {
    if (!hasRoute || !carF) {
      return {
        x: car.x + carCos * forwardArc + normX * lateralOffset,
        y: car.y + carSin * forwardArc + normY * lateralOffset
      };
    }
    const wps = car.routeWaypoints;
    let rem = forwardArc;
    let seg = Math.min(wps.length - 2, Math.max(0, carF.segmentIndex));
    // Find initial offset along current segment
    const pA0 = wps[seg];
    const pB0 = wps[seg + 1];
    const dx0 = pB0.x - pA0.x;
    const dy0 = pB0.y - pA0.y;
    const len0 = Math.hypot(dx0, dy0) || 1;
    let t = Math.max(0, Math.min(1, ((car.x - pA0.x) * dx0 + (car.y - pA0.y) * dy0) / (len0 * len0)));
    let curX = pA0.x + dx0 * t;
    let curY = pA0.y + dy0 * t;
    let tx = dx0 / len0;
    let ty = dy0 / len0;

    while (rem > 0 && seg < wps.length - 1) {
      const pEnd = wps[seg + 1];
      const sdx = pEnd.x - curX;
      const sdy = pEnd.y - curY;
      const segRem = Math.hypot(sdx, sdy);
      if (segRem >= rem && segRem > 0.001) {
        tx = sdx / segRem;
        ty = sdy / segRem;
        curX += tx * rem;
        curY += ty * rem;
        rem = 0;
        break;
      }
      rem -= segRem;
      curX = pEnd.x;
      curY = pEnd.y;
      if (seg < wps.length - 2) {
        seg++;
        const nNext = wps[seg + 1];
        const ndx = nNext.x - curX;
        const ndy = nNext.y - curY;
        const nLen = Math.hypot(ndx, ndy) || 1;
        tx = ndx / nLen;
        ty = ndy / nLen;
      } else {
        curX += tx * rem;
        curY += ty * rem;
        break;
      }
    }
    const curveNormX = -ty;
    const curveNormY = tx;
    return {
      x: curX + curveNormX * lateralOffset,
      y: curY + curveNormY * lateralOffset
    };
  };

  const probeDistances = [12, 36, 68, 105];
  for (const forwardDist of probeDistances) {
    const pt = samplePointAtForwardArc(forwardDist);
    const px = pt.x;
    const py = pt.y;

    const bldMargin = car.width * 0.5 + 8.5;
    for (let bi = 0; bi < nearBuildings.length; bi++) {
      const bld = nearBuildings[bi];
      if (px >= bld.x - bldMargin && px <= bld.x + bld.width + bldMargin &&
          py >= bld.y - bldMargin && py <= bld.y + bld.height + bldMargin) {
        return false;
      }
    }

    const propsNear = propGrid ? propGrid.queryRadius(px, py, 28) : (world?.props || []);
    const extraSwingPad = car.length > 55 ? 6.5 : 3.5;
    for (const prop of propsNear) {
      if (prop.id === ignoreObstacleId) continue;
      const hitbox = getPropHitbox(prop);
      if (hitbox.shape === 'none' || (prop.isBroken && hitbox.isWalkableWhenBroken)) continue;
      if (hitbox.shape === 'box' && hitbox.subBoxes) {
        const cosP = Math.cos(prop.angle || 0);
        const sinP = Math.sin(prop.angle || 0);
        for (let si = 0; si < hitbox.subBoxes.length; si++) {
          const sub = hitbox.subBoxes[si];
          const sx = prop.x + cosP * sub.lx - sinP * sub.ly;
          const sy = prop.y + sinP * sub.lx + cosP * sub.ly;
          const sr = Math.max(sub.halfWidth, sub.halfHeight);
          if (Math.hypot(px - sx, py - sy) < sr + car.width * 0.5 + extraSwingPad) {
            return false;
          }
        }
        continue;
      }
      const pr = hitbox.shape === 'circle' ? (hitbox.radius || 6) : Math.max(hitbox.halfWidth || 8, hitbox.halfHeight || 8);
      if (Math.hypot(px - prop.x, py - prop.y) < pr + car.width * 0.5 + extraSwingPad) {
        return false;
      }
    }
  }

  // Also verify no other vehicle is right alongside us in that lateral strip
  const nearbyVehs = vehGrid ? vehGrid.queryRadius(car.x, car.y, 130) : world.vehicles;
  for (const other of nearbyVehs) {
    if (other.id === car.id || other.id === ignoreObstacleId) continue;
    if (other.ghostingAlpha !== undefined && other.ghostingAlpha < 0.9) continue;
    const relX = other.x - car.x;
    const relY = other.y - car.y;
    let dLong = relX * carCos + relY * carSin;
    let sLat = relX * normX + relY * normY;
    if (hasRoute && carF) {
      const oF = projectPointToFrenet(other.x, other.y, car.routeWaypoints, car.targetWaypointIndex || 0);
      dLong = oF.s - carF.s;
      sLat = oF.d;
    }
    const lMargin = (car.length + other.length) * 0.5 + 10;
    const wMargin = (car.width + other.width) * 0.5 + 4.5;
    if (dLong > -lMargin * 0.7 && dLong < lMargin + 35 && Math.abs(sLat - lateralOffset) < wMargin) {
      return false;
    }
  }

  return true;
}

/**
 * Evaluates multiple lateral escape corridors (right shoulder/lane, left lane/bypass)
 * to find a physically clear trajectory that avoids an imminent collision threat.
 */
export function findBestEscapeCorridor(
  car: Vehicle,
  threat: DetectedTrafficObstacle,
  world: GameWorld,
  vehGrid?: SpatialGrid<Vehicle>,
  propGrid?: SpatialGrid<StreetProp>
): number | null {
  const myHalfW = car.width * 0.5;
  const clearanceBuffer = 6.5;

  // In Canvas 2D (-sin, cos): positive = RIGHT (shoulder), negative = LEFT (oncoming/left lane)
  const neededRightOffset = Math.max(14.0, threat.maxLatSpan + myHalfW + clearanceBuffer);
  const neededLeftOffset = Math.min(-14.0, threat.minLatSpan - myHalfW - clearanceBuffer);

  // Candidate escape offsets ordered by preference:
  // For head-on threats, strongly prefer swerving right (+, towards shoulder, away from oncoming lane).
  // For forward rear-end threats, prefer whichever side requires less steering deflection first.
  const candidates: number[] = [];
  if (threat.isHeadOnThreat) {
    candidates.push(
      Math.min(34, neededRightOffset),
      Math.min(38, neededRightOffset + 6),
      Math.max(-34, neededLeftOffset)
    );
  } else {
    const rightDeflection = Math.abs(neededRightOffset - (car.avoidanceOffset || 0));
    const leftDeflection = Math.abs(neededLeftOffset - (car.avoidanceOffset || 0));
    if (rightDeflection <= leftDeflection + 4) {
      candidates.push(
        Math.min(36, neededRightOffset),
        Math.max(-36, neededLeftOffset),
        Math.min(40, neededRightOffset + 6),
        Math.max(-40, neededLeftOffset - 6)
      );
    } else {
      candidates.push(
        Math.max(-36, neededLeftOffset),
        Math.min(36, neededRightOffset),
        Math.max(-40, neededLeftOffset - 6),
        Math.min(40, neededRightOffset + 6)
      );
    }
  }

  for (const candOffset of candidates) {
    // Check if candidate offset actually clears the threat box
    if (candOffset + myHalfW > threat.minLatSpan - 2.0 && candOffset - myHalfW < threat.maxLatSpan + 2.0) {
      continue;
    }
    if (candOffset < -4 && isOncomingConflictWithOffset(car, candOffset, world, vehGrid)) {
      continue;
    }
    if (isBypassCorridorClear(car, candOffset, world, propGrid, vehGrid, threat.id)) {
      return candOffset;
    }
  }

  return null;
}

function findStopLineForConnection(
  inter: Intersection,
  conn: { stopLineId?: string; stopLineDirection?: 'north' | 'south' | 'east' | 'west' }
): Intersection['stopLines'][number] | undefined {
  if (!inter.stopLines || inter.stopLines.length === 0) return undefined;
  if (conn.stopLineId) {
    const byArm = inter.stopLines.find((sl) => sl.armId === conn.stopLineId);
    if (byArm) return byArm;
  }
  if (conn.stopLineDirection) {
    return inter.stopLines.find((sl) => sl.direction === conn.stopLineDirection);
  }
  return undefined;
}

// Update traffic lights and pedestrian signals with adaptive actuation & anti-gridlock modulation
export function updateTrafficLights(intersections: Intersection[], dt: number, world?: GameWorld) {
  for (const inter of intersections) {
    if (!inter.hasLights) {
      // Uncontrolled intersections: force all stop lines to green and crosswalks to walk
      for (const line of inter.stopLines || []) {
        line.lightState = 'green';
      }
      for (const cw of inter.crosswalks || []) {
        cw.pedestrianSignal = 'walk';
      }
      continue;
    }

    if (!inter.phases || inter.phases.length === 0) continue;
    if (inter.currentPhaseIndex < 0 || inter.currentPhaseIndex >= inter.phases.length) {
      inter.currentPhaseIndex = 0;
    }
    inter.phaseTimer += dt;
    const currentPhase = inter.phases[inter.currentPhaseIndex];
    if (!currentPhase) continue;

    // Handle Signal Lost (Flashing Yellow Mode)
    if (inter.isSignalLost) {
      const isFlashOn = Math.floor(performance.now() / 500) % 2 === 0;
      const flashState = isFlashOn ? 'yellow' : 'off';
      for (const line of inter.stopLines || []) {
        line.lightState = flashState;
      }
      for (const cw of inter.crosswalks || []) {
        cw.pedestrianSignal = 'wait';
      }
      continue;
    }

    // ADAPTIVE PHASE TIMING & TRAFFIC PRESSURE MODULATION (orthogonal 2-axis signal groups only)
    let effectiveDuration = currentPhase.duration;
    const isMultiAxisPhase = Boolean(currentPhase.armStates && inter.phases.length > 8);
    const isMainGreen = currentPhase.nsState === 'green' || currentPhase.ewState === 'green';

    if (world && !isMultiAxisPhase && isMainGreen && inter.phaseTimer > 3.5) {
      // Count approaching / waiting vehicles per direction
      let nsWaitingCount = 0;
      let ewWaitingCount = 0;
      let nsMovingApproaching = 0;
      let ewMovingApproaching = 0;
      let exitBlocked = false;

      const interBoxW = inter.width + 160;
      const interBoxH = inter.height + 160;

      for (const v of world.vehicles) {
        if (v.isParked || v.isPlayerControlled) continue;
        const dx = v.x - inter.x;
        const dy = v.y - inter.y;
        if (Math.abs(dx) < interBoxW && Math.abs(dy) < interBoxH) {
          const isNS = Math.abs(Math.cos(v.angle)) < 0.6; // heading north/south
          if (v.speed < 4.0) {
            if (isNS) nsWaitingCount++;
            else ewWaitingCount++;
          } else {
            if (isNS) nsMovingApproaching++;
            else ewMovingApproaching++;
          }
        }
      }

      const greenIsNS = currentPhase.nsState === 'green';
      const greenApproaching = greenIsNS ? nsMovingApproaching : ewMovingApproaching;
      const crossWaiting = greenIsNS ? ewWaitingCount : nsWaitingCount;

      // 1. Early Green Cut: No traffic on current green approach, but opposing approach is queued
      if (greenApproaching === 0 && crossWaiting > 0 && inter.phaseTimer > 3.8) {
        effectiveDuration = inter.phaseTimer; // Trigger smooth yellow transition
        trafficDiagnostics.adaptivePhaseSwitches++;
      }
      // 2. Platoon Extension: Active moving platoon crossing on green -> extend up to 24s
      else if (greenApproaching >= 2 && inter.phaseTimer < 24.0) {
        effectiveDuration = Math.max(currentPhase.duration, inter.phaseTimer + 3.0);
      }
    }

    if (inter.phaseTimer >= effectiveDuration) {
      inter.phaseTimer = 0;
      inter.currentPhaseIndex = (inter.currentPhaseIndex + 1) % inter.phases.length;
      const nextPhase = inter.phases[inter.currentPhaseIndex];
      if (nextPhase) {
        trafficDiagnostics.log(
          'light',
          `${inter.id.toUpperCase()}: Phase -> NS ${nextPhase.nsState.toUpperCase()} | EW ${nextPhase.ewState.toUpperCase()}`,
          undefined,
          inter.id
        );
      }
    }

    const phase = inter.phases[inter.currentPhaseIndex] || currentPhase;
    if (!phase) continue;

    // Vehicle stop lines (prefer exact per-arm state for 5/6-way, Y-fork & skewed OSM intersections)
    for (const line of inter.stopLines || []) {
      const armState = line.armId && phase.armStates ? phase.armStates[line.armId] : undefined;
      if (armState) {
        line.lightState = armState;
      } else if (line.direction === 'north' || line.direction === 'south') {
        line.lightState = phase.nsState;
      } else {
        line.lightState = phase.ewState;
      }
    }

    // Pedestrian crosswalk signals:
    // Crosswalk is safe to walk ONLY when vehicles approaching that arm have RED and another arm has GREEN
    const anyArmGreen = phase.armStates
      ? Object.values(phase.armStates).some((s) => s === 'green' || s === 'green_flashing')
      : (phase.nsState === 'green' || phase.nsState === 'green_flashing' || phase.ewState === 'green' || phase.ewState === 'green_flashing');
    for (const cw of inter.crosswalks || []) {
      const armState = cw.armId && phase.armStates ? phase.armStates[cw.armId] : undefined;
      if (armState) {
        cw.pedestrianSignal = armState === 'red' && anyArmGreen ? 'walk' : 'wait';
      } else if (cw.direction === 'north' || cw.direction === 'south') {
        cw.pedestrianSignal = phase.nsState === 'red' && (phase.ewState === 'green' || phase.ewState === 'green_flashing') ? 'walk' : 'wait';
      } else {
        cw.pedestrianSignal = phase.ewState === 'red' && (phase.nsState === 'green' || phase.nsState === 'green_flashing') ? 'walk' : 'wait';
      }
    }
  }
}

// --- SMOOTH SPLINE PATH CACHE & CONTINUOUS FRENET TRACKER ---
const smoothedLanePathCache = new WeakMap<
  RoadSegment['lanePaths'][0],
  { srcLen: number; fx: number; fy: number; lx: number; ly: number; pts: Vector2D[] }
>();
const smoothedConnPathCache = new WeakMap<
  object,
  { srcLen: number; fx: number; fy: number; lx: number; ly: number; pts: Vector2D[] }
>();
const smoothedPolylineSet = new WeakSet<Vector2D[]>();

function dedupeWaypoints(pts: Vector2D[], minSep: number = 0.5): Vector2D[] {
  if (!pts || pts.length === 0) return [];
  if (pts.length === 1) return [{ x: pts[0].x, y: pts[0].y }];
  const out: Vector2D[] = [{ x: pts[0].x, y: pts[0].y }];
  const minSepSq = minSep * minSep;
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = out[out.length - 1];
    const p = pts[i];
    if (distSq(prev.x, prev.y, p.x, p.y) >= minSepSq) {
      out.push({ x: p.x, y: p.y });
    }
  }
  const last = pts[pts.length - 1];
  const prev = out[out.length - 1];
  if (distSq(prev.x, prev.y, last.x, last.y) < minSepSq && out.length > 1) {
    out[out.length - 1] = { x: last.x, y: last.y };
  } else if (distSq(prev.x, prev.y, last.x, last.y) >= 1e-4) {
    out.push({ x: last.x, y: last.y });
  }
  return out;
}

function evalCentripetalCatmullRom(
  p0: Vector2D,
  p1: Vector2D,
  p2: Vector2D,
  p3: Vector2D,
  samples: number,
  out: Vector2D[]
) {
  const alpha = 0.5;
  const d01 = Math.max(1e-3, Math.pow(Math.hypot(p1.x - p0.x, p1.y - p0.y), alpha));
  const d12 = Math.max(1e-3, Math.pow(Math.hypot(p2.x - p1.x, p2.y - p1.y), alpha));
  const d23 = Math.max(1e-3, Math.pow(Math.hypot(p3.x - p2.x, p3.y - p2.y), alpha));

  const t0 = 0;
  const t1 = t0 + d01;
  const t2 = t1 + d12;
  const t3 = t2 + d23;

  for (let s = 1; s <= samples; s++) {
    const t = t1 + (t2 - t1) * (s / samples);
    const a1x = ((t1 - t) / (t1 - t0)) * p0.x + ((t - t0) / (t1 - t0)) * p1.x;
    const a1y = ((t1 - t) / (t1 - t0)) * p0.y + ((t - t0) / (t1 - t0)) * p1.y;
    const a2x = ((t2 - t) / (t2 - t1)) * p1.x + ((t - t1) / (t2 - t1)) * p2.x;
    const a2y = ((t2 - t) / (t2 - t1)) * p1.y + ((t - t1) / (t2 - t1)) * p2.y;
    const a3x = ((t3 - t) / (t3 - t2)) * p2.x + ((t - t2) / (t3 - t2)) * p3.x;
    const a3y = ((t3 - t) / (t3 - t2)) * p2.y + ((t - t2) / (t3 - t2)) * p3.y;

    const b1x = ((t2 - t) / (t2 - t0)) * a1x + ((t - t0) / (t2 - t0)) * a2x;
    const b1y = ((t2 - t) / (t2 - t0)) * a1y + ((t - t0) / (t2 - t0)) * a2y;
    const b2x = ((t3 - t) / (t3 - t1)) * a2x + ((t - t1) / (t3 - t1)) * a3x;
    const b2y = ((t3 - t) / (t3 - t1)) * a2y + ((t - t1) / (t3 - t1)) * a3y;

    const cx = ((t2 - t) / (t2 - t1)) * b1x + ((t - t1) / (t2 - t1)) * b2x;
    const cy = ((t2 - t) / (t2 - t1)) * b1y + ((t - t1) / (t2 - t1)) * b2y;
    out.push({ x: cx, y: cy });
  }
}

function resamplePolylineArcLength(pts: Vector2D[], stepPx: number): Vector2D[] {
  if (pts.length <= 2) return pts.map((p) => ({ x: p.x, y: p.y }));
  let totalLen = 0;
  for (let i = 1; i < pts.length; i++) {
    totalLen += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  if (totalLen < stepPx * 1.5) {
    return pts.map((p) => ({ x: p.x, y: p.y }));
  }

  const numSegs = Math.max(2, Math.round(totalLen / stepPx));
  const actualStep = totalLen / numSegs;
  const resampled: Vector2D[] = [{ x: pts[0].x, y: pts[0].y }];

  let targetS = actualStep;
  let accumS = 0;
  let i = 1;

  while (i < pts.length && resampled.length < numSegs) {
    const pA = pts[i - 1];
    const pB = pts[i];
    const segLen = Math.hypot(pB.x - pA.x, pB.y - pA.y);
    if (accumS + segLen >= targetS && segLen > 1e-4) {
      const t = (targetS - accumS) / segLen;
      resampled.push({
        x: pA.x + (pB.x - pA.x) * t,
        y: pA.y + (pB.y - pA.y) * t
      });
      targetS += actualStep;
    } else {
      accumS += segLen;
      i++;
    }
  }

  const last = pts[pts.length - 1];
  const prev = resampled[resampled.length - 1];
  if (distSq(prev.x, prev.y, last.x, last.y) < 1.0 && resampled.length > 1) {
    resampled[resampled.length - 1] = { x: last.x, y: last.y };
  } else {
    resampled.push({ x: last.x, y: last.y });
  }
  return resampled;
}

function relaxInteriorCurve(pts: Vector2D[], iterations: number = 2): Vector2D[] {
  if (pts.length < 5) return pts;
  let cur = pts;
  for (let it = 0; it < iterations; it++) {
    const next: Vector2D[] = new Array(cur.length);
    next[0] = cur[0];
    next[cur.length - 1] = cur[cur.length - 1];
    for (let i = 1; i < cur.length - 1; i++) {
      // Keep near-endpoints lightly constrained so C1 end-tangents are preserved
      const w = (i === 1 || i === cur.length - 2) ? 0.14 : 0.25;
      next[i] = {
        x: cur[i].x * (1 - 2 * w) + (cur[i - 1].x + cur[i + 1].x) * w,
        y: cur[i].y * (1 - 2 * w) + (cur[i - 1].y + cur[i + 1].y) * w
      };
    }
    cur = next;
  }
  return cur;
}

function buildSmoothArcLengthPolyline(
  rawPts: Vector2D[],
  stepPx: number = 10,
  startTan?: Vector2D,
  endTan?: Vector2D
): Vector2D[] {
  const pts = dedupeWaypoints(rawPts, 0.5);
  if (pts.length < 2) {
    smoothedPolylineSet.add(pts);
    return pts;
  }

  // Validate supplied boundary tangents against raw chord direction so mismatched junctions never loop
  let validStartTan = startTan;
  if (validStartTan) {
    const d0x = pts[1].x - pts[0].x;
    const d0y = pts[1].y - pts[0].y;
    const d0 = Math.hypot(d0x, d0y);
    if (d0 > 0.5) {
      const dot = (d0x / d0) * validStartTan.x + (d0y / d0) * validStartTan.y;
      if (dot < 0.65) validStartTan = undefined;
    }
  }
  let validEndTan = endTan;
  if (validEndTan) {
    const n = pts.length;
    const dLx = pts[n - 1].x - pts[n - 2].x;
    const dLy = pts[n - 1].y - pts[n - 2].y;
    const dL = Math.hypot(dLx, dLy);
    if (dL > 0.5) {
      const dot = (dLx / dL) * validEndTan.x + (dLy / dL) * validEndTan.y;
      if (dot < 0.65) validEndTan = undefined;
    }
  }

  if (pts.length === 2) {
    const dx = pts[1].x - pts[0].x;
    const dy = pts[1].y - pts[0].y;
    const len = Math.hypot(dx, dy);
    if (len < 1) {
      smoothedPolylineSet.add(pts);
      return pts;
    }
    const dirX = dx / len;
    const dirY = dy / len;
    const sDot = validStartTan ? dirX * validStartTan.x + dirY * validStartTan.y : 1;
    const eDot = validEndTan ? dirX * validEndTan.x + dirY * validEndTan.y : 1;
    if (sDot > 0.996 && eDot > 0.996) {
      smoothedPolylineSet.add(pts);
      return pts;
    }
    const sT = validStartTan || { x: dirX, y: dirY };
    const eT = validEndTan || { x: dirX, y: dirY };
    const handle = len * 0.42;
    const p0 = pts[0];
    const p1 = { x: p0.x + sT.x * handle, y: p0.y + sT.y * handle };
    const p3 = pts[1];
    const p2 = { x: p3.x - eT.x * handle, y: p3.y - eT.y * handle };
    const steps = Math.max(8, Math.ceil(len / 4));
    const dense: Vector2D[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      const mt2 = mt * mt;
      const t2 = t * t;
      dense.push({
        x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
        y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y
      });
    }
    const out = resamplePolylineArcLength(dense, stepPx);
    smoothedPolylineSet.add(out);
    return out;
  }

  // Check if polyline is already straight (< 0.85 deg interior bends & aligned with tangents)
  let maxBend = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const a1 = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
    const a2 = Math.atan2(pts[i + 1].y - pts[i].y, pts[i + 1].x - pts[i].x);
    const b = Math.abs(angleDiff(a2, a1));
    if (b > maxBend) maxBend = b;
  }
  if (maxBend < 0.015) {
    const firstDirX = pts[1].x - pts[0].x;
    const firstDirY = pts[1].y - pts[0].y;
    const fLen = Math.hypot(firstDirX, firstDirY) || 1;
    const sDot = validStartTan ? (firstDirX / fLen) * validStartTan.x + (firstDirY / fLen) * validStartTan.y : 1;
    const eDot = validEndTan ? (firstDirX / fLen) * validEndTan.x + (firstDirY / fLen) * validEndTan.y : 1;
    if (sDot > 0.996 && eDot > 0.996) {
      smoothedPolylineSet.add(pts);
      return pts;
    }
  }

  // Sharp 3-point L-corner fillet (converts coarse [start, corner, end] into smooth tangent-matched quarter arc)
  if (pts.length === 3 && maxBend > 0.22) {
    const a = pts[0];
    const corner = pts[1];
    const b = pts[2];
    const d1 = Math.hypot(corner.x - a.x, corner.y - a.y);
    const d2 = Math.hypot(b.x - corner.x, b.y - corner.y);
    const k = 0.5523; // Circular cubic Bezier handle ratio
    const sT = validStartTan || { x: (corner.x - a.x) / Math.max(1e-3, d1), y: (corner.y - a.y) / Math.max(1e-3, d1) };
    const eT = validEndTan || { x: (b.x - corner.x) / Math.max(1e-3, d2), y: (b.y - corner.y) / Math.max(1e-3, d2) };
    const p1 = { x: a.x + sT.x * (d1 * k), y: a.y + sT.y * (d1 * k) };
    const p2 = { x: b.x - eT.x * (d2 * k), y: b.y - eT.y * (d2 * k) };
    const approxLen = d1 + d2;
    const steps = Math.max(10, Math.ceil(approxLen / 4));
    const dense: Vector2D[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const mt = 1 - t;
      const mt2 = mt * mt;
      const t2 = t * t;
      dense.push({
        x: mt2 * mt * a.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * b.x,
        y: mt2 * mt * a.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * b.y
      });
    }
    const out = resamplePolylineArcLength(dense, stepPx);
    smoothedPolylineSet.add(out);
    return out;
  }

  // General N >= 3 Centripetal Catmull-Rom with optional tangent clamping
  const n = pts.length;
  const dFirst = Math.max(4, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
  const dLast = Math.max(4, Math.hypot(pts[n - 1].x - pts[n - 2].x, pts[n - 1].y - pts[n - 2].y));

  const pMinus1 = validStartTan
    ? { x: pts[0].x - validStartTan.x * dFirst, y: pts[0].y - validStartTan.y * dFirst }
    : { x: pts[0].x - (pts[1].x - pts[0].x), y: pts[0].y - (pts[1].y - pts[0].y) };
  const pPlusN = validEndTan
    ? { x: pts[n - 1].x + validEndTan.x * dLast, y: pts[n - 1].y + validEndTan.y * dLast }
    : { x: pts[n - 1].x + (pts[n - 1].x - pts[n - 2].x), y: pts[n - 1].y + (pts[n - 1].y - pts[n - 2].y) };

  const dense: Vector2D[] = [{ x: pts[0].x, y: pts[0].y }];
  for (let i = 0; i < n - 1; i++) {
    const q0 = i === 0 ? pMinus1 : pts[i - 1];
    const q1 = pts[i];
    const q2 = pts[i + 1];
    const q3 = i + 2 < n ? pts[i + 2] : pPlusN;
    const spanLen = Math.hypot(q2.x - q1.x, q2.y - q1.y);
    const subSamples = Math.max(3, Math.min(18, Math.ceil(spanLen / 4)));
    evalCentripetalCatmullRom(q0, q1, q2, q3, subSamples, dense);
  }

  const uniformDense = resamplePolylineArcLength(dense, Math.max(4, stepPx * 0.45));
  // Preserve tight corner apexes (avoid Laplacian shrinkage that pulls turning cars onto curbs/poles)
  const shouldRelax = pts.length > 8 && maxBend < 0.45;
  const relaxed = shouldRelax ? relaxInteriorCurve(uniformDense, 1) : uniformDense;
  const out = resamplePolylineArcLength(relaxed, stepPx);
  smoothedPolylineSet.add(out);
  return out;
}

function getSmoothedLaneWaypoints(lane: RoadSegment['lanePaths'][0]): Vector2D[] {
  const raw = lane.waypoints;
  if (!raw || raw.length < 2) return raw || [];
  const f = raw[0];
  const l = raw[raw.length - 1];
  const cached = smoothedLanePathCache.get(lane);
  if (
    cached &&
    cached.srcLen === raw.length &&
    cached.fx === f.x &&
    cached.fy === f.y &&
    cached.lx === l.x &&
    cached.ly === l.y
  ) {
    smoothedPolylineSet.add(cached.pts);
    return cached.pts;
  }
  const smoothed = buildSmoothArcLengthPolyline(raw, 12);
  smoothedLanePathCache.set(lane, { srcLen: raw.length, fx: f.x, fy: f.y, lx: l.x, ly: l.y, pts: smoothed });
  return smoothed;
}

function getSmoothedConnectionWaypoints(
  world: GameWorld,
  conn: RoadSegment['lanePaths'][0]['connections'][0],
  sourceLane?: RoadSegment['lanePaths'][0] | null
): Vector2D[] {
  const raw = conn.pathWaypoints;
  if (!raw || raw.length < 2) return raw || [];
  const f = raw[0];
  const l = raw[raw.length - 1];
  const cached = smoothedConnPathCache.get(conn);
  if (
    cached &&
    cached.srcLen === raw.length &&
    cached.fx === f.x &&
    cached.fy === f.y &&
    cached.lx === l.x &&
    cached.ly === l.y
  ) {
    smoothedPolylineSet.add(cached.pts);
    return cached.pts;
  }

  let startTan: Vector2D | undefined;
  if (sourceLane && sourceLane.waypoints && sourceLane.waypoints.length >= 2) {
    const sw = sourceLane.waypoints;
    const pA = sw[sw.length - 2];
    const pB = sw[sw.length - 1];
    const d = Math.hypot(pB.x - pA.x, pB.y - pA.y);
    if (d > 0.5) startTan = { x: (pB.x - pA.x) / d, y: (pB.y - pA.y) / d };
  }

  let endTan: Vector2D | undefined;
  const targetLane = findLaneById(world, conn.targetLaneId);
  if (targetLane && targetLane.waypoints && targetLane.waypoints.length >= 2) {
    const tw = targetLane.waypoints;
    const pA = tw[0];
    const pB = tw[1];
    const d = Math.hypot(pB.x - pA.x, pB.y - pA.y);
    if (d > 0.5) endTan = { x: (pB.x - pA.x) / d, y: (pB.y - pA.y) / d };
  }

  const smoothed = buildSmoothArcLengthPolyline(raw, 10, startTan, endTan);
  smoothedConnPathCache.set(conn, { srcLen: raw.length, fx: f.x, fy: f.y, lx: l.x, ly: l.y, pts: smoothed });
  return smoothed;
}

function ensureCarSmoothedRoute(car: Vehicle, world: GameWorld) {
  if (!car.routeWaypoints || car.routeWaypoints.length < 2) return;
  if (smoothedPolylineSet.has(car.routeWaypoints)) return;

  let nextRoute: Vector2D[] | null = null;
  if ((car as any).isFireDispatch) {
    nextRoute = buildSmoothArcLengthPolyline(car.routeWaypoints, 12);
  } else if (car.currentConnection) {
    const srcLane = findLaneById(world, car.currentLaneId);
    nextRoute = getSmoothedConnectionWaypoints(world, car.currentConnection, srcLane);
  } else if (car.currentLaneId) {
    const lane = findLaneById(world, car.currentLaneId);
    if (lane && lane.waypoints && lane.waypoints.length >= 2) {
      nextRoute = getSmoothedLaneWaypoints(lane);
    }
  }

  if (nextRoute && nextRoute.length >= 2) {
    const proj = projectPointToFrenet(car.x, car.y, nextRoute, 0);
    car.routeWaypoints = nextRoute;
    car.targetWaypointIndex = Math.min(nextRoute.length - 1, proj.segmentIndex + 1);
  } else {
    smoothedPolylineSet.add(car.routeWaypoints);
  }
}

function getSegmentUnitTangent(pts: Vector2D[], segIdx: number): { tx: number; ty: number; len: number } {
  const pA = pts[segIdx];
  const pB = pts[segIdx + 1];
  const dx = pB.x - pA.x;
  const dy = pB.y - pA.y;
  const len = Math.hypot(dx, dy);
  if (len < 1e-4) return { tx: 1, ty: 0, len: 0 };
  return { tx: dx / len, ty: dy / len, len };
}

function getVertexSmoothTangent(pts: Vector2D[], idx: number, boundaryNextPts?: Vector2D[]): { tx: number; ty: number } {
  const maxSeg = pts.length - 2;
  if (maxSeg < 0) return { tx: 1, ty: 0 };
  let sx = 0;
  let sy = 0;
  if (idx > 0) {
    const tPrev = getSegmentUnitTangent(pts, Math.min(maxSeg, idx - 1));
    if (tPrev.len > 1e-4) {
      sx += tPrev.tx;
      sy += tPrev.ty;
    }
  }
  if (idx <= maxSeg) {
    const tCurr = getSegmentUnitTangent(pts, idx);
    if (tCurr.len > 1e-4) {
      sx += tCurr.tx;
      sy += tCurr.ty;
    }
  } else if (boundaryNextPts && boundaryNextPts.length >= 2) {
    const tNext = getSegmentUnitTangent(boundaryNextPts, 0);
    if (tNext.len > 1e-4) {
      sx += tNext.tx;
      sy += tNext.ty;
    }
  }
  const len = Math.hypot(sx, sy);
  if (len > 1e-4) return { tx: sx / len, ty: sy / len };
  const fallback = getSegmentUnitTangent(pts, Math.min(maxSeg, Math.max(0, idx)));
  return { tx: fallback.tx, ty: fallback.ty };
}

interface SmoothPathTrackingResult {
  closestPt: Vector2D;
  closestSegIdx: number;
  closestT: number;
  signedLatOffset: number;
  smoothTanX: number;
  smoothTanY: number;
  smoothNormX: number;
  smoothNormY: number;
  lookaheadPt: Vector2D;
  lookaheadNormX: number;
  lookaheadNormY: number;
  nextTargetIdx: number;
  remDistToEnd: number;
  distToLastWp: number;
  lastWpAhead: number;
}

function evaluateSmoothPathTracking(
  carX: number,
  carY: number,
  carAngle: number,
  rearX: number,
  rearY: number,
  waypoints: Vector2D[],
  startIndex: number,
  lookaheadDist: number,
  nextWaypoints?: Vector2D[]
): SmoothPathTrackingResult {
  const n = waypoints.length;
  const maxSeg = n - 2;
  const clampedStart = Math.max(0, Math.min(n - 1, startIndex));

  // Project vehicle center over local window around current targetWaypointIndex
  const scanStart = Math.max(0, clampedStart - 3);
  const scanEnd = Math.min(maxSeg, clampedStart + 14);

  let bestSeg = Math.min(maxSeg, Math.max(0, clampedStart - 1));
  let bestT = 0;
  let bestDistSq = Infinity;
  let bestProjX = waypoints[0].x;
  let bestProjY = waypoints[0].y;

  for (let i = scanStart; i <= scanEnd; i++) {
    const pA = waypoints[i];
    const pB = waypoints[i + 1];
    const dx = pB.x - pA.x;
    const dy = pB.y - pA.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-4) continue;
    const t = Math.max(0, Math.min(1, ((carX - pA.x) * dx + (carY - pA.y) * dy) / lenSq));
    const px = pA.x + dx * t;
    const py = pA.y + dy * t;
    const dSq = distSq(carX, carY, px, py);
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestSeg = i;
      bestT = t;
      bestProjX = px;
      bestProjY = py;
    }
  }

  // Smooth C0-continuous tangent at closest projection (interpolated between vertex tangents)
  const vtA = getVertexSmoothTangent(waypoints, bestSeg, nextWaypoints);
  const vtB = getVertexSmoothTangent(waypoints, bestSeg + 1, nextWaypoints);
  const rawTx = vtA.tx + (vtB.tx - vtA.tx) * bestT;
  const rawTy = vtA.ty + (vtB.ty - vtA.ty) * bestT;
  const tLen = Math.hypot(rawTx, rawTy) || 1;
  const smoothTanX = rawTx / tLen;
  const smoothTanY = rawTy / tLen;
  const smoothNormX = -smoothTanY;
  const smoothNormY = smoothTanX;

  const signedLatOffset = (carX - bestProjX) * smoothNormX + (carY - bestProjY) * smoothNormY;
  const nextTargetIdx = Math.max(clampedStart, Math.min(n - 1, bestSeg + 1));

  // Compute remaining arc-length from center projection to end of active polyline
  let remDistToEnd = 0;
  {
    const firstSegLen = Math.hypot(waypoints[bestSeg + 1].x - waypoints[bestSeg].x, waypoints[bestSeg + 1].y - waypoints[bestSeg].y);
    remDistToEnd += firstSegLen * (1 - bestT);
    for (let i = bestSeg + 1; i <= maxSeg; i++) {
      remDistToEnd += Math.hypot(waypoints[i + 1].x - waypoints[i].x, waypoints[i + 1].y - waypoints[i].y);
      if (remDistToEnd > 80) break;
    }
  }

  const lastWp = waypoints[n - 1];
  const distToLastWp = Math.hypot(lastWp.x - carX, lastWp.y - carY);
  const lastWpAhead = (lastWp.x - carX) * Math.cos(carAngle) + (lastWp.y - carY) * Math.sin(carAngle);

  // Project rear axle cleanly onto local segments around bestSeg for Pure Pursuit march start
  let rearSeg = bestSeg;
  let rearDistSq = Infinity;
  let rearProjX = bestProjX;
  let rearProjY = bestProjY;
  const rStart = Math.max(0, bestSeg - 6);
  const rEnd = Math.min(maxSeg, bestSeg + 1);
  for (let i = rStart; i <= rEnd; i++) {
    const pA = waypoints[i];
    const pB = waypoints[i + 1];
    const dx = pB.x - pA.x;
    const dy = pB.y - pA.y;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-4) continue;
    const t = Math.max(0, Math.min(1, ((rearX - pA.x) * dx + (rearY - pA.y) * dy) / lenSq));
    const px = pA.x + dx * t;
    const py = pA.y + dy * t;
    const dSq = distSq(rearX, rearY, px, py);
    if (dSq < rearDistSq) {
      rearDistSq = dSq;
      rearSeg = i;
      rearProjX = px;
      rearProjY = py;
    }
  }

  // March arc-length forward from rearProj along active polyline (+ seamless continuation onto nextWaypoints)
  let remainingDist = lookaheadDist;
  let seg = rearSeg;
  let segStartX = rearProjX;
  let segStartY = rearProjY;
  let lookX = lastWp.x;
  let lookY = lastWp.y;
  let lookTanX = smoothTanX;
  let lookTanY = smoothTanY;
  let resolved = false;

  while (seg <= maxSeg) {
    const wpEnd = waypoints[seg + 1];
    const dx = wpEnd.x - segStartX;
    const dy = wpEnd.y - segStartY;
    const segRemLen = Math.hypot(dx, dy);
    if (segRemLen >= remainingDist && segRemLen > 1e-4) {
      const ratio = remainingDist / segRemLen;
      lookX = segStartX + dx * ratio;
      lookY = segStartY + dy * ratio;
      const fullSegLen = Math.hypot(waypoints[seg + 1].x - waypoints[seg].x, waypoints[seg + 1].y - waypoints[seg].y) || 1;
      const uAtLook = Math.max(0, Math.min(1, Math.hypot(lookX - waypoints[seg].x, lookY - waypoints[seg].y) / fullSegLen));
      const lvA = getVertexSmoothTangent(waypoints, seg, nextWaypoints);
      const lvB = getVertexSmoothTangent(waypoints, seg + 1, nextWaypoints);
      const lx = lvA.tx + (lvB.tx - lvA.tx) * uAtLook;
      const ly = lvA.ty + (lvB.ty - lvA.ty) * uAtLook;
      const lLen = Math.hypot(lx, ly) || 1;
      lookTanX = lx / lLen;
      lookTanY = ly / lLen;
      resolved = true;
      break;
    }
    remainingDist -= segRemLen;
    seg++;
    if (seg <= maxSeg) {
      segStartX = waypoints[seg].x;
      segStartY = waypoints[seg].y;
    }
  }

  if (!resolved && nextWaypoints && nextWaypoints.length >= 2) {
    const nStartIdx = 0;
    if (distSq(lastWp.x, lastWp.y, nextWaypoints[0].x, nextWaypoints[0].y) < 4.0) {
      segStartX = nextWaypoints[0].x;
      segStartY = nextWaypoints[0].y;
    } else {
      const bridgeLen = Math.hypot(nextWaypoints[0].x - lastWp.x, nextWaypoints[0].y - lastWp.y);
      if (bridgeLen >= remainingDist && bridgeLen > 1e-4) {
        const r = remainingDist / bridgeLen;
        lookX = lastWp.x + (nextWaypoints[0].x - lastWp.x) * r;
        lookY = lastWp.y + (nextWaypoints[0].y - lastWp.y) * r;
        lookTanX = (nextWaypoints[0].x - lastWp.x) / bridgeLen;
        lookTanY = (nextWaypoints[0].y - lastWp.y) / bridgeLen;
        resolved = true;
      } else {
        remainingDist -= bridgeLen;
        segStartX = nextWaypoints[0].x;
        segStartY = nextWaypoints[0].y;
      }
    }

    if (!resolved) {
      for (let ni = nStartIdx; ni < nextWaypoints.length - 1; ni++) {
        const pEnd = nextWaypoints[ni + 1];
        const dx = pEnd.x - segStartX;
        const dy = pEnd.y - segStartY;
        const segLen = Math.hypot(dx, dy);
        if (segLen >= remainingDist && segLen > 1e-4) {
          const r = remainingDist / segLen;
          lookX = segStartX + dx * r;
          lookY = segStartY + dy * r;
          const fullLen = Math.hypot(pEnd.x - nextWaypoints[ni].x, pEnd.y - nextWaypoints[ni].y) || 1;
          const u = Math.max(0, Math.min(1, Math.hypot(lookX - nextWaypoints[ni].x, lookY - nextWaypoints[ni].y) / fullLen));
          const lvA = getVertexSmoothTangent(nextWaypoints, ni);
          const lvB = getVertexSmoothTangent(nextWaypoints, ni + 1);
          const lx = lvA.tx + (lvB.tx - lvA.tx) * u;
          const ly = lvA.ty + (lvB.ty - lvA.ty) * u;
          const lLen = Math.hypot(lx, ly) || 1;
          lookTanX = lx / lLen;
          lookTanY = ly / lLen;
          resolved = true;
          break;
        }
        remainingDist -= segLen;
        segStartX = pEnd.x;
        segStartY = pEnd.y;
      }
      if (!resolved) {
        const nLast = nextWaypoints[nextWaypoints.length - 1];
        const nPrev = nextWaypoints[nextWaypoints.length - 2];
        const dx = nLast.x - nPrev.x;
        const dy = nLast.y - nPrev.y;
        const len = Math.hypot(dx, dy) || 1;
        lookTanX = dx / len;
        lookTanY = dy / len;
        lookX = nLast.x + lookTanX * remainingDist;
        lookY = nLast.y + lookTanY * remainingDist;
        resolved = true;
      }
    }
  }

  if (!resolved) {
    const prevLast = waypoints[Math.max(0, n - 2)];
    const dx = lastWp.x - prevLast.x;
    const dy = lastWp.y - prevLast.y;
    const len = Math.hypot(dx, dy);
    if (len > 1e-4) {
      lookTanX = dx / len;
      lookTanY = dy / len;
      lookX = lastWp.x + lookTanX * remainingDist;
      lookY = lastWp.y + lookTanY * remainingDist;
    }
  }

  return {
    closestPt: { x: bestProjX, y: bestProjY },
    closestSegIdx: bestSeg,
    closestT: bestT,
    signedLatOffset,
    smoothTanX,
    smoothTanY,
    smoothNormX,
    smoothNormY,
    lookaheadPt: { x: lookX, y: lookY },
    lookaheadNormX: -lookTanY,
    lookaheadNormY: lookTanX,
    nextTargetIdx,
    remDistToEnd,
    distToLastWp,
    lastWpAhead
  };
}

function scanUpcomingCurvature(
  waypoints: Vector2D[],
  startSegIdx: number,
  startT: number,
  scanDist: number,
  nearDist: number,
  currentSpeed: number,
  aLatMax: number,
  nextWaypoints?: Vector2D[]
): { nearCurvature: number; immediateSpeedCap: number; cornerBrakeDecel: number } {
  const n = waypoints.length;
  if (n < 2) {
    return { nearCurvature: 0, immediateSpeedCap: Infinity, cornerBrakeDecel: Infinity };
  }

  // Tighter chord window preserves sharp 90-deg intersection corner radii instead of averaging them flat
  const stride = nearDist <= 95 ? 12 : 20;
  let accumDist = 0;

  // Start point at projection
  const p0A = waypoints[Math.min(n - 2, Math.max(0, startSegIdx))];
  const p0B = waypoints[Math.min(n - 1, Math.max(1, startSegIdx + 1))];
  let prevSampleX = p0A.x + (p0B.x - p0A.x) * startT;
  let prevSampleY = p0A.y + (p0B.y - p0A.y) * startT;
  let prevDirX = 0;
  let prevDirY = 0;
  let prevSegLen = 0;
  let hasPrevDir = false;

  let nearCurvature = 0;
  let immediateSpeedCap = Infinity;
  let cornerBrakeDecel = Infinity;

  const evalSample = (x: number, y: number, distFromStart: number) => {
    const dx = x - prevSampleX;
    const dy = y - prevSampleY;
    const d = Math.hypot(dx, dy);
    if (d < 6) return;
    const dirX = dx / d;
    const dirY = dy / d;
    if (hasPrevDir) {
      const turn = Math.abs(angleDiff(Math.atan2(dirY, dirX), Math.atan2(prevDirY, prevDirX)));
      const arcStep = 0.5 * (prevSegLen + d);
      if (arcStep > 2 && turn > 0.015) {
        const kappa = turn / arcStep;
        if (distFromStart <= nearDist && kappa > nearCurvature) {
          nearCurvature = kappa;
        }
        const vCurve = Math.max(22, Math.sqrt(aLatMax / kappa));
        if (distFromStart <= 40) {
          if (vCurve < immediateSpeedCap) immediateSpeedCap = vCurve;
        } else if (currentSpeed > vCurve) {
          const brakeDist = Math.max(12, distFromStart - 16);
          const reqDecel = (vCurve * vCurve - currentSpeed * currentSpeed) / (2 * brakeDist);
          if (reqDecel < cornerBrakeDecel) cornerBrakeDecel = reqDecel;
        }
      }
    }
    prevSampleX = x;
    prevSampleY = y;
    prevDirX = dirX;
    prevDirY = dirY;
    prevSegLen = d;
    hasPrevDir = true;
  };

  let curX = prevSampleX;
  let curY = prevSampleY;
  let carryDist = 0;

  const walkPolyline = (poly: Vector2D[], firstSeg: number) => {
    for (let i = firstSeg; i < poly.length - 1; i++) {
      const target = poly[i + 1];
      let segDx = target.x - curX;
      let segDy = target.y - curY;
      let segRem = Math.hypot(segDx, segDy);
      while (carryDist + segRem >= stride && segRem > 1e-4) {
        const take = stride - carryDist;
        const r = take / segRem;
        curX += segDx * r;
        curY += segDy * r;
        accumDist += stride;
        evalSample(curX, curY, accumDist);
        carryDist = 0;
        if (accumDist >= scanDist) return true;
        segDx = target.x - curX;
        segDy = target.y - curY;
        segRem = Math.hypot(segDx, segDy);
      }
      carryDist += segRem;
      curX = target.x;
      curY = target.y;
    }
    return false;
  };

  const done = walkPolyline(waypoints, Math.min(n - 2, Math.max(0, startSegIdx)));
  if (!done && nextWaypoints && nextWaypoints.length >= 2) {
    // Evaluate boundary bend too
    evalSample(nextWaypoints[0].x, nextWaypoints[0].y, accumDist + carryDist);
    walkPolyline(nextWaypoints, 0);
  }

  return { nearCurvature, immediateSpeedCap, cornerBrakeDecel };
}

// AI Traffic Management System
export function isVehicleDisabledOrCrashed(car: Vehicle): boolean {
  if (car.isPlayerControlled || (car as any).isRemoteControlled || car.isParked || car.id === 'evac_ambulance_special'|| (car as any).isFireDispatch) {
    return false;
  }
  if (car.isDerelict || (car as any).isDerelict || car.aiState === 'wrecked') {
    return true;
  }
  const dmg = car.damage;
  const eng = car.engineState;

  if (!dmg) return false;

  return (
    dmg.isFullyBurnt ||
    !!dmg.engineFire ||
    !!dmg.fuelTankFire ||
    !!dmg.cabinFire ||
    !!dmg.underHoodSmolder ||
    !!dmg.engineSmoking ||
    dmg.frontCrumple > 1.8 ||
    dmg.rearCrumple > 1.8 ||
    dmg.leftDent > 1.8 ||
    dmg.rightDent > 1.8 ||
    dmg.frontLeftDent > 1.8 ||
    dmg.frontRightDent > 1.8 ||
    (eng ? (eng.isSeized || eng.transmissionJammed || eng.engineHealth <= 15) : false)
  );
}

export function updateAITraffic(
  world: GameWorld,
  dt: number,
  vehGrid?: SpatialGrid<Vehicle>,
  pedGrid?: SpatialGrid<Pedestrian>,
  playerPos?: Vector2D,
  player?: any,
  propGrid?: SpatialGrid<StreetProp>
) {
  // Note: freeroam traffic is gated by the master switch in App.tsx (aiTrafficOnRef), not here.
  let totalSpeed = 0;
  let movingCars = 0;
  let deadlockedCars = 0;

  const useGeminiTraffic = geminiTrafficController.isEnabled();
  const geminiBatchCandidates: Array<{ distToPlayer: number; perception: GeminiVehiclePerception }> = [];
  const activeAiVehicleIds = new Set<string>();
  let geminiHasUndecidedVehicle = false;
  let geminiHasUrgentHazard = false;

  // Update intersection reservation arbiter only in built-in AI mode
  if (!useGeminiTraffic) {
    intersectionArbiter.update(dt, world);
  }

  const playerCar = world.vehicles.find((v) => v.isPlayerControlled);
  const targetPos: Vector2D = playerPos || (playerCar ? { x: playerCar.x, y: playerCar.y } : { x: 4400, y: 2800 });

  // Build deduplicated observer positions (Host + connected remote Guests when hosting)
  const observers: Vector2D[] = [targetPos];
  if (onlineManager.status === 'connected' && onlineManager.isHost) {
    const remotePlayers = onlineManager.getRemotePlayersArray();
    for (let ri = 0; ri < remotePlayers.length; ri++) {
      const rp = remotePlayers[ri];
      if (!Number.isFinite(rp.x) || !Number.isFinite(rp.y)) continue;
      let tooClose = false;
      for (let oi = 0; oi < observers.length; oi++) {
        const dx = rp.x - observers[oi].x;
        const dy = rp.y - observers[oi].y;
        if (dx * dx + dy * dy < 500 * 500) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) {
        observers.push({ x: rp.x, y: rp.y });
      }
    }
  }
  const effectiveMaxVehicles = Math.max(
    performanceConfig.maxVehicles,
    performanceConfig.nearbyVehiclesTarget * observers.length
  );

  // Count active AI driving vehicles per observer in a single loop
  let totalActiveCount = 0;
  const nearbyCounts = new Array<number>(observers.length).fill(0);
  const nearDistSq = 1400 * 1400;
  for (let vi = 0; vi < world.vehicles.length; vi++) {
    const v = world.vehicles[vi];
    if (
      !v.isPlayerControlled &&
      !(v as any).isRemoteControlled &&
      !v.isParked &&
      v.id !== 'evac_ambulance_special' &&
      v.id !== CRASH_TEST_KAMAZ_ID &&
      !v.keyId &&
      v.ownerId !== 'player' &&
      !(v as any).playerOwned &&
      !(v as any).isSpawnedByPlayer
    ) {
      totalActiveCount++;
      for (let oi = 0; oi < observers.length; oi++) {
        const dx = v.x - observers[oi].x;
        const dy = v.y - observers[oi].y;
        if (dx * dx + dy * dy < nearDistSq) {
          nearbyCounts[oi]++;
        }
      }
    }
  }

  for (let oi = 0; oi < observers.length; oi++) {
    if (nearbyCounts[oi] < performanceConfig.nearbyVehiclesTarget && totalActiveCount < effectiveMaxVehicles) {
      const toSpawn = Math.min(1, performanceConfig.nearbyVehiclesTarget - nearbyCounts[oi]);
      for (let s = 0; s < toSpawn; s++) {
        spawnNewCarNearPlayer(observers[oi], world);
        totalActiveCount++;
      }
    }
  }

  // --- POLICE CHASE & SIREN PATROL DETECTOR ---
  let activeSirenCount = 0;
  const playerSpeedKmh = playerCar ? Math.abs(playerCar.speed) * PX_S_TO_SPEED_KMH : 0;
  const isPlayerReckless = !!playerCar && (playerSpeedKmh > 115 || (playerCar.damage && (playerCar.damage.frontCrumple > 8 || playerCar.damage.leftDent > 6)));

  for (const car of world.vehicles) {
    // AI horn is a short blast: without this the flag stays set after the first honk
    if (car.honkTimer && car.honkTimer > 0) {
      car.honkTimer = Math.max(0, car.honkTimer - dt);
      if (car.honkTimer === 0) car.isHonking = false;
    }
    if (car.sirenOn) {
      if (doesRoofLightbarPlaySirenAudio(car)) {
        activeSirenCount++;
      }
      car.sirenStrobe = ((car.sirenStrobe || 0) + dt * 12) % (Math.PI * 2);
    }
  }

  const vehiclesToDespawn: string[] = [];
  const nowSec = performance.now() / 1000;
  globalMutualYieldArbiter.update(nowSec);

  // Precompute whether any vehicle or stain in the world is currently on fire (avoids O(N) radius queries per vehicle when no fire exists)
  let hasAnyWorldFire = false;
  for (let i = 0; i < world.vehicles.length; i++) {
    const d = world.vehicles[i].damage;
    if (d && !d.isFullyBurnt && (d.engineFire || d.fuelTankFire || d.cabinFire || d.underHoodSmolder || (d.fireIntensity || 0) > 0)) {
      hasAnyWorldFire = true;
      break;
    }
  }
  if (!hasAnyWorldFire && world.stains) {
    for (let i = 0; i < world.stains.length; i++) {
      const st = world.stains[i];
      if (st.onFire && (st.fireIntensity || 0) > 0) {
        hasAnyWorldFire = true;
        break;
      }
    }
  }

  for (const car of world.vehicles) {
    const tdx = car.x - targetPos.x;
    const tdy = car.y - targetPos.y;
    let distSqToPlayer = tdx * tdx + tdy * tdy;
    for (let oi = 1; oi < observers.length; oi++) {
      const odx = car.x - observers[oi].x;
      const ody = car.y - observers[oi].y;
      const d2 = odx * odx + ody * ody;
      if (d2 < distSqToPlayer) distSqToPlayer = d2;
    }
    const isPlayerOrSpecial = car.isPlayerControlled || (car as any).isRemoteControlled || car.id === 'evac_ambulance_special' || car.id === CRASH_TEST_KAMAZ_ID || (car as any).isFireDispatch;
    const isOwnedOrKeyed = Boolean(car.keyId || car.ownerId === 'player' || (car as any).playerOwned || (car as any).isSpawnedByPlayer);

    // AI dynamic traffic vehicle that moved beyond field of view of all active observers: DESPAWN IMMEDIATELY!
    if (!car.isParked && !isPlayerOrSpecial && !isOwnedOrKeyed && !car.isTrailer) {
      if (distSqToPlayer > 1500 * 1500 || (totalActiveCount > effectiveMaxVehicles && distSqToPlayer > 850 * 850)) {
        intersectionArbiter.releaseReservation(car.id);
        car.intersectionReservationId = null;
        vehiclesToDespawn.push(car.id);
        continue;
      }
    }

    // Distant parked or stationary cars: SLEEP (skip AI, turn signal tick, fire spotting, yielding)
    if ((car.isParked || Math.abs(car.speed) < 1) && !isPlayerOrSpecial && distSqToPlayer > 1500 * 1500) {
      continue;
    }

    // Basic state updates for active/nearby vehicles
    car.turnSignalTimer = (car.turnSignalTimer || 0) + dt;
    car.angle = ((car.angle + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;

    // --- PASSING FIRE VEHICLE FIRE SPOTTING ---
    const isAnyFireVehicle = car.bodyId === 'body_fire_pumper' || car.bodyId === 'body_fire_ladder' || car.bodyId === 'body_fire_rescue';
    if (hasAnyWorldFire && isAnyFireVehicle && !(car as any).isFireDispatch && !car.isParked && !car.isPlayerControlled && !(car as any).isRemoteControlled) {
      let nearestFirePos: Vector2D | null = null;

      // 1. Check vehicles on fire
      for (const otherCar of world.vehicles) {
        if (otherCar.damage && !otherCar.damage.isFullyBurnt) {
          const hasFire = otherCar.damage.engineFire || otherCar.damage.fuelTankFire || otherCar.damage.cabinFire || otherCar.damage.underHoodSmolder || (otherCar.damage.fireIntensity || 0) > 0;
          if (hasFire) {
            const fdx = otherCar.x - car.x;
            const fdy = otherCar.y - car.y;
            if (fdx * fdx + fdy * fdy < 350 * 350) {
              nearestFirePos = { x: otherCar.x, y: otherCar.y };
              break;
            }
          }
        }
      }

      // 2. Check stains/puddles on fire
      if (!nearestFirePos && world.stains) {
        for (const st of world.stains) {
          if (st.onFire && (st.fireIntensity || 0) > 0) {
            const fdx = st.x - car.x;
            const fdy = st.y - car.y;
            if (fdx * fdx + fdy * fdy < 350 * 350) {
              nearestFirePos = { x: st.x, y: st.y };
              break;
            }
          }
        }
      }

      if (nearestFirePos) {
        // --- PREVENTION OF OVER-DISPATCHING ---
        // Check if there's already enough fire engines dispatched to this area (radius 600px)
        const isAlreadyHandled = isFireEngineDispatchedFor(world, nearestFirePos.x, nearestFirePos.y, 600, 1);
        
        if (!isAlreadyHandled) {
          // Upgrade this passing fire vehicle to a DISPATCHED state!
          (car as any).isFireDispatch = true;
          (car as any).targetFireX = nearestFirePos.x;
          (car as any).targetFireY = nearestFirePos.y;
          (car as any).firefighterSpawned = false;
          car.sirenOn = true;
          car.turnSignal = 'hazard';
          
          // Recalculate directed lane-aware route waypoints to lead cleanly to the fire
          const startPoint = { x: car.x, y: car.y };
          const rawDispatchRoute = calculateGpsRoute(world, startPoint, nearestFirePos, true, {
            startAngle: car.angle,
            startLaneId: car.currentLaneId || undefined,
          });
          car.routeWaypoints = buildSmoothArcLengthPolyline(rawDispatchRoute, 12);
          car.targetWaypointIndex = Math.min(car.routeWaypoints.length - 1, 1);
          car.aiState = 'driving';
        }
      }
    }

    // --- SPECIAL DISPATCHED FIRE ENGINE HANDLING ---
    if ((car as any).isFireDispatch && !car.isParked) {
      car.sirenOn = true;
      car.headlightMode = 'high';
      
      // Realistic emergency transit speed (55 km/h on open road, 36 km/h near corners/traffic/junctions)
      const nearbyCars = vehGrid ? vehGrid.queryRadius(car.x, car.y, 115) : world.vehicles;
      let isNearOtherCar = false;
      for (const other of nearbyCars) {
        if (other.id !== car.id && !other.isParked && other.id !== 'evac_ambulance_special') {
          const dist = Math.hypot(other.x - car.x, other.y - car.y);
          if (dist < 115) {
            isNearOtherCar = true;
            break;
          }
        }
      }

      const isNearTurnOrJunction = isNearOtherCar || car.inIntersection || car.currentConnection;
      car.targetSpeed = isNearTurnOrJunction ? 36 : 56;

      // Fire engine proactive self-ghosting when close to other cars or obstacles to seamlessly glide through them!
      if (isNearOtherCar) {
        car.ghostingAlpha = Math.max(0.32, (car.ghostingAlpha ?? 1.0) - dt * 3.5);
      } else {
        car.ghostingAlpha = Math.min(1.0, (car.ghostingAlpha ?? 1.0) + dt * 1.5);
      }

      const targetFireX = (car as any).targetFireX;
      const targetFireY = (car as any).targetFireY;
      const distToFire = Math.hypot(car.x - targetFireX, car.y - targetFireY);

      // If we are extremely close to the fire or near the end of our path, OR if we are blocked/stopped near the fire
      const isNearEnd = car.routeWaypoints && (car.targetWaypointIndex >= car.routeWaypoints.length - 1);
      // Blocked short of the fire (queue, wreck, dead end): the crew goes the rest of the way on foot
      car.fireIdleSec = Math.abs(car.speed) < 3 ? (car.fireIdleSec || 0) + dt : 0;

      const arrivedAtFire = distToFire < 160 || 
                           car.fireIdleSec > 12 || 
                           (isNearEnd && distToFire < 450) || 
                           (distToFire < 450 && Math.abs(car.speed) < 3);

      if (arrivedAtFire) {
        // Stop, park, and turn off siren (sound), but keep strobes flashing
        car.speed = 0;
        car.targetSpeed = 0;
        car.vx = 0;
        car.vy = 0;
        car.aiState = 'parked';
        car.isParked = true;
        car.turnSignal = 'hazard';
        
        // Spawn firefighters if not already spawned!
        if (!(car as any).firefighterSpawned) {
          (car as any).firefighterSpawned = true;
          
          const ffCount = 2 + Math.floor(Math.random() * 2); // 2 or 3 firefighters
          for (let f = 0; f < ffCount; f++) {
            const side = f % 2 === 0 ? 1 : -1;
            // Spawn next to the cabin/doors initially, then they walk to the rear of the truck
            const exitX = car.x - Math.sin(car.angle) * (car.width / 2 + 10) * side;
            const exitY = car.y + Math.cos(car.angle) * (car.width / 2 + 10) * side;

            const firefighter: Pedestrian = {
              id: `firefighter_${car.id}_${f}_${Date.now()}`,
              x: exitX,
              y: exitY,
              vx: 0,
              vy: 0,
              angle: car.angle,
              speed: 0,
              targetSpeed: 60,
              skinColor: '#ffd1b3', // standard
              shirtColor: '#1e293b', // navy
              pantsColor: '#1e293b', // navy
              hairColor: '#0f172a',
              walkCycle: 0,
              targetPathId: null,
              targetWaypointIndex: 0,
              routeWaypoints: [],
              isCrossingRoad: false,
              waitingAtCurb: false,
              crosswalkWaitTimer: 0,
              crosswalkCooldownTimer: 0,
              state: 'walking',
              panicTimer: 0,
              behaviorTimer: 0,
              alertBubbleText: 'На вызов!',
              alertBubbleTimer: 3.5
            };

            (firefighter as any).isFirefighter = true;
            (firefighter as any).parentVehicleId = car.id;
            (firefighter as any).firefighterState = 'going_to_truck';
            (firefighter as any).targetFireX = targetFireX;
            (firefighter as any).targetFireY = targetFireY;

            world.pedestrians.push(firefighter);
          }
        }
      }
    }

    if (car.isPlayerControlled || (car as any).isRemoteControlled || car.isParked || car.id === 'evac_ambulance_special' || car.id === CRASH_TEST_KAMAZ_ID || isOwnedOrKeyed || car.ownerId === 'player' || (car as any).playerOwned || (car as any).isSpawnedByPlayer) continue;

     // --- EMERGENCY YIELDING FOR AI CARS ---
    let isEmergencyYielding = false;
    let isEmergencyYieldPullOver = false;
    let isYieldingThisFrame = false;
    let nearbySirenCar: Vehicle | null = null;
    if (activeSirenCount > 0 && !(car as any).isFireDispatch && !(car.sirenOn && doesRoofLightbarPlaySirenAudio(car))) {
      const nearbyForSiren = vehGrid ? vehGrid.queryRadius(car.x, car.y, 280) : world.vehicles;
      for (const eCar of nearbyForSiren) {
        if (
          eCar.id !== car.id &&
          ((eCar.sirenOn && doesRoofLightbarPlaySirenAudio(eCar)) ||
            (eCar as any).isFireDispatch ||
            eCar.id === 'evac_ambulance_special')
        ) {
          const distToSiren = Math.hypot(eCar.x - car.x, eCar.y - car.y);
          if (distToSiren < 280) {
            const eCos = Math.cos(eCar.angle);
            const eSin = Math.sin(eCar.angle);
            const eLong = (car.x - eCar.x) * eCos + (car.y - eCar.y) * eSin;
            // Only react if we are ahead of (or level with) the approaching emergency vehicle, never behind it
            if (eLong > -(car.length * 0.5)) {
              isEmergencyYielding = true;
              nearbySirenCar = eCar;
              break;
            }
          }
        }
      }
      if (isEmergencyYielding && nearbySirenCar && !useGeminiTraffic) {
        if (car.inIntersection || car.currentConnection) {
          // ПДД: If already inside intersection, DO NOT stop! Proceed to clear the junction first!
          car.aiState = 'in_intersection';
          car.targetSpeed = Math.max(car.targetSpeed, 42);
        } else {
          // VIRTUAL SIREN FORCE CONE:
          // Distinguish same-direction car ahead (must pull aside & keep rolling out of the corridor!)
          // from crossing-direction car (must release reservation and yield before intersection).
          const eCos = Math.cos(nearbySirenCar.angle);
          const eSin = Math.sin(nearbySirenCar.angle);
          const dx = car.x - nearbySirenCar.x;
          const dy = car.y - nearbySirenCar.y;
          const eDistLong = dx * eCos + dy * eSin;
          const eDistLat = Math.abs(dx * -eSin + dy * eCos);
          const headingDiffToSiren = Math.abs(angleDiff(car.angle, nearbySirenCar.angle));

          // Never hold an intersection reservation while yielding to an emergency vehicle
          if (car.intersectionReservationId) {
            intersectionArbiter.releaseReservation(car.id, car.intersectionReservationId);
            car.intersectionReservationId = null;
            car.hasExclusiveIntersectionToken = false;
          }

          if (headingDiffToSiren < 1.1 && eDistLong > 0 && eDistLong < 240 && eDistLat < 48) {
            // Directly ahead in the same lane/direction: pull onto the right shoulder (+offset in Canvas 2D)
            // and keep rolling out of the lane instead of slamming to 0 km/h and blocking the ambulance!
            car.targetAvoidanceOffset = 22;
            car.turnSignal = 'right';
            isEmergencyYieldPullOver = true;
            if (Math.abs(car.avoidanceOffset || 0) > 15) {
              // Safely cleared the lane onto the shoulder -> hold briefly while siren passes
              car.aiState = 'yielding';
              isYieldingThisFrame = true;
            } else {
              // Keep rolling forward to merge onto the shoulder and open the corridor
              car.aiState = 'driving';
            }
          } else if (headingDiffToSiren >= 1.1 && eDistLong > -10 && eDistLong < 210 && eDistLat < 110) {
            // Crossing approach: pull right (+offset) and yield cleanly outside the emergency vehicle's path
            car.aiState = 'yielding';
            isYieldingThisFrame = true;
            car.targetAvoidanceOffset = 12;
            car.turnSignal = 'right';
          }
        }
      }
      // Note: ghostingAlpha recovery is handled exclusively in physics.ts with overlap clearance checks
    }

    // --- NPC FIRE REACTION ---
    if (hasAnyWorldFire && !car.driverExitedForFire) {
      let nearestFirePos: Vector2D | null = null;
      let targetCar: Vehicle | null = null;
      let targetStain: any = null;

      const nearbyVehs = vehGrid ? vehGrid.queryRadius(car.x, car.y, 300) : world.vehicles;
      for (const otherCar of nearbyVehs) {
        if (otherCar !== car && otherCar.damage && !otherCar.damage.isFullyBurnt) {
          const hasFire = otherCar.damage.engineFire || otherCar.damage.fuelTankFire || otherCar.damage.cabinFire || otherCar.damage.underHoodSmolder || (otherCar.damage.fireIntensity || 0) > 0;
          if (hasFire) {
            nearestFirePos = { x: otherCar.x, y: otherCar.y };
            targetCar = otherCar;
            break;
          }
        }
      }

      if (!nearestFirePos && world.stains) {
        for (const st of world.stains) {
          if (st.onFire && (st.fireIntensity || 0) > 0) {
            if (Math.hypot(st.x - car.x, st.y - car.y) < 300) {
              nearestFirePos = { x: st.x, y: st.y };
              targetStain = st;
              break;
            }
          }
        }
      }

      if (nearestFirePos) {
        // Driver or passenger reports the fire to 112 emergency services while driving
        const fireSource: any = targetCar || targetStain;
        if (fireSource && !isFireEngineDispatchedFor(world, nearestFirePos.x, nearestFirePos.y)) {
          if (Math.random() < 0.90) {
            const spawned = dispatchFireEngine(world, targetPos, nearestFirePos.x, nearestFirePos.y, player);
            if (spawned) {
              fireSource.fireCallMade = true;
            }
          }
        }

        // EVACUATION REALISM:
        // Only evacuate if this car ITSELF is actively on fire or severely destroyed.
        // Uninvolved moving civilian vehicles on roadways DO NOT park in traffic lanes to fight fires!
        const isOwnCarOnFire = car.damage && (car.damage.engineFire || car.damage.fuelTankFire || car.damage.cabinFire || car.damage.underHoodSmolder);
        if (isOwnCarOnFire && !car.driverExitedForFire) {
          car.driverExitedForFire = true;
          car.targetSpeed = 0;
          car.speed = 0;
          car.aiState = 'parked';
          car.turnSignal = 'hazard';

          const side = Math.random() < 0.5 ? 1 : -1;
          const doorX = car.x - Math.sin(car.angle) * (car.width / 2 + 12) * side;
          const doorY = car.y + Math.cos(car.angle) * (car.width / 2 + 12) * side;

          const skinColors = ['#ffd1b3', '#fcd5b5', '#e0ac69', '#c68642', '#8d5524', '#59381e'];
          const shirtColors = ['#ef4444', '#f97316', '#f59e0b', '#10b981', '#06b6d4', '#3b82f6', '#6366f1', '#ec4899', '#ffffff', '#1e293b'];
          const pantsColors = ['#1e293b', '#334155', '#475569', '#172554', '#14532d', '#78350f'];
          const hairColors = ['#1c1917', '#78350f', '#b45309', '#d97706', '#94a3b8', '#f8fafc'];

          const driverPed: Pedestrian = {
            id: 'driver_ext_'+ Math.random().toString(36).substring(2, 9),
            x: doorX,
            y: doorY,
            vx: 0,
            vy: 0,
            angle: car.angle,
            speed: 0,
            targetSpeed: 60,
            skinColor: skinColors[Math.floor(Math.random() * skinColors.length)],
            shirtColor: shirtColors[Math.floor(Math.random() * shirtColors.length)],
            pantsColor: pantsColors[Math.floor(Math.random() * pantsColors.length)],
            hairColor: hairColors[Math.floor(Math.random() * hairColors.length)],
            walkCycle: 0,
            handheldProp: 'extinguisher',
            extinguisherCharges: 100,
            targetPathId: null,
            targetWaypointIndex: 0,
            routeWaypoints: [],
            isCrossingRoad: false,
            waitingAtCurb: false,
            crosswalkWaitTimer: 0,
            crosswalkCooldownTimer: 0,
            state: 'extinguishing_fire',
            panicTimer: 0,
            behaviorTimer: 0,
            alertBubbleText: 'Иду тушить!',
            alertBubbleTimer: 2.5
          };

          (driverPed as any).targetFireCarId = car.id;
          world.pedestrians.push(driverPed);
          car.fireExtinguisherDriverId = driverPed.id;
        }
      }
    }

    // --- OPTIMIZATION: DESPAWN DISTANT AI TRAFFIC CARS ---
    if (!car.isParked && !isPlayerOrSpecial && !isOwnedOrKeyed && !car.isTrailer) {
      if (distSqToPlayer > 1450 * 1450 || (totalActiveCount > performanceConfig.maxVehicles && distSqToPlayer > 800 * 800)) {
        intersectionArbiter.releaseReservation(car.id);
        car.intersectionReservationId = null;
        vehiclesToDespawn.push(car.id);
        continue;
      }
    }

    // Update turn signal timer
    if (car.turnSignal !== 'none') {
      car.turnSignalTimer = (car.turnSignalTimer || 0) + dt;
    } else {
      car.turnSignalTimer = 0;
    }

    // --- POST-COLLISION UNCONTROLLED SPINOUT, PUSHED & SHOCKED STATE ---
    if ((car.spinoutTimer && car.spinoutTimer > 0) || (car.pushedTimer && car.pushedTimer > 0) || (car.stunnedTimer && car.stunnedTimer > 0)) {
      car.turnSignal = 'hazard';
      car.brakeLightsOn = true;
      car.targetSpeed = 0;
      car.idmAcceleration = 0;
      if (car.spinoutTimer && car.spinoutTimer > 0) {
        car.aiState = 'spinout';
      }
      // In spinout/pushed mode, steering and autonomous engine throttle are disengaged.
      // Dynamic momentum, angular spin, external push forces, and asphalt tire friction are resolved in physics.ts!
      totalSpeed += Math.hypot(car.vx || 0, car.vy || 0);
      movingCars++;
      continue;
    } else if (car.aiState === 'spinout') {
      // Immediately clear stale spinout state once timers expire (including inside intersections!)
      car.aiState = (car.inIntersection || car.currentConnection) ? 'in_intersection' : 'driving';
      car.turnSignal = 'none';
    }

    // --- ACCIDENT / CRASHED / BROKEN-DOWN VEHICLE STATE HANDLER ---
    if (isVehicleDisabledOrCrashed(car)) {
      car.turnSignal = 'hazard';
      car.brakeLightsOn = true;
      car.targetSpeed = 0;
      car.idmAcceleration = 0;
      car.aiState = 'stopping_obstacle';
      if (car.engineState) {
        car.engineState.engineRunning = false;
        car.engineState.engineRPM = 0;
      }
      // Note: Tire friction and external push momentum are physically integrated in physics.ts.
      // We do NOT artificially clamp vx/vy to zero here, allowing the crashed vehicle to be pushed or plowed by other cars.
      totalSpeed += Math.hypot(car.vx || 0, car.vy || 0);
      movingCars++;
      continue;
    }

    totalSpeed += car.speed;
    movingCars++;

    // --- REVERSE RECOVERY STATE MACHINE ---
    // If vehicle hit an obstacle or was deadlocked, back up and actively turn nose towards open road
    if (car.aiState === 'reversing') {
      car.reverseTimer = (car.reverseTimer || 1.0) - dt;
      // Rear obstacle safety check: never reverse straight into a vehicle right behind our rear bumper
      let rearBlocked = false;
      const revCos = Math.cos(car.angle);
      const revSin = Math.sin(car.angle);
      const rearScanVehs = vehGrid ? vehGrid.queryRadius(car.x, car.y, car.length + 55) : world.vehicles;
      for (const rCar of rearScanVehs) {
        if (rCar.id === car.id) continue;
        const rdx = rCar.x - car.x;
        const rdy = rCar.y - car.y;
        const rLong = rdx * revCos + rdy * revSin;
        const rLat = Math.abs(rdx * -revSin + rdy * revCos);
        if (rLong < 0 && -rLong < (car.length + rCar.length) * 0.5 + 16 && rLat < (car.width + rCar.width) * 0.5 + 6) {
          rearBlocked = true;
          break;
        }
      }
      if (rearBlocked) {
        car.reverseTimer = 0;
        car.targetSpeed = 0;
        car.speed = Math.max(0, car.speed);
      } else {
        car.targetSpeed = -32;
      }
      car.brakeLightsOn = rearBlocked;
      car.turnSignal = 'hazard';

      // Dynamically calculate recovery steer towards target escape angle
      if (car.recoveryTargetAngle !== undefined) {
        const targetDiff = angleDiff(car.recoveryTargetAngle, car.angle);
        const maxSteer = CAR_CONFIGS[car.type]?.maxSteerAngle || 0.75;
        if (Math.abs(targetDiff) > 0.2) {
          // Reversing with negative speed: steer opposite to targetDiff to rotate nose towards targetAngle
          car.recoverySteer = -Math.sign(targetDiff) * maxSteer;
        } else {
          car.recoverySteer = 0;
        }
      }

      // Smooth steering response during reverse turn
      const steer = car.recoverySteer || 0;
      car.steerAngle += (steer - car.steerAngle) * Math.min(1.0, 6.0 * dt);

      if (Math.abs(car.speed) > 0.5) {
        const { wheelBase: revWheelBase } = getVehicleAxleGeometry(car);
        const yawRate = (car.speed / Math.max(12, revWheelBase)) * Math.tan(car.steerAngle);
        car.angularVelocity = yawRate;
        const prevAngle = car.angle;
        car.angle += yawRate * dt;
        car.angle = ((car.angle + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
        (car as any)._aiMidAngle = prevAngle + yawRate * 0.5 * dt;
      } else {
        car.angularVelocity = 0;
        (car as any)._aiMidAngle = car.angle;
      }

      if (car.reverseTimer <= 0) {
        // Recovery complete: smoothly hand off to Pure Pursuit without teleport-snapping body angle
        car.consecutiveReverses = (car.consecutiveReverses || 0) + 1;
        car.aiState = (car.inIntersection || car.currentConnection) ? 'in_intersection' : 'driving';
        car.speed = 18;
        car.stuckTimer = 0;
        car.turnSignal = 'none';
        car.recoveryTargetAngle = undefined;
        car.avoidancePhase = 'none';
        car.avoidanceSpline = null;
        car.avoidanceOffset = 0;
        car.targetAvoidanceOffset = 0;
        car.avoidanceObstacleId = null;
        if (car.consecutiveReverses >= 2) {
          // After repeated reverse attempts, allow immediate S-curve bypass re-evaluation without ghosting
          car.avoidanceCooldown = 0;
          car.speed = 18;
          car.consecutiveReverses = 0;
        }
        trafficDiagnostics.log('info', `Car #${car.id.slice(-4)} recovered from reverse turn maneuver`, car.id);
      }
      continue;
    }

    const profile = ensureDriverProfile(car);

    // Update lane change & obstacle avoidance cooldowns
    if (car.laneChangeCooldown) car.laneChangeCooldown = Math.max(0, car.laneChangeCooldown - dt);
    if (car.avoidanceCooldown) car.avoidanceCooldown = Math.max(0, car.avoidanceCooldown - dt);

    // Minimum-Jerk Quintic Polynomial S-Curve Progression (5th-order trajectory for lane changes, overtaking & bypass)
    if (car.avoidanceSpline) {
      const sp = car.avoidanceSpline;
      const forwardStep = Math.max(0, Math.abs(car.speed)) * dt;
      sp.traveledDist = Math.min(sp.totalDist, sp.traveledDist + forwardStep);
      const u = Math.max(0, Math.min(1, sp.traveledDist / Math.max(1, sp.totalDist)));
      const u2 = u * u;
      const u3 = u2 * u;
      const u4 = u3 * u;
      const u5 = u4 * u;
      // Quintic position poly: 10u^3 - 15u^4 + 6u^5
      const polyPos = 10 * u3 - 15 * u4 + 6 * u5;

      const deltaLat = sp.targetOffset - sp.startOffset;
      car.avoidanceOffset = sp.startOffset + deltaLat * polyPos;
      // Lookahead evaluation of the quintic curve handles tangent feedforward cleanly in Pure Pursuit
      car.avoidanceHeadingBias = 0;

      if (u >= 0.999) {
        car.avoidanceOffset = sp.targetOffset;
        car.avoidanceHeadingBias = 0;
        car.avoidanceSpline = null;

        if (car.aiState === 'lane_changing' || car.aiState === 'overtaking') {
          car.aiState = 'driving';
          car.turnSignal = 'none';
          car.laneChangeState = null;
        }
        if (car.avoidancePhase === 'swerving') {
          car.avoidancePhase = 'passing';
        } else if (car.avoidancePhase === 'returning' && Math.abs(car.avoidanceOffset) < 1.0) {
          car.avoidanceOffset = 0;
          car.targetAvoidanceOffset = 0;
          car.avoidancePhase = 'none';
          car.avoidanceObstacleId = null;
          car.turnSignal = 'none';
          if (car.aiState === 'avoiding_obstacle' || car.aiState === 'evading') {
            car.aiState = 'driving';
          }
          car.avoidanceCooldown = 1.8;
        }
      }
    } else if (car.targetAvoidanceOffset !== undefined) {
      // Fallback smooth convergence if targetAvoidanceOffset was set without a spline
      const targetOff = car.targetAvoidanceOffset;
      const currentOff = car.avoidanceOffset || 0;
      if (Math.abs(targetOff - currentOff) > 1.2) {
        const horizon = car.avoidancePhase === 'emergency_evading'
          ? Math.max(46, Math.abs(car.speed) * 0.85)
          : Math.max(66, Math.abs(car.speed) * 1.2);
        startLateralSpline(car, targetOff, horizon);
      } else {
        car.avoidanceOffset = targetOff;
        car.avoidanceHeadingBias = 0;
        if (car.avoidancePhase === 'swerving') {
          car.avoidancePhase = 'passing';
        } else if (car.avoidancePhase === 'returning' && Math.abs(car.avoidanceOffset) < 1.0) {
          car.avoidanceOffset = 0;
          car.targetAvoidanceOffset = 0;
          car.avoidancePhase = 'none';
          car.avoidanceObstacleId = null;
          car.turnSignal = 'none';
          if (car.aiState === 'avoiding_obstacle' || car.aiState === 'evading') {
            car.aiState = 'driving';
          }
          car.avoidanceCooldown = 1.8;
        }
      }
    } else {
      car.avoidanceHeadingBias = 0;
    }

    // Check if active lane change is completed early when aligned with target lane
    if ((car.aiState === 'lane_changing' || car.aiState === 'overtaking') && !car.avoidanceSpline) {
      const curLane = findLaneById(world, car.currentLaneId);
      if (curLane && curLane.waypoints.length >= 2) {
        const hDiff = Math.abs(angleDiff(curLane.direction, car.angle));
        if (Math.abs(car.avoidanceOffset || 0) < 2.5 && hDiff < 0.22) {
          car.aiState = 'driving';
          car.turnSignal = 'none';
          car.laneChangeState = null;
        }
      }
    }

    // Track elapsed avoidance duration & abort stalled/expired bypasses or stale avoidance inside intersections
    if (car.avoidancePhase && car.avoidancePhase !== 'none') {
      car.avoidanceTimer = (car.avoidanceTimer || 0) + dt;
      const isAvoidanceStalled =
        car.inIntersection ||
        car.avoidanceTimer > 6.5 ||
        (Math.abs(car.speed) < 3.5 && car.avoidanceTimer > 1.8);
      if (isAvoidanceStalled) {
        car.avoidancePhase = 'none';
        car.avoidanceTimer = 0;
        car.avoidanceSpline = null;
        car.targetAvoidanceOffset = 0;
        if (car.inIntersection || car.currentConnection) {
          car.avoidanceOffset = 0;
        }
        car.avoidanceHeadingBias = 0;
        car.avoidanceObstacleId = null;
        car.avoidanceCooldown = 2.0;
        car.turnSignal = 'none';
        if (car.aiState === 'avoiding_obstacle' || car.aiState === 'evading') {
          car.aiState = (car.inIntersection || car.currentConnection) ? 'in_intersection' : 'driving';
        }
      }
    } else {
      car.avoidanceTimer = 0;
      if (car.aiState === 'evading' || car.aiState === 'avoiding_obstacle') {
        car.aiState = (car.inIntersection || car.currentConnection) ? 'in_intersection' : 'driving';
      }
    }

    // Check if obstacle has been passed while in 'passing' or 'emergency_evading' phase
    if (car.avoidancePhase === 'passing' || car.avoidancePhase === 'emergency_evading') {
      let obstacleCleared = true;
      if (car.avoidanceObstacleId) {
        const otherVeh = world.vehicles.find((v) => v.id === car.avoidanceObstacleId);
        if (otherVeh) {
          const obsRelLong = (otherVeh.x - car.x) * Math.cos(car.angle) + (otherVeh.y - car.y) * Math.sin(car.angle);
          if (obsRelLong > -(car.length * 0.5 + otherVeh.length * 0.5 + 10)) {
            obstacleCleared = false;
          }
        } else {
          const prop = world.props.find((p) => p.id === car.avoidanceObstacleId);
          if (prop) {
            const obsRelLong = (prop.x - car.x) * Math.cos(car.angle) + (prop.y - car.y) * Math.sin(car.angle);
            if (obsRelLong > -(car.length * 0.5 + 8)) {
              obstacleCleared = false;
            }
          }
        }
      }

      if (obstacleCleared) {
        // Also ensure no other stationary/slow vehicle is right beside us in the center lane before returning
        const centerClear = isBypassCorridorClear(car, 0, world, propGrid);
        if (centerClear) {
          car.avoidancePhase = 'returning';
          car.turnSignal = (car.avoidanceOffset || 0) > 0 ? 'left' : 'right';
          startLateralSpline(car, 0, Math.max(68, Math.abs(car.speed) * 1.25));
        }
      }
    }

    // 1. Check if vehicle is inside any intersection boundary
    // Strictly only considered inside if on an active connection and within the inner junction box
    let insideIntersection: Intersection | null = null;
    if (car.currentConnection && car.currentConnection.turnType !== 'turnaround') {
      for (const inter of world.intersections) {
        const halfW = inter.width / 2 - 4;
        const halfH = inter.height / 2 - 4;
        if (
          car.x >= inter.x - halfW && car.x <= inter.x + halfW &&
          car.y >= inter.y - halfH && car.y <= inter.y + halfH
        ) {
          insideIntersection = inter;
          break;
        }
      }
    }
    car.inIntersection = insideIntersection !== null;

    // 2. Smooth Continuous Spline Tracking, Rear-Axle Pure Pursuit & Rate-Limited Steering
    const carX = car.x;
    const carY = car.y;
    let activeCornerImmediateCap = Infinity;
    let activeCornerBrakeDecel = Infinity;

    if (car.routeWaypoints && car.routeWaypoints.length > 0) {
      ensureCarSmoothedRoute(car, world);

      if (car.routeWaypoints.length >= 2) {
        const { rearAxleDist, wheelBase } = getVehicleAxleGeometry(car);
        const isHeavyVehicle =
          car.length > 52 ||
          wheelBase > 34 ||
          car.type.startsWith('truck_') ||
          car.type.startsWith('tractor_') ||
          car.type === 'bus';
        const isMoto = car.type.startsWith('moto_') || car.type === 'moped_soviet';
        const isSports = car.type === 'sports' || car.type === 'supercar' || car.type === 'coupe_gt';

        // Resolve optional downstream path for seamless cross-boundary lookahead & curvature preview
        let exitLookaheadPath: Vector2D[] | undefined;
        let curvePreviewPath: Vector2D[] | undefined;
        if (car.currentConnection) {
          const destLane = findLaneById(world, car.currentConnection.targetLaneId);
          if (destLane && destLane.waypoints && destLane.waypoints.length >= 2) {
            exitLookaheadPath = getSmoothedLaneWaypoints(destLane);
            curvePreviewPath = exitLookaheadPath;
          }
        } else if (car.currentLaneId) {
          const curLane = findLaneById(world, car.currentLaneId);
          if (curLane && curLane.connections && curLane.connections.length > 0) {
            const previewConn =
              curLane.connections.find((c) => c.turnType === car.plannedTurn) || curLane.connections[0];
            if (previewConn && previewConn.pathWaypoints && previewConn.pathWaypoints.length >= 2) {
              curvePreviewPath = getSmoothedConnectionWaypoints(world, previewConn, curLane);
              // Preview into the upcoming turn curve when NOT holding at a red light or yield,
              // so wheels start steering naturally on entry instead of overshooting straight into the intersection!
              const lastCurWp = car.routeWaypoints[car.routeWaypoints.length - 1];
              const dEndPreview = lastCurWp ? Math.hypot(lastCurWp.x - carX, lastCurWp.y - carY) : 999;
              if (
                dEndPreview < 68 &&
                car.aiState !== 'stopping_light' &&
                car.aiState !== 'yielding' &&
                car.speed > 12
              ) {
                exitLookaheadPath = curvePreviewPath;
              }
            }
          }
        }

        const absSpeed = Math.abs(car.speed);
        const cosA = Math.cos(car.angle);
        const sinA = Math.sin(car.angle);
        const rearX = carX - cosA * rearAxleDist;
        const rearY = carY - sinA * rearAxleDist;

        // Lateral acceleration comfort limit tailored to vehicle mass, actual road grip & driver personality
        const wwAi = getEffectiveWeatherWeights(world);
        const gripSpeedScale = Math.max(0.50, Math.min(1.0, Math.sqrt(Math.max(0.20, wwAi.effectiveGrip))));
        const baseLatAccel = isHeavyVehicle ? 110 : isSports ? 195 : isMoto ? 175 : 150;
        const aLatMax = baseLatAccel * (profile.corneringFactor || 1.0) * gripSpeedScale;

        const prevIdx = Math.max(0, Math.min(car.routeWaypoints.length - 2, (car.targetWaypointIndex || 1) - 1));
        const curvScanDist = Math.max(145, absSpeed * 1.65 + 60);
        const nearCurvScanDist = Math.max(58, wheelBase * 1.8 + absSpeed * 0.24);
        const curvScan = scanUpcomingCurvature(
          car.routeWaypoints,
          prevIdx,
          0,
          curvScanDist,
          nearCurvScanDist,
          Math.max(0, car.speed),
          aLatMax,
          curvePreviewPath
        );
        activeCornerImmediateCap = curvScan.immediateSpeedCap;
        activeCornerBrakeDecel = curvScan.cornerBrakeDecel;

        // Continuous lookahead distance (shrinks rapidly when entering tight corners so cars don't cut curbs or swing wide)
        const curveTightness = Math.min(1, curvScan.nearCurvature / 0.013);
        const baseLookahead = Math.max(wheelBase * 1.08, 24) + absSpeed * 0.23;
        const cornerLookahead = Math.max(wheelBase * 0.58, 16) + absSpeed * 0.08;
        const targetLookahead = Math.min(108, baseLookahead * (1 - curveTightness) + cornerLookahead * curveTightness);
        const prevLookahead: number =
          typeof (car as any)._smoothedLookahead === 'number' ? (car as any)._smoothedLookahead : targetLookahead;
        const lookSmoothRate = targetLookahead < prevLookahead ? 18.0 : 9.0;
        const lookaheadDist = prevLookahead + (targetLookahead - prevLookahead) * Math.min(1, lookSmoothRate * dt);
        (car as any)._smoothedLookahead = lookaheadDist;

        const track = evaluateSmoothPathTracking(
          carX,
          carY,
          car.angle,
          rearX,
          rearY,
          car.routeWaypoints,
          car.targetWaypointIndex || 0,
          lookaheadDist,
          exitLookaheadPath
        );

        car.targetWaypointIndex = track.nextTargetIdx;

        // Recompute curvature precisely from the projected point when approaching bends closely
        if (Math.abs(track.closestSegIdx - prevIdx) >= 1) {
          const refinedCurv = scanUpcomingCurvature(
            car.routeWaypoints,
            track.closestSegIdx,
            track.closestT,
            curvScanDist,
            nearCurvScanDist,
            Math.max(0, car.speed),
            aLatMax,
            curvePreviewPath
          );
          activeCornerImmediateCap = refinedCurv.immediateSpeedCap;
          activeCornerBrakeDecel = refinedCurv.cornerBrakeDecel;
        }

        const isCurveOrTurn = !!car.currentConnection || curvScan.nearCurvature > 0.004;
        const advanceThreshold = isCurveOrTurn ? 11.5 : 15.0;
        if (
          track.remDistToEnd <= advanceThreshold ||
          // remDistToEnd: a turnaround loop ends next to its start, being near the last point is not enough there
          (track.distToLastWp < 46 && track.lastWpAhead < -2.5 && track.remDistToEnd <= 80)
        ) {
          advanceCarRoute(car, world);
        }

        // Smooth lateral offset: gentle personal lane bias fades naturally on curves,
        // and active quintic S-curves evaluate feedforward offset at the lookahead arc point.
        const isAvoidingNow = !!(car.avoidancePhase && car.avoidancePhase !== 'none');
        const naturalBias = !isAvoidingNow ? profile.preferredLaneBias * (1 - curveTightness * 0.85) : 0;
        const currentAvoidOff = car.avoidanceOffset || 0;
        let lookaheadAvoidOff = currentAvoidOff;
        if (car.avoidanceSpline) {
          const sp = car.avoidanceSpline;
          const uLook = Math.max(0, Math.min(1, (sp.traveledDist + lookaheadDist * 0.48) / Math.max(1, sp.totalDist)));
          const u2 = uLook * uLook;
          const u3 = u2 * uLook;
          const u4 = u3 * uLook;
          const u5 = u4 * uLook;
          const polyLook = 10 * u3 - 15 * u4 + 6 * u5;
          lookaheadAvoidOff = sp.startOffset + (sp.targetOffset - sp.startOffset) * polyLook;
        }

        const currentTotalOffset = currentAvoidOff + naturalBias;
        const lookaheadTotalOffset = lookaheadAvoidOff + naturalBias;

        const targetX = track.lookaheadPt.x + track.lookaheadNormX * lookaheadTotalOffset;
        const targetY = track.lookaheadPt.y + track.lookaheadNormY * lookaheadTotalOffset;

        // Rear-axle Pure Pursuit + subtle damped cross-track correction along straights
        const ldx = targetX - rearX;
        const ldy = targetY - rearY;
        const distToTarget = Math.hypot(ldx, ldy);
        const rawAlpha = angleDiff(Math.atan2(ldy, ldx), car.angle);
        const latErr = track.signedLatOffset - currentTotalOffset;
        const cteGain = 0.22 * (1 - 0.30 * curveTightness);
        const cteCorrection = -Math.atan2(latErr * cteGain, Math.max(20, lookaheadDist));
        const alpha = Math.max(-Math.PI * 0.72, Math.min(Math.PI * 0.72, rawAlpha + cteCorrection));

        const ppChord = Math.max(wheelBase * 0.76, Math.min(distToTarget, lookaheadDist * 1.2));
        const curvature = (2 * Math.sin(alpha)) / ppChord;

        // Physically plausible wheel lock; allow full lock for ALL vehicles during tight low-speed intersection turns
        const cfgMaxSteer = CAR_CONFIGS[car.type]?.maxSteerAngle || 0.65;
        let maxSteerLimit = Math.min(0.74, Math.max(0.58, cfgMaxSteer));
        if (isHeavyVehicle) {
          maxSteerLimit = Math.min(0.68, maxSteerLimit);
        }
        const isTightManeuver = (car.avoidancePhase === 'swerving' || car.avoidancePhase === 'emergency_evading') && absSpeed < 55;
        const isTightJunctionTurn = Boolean(
          (car.currentConnection || (exitLookaheadPath && curveTightness > 0.45)) &&
          Math.abs(curvature * wheelBase) > 0.45 &&
          absSpeed < 108
        );
        const tightLockMax = isHeavyVehicle && wheelBase > 40 ? 0.88 : 0.82;
        if ((car.currentConnection?.turnType === 'turnaround' || (car as any).isFireDispatch || isTightManeuver) && absSpeed < 65) {
          maxSteerLimit = Math.max(maxSteerLimit, tightLockMax);
        } else if (isTightJunctionTurn) {
          // Turn calmly at full steering lock instead of swinging wide into oncoming traffic or curbs
          maxSteerLimit = Math.min(tightLockMax, Math.max(maxSteerLimit, Math.atan(Math.abs(curvature * wheelBase))));
        }

        const desiredSteer = Math.max(-maxSteerLimit, Math.min(maxSteerLimit, Math.atan(curvature * wheelBase)));

        // Responsive front-wheel steering actuator during junction turns so cars don't overshoot straight past the apex
        const isEvadingNow = car.avoidancePhase === 'emergency_evading' || car.aiState === 'evading' || isTightManeuver;
        const steerGain = isEvadingNow ? 10.5 : isTightJunctionTurn ? 10.8 : car.currentConnection ? 9.4 : (isHeavyVehicle ? 6.0 : 7.8);
        const maxSteerRate = isEvadingNow ? 3.4 : isTightJunctionTurn ? (isHeavyVehicle ? 3.1 : 4.0) : car.currentConnection ? (isHeavyVehicle ? 2.6 : 3.4) : (isHeavyVehicle ? 1.9 : 2.5);
        const rawSteerDelta = (desiredSteer - car.steerAngle) * Math.min(1.0, steerGain * dt);
        const maxSteerStep = maxSteerRate * dt;
        car.steerAngle += Math.max(-maxSteerStep, Math.min(maxSteerStep, rawSteerDelta));

        // Pure physical Ackermann bicycle yaw rate around rear axle (zero artificial spin multipliers)
        if (absSpeed > 0.5) {
          const yawRate = (car.speed / wheelBase) * Math.tan(car.steerAngle);
          car.angularVelocity = yawRate;
          const prevAngle = car.angle;
          car.angle += yawRate * dt;
          car.angle = ((car.angle + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
          (car as any)._aiMidAngle = prevAngle + yawRate * 0.5 * dt;
        } else {
          car.angularVelocity = 0;
          (car as any)._aiMidAngle = car.angle;
        }

        // Turn signal management (prioritize active lane change and avoidance turn signals)
        if (car.avoidancePhase && car.avoidancePhase !== 'none') {
          // Preserve active obstacle bypass signal
        } else if (car.aiState === 'lane_changing' || car.aiState === 'overtaking') {
          // Preserve active lane change signal
        } else if (car.turnSignal === 'hazard') {
          // Preserve hazard flashers
        } else if (car.plannedTurn === 'left' || car.currentConnection?.turnType === 'turnaround') {
          car.turnSignal = 'left';
        } else if (car.plannedTurn === 'right') {
          car.turnSignal = 'right';
        } else {
          car.turnSignal = 'none';
        }
      } else {
        advanceCarRoute(car, world);
      }
    } else {
      reacquireClosestLane(car, world);
    }

    // --- EXPERIMENTAL MODE: GEMINI DECISIONS API (gemini-decision-1) TRAFFIC AI ---
    if (useGeminiTraffic && !(car as any).isFireDispatch) {
      activeAiVehicleIds.add(car.id);
      const perception = buildGeminiVehiclePerception(
        car,
        world,
        profile,
        isEmergencyYielding,
        vehGrid,
        pedGrid,
        propGrid
      );
      geminiBatchCandidates.push({ distToPlayer: Math.sqrt(distSqToPlayer), perception });

      const decision = geminiTrafficController.getDecision(car.id);
      if (!decision) {
        geminiHasUndecidedVehicle = true;
      }
      if (
        (perception.leadClosingTtcSec !== null && perception.leadClosingTtcSec < 2.2) ||
        (perception.leadGapM !== null && perception.leadGapM <= perception.stoppingDistM * 1.05 && perception.speedKmh > 5) ||
        (perception.pedestrianAheadM !== null && perception.pedestrianAheadM < 12) ||
        perception.headOnConflict
      ) {
        geminiHasUrgentHazard = true;
      }

      applyGeminiDecisionToVehicle(car, world, profile, perception, decision, dt, vehGrid, propGrid);

      if (Math.abs(car.speed) < 3.5 && car.aiState !== 'stopping_light' && car.aiState !== 'yielding') {
        car.stuckTimer += dt;
        deadlockedCars++;
      } else {
        car.stuckTimer = Math.max(0, car.stuckTimer - dt * 2.0);
      }
      continue;
    }

    // 3. Multi-Zone Intelligent Obstacle Perception, Lane Changing & Evasion
    let minGapToLeadCar = 999;
    let leadCarSpeed = 0;
    let hasLeadCar = false;
    let hasLeadVehicle = false;
    let leadVehicleRef: Vehicle | null = null;
    let hasStaticPropObstacle = false;
    car.hasHeadOnConflict = false;

    // Proactively scan for obstacles on the move, multi-car platoon braking waves, stopped/slow cars, solid props, and imminent collision threats
    const {
      leadObstacle,
      platoonBrakingObstacle,
      imminentHeadOnThreat,
      imminentForwardThreat,
    } = scanTrafficObstacles(car, world, vehGrid, propGrid);

    const emergencyThreat = imminentHeadOnThreat || imminentForwardThreat;

    // PRIORITY 1: Realistic Emergency Collision Evasion (Уход от столкновения — с учётом человеческого фактора и реакции)
    if (
      emergencyThreat &&
      !car.inIntersection &&
      !car.currentConnection &&
      !(car.currentLaneId && car.currentLaneId.includes('_ring_')) &&
      car.speed > 28
    ) {
      if (imminentHeadOnThreat) {
        car.hasHeadOnConflict = true;
      }

      // Evaluate driver's perception-reaction decision once per threat encounter
      if (!car.evasionDecision || car.evasionDecision.threatId !== emergencyThreat.id || nowSec - car.evasionDecision.decidedAt > 2.5) {
        const decisionHash = hashStringDeterministic(`${car.id}_evade_${emergencyThreat.id}`);
        const roll = (decisionHash % 1000) / 1000;

        // Driver successfully initiates evasive steering if:
        // 1. Roll is within driver's attentiveness probability, AND
        // 2. Time-to-collision allows physical steering reaction (or driver is a high-reflex archetype)
        const threatTtc = emergencyThreat.ttc ?? 99;
        const hasReactionWindow = threatTtc >= profile.reactionTime * 0.65 || profile.attentiveness >= 0.88;
        const willAttemptEvasion = roll < profile.attentiveness && hasReactionWindow;

        let chosenOffset = 0;
        if (willAttemptEvasion) {
          const corridorOff = findBestEscapeCorridor(
            car,
            emergencyThreat,
            world,
            vehGrid,
            propGrid
          );
          if (corridorOff !== null) {
            chosenOffset = corridorOff;
          }
        } else if (threatTtc < 0.65 && roll < profile.attentiveness + 0.18) {
          // Last-moment partial panic swerve by a driver who noticed late
          const corridorOff = findBestEscapeCorridor(
            car,
            emergencyThreat,
            world,
            vehGrid,
            propGrid
          );
          if (corridorOff !== null) {
            chosenOffset = corridorOff * 0.72;
          }
        }

        car.evasionDecision = {
          threatId: emergencyThreat.id,
          willEvade: Math.abs(chosenOffset) > 4.0,
          chosenOffset,
          decidedAt: nowSec,
        };
      }

      if (car.evasionDecision.willEvade && Math.abs(car.evasionDecision.chosenOffset) > 4.0) {
        const evadeOffset = car.evasionDecision.chosenOffset;
        if (car.avoidancePhase !== 'emergency_evading' || Math.abs((car.targetAvoidanceOffset || 0) - evadeOffset) > 3.0) {
          const evasionHorizon = Math.max(40, Math.min(115, Math.max(car.speed, 45) * 0.78));
          startLateralSpline(car, evadeOffset, evasionHorizon);
        }
        car.aiState = 'evading';
        car.avoidancePhase = 'emergency_evading';
        car.avoidanceObstacleId = emergencyThreat.id;
        car.turnSignal = evadeOffset > 0 ? 'right' : 'left';
      }
      // Whether swerving or panic-braking in-lane, alert with horn
      car.honkTimer = 0.8;
      car.isHonking = true;
    }

    // PRIORITY 2: MOBIL Lane Changing, Overtaking, Keep-Right Yielding & Pre-Turn Alignment (Перестроение)
    if (
      !car.inIntersection &&
      !car.currentConnection &&
      !(car.currentLaneId && car.currentLaneId.includes('_ring_')) &&
      car.aiState !== 'evading' &&
      car.avoidancePhase === 'none' &&
      (!car.laneChangeCooldown || car.laneChangeCooldown <= 0)
    ) {
      const { leftLane, rightLane } = getAdjacentSameDirectionLanes(world, car.currentLaneId);
      let bestLane: RoadSegment['lanePaths'][0] | null = null;
      let bestDir: 'left' | 'right' | null = null;
      let bestUtility = -Infinity;
      let bestReason: 'overtake' | 'keep_right' | 'turn_align' | 'bypass' = 'overtake';

      if (leftLane) {
        const leftEval = evaluateMobilLaneChange(car, leftLane, 'left', leadObstacle, world, vehGrid, propGrid);
        if (leftEval.shouldChange && leftEval.utility > bestUtility) {
          bestUtility = leftEval.utility;
          bestLane = leftLane;
          bestDir = 'left';
          bestReason = leftEval.reason;
        }
      }
      if (rightLane) {
        const rightEval = evaluateMobilLaneChange(car, rightLane, 'right', leadObstacle, world, vehGrid, propGrid);
        if (rightEval.shouldChange && rightEval.utility > bestUtility) {
          bestUtility = rightEval.utility;
          bestLane = rightLane;
          bestDir = 'right';
          bestReason = rightEval.reason;
        }
      }

      if (bestLane && bestDir) {
        executeLaneChange(car, bestLane, bestDir);
        car.aiState = bestReason === 'overtake' ? 'overtaking' : 'lane_changing';
      }
    }

    // PRIORITY 3: Continuous Quintic S-Curve Obstacle Bypass on the Move (Умный объезд препятствий и аварий)
    // Uses full lateral bounding span [minLatSpan, maxLatSpan] of the obstacle or multi-car wreck cluster
    // Note: in Canvas 2D (-sin, cos), +offset = RIGHT (shoulder), -offset = LEFT (oncoming/adjacent lane)
    const bypassLookahead = Math.max(145, 75 + car.speed * 1.15);
    if (
      leadObstacle &&
      car.avoidancePhase === 'none' &&
      car.aiState !== 'lane_changing' &&
      car.aiState !== 'overtaking' &&
      car.aiState !== 'evading' &&
      (!car.avoidanceCooldown || car.avoidanceCooldown <= 0) &&
      !car.inIntersection &&
      !car.currentConnection &&
      leadObstacle.distLong < bypassLookahead &&
      (leadObstacle.isSlow || leadObstacle.isCrashed || leadObstacle.isParked || leadObstacle.isBypassableStationary || leadObstacle.type === 'prop')
    ) {
      const carHalfW = car.width * 0.5;
      const safetyMargin = 5.5;

      // Exact lateral offsets required to clear the entire lateral span [minLatSpan, maxLatSpan]:
      // Left bypass (-neededLeftMag): right flank (-offset + carHalfW) < minLatSpan - safetyMargin
      const neededLeftMag = Math.min(42.0, Math.max(0, -leadObstacle.minLatSpan + carHalfW + safetyMargin));
      // Right bypass (+neededRightMag): left flank (+offset - carHalfW) > maxLatSpan + safetyMargin
      const neededRightMag = Math.min(42.0, Math.max(0, leadObstacle.maxLatSpan + carHalfW + safetyMargin));

      const preferLeft = leadObstacle.signedLat >= -2.5;
      const splineHorizon = Math.max(62, Math.min(150, Math.max(leadObstacle.distLong * 0.92, car.speed * 1.1)));

      const initiateForwardBypass = (chosenOffset: number, signal: 'left' | 'right') => {
        const minManeuverDist = car.length * 0.5 + leadObstacle.length * 0.5 + 24;
        const effectiveHorizon = leadObstacle.distLong < minManeuverDist
          ? Math.max(32, Math.min(splineHorizon, Math.max(32, leadObstacle.distLong * 0.88)))
          : splineHorizon;
        car.avoidancePhase = 'swerving';
        startLateralSpline(car, chosenOffset, effectiveHorizon);
        car.avoidanceObstacleId = leadObstacle.id;
        car.turnSignal = Math.abs(chosenOffset) > 7 ? signal : 'none';
        car.aiState = 'avoiding_obstacle';
        car.targetSpeed = Math.max(car.speed, 38);
      };

      if (preferLeft) {
        const hasOncomingConflict = neededLeftMag > 3.5 && isOncomingConflictWithOffset(car, -neededLeftMag, world, vehGrid);
        const isLeftClear = neededLeftMag > 3.5 && isBypassCorridorClear(car, -neededLeftMag, world, propGrid, vehGrid, leadObstacle.id);
        const isRightClear = neededRightMag > 3.5 && isBypassCorridorClear(car, +neededRightMag, world, propGrid, vehGrid, leadObstacle.id);

        if (!hasOncomingConflict && isLeftClear) {
          initiateForwardBypass(-neededLeftMag, 'left');
        } else if (isRightClear && (!hasOncomingConflict || neededRightMag <= 34.0)) {
          // Shoulder/right bypass is physically clear and avoids waiting on busy oncoming lane
          initiateForwardBypass(+neededRightMag, 'right');
        } else if (hasOncomingConflict && isLeftClear && (car.stoppedYieldTimer || 0) < 4.0) {
          // Left bypass physically clear of props, temporarily yielding to oncoming traffic before pulling out
          car.aiState = 'yielding';
          isYieldingThisFrame = true;
          car.turnSignal = 'left';
        } else if (isRightClear) {
          initiateForwardBypass(+neededRightMag, 'right');
        }
      } else {
        // Obstacle is on the left side of lane -> Prefer right bypass (+neededRightMag)
        const isRightClear = neededRightMag > 3.5 && isBypassCorridorClear(car, +neededRightMag, world, propGrid, vehGrid, leadObstacle.id);
        if (isRightClear) {
          initiateForwardBypass(+neededRightMag, 'right');
        } else if (neededLeftMag > 3.5) {
          // Fallback left bypass (-neededLeftMag)
          const hasOncomingConflict = isOncomingConflictWithOffset(car, -neededLeftMag, world, vehGrid);
          const isLeftClear = isBypassCorridorClear(car, -neededLeftMag, world, propGrid, vehGrid, leadObstacle.id);
          if (!hasOncomingConflict && isLeftClear) {
            initiateForwardBypass(-neededLeftMag, 'left');
          } else if (hasOncomingConflict && isLeftClear && (car.stoppedYieldTimer || 0) < 4.0) {
            car.aiState = 'yielding';
            isYieldingThisFrame = true;
            car.turnSignal = 'left';
          }
        }
      }
    }

    const carCos = Math.cos(car.angle);
    const carSin = Math.sin(car.angle);
    const halfL = car.length / 2;
    const halfW = car.width / 2;

    const fx = car.x + carCos * halfL;
    const fy = car.y + carSin * halfL;
    // In Canvas 2D (+Y down): (-sin, cos) is front-RIGHT corner, (+sin, -cos) is front-LEFT corner
    const frx = car.x + carCos * halfL - carSin * halfW;
    const fry = car.y + carSin * halfL + carCos * halfW;
    const flx = car.x + carCos * halfL + carSin * halfW;
    const fly = car.y + carSin * halfL - carCos * halfW;

    const hasCurveWaypoints = !!(car.routeWaypoints && car.routeWaypoints.length >= 2);
    const forwardLookaheadDist = Math.max(120, Math.min(850, 70 + car.speed * 1.8));
    // Keep straight bumper rays short when following curved route waypoints so rays don't overshoot corners into cross lanes
    const L_center = hasCurveWaypoints ? Math.min(48, Math.max(20, car.speed * 0.35 + 18)) : forwardLookaheadDist;
    const L_side = hasCurveWaypoints ? Math.min(28, Math.max(12, car.speed * 0.22 + 12)) : Math.max(65, Math.min(500, 45 + car.speed * 1.2));

    const centralRayEnd = { x: fx + carCos * L_center, y: fy + carSin * L_center };
    const leftRayEnd = { x: flx + Math.cos(car.angle - 0.22) * L_side, y: fly + Math.sin(car.angle - 0.22) * L_side };
    const rightRayEnd = { x: frx + Math.cos(car.angle + 0.22) * L_side, y: fry + Math.sin(car.angle + 0.22) * L_side };

    const carOBB = getOBB(car, 1);
    const nearbyVehicles = vehGrid ? vehGrid.queryRadius(car.x, car.y, Math.max(350, forwardLookaheadDist + 80)) : world.vehicles;

    for (const other of nearbyVehicles) {
      if (other.id === car.id || other.isParked) continue;

      // Only active siren emergency ghosting bypasses obstacle detection
      if ((car.ghostingAlpha !== undefined && car.ghostingAlpha < 0.82) ||
          (other.ghostingAlpha !== undefined && other.ghostingAlpha < 0.82)) {
        continue;
      }

      const relX = other.x - car.x;
      const relY = other.y - car.y;
      const directDist = Math.hypot(relX, relY);

      if (directDist > forwardLookaheadDist + 60) continue;

      const distLong = relX * carCos + relY * carSin;
      const signedLat = relX * -carSin + relY * carCos;
      const distLat = Math.abs(signedLat);
      const combinedHalfW = (car.width + other.width) * 0.5 + 4.5;
      const combinedHalfL = (car.length + other.length) * 0.5;

      const aDiff = Math.abs(angleDiff(other.angle, car.angle));

      // Head-on encounter detection (facing each other nose-to-nose in same corridor)
      if (aDiff > 2.0 && directDist < 85 && distLong > -10 && distLat < combinedHalfW + 6) {
        car.hasHeadOnConflict = true;
      }

      // --- FRENET FRAME (S, D) EVALUATION ---
      // When following a lane curve, determine longitudinal position S along the polyline.
      let isBehindInFrenet = false;
      let frenetDeltaS = distLong;
      let frenetDistLat = distLat;
      if (car.routeWaypoints && car.routeWaypoints.length >= 2) {
        const carFrontX = car.x + carCos * (car.length * 0.5);
        const carFrontY = car.y + carSin * (car.length * 0.5);
        const carF = projectPointToFrenet(carFrontX, carFrontY, car.routeWaypoints, car.targetWaypointIndex || 0);
        const otherF = projectPointToFrenet(other.x, other.y, car.routeWaypoints, car.targetWaypointIndex || 0);
        frenetDeltaS = otherF.s - carF.s;
        frenetDistLat = Math.abs(otherF.d - (car.avoidanceOffset || 0));

        // Only treat as behind when BOTH Frenet delta_S <= 0.5 AND straight-line distLong <= 2.0:
        // prevents polyline endpoint clamping from blinding a car when the lead car has entered an intersection!
        if (frenetDeltaS <= 0.5 && distLong <= 2.0) {
          isBehindInFrenet = true;
        }
      } else {
        if (distLong <= 0.5) {
          isBehindInFrenet = true;
        }
      }

      // If other is behind in Frenet frame, completely ignore it:
      // It cannot be a lead car, cannot trigger braking, cannot trigger yield conflict!
      if (isBehindInFrenet) {
        continue;
      }

      // Check 1: Direct in-lane corridor follower detection (both straight tangent AND curved Frenet lane!)
      // If following a curved route, straight tangent ray must not false-flag waiting vehicles on adjacent spoke/cross lanes
      const effectiveDistLat = Math.abs(signedLat - (car.avoidanceOffset || 0));
      const hasLaneCurve = Boolean(car.routeWaypoints && car.routeWaypoints.length > 2);
      const isAheadStraight = (!hasLaneCurve || other.currentLaneId === car.currentLaneId) &&
        distLong > 0 && distLong < forwardLookaheadDist && effectiveDistLat < combinedHalfW && aDiff < 1.4;
      const isAheadOnCurve =
        hasLaneCurve &&
        frenetDeltaS > 0 &&
        frenetDeltaS < forwardLookaheadDist &&
        frenetDistLat < combinedHalfW &&
        aDiff < 1.55;
      const isDirectlyAheadInCorridor = isAheadOnCurve || isAheadStraight;

      if (isDirectlyAheadInCorridor) {
        const isBeingBypassed = (car.avoidancePhase === 'passing' || car.avoidancePhase === 'swerving' || car.aiState === 'avoiding_obstacle') &&
          (car.avoidanceObstacleId === other.id || Math.abs(car.avoidanceOffset || 0) > 2.0);
        const longitudinalLeadDist = isAheadStraight
          ? distLong
          : Math.min(distLong > 0 ? distLong : frenetDeltaS, frenetDeltaS);
        const physicalBumperGap = longitudinalLeadDist - combinedHalfL;
        const netGap = Math.max(0.1, physicalBumperGap - 18); // 18px safe bumper clearance buffer
        const isSteeringOutClear = isBeingBypassed &&
          Math.abs(car.targetAvoidanceOffset || 0) > 4.0 &&
          physicalBumperGap > 5.0 &&
          !isVehicleForwardPathBlocked(car, other, 12);
        const isPriorityClearPass = Boolean(
          car.priorityPassUntil &&
          nowSec < car.priorityPassUntil &&
          car.priorityPassIgnoreId === other.id &&
          !isVehicleForwardPathBlocked(car, other, 14)
        );
        if ((isBeingBypassed && netGap > 12) || isSteeringOutClear || isPriorityClearPass) {
          // Bypass or cleared deadlock pass in progress! Keep rolling forward smoothly
        } else {
          if (netGap < minGapToLeadCar) {
            minGapToLeadCar = netGap;
            leadCarSpeed = Math.max(0, other.speed);
            hasLeadCar = true;
            hasLeadVehicle = true;
            leadVehicleRef = other;
          }
          continue;
        }
      }

      // Check OBB intersection and Multi-Ray intersections
      const isCarHeavy = car.length > 52 || (car.wheelBase || 28) > 34;
      const isOtherHeavy = other.length > 52 || (other.wheelBase || 28) > 34;
      let safetyBuffer = 2.5;
      
      // Moderate safety buffer for heavy vehicles turning on curves without causing false 48px adjacent-lane hits
      if ((isCarHeavy && car.currentConnection) || (isOtherHeavy && other.currentConnection)) {
        safetyBuffer = 6.5;
      }
      
      const otherOBB = getOBB(other, safetyBuffer);
      const isOverlapping = isOBBOverlapping(carOBB, otherOBB);

      // Inside intersections or roundabout rings: if both vehicles have remaining route trajectories that do NOT cross/approach
      // AND they aren't physically blocking/overlapping right now, skip so parallel/diverging paths flow smoothly!
      if ((car.inIntersection || car.currentConnection || car.currentLaneId?.includes('_ring_') || other.inIntersection || other.currentConnection) && !isOverlapping && aDiff > 0.35) {
        if (car.routeWaypoints && car.routeWaypoints.length >= 2 && other.routeWaypoints && other.routeWaypoints.length >= 2) {
          const myStartIdx = Math.max(0, (car.targetWaypointIndex || 1) - 1);
          const otherStartIdx = Math.max(0, (other.targetWaypointIndex || 1) - 1);
          const myRem = [{ x: car.x, y: car.y }, ...car.routeWaypoints.slice(myStartIdx, myStartIdx + 10)];
          const otherRem = [{ x: other.x, y: other.y }, ...other.routeWaypoints.slice(otherStartIdx, otherStartIdx + 10)];
          const minSep = (car.width + other.width) * 0.5 + 3.5;
          if (!doPathsIntersectOrConflict(myRem, otherRem, minSep) && !isVehicleForwardPathBlocked(car, other, 24)) {
            continue;
          }
        }
      }

      // Oncoming traffic separated by lanes on straight or curved roads -> Ignore
      if (aDiff > 1.35 && !isOverlapping) {
        if (!car.currentConnection && !other.currentConnection && frenetDistLat > (car.width + other.width) * 0.5 + 3.5 && distLat > 16) {
          continue;
        }
        // Stationary cars waiting outside intersections/connections on a different lane (e.g. behind spoke yield line) are not oncoming collision threats
        if (Math.abs(other.speed) < 2.0 && !other.inIntersection && !other.currentConnection && !other.isParked && other.currentLaneId !== car.currentLaneId) {
          continue;
        }
        const tightPathOBB = getOBB(other, car.width * 0.5 + 2.0);
        let hitsMyPath = false;
        if (car.routeWaypoints && car.routeWaypoints.length >= 2) {
          let scanDist = 0;
          const startWi = Math.max(1, car.targetWaypointIndex || 1);
          for (let wi = startWi; wi < car.routeWaypoints.length; wi++) {
            const prev = car.routeWaypoints[wi - 1];
            const wp = car.routeWaypoints[wi];
            scanDist += Math.hypot(wp.x - prev.x, wp.y - prev.y);
            if (isRayIntersectingOBB(prev, wp, tightPathOBB)) {
              hitsMyPath = true;
              break;
            }
            if (scanDist > 95) break;
          }
        }
        if (!hitsMyPath) {
          continue;
        }
      }

      // Cross-traffic / Angled road encounter (highways, crossings, 90-degree meetings)
      // Check if 'other' is penetrating 'car's forward driving lane corridor
      const corridorCheck = isVehiclePenetratingDrivingCorridor(car, other, forwardLookaheadDist);

      const isCentralIntersect = isRayIntersectingOBB({ x: fx, y: fy }, centralRayEnd, otherOBB);
      const isLeftIntersect = isRayIntersectingOBB({ x: flx, y: fly }, leftRayEnd, otherOBB);
      const isRightIntersect = isRayIntersectingOBB({ x: frx, y: fry }, rightRayEnd, otherOBB);
      const isRayIntersect = isCentralIntersect || isLeftIntersect || isRightIntersect;

      // Trajectory overlap check along vehicle's remaining planned path using exact OBB swept segments
      // (never giant bounding-circle radius that false-flags parallel lanes 48px away!)
      let isTrajectoryConflict = false;
      if (car.routeWaypoints && car.routeWaypoints.length >= 2) {
        // Ignore trajectory conflicts with stationary vehicles outside intersections (parked or waiting at own stop line)
        const isOtherStationaryOutside = Math.abs(other.speed) < 2.0 && !other.inIntersection && !other.currentConnection;
        if (!isOtherStationaryOutside && !other.isParked) {
          let scanDist = 0;
          const otherTightOBB = getOBB(other, car.width * 0.5 + 3.0);
          const startWi = Math.max(1, car.targetWaypointIndex || 1);
          for (let wi = startWi; wi < car.routeWaypoints.length; wi++) {
            const prev = car.routeWaypoints[wi - 1];
            const wp = car.routeWaypoints[wi];
            scanDist += Math.hypot(wp.x - prev.x, wp.y - prev.y);
            if (isRayIntersectingOBB(prev, wp, otherTightOBB)) {
              isTrajectoryConflict = true;
              break;
            }
            if (scanDist > 110) break;
          }
        }
      }

      if (aDiff > 0.35 && !isOverlapping) {
        // When following a curved route, straight bumper rays shoot off-tangent into sidewalk/cross street props/cars:
        // if other is on a different lane and outside our curved Frenet corridor, straight ray overshoot is ignored
        const isRayValid = hasLaneCurve && other.currentLaneId !== car.currentLaneId && !corridorCheck.isInCorridor ? false : isRayIntersect;
        if (!corridorCheck.isInCorridor && !isRayValid && !isTrajectoryConflict) {
          // Other vehicle is crossing, adjacent, or waiting outside our forward driving lane corridor!
          // Our path is completely clear — do NOT stop or yield!
          continue;
        }
      }

      const isConflict = isOverlapping || isRayIntersect || isTrajectoryConflict || corridorCheck.isInCorridor;

      if (isConflict) {
        // Evaluate pairwise arbitration ONLY for actual physical/intersection deadlocks (never at red lights or queued traffic!)
        const isSameDirectionAhead = distLong > 0 && aDiff < 0.6 && !car.inIntersection && !other.inIntersection;
        const isPhysicalEncounter =
          isOverlapping ||
          isVehicleForwardPathBlocked(car, other, 60) ||
          isVehicleForwardPathBlocked(other, car, 60) ||
          (car.inIntersection && other.inIntersection);
        let electedSovereignLeader = false;
        let electedYieldToOther = false;
        if (!isSameDirectionAhead && isPhysicalEncounter && car.aiState !== 'stopping_light' && !(car as any).isQueuedForRedLight) {
          const pairwiseEncounter = globalMutualYieldArbiter.registerEncounter(
            car,
            other,
            car.speed < 2.5 || car.aiState === 'yielding',
            nowSec,
            world,
            nearbyVehicles
          );

          if (pairwiseEncounter.isSovereignLeader) {
            car.priorityPassUntil = nowSec + 3.5;
            car.priorityPassIgnoreId = other.id;
            electedSovereignLeader = true;
          } else if (pairwiseEncounter.sovereignId === other.id) {
            electedYieldToOther = true;
          }
        }

        // STRICT DETERMINISTIC ПДД PRIORITY ARBITRATION
        let weHavePriority = false;
        const myTurn = car.currentConnection?.turnType || car.plannedTurn || 'straight';
        const otherTurn = other.currentConnection?.turnType || other.plannedTurn || 'straight';
        const activeInterId = insideIntersection?.id || car.currentConnection?.intersectionId || other.currentConnection?.intersectionId;
        const arbiterWaveLeader = activeInterId ? intersectionArbiter.electedPriority.get(activeInterId) : undefined;
        const isWaveLeaderMe = Boolean(arbiterWaveLeader && nowSec < arbiterWaveLeader.expiry && arbiterWaveLeader.vehicleId === car.id);
        const isWaveLeaderOther = Boolean(arbiterWaveLeader && nowSec < arbiterWaveLeader.expiry && arbiterWaveLeader.vehicleId === other.id);

        const carOnRoundaboutRing = Boolean(
          car.currentLaneId?.includes('_ring_') ||
          (car.currentConnection && car.currentConnection.targetLaneId?.includes('_ring_'))
        );
        const otherOnRoundaboutRing = Boolean(
          other.currentLaneId?.includes('_ring_') ||
          (other.currentConnection && other.currentConnection.targetLaneId?.includes('_ring_'))
        );

        if (electedSovereignLeader || isWaveLeaderMe || (car.priorityPassUntil && nowSec < car.priorityPassUntil && car.priorityPassIgnoreId === other.id)) {
          weHavePriority = true;
        } else if (electedYieldToOther || isWaveLeaderOther || (other.priorityPassUntil && nowSec < other.priorityPassUntil && other.priorityPassIgnoreId === car.id)) {
          weHavePriority = false;
        }
        // Roundabout Ring Priority (ПДД 13.11(1)): vehicle circulating on ring always has right-of-way over entering traffic
        else if (carOnRoundaboutRing && !otherOnRoundaboutRing) {
          weHavePriority = true;
        } else if (!carOnRoundaboutRing && otherOnRoundaboutRing) {
          weHavePriority = false;
        }
        // Rule 0: Unprotected Left Turn / Turnaround MUST yield to oncoming straight or right-turning traffic (ПДД 13.4 / 13.12)
        else if ((myTurn === 'left' || myTurn === 'turnaround') && (otherTurn === 'straight' || otherTurn === 'right')) {
          weHavePriority = false;
        } else if ((myTurn === 'straight' || myTurn === 'right') && (otherTurn === 'left' || otherTurn === 'turnaround')) {
          weHavePriority = true;
        }
        // Rule 1: Space-Time Corridor Token Holder has exclusive passage right
        else if (car.hasExclusiveIntersectionToken && !other.hasExclusiveIntersectionToken) {
          weHavePriority = true;
        } else if (!car.hasExclusiveIntersectionToken && other.hasExclusiveIntersectionToken) {
          weHavePriority = false;
        }
        // Rule 2: Car already inside intersection has priority over car still at stop line/entrance
        else if (car.inIntersection && !other.inIntersection) {
          weHavePriority = true;
        } else if (!car.inIntersection && other.inIntersection) {
          weHavePriority = false;
        }
        // Rule 3: Right-Hand Rule ("Помеха справа"- ПДД) for equal-priority intersecting paths
        else {
          const angleToOther = Math.atan2(other.y - car.y, other.x - car.x);
          const relBearing = angleDiff(angleToOther, car.angle);

          if (relBearing > 0.15 && relBearing < Math.PI - 0.15) {
            // Other vehicle is to our RIGHT: other vehicle has priority!
            weHavePriority = false;
          } else if (relBearing < -0.15 && relBearing > -Math.PI + 0.15) {
            // Other vehicle is to our LEFT: we have priority!
            weHavePriority = true;
          } else if ((car.targetWaypointIndex || 0) > (other.targetWaypointIndex || 0)) {
            weHavePriority = true;
          } else if ((other.targetWaypointIndex || 0) > (car.targetWaypointIndex || 0)) {
            weHavePriority = false;
          } else {
            // Tie-breaker: vehicle stuck longer yields
            if ((car.stuckTimer || 0) > 1.0 || (other.stuckTimer || 0) > 1.0) {
              weHavePriority = (car.stuckTimer || 0) < (other.stuckTimer || 0);
            } else {
              weHavePriority = car.id < other.id;
            }
          }
        }

        // CRITICAL FAILSAFE: Even if we have priority, if the other vehicle is already physically
        // blocking our immediate forward path or overlapping, we MUST slow down/yield to avoid ramming into it!
        // On curved roundabout rings/connections, avoid triggering on straight-tangent overshoot against vehicles outside our Frenet corridor.
        const isCurveSideCar = (car.currentConnection || car.currentLaneId?.includes('_ring_')) &&
          other.currentLaneId !== car.currentLaneId &&
          !corridorCheck.isInCorridor &&
          aDiff > 0.35;
        const isPriorityClear = Boolean(car.priorityPassUntil && nowSec < car.priorityPassUntil && car.priorityPassIgnoreId === other.id);
        const isOtherWaitingOutside = (!other.inIntersection && !other.currentConnection && Math.abs(other.speed) < 2.5) ||
          (carOnRoundaboutRing && !otherOnRoundaboutRing && Math.abs(other.speed) < 2.5);
        const isPhysicallyObstructing = isOverlapping || (
          !isPriorityClear &&
          !isCurveSideCar &&
          !(weHavePriority && isOtherWaitingOutside) &&
          isVehicleForwardPathBlocked(car, other, Math.max(22, car.length * 0.42))
        );
        const isBeingBypassed = (car.avoidancePhase === 'passing' || car.avoidancePhase === 'swerving') && car.avoidanceObstacleId === other.id;
        if (isBeingBypassed && distLat >= (car.width + other.width) * 0.5 + 1.5 && !isOverlapping) {
          // Allow passing by without stopping
        } else if (!weHavePriority || isPhysicallyObstructing) {
          const netGap = Math.max(0.1, directDist - combinedHalfL - 8);
          if (netGap < minGapToLeadCar) {
            minGapToLeadCar = netGap;
            leadCarSpeed = Math.max(0, other.speed * Math.max(0, Math.cos(aDiff)));
            hasLeadCar = true;
            hasLeadVehicle = true;
            leadVehicleRef = other;
          }
        }
      }
    }

    // Handle solid prop obstacle if detected and in driving path (NEVER sets hasLeadVehicle / isQueuedBehindCar!)
    if (leadObstacle && leadObstacle.type === 'prop') {
      const effectivePropDistLat = Math.abs(leadObstacle.signedLat - (car.avoidanceOffset || 0));
      const propHalfW = (car.width * 0.5 + leadObstacle.width * 0.5);
      if (effectivePropDistLat < propHalfW + 1.5) {
        const isBeingBypassed = (car.avoidancePhase === 'passing' || car.avoidancePhase === 'swerving' || car.aiState === 'avoiding_obstacle') && 
          (car.avoidanceObstacleId === leadObstacle.id || Math.abs(car.avoidanceOffset || 0) > 2.0);
        const netGap = Math.max(0.1, leadObstacle.distLong - (car.length * 0.5 + leadObstacle.width * 0.5));
        if (!isBeingBypassed || netGap <= 4) {
          if (netGap < minGapToLeadCar) {
            minGapToLeadCar = netGap;
            leadCarSpeed = 0;
            hasLeadCar = true;
            hasStaticPropObstacle = true;
          }
        }
      }
    }

    // Pedestrian obstacle detection (Wide & Forward Scanning)
    let pedObstacleDist = 999;
    const forwardLookahead = Math.max(85, car.speed * 1.3 + 45);
    const nearbyPedestrians = pedGrid ? pedGrid.queryRadius(car.x, car.y, forwardLookahead + 25) : world.pedestrians;

    for (const ped of nearbyPedestrians) {
      const relX = ped.x - car.x;
      const relY = ped.y - car.y;
      const distLong = relX * carCos + relY * carSin;
      const distLat = Math.abs(relX * -carSin + relY * carCos);

      // Check if pedestrian is directly in front of the vehicle or stepping onto the road
      if (distLong > 0 && distLong < forwardLookahead && distLat < 24) {
        if (distLong < pedObstacleDist) {
          pedObstacleDist = distLong;
        }
      } else if (distLong > -8 && distLong < 45 && distLat < 20) {
        // Pedestrian crossing right in front of bumper
        if (distLong < pedObstacleDist) {
          pedObstacleDist = Math.max(5, distLong);
        }
      }
    }

    // Yield to pedestrians actively crossing crosswalks in front of vehicle
    if (pedObstacleDist >= 999) {
      for (const inter of world.intersections) {
        const distToInter = Math.hypot(inter.x - car.x, inter.y - car.y);
        if (distToInter < inter.width / 2 + 260) {
          for (const cw of inter.crosswalks || []) {
            // A zebra on an angled road lies further out than the junction box
            if (cw.cx === undefined && distToInter >= inter.width / 2 + 75) continue;
            const distToCw = Math.hypot((cw.cx ?? cw.x) - car.x, (cw.cy ?? cw.y) - car.y);
            if (distToCw < 85) {
              const crossingPed = nearbyPedestrians.find(
                (p) => (p.state === 'crossing'|| p.isCrossingRoad) && p.targetCrosswalkId === cw.id
              );
              if (crossingPed) {
                const pedRelX = crossingPed.x - car.x;
                const pedRelY = crossingPed.y - car.y;
                const pLong = pedRelX * carCos + pedRelY * carSin;
                const pLat = Math.abs(pedRelX * -carSin + pedRelY * carCos);
                if (pLong > 0 && pLong < 75 && pLat < 36) {
                  pedObstacleDist = pLong;
                  break;
                }
              }
            }
          }
        }
      }
    }

    // Building Front Bumper Collision check (only reverse if front bumper is directly touching/inside building footprint)
    let isFrontCollidingWithBuilding = false;
    const frontX = car.x + carCos * (car.length * 0.5 + 2);
    const frontY = car.y + carSin * (car.length * 0.5 + 2);

    for (const bld of world.buildings) {
      if (frontX >= bld.x - 2 && frontX <= bld.x + bld.width + 2 &&
          frontY >= bld.y - 2 && frontY <= bld.y + bld.height + 2) {
        isFrontCollidingWithBuilding = true;
        break;
      }
    }

    if (isFrontCollidingWithBuilding && Math.abs(car.speed) < 18 && !(car as any).isFireDispatch) {
      // Car front bumper is against a building wall -> steer forward along lane curve without reversing
      car.avoidanceCooldown = 0;
      car.aiState = (car.inIntersection || car.currentConnection) ? 'in_intersection' : 'driving';
      car.speed = Math.max(15, car.speed);
      car.stuckTimer = 0;
      if (car.routeWaypoints && car.routeWaypoints.length > 1) {
        const targetWp = car.routeWaypoints[car.targetWaypointIndex || 1];
        if (targetWp) {
          const targetAng = Math.atan2(targetWp.y - car.y, targetWp.x - car.x);
          car.angle += angleDiff(targetAng, car.angle) * 0.35;
        }
      }
    }

    // 3.5 Pre-plan turn signal & intent ahead of intersection (ПДД)
    updateTurnSignalAndIntent(car, world);

    // 4. Traffic Light & Intersection Reservation & Yielding Rules (ПДД + Arbiter + Yellow Dilemma Zone)
    let mustStopAtStopLine = false;
    let stopLineDist = 999;

    if (!car.inIntersection && !car.currentConnection) {
      const currentLane = findLaneById(world, car.currentLaneId);
      if (currentLane && currentLane.connections && currentLane.connections.length > 0) {
        const candidateConn =
          intersectionArbiter.getReservedConnection(car, currentLane.connections) ||
          pickPlannedConnection(car, currentLane, world);
        if (candidateConn.turnType === 'turnaround') {
          const laneEnd = currentLane.waypoints[currentLane.waypoints.length - 1];
          const distToLoop = Math.hypot(laneEnd.x - car.x, laneEnd.y - car.y);
          // Wait well short of the loop: a bus leaving it swings its nose across the entry lane
          const distToHold = Math.max(0, distToLoop - TURNAROUND_HOLD_DIST);
          if (distToHold < 75 + car.speed * 1.8 && isTurnaroundBusy(car, candidateConn, laneEnd, distToLoop, world)) {
            mustStopAtStopLine = true;
            stopLineDist = distToHold;
            car.aiState = 'stopping_light';
          }
        }
        if (candidateConn.intersectionId && (candidateConn.stopLineId || candidateConn.stopLineDirection)) {
          const inter = world.intersections.find((i) => i.id === candidateConn.intersectionId);
          if (inter) {
            const stopLine = findStopLineForConnection(inter, candidateConn);
            if (stopLine) {
              const midX = (stopLine.x1 + stopLine.x2) / 2;
              const midY = (stopLine.y1 + stopLine.y2) / 2;
              const dx = midX - car.x;
              const dy = midY - car.y;
              const stopLineHalfSpan = Math.hypot(stopLine.x2 - stopLine.x1, stopLine.y2 - stopLine.y1) * 0.5;

              // Project onto stop line's own arm normal when available (accurate on curved & skewed OSM approaches)
              const hasArmAngle = typeof stopLine.angle === 'number';
              const projCos = hasArmAngle ? -Math.cos(stopLine.angle!) : carCos;
              const projSin = hasArmAngle ? -Math.sin(stopLine.angle!) : carSin;
              const longitudinalDist = dx * projCos + dy * projSin;
              const lateralDistToLine = Math.abs(-dx * projSin + dy * projCos);
              const stopLineLookahead = Math.max(220, Math.min(850, 75 + car.speed * 1.8 + (car.speed * car.speed) / 240));
              const distToLine = Math.max(0, longitudinalDist);

              if (longitudinalDist >= -12 && longitudinalDist < stopLineLookahead && lateralDistToLine <= stopLineHalfSpan + 56) {
                  // A. Traffic Light Check (use spatial grid if available instead of scanning all props)
                  const nearbyLightProps = propGrid
                    ? propGrid.queryRadius(inter.x, inter.y, Math.max(inter.width, inter.height) + 60)
                    : world.props;
                  const isLightBroken = inter.isSignalLost || nearbyLightProps.some(
                    (p) => p.type === 'traffic_light' &&
                           p.intersectionId === inter.id &&
                           (stopLine.armId && p.armId ? p.armId === stopLine.armId : p.direction === candidateConn.stopLineDirection) &&
                           p.isBroken
                  );

                  // Yellow-Light Dilemma Zone (ПДД 6.14):
                  // If the signal just turned 'yellow' when the vehicle is close to the stop line at speed,
                  // check if stopping before the stop line would require excessive emergency deceleration (> 1.55 * b_comf).
                  let isYellowDilemmaPass = false;
                  if (inter.hasLights && !isLightBroken && stopLine.lightState === 'yellow') {
                    const netStopDist = Math.max(1.0, distToLine - car.length * 0.5);
                    const requiredDecel = (car.speed * car.speed) / (2 * netStopDist);
                    const driverComfDecel = 160 * profile.comfortBrakeFactor;
                    if (car.speed > 26 && distToLine < Math.max(34, car.speed * 1.05) && requiredDecel > driverComfDecel * 1.55) {
                      isYellowDilemmaPass = true;
                    }
                  }

                  const isRedOrYellow = inter.hasLights && !isLightBroken && !isYellowDilemmaPass && (
                    stopLine.lightState === 'red'|| 
                    stopLine.lightState === 'yellow'|| 
                    stopLine.lightState === 'red_yellow');

                  if (isRedOrYellow) {
                    mustStopAtStopLine = true;
                    stopLineDist = distToLine;
                    car.aiState = 'stopping_light';
                    if (car.intersectionReservationId === inter.id) {
                      intersectionArbiter.releaseReservation(car.id, inter.id);
                      car.intersectionReservationId = null;
                      car.hasExclusiveIntersectionToken = false;
                    }
                    intersectionArbiter.registerWaiting(car, inter.id, candidateConn);
                  } else {
                    // B. Evaluate Map-Based Priority / Yield Rules FIRST (BEFORE requesting a reservation!)
                    // so a yielding car NEVER holds an intersection reservation while waiting!
                    const isYieldTimedOut = (car.stoppedYieldTimer || 0) >= 3.5;
                    let mustYieldToMainRoad = false;
                    const nearbyInterCars = vehGrid ? vehGrid.queryRadius(inter.x, inter.y, Math.min(inter.width / 2, 340) + 320) : world.vehicles;

                    const isApproachingMainCar = (mCar: Vehicle, maxDist: number, refX: number, refY: number): boolean => {
                      if (mCar.isParked || mCar.id === car.id) return false;
                      if (mCar.ghostingAlpha !== undefined && mCar.ghostingAlpha < 0.82) return false;
                      const dRef = Math.hypot(mCar.x - refX, mCar.y - refY);
                      if (dRef >= maxDist) return false;
                      // Never yield to a vehicle that has already passed the intersection and is driving away from it
                      if (!mCar.inIntersection) {
                        const dotToInter = (inter.x - mCar.x) * Math.cos(mCar.angle) + (inter.y - mCar.y) * Math.sin(mCar.angle);
                        if (dotToInter < -20) return false;
                      }
                      // Never yield forever to a stationary/crawling car outside the intersection
                      if (Math.abs(mCar.speed) < 6.0 && !mCar.inIntersection) return false;
                      // After yield timeout, ignore slow/far vehicles, but ALWAYS respect safe TTC for fast oncoming traffic!
                      if (isYieldTimedOut) {
                        const safeTtcDist = Math.max(85, Math.abs(mCar.speed) * 1.05);
                        return dRef < safeTtcDist && (mCar.inIntersection || Math.abs(mCar.speed) > 10);
                      }
                      return true;
                    };

                    // 1. Check explicit yieldToLaneId or yieldToLaneIds on candidate connection
                    if (candidateConn.yieldToLaneId) {
                      for (const mCar of nearbyInterCars) {
                        if (mCar.currentLaneId === candidateConn.yieldToLaneId || mCar.currentConnection?.targetLaneId === candidateConn.yieldToLaneId) {
                          const yieldScanDist = Math.max(155, 65 + Math.max(0, mCar.speed) * 1.45);
                          if (isApproachingMainCar(mCar, yieldScanDist, car.x, car.y)) {
                            mustYieldToMainRoad = true;
                            break;
                          }
                        }
                      }
                    }

                    if (!mustYieldToMainRoad && candidateConn.yieldToLaneIds && candidateConn.yieldToLaneIds.length > 0) {
                      for (const targetYieldId of candidateConn.yieldToLaneIds) {
                        for (const mCar of nearbyInterCars) {
                          if (mCar.currentLaneId === targetYieldId || mCar.currentConnection?.targetLaneId === targetYieldId) {
                            const yieldScanDist = Math.max(155, 65 + Math.max(0, mCar.speed) * 1.45);
                            if (isApproachingMainCar(mCar, yieldScanDist, car.x, car.y)) {
                              mustYieldToMainRoad = true;
                              break;
                            }
                          }
                        }
                        if (mustYieldToMainRoad) break;
                      }
                    }

                    // 2. Check yieldRule, priority, or isSecondaryMerge
                    if (!mustYieldToMainRoad && (candidateConn.priority === 'yield' || candidateConn.priority === 'stop' || candidateConn.yieldRule === 'yield_to_main' || candidateConn.isSecondaryMerge)) {
                      const targetL = findLaneById(world, candidateConn.targetLaneId);
                      if (targetL) {
                        for (const mCar of nearbyInterCars) {
                          if (mCar.currentLaneId === candidateConn.targetLaneId || mCar.currentConnection?.targetLaneId === candidateConn.targetLaneId) {
                            const yieldScanDist = Math.max(200, 80 + Math.max(0, mCar.speed) * 1.9);
                            if (isApproachingMainCar(mCar, yieldScanDist, inter.x, inter.y)) {
                              mustYieldToMainRoad = true;
                              break;
                            }
                          }
                        }
                      }
                    }

                    // 3. Check intersection-level priorityRules
                    if (!mustYieldToMainRoad && inter.priorityRules) {
                      const yieldingLanes = inter.priorityRules.yieldLaneIds || [];
                      const mainLanes = inter.priorityRules.mainLaneIds || [];

                      if (yieldingLanes.includes(currentLane.laneId)) {
                        for (const mLaneId of mainLanes) {
                          for (const mCar of nearbyInterCars) {
                            if (mCar.currentLaneId === mLaneId || mCar.currentConnection?.targetLaneId === mLaneId) {
                              const yieldScanDist = inter.width / 2 + Math.max(220, 80 + Math.max(0, mCar.speed) * 2.0);
                              if (isApproachingMainCar(mCar, yieldScanDist, inter.x, inter.y)) {
                                mustYieldToMainRoad = true;
                                break;
                              }
                            }
                          }
                          if (mustYieldToMainRoad) break;
                        }
                      }

                      if (!mustYieldToMainRoad) {
                        const ruleMatch = inter.priorityRules.rules?.find((r) => r.fromLaneId === currentLane.laneId);
                        if (ruleMatch && ruleMatch.yieldToLaneId) {
                          for (const mCar of nearbyInterCars) {
                            if (mCar.currentLaneId === ruleMatch.yieldToLaneId) {
                              const yieldScanDist = Math.max(220, 80 + Math.max(0, mCar.speed) * 2.0);
                              if (isApproachingMainCar(mCar, yieldScanDist, car.x, car.y)) {
                                mustYieldToMainRoad = true;
                                break;
                              }
                            }
                          }
                        } else if (inter.priorityRules.yieldRoads) {
                          const road = findRoadByLaneId(world, currentLane.laneId);
                          if (road && inter.priorityRules.yieldRoads.includes(road.id)) {
                            const roadIdx = getWorldRoadLaneIndex(world);
                            for (const pRoadId of inter.priorityRules.priorityRoads || []) {
                              const pRoad = roadIdx.roadByIdMap.get(pRoadId);
                              if (pRoad && pRoad.lanePaths) {
                                for (const pLane of pRoad.lanePaths) {
                                  for (const mCar of nearbyInterCars) {
                                    if (mCar.currentLaneId === pLane.laneId) {
                                      const yieldScanDist = inter.width / 2 + Math.max(220, 80 + Math.max(0, mCar.speed) * 2.0);
                                      if (isApproachingMainCar(mCar, yieldScanDist, inter.x, inter.y)) {
                                        mustYieldToMainRoad = true;
                                        break;
                                      }
                                    }
                                  }
                                  if (mustYieldToMainRoad) break;
                                }
                              }
                              if (mustYieldToMainRoad) break;
                            }
                          }
                        }
                      }
                    }

                    if (mustYieldToMainRoad) {
                      // Release any reservation while yielding so we never block cross/main traffic!
                      if (car.intersectionReservationId === inter.id) {
                        intersectionArbiter.releaseReservation(car.id, inter.id);
                        car.intersectionReservationId = null;
                        car.hasExclusiveIntersectionToken = false;
                      }
                      mustStopAtStopLine = true;
                      stopLineDist = distToLine;
                      car.aiState = 'yielding';
                      isYieldingThisFrame = true;
                    } else {
                      // C. Request Reservation from Arbiter only when approaching close enough to enter
                      // (about two seconds out): a pass granted from afar goes stale before the car arrives
                      if (distToLine > Math.max(160, car.speed * 2)) {
                        if (car.aiState === 'yielding' || car.aiState === 'stopping_light') car.aiState = 'driving';
                      } else {
                        let reservation = intersectionArbiter.requestReservation(car, inter.id, candidateConn, world);
                        if (!reservation.granted && (car.stoppedYieldTimer || 0) >= 5.5 && !isRedOrYellow) {
                          // Prune genuinely stale/deadlocked reservations (never ghost-drive into a live moving car!)
                          const held = intersectionArbiter.reservations.get(inter.id);
                          if (held && held.length > 0) {
                            const remaining = held.filter((r) => {
                              const holder = world.vehicles.find((v) => v.id === r.vehicleId);
                              return holder && Math.abs(holder.speed) > 6 && (holder.stuckTimer || 0) < 4.0;
                            });
                            intersectionArbiter.reservations.set(inter.id, remaining);
                          }
                          reservation = intersectionArbiter.requestReservation(car, inter.id, candidateConn, world);
                        }
                        if (!reservation.granted) {
                          mustStopAtStopLine = true;
                          stopLineDist = distToLine;
                          car.aiState = 'yielding';
                          isYieldingThisFrame = true;
                        } else {
                          // Reservation granted & no yield needed -> ALWAYS clear yielding regardless of distToLine!
                          if (car.aiState === 'yielding' || car.aiState === 'stopping_light') {
                            car.aiState = 'driving';
                          }
                        }
                      }
                    }
                  }
              }
            }
          }
        } else if (
          candidateConn.priority === 'yield' &&
          candidateConn.yieldToLaneIds &&
          candidateConn.yieldToLaneIds.length > 0 &&
          currentLane.waypoints.length > 0
        ) {
          const entryPt = currentLane.waypoints[currentLane.waypoints.length - 1];
          const connPts = candidateConn.pathWaypoints;
          const mergeEndPt = connPts && connPts.length > 0 ? connPts[connPts.length - 1] : entryPt;
          const mergeMidPt = connPts && connPts.length > 2 ? connPts[Math.floor(connPts.length / 2)] : mergeEndPt;
          const dx = entryPt.x - car.x;
          const dy = entryPt.y - car.y;
          const distToEntry = Math.hypot(dx, dy);
          const longitudinalDist = dx * carCos + dy * carSin;
          const yieldLookahead = Math.max(150, Math.min(360, 60 + car.speed * 1.4));
          const isZipperMerge = candidateConn.yieldRule === 'zipper_merge';
          if (distToEntry < yieldLookahead && longitudinalDist >= -10) {
            const isMergeTimedOut = (car.stoppedYieldTimer || 0) >= (isZipperMerge ? 2.5 : 6.0);
            const nearbyCars = vehGrid ? vehGrid.queryRadius(mergeMidPt.x, mergeMidPt.y, isZipperMerge ? 180 : 260) : world.vehicles;
            let conflict = false;
            for (const mCar of nearbyCars) {
              if (mCar.isParked || mCar.id === car.id) continue;
              if (mCar.ghostingAlpha !== undefined && mCar.ghostingAlpha < 0.82) continue;
              const onYieldLane =
                candidateConn.yieldToLaneIds.includes(mCar.currentLaneId) ||
                (mCar.currentConnection && candidateConn.yieldToLaneIds.includes(mCar.currentConnection.targetLaneId));
              const dToEntry = Math.hypot(mCar.x - entryPt.x, mCar.y - entryPt.y);
              const dToMid = Math.hypot(mCar.x - mergeMidPt.x, mCar.y - mergeMidPt.y);
              const dToEnd = Math.hypot(mCar.x - mergeEndPt.x, mCar.y - mergeEndPt.y);
              const minMergeDist = Math.min(dToEntry, dToMid, dToEnd);
              // Do not enter if any vehicle is physically stalled right inside the merge corridor
              if (!onYieldLane) {
                if (Math.abs(mCar.speed) < 6 && Math.min(dToMid, dToEnd) < (isZipperMerge ? 48 : 64)) {
                  conflict = true;
                  break;
                }
                continue;
              }
              const mCos = Math.cos(mCar.angle);
              const mSin = Math.sin(mCar.angle);
              const appEntry = (entryPt.x - mCar.x) * mCos + (entryPt.y - mCar.y) * mSin;
              const appEnd = (mergeEndPt.x - mCar.x) * mCos + (mergeEndPt.y - mCar.y) * mSin;
              if (appEntry <= -30 && appEnd <= -20 && minMergeDist > 38) continue;
              if (isMergeTimedOut) {
                const safeTtcDist = Math.max(isZipperMerge ? 55 : 85, Math.abs(mCar.speed) * (isZipperMerge ? 0.8 : 1.1));
                if (minMergeDist < safeTtcDist && (Math.abs(mCar.speed) > 8 || minMergeDist < 48)) { conflict = true; break; }
                continue;
              }
              const mergeBlockGap = isZipperMerge ? 78 : 155;
              if (minMergeDist < mergeBlockGap) {
                if (isZipperMerge) {
                  // On a zipper merge, yield only to a sibling vehicle ahead or side-by-side (never one behind us)
                  const carToEnd = Math.hypot(mergeEndPt.x - car.x, mergeEndPt.y - car.y);
                  if (dToEnd > carToEnd + 16) continue;
                }
                conflict = true;
                break;
              }
            }
            if (conflict) {
              mustStopAtStopLine = true;
              stopLineDist = Math.max(0, longitudinalDist);
              car.aiState = 'yielding';
              isYieldingThisFrame = true;
            }
          }
        }
      }
    } else {
      car.aiState = 'in_intersection';
    }

    // 4.5. Railway Level Crossing Barrier & Signal Enforcement (ПДД: Остановка перед закрытым переездом/шлагбаумом)
    if (!mustStopAtStopLine) {
      const crossings = getLevelCrossings(world);
      for (const cross of crossings) {
        // Check proximity within range of crossing
        const distToCenter = Math.hypot(car.x - cross.centerX, car.y - cross.centerY);
        if (distToCenter > Math.max(480, 100 + car.speed * 1.8)) continue;

        // Check if this crossing is closed by signal aspect, lowering/lowered barrier, or approach detection
        const isClosed = (world.railwaySignals && world.railwaySignals.some(
          s => (s.id === cross.signalNorthId || s.id === cross.signalSouthId || (Math.hypot(s.x - cross.centerX, s.y - cross.centerY) < 220 && s.type === 'crossing')) &&
               (s.currentAspect === 'red_alternating' || s.currentAspect === 'red_alternating_flashing' || s.currentAspect === 'red' || (s.barrierProgress !== undefined && s.barrierProgress > 0.05))
        )) || isCrossingApproachOccupied(cross, world);

        if (isClosed) {
          const minTrackY = Math.min(...cross.tracksY);
          const maxTrackY = Math.max(...cross.tracksY);
          const onTracks = car.x >= cross.minX - 25 && car.x <= cross.maxX + 25 && car.y >= minTrackY - 10 && car.y <= maxTrackY + 10;

          if (onTracks && !car.isDerelict) {
            // If caught directly on tracks when crossing closes, emergency clear the tracks immediately!
            car.aiState = 'driving';
            car.targetSpeed = 160;
            car.turnSignal = 'hazard';
          } else {
            // Determine stopping distance relative to actual barriers
            let stopDist = 999;

            // Stop line is 5 m before the signal mast that faces this car
            const carSin = Math.sin(car.angle);
            const facing = world.railwaySignals?.find(
              (sig) => (sig.id === cross.signalNorthId || sig.id === cross.signalSouthId) &&
                Math.cos(sig.angle) * carCos + Math.sin(sig.angle) * carSin < -0.5
            );

            if (facing) {
              stopDist = (facing.x - car.x) * carCos + (facing.y - car.y) * carSin - 50 - car.length / 2;
            } else {
              // No signal facing this heading
              const toCrossingX = cross.centerX - car.x;
              const toCrossingY = cross.centerY - car.y;
              const forwardDist = toCrossingX * carCos + toCrossingY * carSin;
              const crossingHalfDepth = Math.max(45, (maxTrackY - minTrackY) / 2 + 180);
              stopDist = Math.max(0, forwardDist - crossingHalfDepth);
            }

            // Only stop if heading towards the crossing and haven't passed the barrier yet
            if (stopDist > -15 && stopDist < Math.max(320, 90 + car.speed * 1.8)) {
              mustStopAtStopLine = true;
              stopLineDist = Math.max(0, stopDist);
              car.aiState = 'stopping_light';
              break;
            }
          }
        }
      }
    }

    // 5. Intelligent Driver Model (IDM) Target Speed & Multi-Car Lookahead Acceleration
    const road = findRoadByLaneId(world, car.currentLaneId || car.currentConnection?.targetLaneId || null);
    const defaultCruiseSpeed = getVehicleCruiseSpeedPx(car, road);

    const isRightTurn = car.currentConnection?.turnType === 'right' || car.plannedTurn === 'right';
    const isTurnaround = car.currentConnection?.turnType === 'turnaround';
    const turnMaxSpeed = getTurnSpeedPx(car, isRightTurn, isTurnaround);

    // Smooth target speed capped naturally by both turn maneuvers and real path curvature
    const activeTurnType = car.currentConnection?.turnType ?? (car.inIntersection ? car.plannedTurn : undefined);
    const isTurningManeuver = activeTurnType === 'left' || activeTurnType === 'right' || activeTurnType === 'turnaround';
    const baseV0 = isTurningManeuver ? Math.min(turnMaxSpeed, defaultCruiseSpeed) : defaultCruiseSpeed;
    const v0 = Math.min(baseV0, activeCornerImmediateCap);

    // Ghosting recovery alpha is handled exclusively in physics.ts with overlap clearance checks
    // Auto-maintenance: if AI vehicle is driving smoothly without recent crash, restore minor bumper dents
    if (car.damage && car.speed > 15 && (!car.lastDamageTime || nowSec - car.lastDamageTime > 12)) {
      if (car.engineState && !car.engineState.radiatorPunctured && !car.engineState.oilPunctured) {
        car.damage.frontCrumple = Math.max(0, car.damage.frontCrumple - dt * 1.5);
        car.damage.rearCrumple = Math.max(0, car.damage.rearCrumple - dt * 1.5);
        car.damage.frontLeftDent = Math.max(0, car.damage.frontLeftDent - dt * 1.2);
        car.damage.frontRightDent = Math.max(0, car.damage.frontRightDent - dt * 1.2);
        car.damage.rearLeftDent = Math.max(0, car.damage.rearLeftDent - dt * 1.2);
        car.damage.rearRightDent = Math.max(0, car.damage.rearRightDent - dt * 1.2);
        car.damage.leftDent = Math.max(0, car.damage.leftDent - dt * 1.2);
        car.damage.rightDent = Math.max(0, car.damage.rightDent - dt * 1.2);

        // Reset vertex deform offsets towards 0
        if (car.damage.deformedVertices) {
          for (const v of car.damage.deformedVertices) {
            const decay = Math.max(0, 1 - dt * 0.8);
            v.offsetX *= decay;
            v.offsetY *= decay;
            if (v.targetOffsetX !== undefined) v.targetOffsetX *= decay;
            if (v.targetOffsetY !== undefined) v.targetOffsetY *= decay;
          }
        }
      }
    }

    // Individualized IDM parameters scaled by vehicle class and driver personality
    const { wheelBase: idmWheelBase } = getVehicleAxleGeometry(car);
    const isHeavyCar = car.length > 52 || idmWheelBase > 34 || car.type.startsWith('truck_') || car.type.startsWith('tractor_') || car.type === 'bus';
    const isAgile = car.type === 'sports' || car.type === 'supercar' || car.type.startsWith('moto_');
    const baseAMax = isAgile ? 200 : (isHeavyCar ? 85 : 140);
    const baseBComf = isAgile ? 210 : (isHeavyCar ? 120 : 165);

    const a_max = baseAMax * profile.accelFactor;
    const b_comf = baseBComf * profile.comfortBrakeFactor;
    const delta_exp = 4;
    const s0 = Math.max(38, ((car.length || 42) * 0.72 + 16) * profile.minGapFactor);
    const T_headway = (v0 > 240 ? profile.desiredTimeHeadway * 1.15 : profile.desiredTimeHeadway) * (isHeavyCar ? 1.22 : 1.0);

    const v = Math.max(0, car.speed);
    
    // Free acceleration component
    let idm_accel = a_max * (1 - Math.pow(v / Math.max(1, v0), delta_exp));

    // Curvature-aware pre-corner deceleration (smooth early lift-off before bends & intersection turns)
    if (activeCornerBrakeDecel < 0) {
      const clampedCurveDecel = Math.max(-b_comf * 1.45, activeCornerBrakeDecel);
      if (clampedCurveDecel < idm_accel) {
        idm_accel = clampedCurveDecel;
      }
    }

    // Fallback kinematic deceleration when approaching a planned left/right turn before entering intersection
    if (!car.inIntersection && !car.currentConnection && car.plannedTurn !== 'straight' && car.routeWaypoints && car.routeWaypoints.length > 0) {
      const turnEntryWp = car.routeWaypoints[car.routeWaypoints.length - 1];
      const distToTurnEntry = Math.hypot(turnEntryWp.x - car.x, turnEntryWp.y - car.y);
      if (v > turnMaxSpeed) {
        const neededBrakingDist = (v * v - turnMaxSpeed * turnMaxSpeed) / (2 * Math.max(65, b_comf * 0.82)) + 28;
        if (distToTurnEntry < Math.max(180, neededBrakingDist)) {
          const turnApproachDecel = (turnMaxSpeed * turnMaxSpeed - v * v) / (2 * Math.max(10, distToTurnEntry - 12));
          if (turnApproachDecel < idm_accel) {
            idm_accel = Math.max(-b_comf * 1.5, turnApproachDecel);
          }
        }
      }
    }

    // Evaluate virtual static/moving obstacles to apply braking forces smoothly
    const obstacles: { s: number; v_lead: number; isStationaryTarget?: boolean }[] = [];

    if (mustStopAtStopLine) {
      // Treat stop line as a static obstacle (measured from front bumper!)
      const netGap = Math.max(0.1, stopLineDist - car.length * 0.5 - 6);
      obstacles.push({ s: netGap, v_lead: 0, isStationaryTarget: true });
    } else if (isYieldingThisFrame) {
      // Yielding without a stop-line target (e.g. emergency pull-over or oncoming bypass wait): decelerate smoothly to 0
      const yieldBrakeDecel = v > 1.5 ? -Math.min(b_comf * 1.15, Math.max(45, v * 3.2)) : 0;
      if (yieldBrakeDecel < idm_accel) {
        idm_accel = yieldBrakeDecel;
      }
    }

    if (pedObstacleDist < 999) {
      // Treat pedestrian as a static obstacle
      const netGap = Math.max(0.1, pedObstacleDist - 18);
      obstacles.push({ s: netGap, v_lead: 0, isStationaryTarget: true });
    }

    if (hasLeadCar || hasStaticPropObstacle) {
      // Treat lead vehicle or static road prop as an obstacle
      const isLeadStationary = leadCarSpeed < 3;
      obstacles.push({ s: Math.max(0.1, minGapToLeadCar), v_lead: leadCarSpeed, isStationaryTarget: isLeadStationary });
    }

    // Multi-Car Platoon Braking Wave Lookahead (Предотвращение паровозиков на трассах):
    // Attentive drivers see brake lights 2-3 vehicles ahead (up to 680px) and begin smooth early deceleration
    // before the car immediately in front slams on its brakes.
    if (platoonBrakingObstacle && profile.attentiveness > 0.56) {
      const effectivePlatoonGap = Math.max(18, platoonBrakingObstacle.distLong * 0.62);
      obstacles.push({
        s: effectivePlatoonGap,
        v_lead: platoonBrakingObstacle.speed,
        isStationaryTarget: platoonBrakingObstacle.speed < 4,
      });
    }

    // Apply IDM deceleration term for each obstacle and find the minimum acceleration (safest option)
    for (const obs of obstacles) {
      const delta_v = v - obs.v_lead;
      const s_star = s0 + v * T_headway + (v * delta_v) / (2 * Math.sqrt(a_max * b_comf));

      let obs_accel: number;

      // Smooth Arrival / Comfort Stop Shaping:
      // Only ease brake pressure during the final low-speed roll-out (< 22 px/s) when stopping comfortably
      const idealKinematicDecel = -(v * v) / (2 * Math.max(0.5, obs.s));
      if (obs.isStationaryTarget && v < 55 && idealKinematicDecel > -b_comf * 1.45) {
        const rawIdmDecel = a_max * (1 - Math.pow(v / Math.max(1, v0), delta_exp) - Math.pow(Math.max(0, s_star) / obs.s, 2));
        obs_accel = Math.max(idealKinematicDecel * 1.32, rawIdmDecel);

        if (v < 22 && obs.s < 28 && idealKinematicDecel > -b_comf * 1.1) {
          const comfortDecelLimit = Math.max(45, v * 4.2 + 24);
          obs_accel = Math.max(-comfortDecelLimit, obs_accel);
        }
      } else {
        const brake_term = Math.pow(Math.max(0, s_star) / obs.s, 2);
        obs_accel = a_max * (1 - Math.pow(v / Math.max(1, v0), delta_exp) - brake_term);
      }

      if (obs_accel < idm_accel) {
        idm_accel = obs_accel;
      }
    }

    // Physical emergency deceleration limit (allows up to -620 px/s^2 full tire grip braking instead of the old -380 cap)
    car.idmAcceleration = Math.max(-620, Math.min(a_max * 1.35, idm_accel));

    // Clear stale 'yielding' state whenever no active yield condition held on this frame!
    if (car.aiState === 'yielding' && !isYieldingThisFrame) {
      car.aiState = (car.inIntersection || car.currentConnection) ? 'in_intersection' : 'driving';
    }

    // Standstill transition: when virtually stopped (< 1.2 px/s) at a stop line or queue, lock smoothly to 0
    const isStoppingOrYielding = mustStopAtStopLine || car.aiState === 'stopping_light' || isYieldingThisFrame || (hasLeadCar && leadCarSpeed < 2 && minGapToLeadCar < s0 + 8);
    if (v < 1.2 && isStoppingOrYielding) {
      car.speed = 0;
      car.vx = 0;
      car.vy = 0;
      car.idmAcceleration = 0;
    }

    // If actively yielding (and not rolling onto shoulder for an emergency vehicle), target 0; otherwise drive
    const effectiveV0 = isYieldingThisFrame
      ? 0
      : (isEmergencyYieldPullOver ? Math.min(v0, 42) : v0);
    car.targetSpeed = effectiveV0;

    // Hard emergency braking for imminent forward/head-on crash or close high-closing-speed obstacle
    const isGhostPassing = (car.ghostingAlpha !== undefined && car.ghostingAlpha < 0.85) ||
      (leadVehicleRef?.ghostingAlpha !== undefined && leadVehicleRef.ghostingAlpha < 0.85);
    const leadClosingSpeed = hasLeadCar ? (v - leadCarSpeed) : 0;
    const leadTtc = (hasLeadCar && leadClosingSpeed > 4) ? (minGapToLeadCar / leadClosingSpeed) : 999;
    const isImminentCrash =
      (pedObstacleDist < 32 && v > 10) ||
      (!isGhostPassing && (
        (hasLeadCar && (minGapToLeadCar < 18 || leadTtc < 1.65) && leadClosingSpeed > 12) ||
        !!imminentHeadOnThreat ||
        !!imminentForwardThreat
      ));
    if (isImminentCrash) {
      const emergencyGripDecel = isHeavyCar ? -460 : -600;
      car.idmAcceleration = Math.min(car.idmAcceleration, emergencyGripDecel);
    }

    // Update AI state (protect intentional active maneuver states, never trap stale yielding/evading)
    if (car.inIntersection || car.currentConnection) {
      car.aiState = 'in_intersection';
    } else if (isYieldingThisFrame) {
      car.aiState = 'yielding';
    } else if (car.avoidancePhase && car.avoidancePhase !== 'none') {
      // Keep 'avoiding_obstacle' or 'evading'
    } else if (car.aiState === 'lane_changing' || car.aiState === 'overtaking') {
      // Keep intentional maneuver state
    } else if (mustStopAtStopLine) {
      car.aiState = 'stopping_light';
    } else if (pedObstacleDist < 999 || hasLeadCar || hasStaticPropObstacle) {
      car.aiState = 'stopping_obstacle';
    } else {
      car.aiState = 'driving';
    }

    // 6. Anti-Deadlock & Autonomous Recovery
    // Static props NEVER count as a legitimate vehicle queue!
    // Propagate red-light queue membership down the line so 3rd/4th cars waiting at a red light
    // NEVER mistake the red light for a deadlock and ghost-drive through the queue.
    const isQueuedBehindCar = hasLeadVehicle && minGapToLeadCar < 120;
    const isRedLightStop = mustStopAtStopLine && car.aiState === 'stopping_light' && (car.stoppedYieldTimer || 0) < 35.0;
    const isLeadRedLightOrQueue = !!leadVehicleRef && (
      (leadVehicleRef.aiState === 'stopping_light' && (leadVehicleRef.stoppedYieldTimer || 0) < 35.0) ||
      !!(leadVehicleRef as any).isQueuedForRedLight
    );
    const isLeadDisabled = !!leadVehicleRef && isVehicleDisabledOrCrashed(leadVehicleRef);
    const isQueuedForRedLight = isRedLightStop || (isQueuedBehindCar && isLeadRedLightOrQueue && (car.stoppedYieldTimer || 0) < 40.0);
    (car as any).isQueuedForRedLight = isQueuedForRedLight;

    const isLeadMovingOrRedLight = !!leadVehicleRef && !isLeadDisabled && (
      Math.abs(leadVehicleRef.speed) > 10.0 ||
      isLeadRedLightOrQueue
    );
    const isBriefYieldStop = isYieldingThisFrame && (car.stoppedYieldTimer || 0) < 6.0;
    const isLegitimateQueue = isQueuedBehindCar && (isLeadMovingOrRedLight || (!isLeadDisabled && (car.stoppedYieldTimer || 0) < 6.0));
    const isLongNonRedWait = !isQueuedForRedLight && (!isQueuedBehindCar || isLeadDisabled) && (car.stoppedYieldTimer || 0) > 8.5;
    const isLegitimateStop =
      !isLongNonRedWait && (
        isQueuedForRedLight ||
        isBriefYieldStop ||
        isLegitimateQueue ||
        (pedObstacleDist < 90 && (car.stoppedYieldTimer || 0) < 5.0)
      );

    // Calculate heading diff and off-track status
    const activeWp = car.routeWaypoints ? car.routeWaypoints[car.targetWaypointIndex] : null;
    let headingDiffToWp = 0;
    if (activeWp) {
      const targetA = Math.atan2(activeWp.y - car.y, activeWp.x - car.x);
      headingDiffToWp = Math.abs(angleDiff(targetA, car.angle));
    }
    const isSlow = Math.abs(car.speed) < 18; // below ~5 km/h
    const isDiagonallyStuck = (isSlow && headingDiffToWp > 0.45) || (Math.abs(car.speed) < 28 && headingDiffToWp > 0.75);
    const isStationaryOrCrawling = Math.abs(car.speed) < 3.5;

    // Always track total stationary/wait duration whenever crawling/stopped so yield & queue timeouts fire!
    if (isStationaryOrCrawling || isDiagonallyStuck) {
      car.stoppedYieldTimer = (car.stoppedYieldTimer || 0) + dt;
    } else {
      car.stoppedYieldTimer = Math.max(0, (car.stoppedYieldTimer || 0) - dt * 2.5);
      if (Math.abs(car.speed) > 18) {
        car.consecutiveReverses = 0;
      }
    }

    if (isLegitimateStop && !isDiagonallyStuck) {
      car.stuckTimer = 0;
    } else if (isStationaryOrCrawling || isDiagonallyStuck) {
      car.stuckTimer += dt;

      // Track real stalled/gridlocked vehicles for diagnostics (not just red-light queues!)
      if (!isQueuedForRedLight && car.stuckTimer > 2.5) {
        deadlockedCars++;
      }

      // Emergency vehicles (fire engines, ambulances, police with active siren audio) self-ghost past blocked traffic
      if (((car as any).isFireDispatch || (car.sirenOn && doesRoofLightbarPlaySirenAudio(car)) || car.id === 'evac_ambulance_special') && car.stuckTimer > 1.8) {
        car.ghostingAlpha = 0.35;
        car.priorityPassUntil = nowSec + 3.2;
        car.targetSpeed = 100;
        car.speed = Math.max(car.speed, 35);
        car.idmAcceleration = Math.max(car.idmAcceleration || 0, 140);
        car.aiState = (car.inIntersection || car.currentConnection) ? 'in_intersection' : 'driving';
      }

      // Vehicle stalled inside an intersection box, connection, or roundabout ring -> resolve forward without reversing or ghosting!
      const isOnRoundaboutRingNow = Boolean(car.currentLaneId && car.currentLaneId.includes('_ring_'));
      if ((car.inIntersection || car.currentConnection || isOnRoundaboutRingNow) && car.stuckTimer > 2.2 && !(car as any).isFireDispatch) {
        const nearbyInterVehs = vehGrid ? vehGrid.queryRadius(car.x, car.y, car.length + 55) : world.vehicles;
        let fwdBlocker: Vehicle | null = null;
        for (const oCar of nearbyInterVehs) {
          if (oCar.id === car.id || (oCar.ghostingAlpha !== undefined && oCar.ghostingAlpha < 0.85)) continue;
          if (isVehicleForwardPathBlocked(car, oCar, Math.max(24, car.length * 0.55))) {
            fwdBlocker = oCar;
            break;
          }
        }
        if (!fwdBlocker) {
          // Path is actually physically clear — clear stale yield hold and roll forward to exit intersection/roundabout
          const interId = insideIntersection?.id || car.currentConnection?.intersectionId;
          if (interId) {
            intersectionArbiter.electedPriority.set(interId, {
              vehicleId: car.id,
              expiry: nowSec + 3.0,
              reason: 'intersection_exit_recovery'
            });
          }
          car.priorityPassUntil = nowSec + 2.8;
          if (leadVehicleRef && !isVehicleForwardPathBlocked(car, leadVehicleRef, Math.max(22, car.length * 0.5))) {
            car.priorityPassIgnoreId = leadVehicleRef.id;
          }
          car.stuckTimer = 0;
          car.targetSpeed = Math.max(car.targetSpeed, 44);
          car.aiState = (car.inIntersection || car.currentConnection) ? 'in_intersection' : 'driving';
        } else if (!isVehicleDisabledOrCrashed(car)) {
          // Resolve physically via mutual arbiter without reversing
          const arbRes = globalMutualYieldArbiter.registerEncounter(car, fwdBlocker, true, nowSec, world, nearbyInterVehs);
          if (arbRes.isSovereignLeader) {
            car.priorityPassUntil = nowSec + 3.0;
            car.priorityPassIgnoreId = fwdBlocker.id;
            car.targetSpeed = Math.max(car.targetSpeed, 36);
            car.aiState = (car.inIntersection || car.currentConnection) ? 'in_intersection' : 'driving';
          }
        }
      }

      // Proactive pairwise deadlock resolution ONLY for non-queued head vehicles (without ghost mode or reversing!)
      if (car.stuckTimer > 3.2 && !(car as any).isFireDispatch && !isQueuedForRedLight && (!isQueuedBehindCar || isLeadDisabled)) {
        const nearbyStallVehs = vehGrid ? vehGrid.queryRadius(car.x, car.y, 95) : world.vehicles;
        for (const oCar of nearbyStallVehs) {
          if (oCar.id !== car.id && !oCar.isParked && oCar.id !== 'evac_ambulance_special') {
            const isPhysicalBlock =
              isOBBOverlapping(carOBB, getOBB(oCar, 4)) ||
              isVehicleForwardPathBlocked(car, oCar, 55) ||
              isVehicleForwardPathBlocked(oCar, car, 55);
            if (!isPhysicalBlock) continue;
            const arbRes = globalMutualYieldArbiter.registerEncounter(car, oCar, true, nowSec, world, nearbyStallVehs);
            if (arbRes.isSovereignLeader) {
              car.priorityPassUntil = nowSec + 3.5;
              car.priorityPassIgnoreId = oCar.id;
              car.aiState = (car.inIntersection || car.currentConnection) ? 'in_intersection' : 'driving';
              break;
            }
          }
        }
      }

      // Stalled head vehicle on road (static prop, parked/disabled blocker, or wedged) ->
      // always initiate forward S-curve bypass physically! NEVER reverse or ghost-drive!
      if (car.stuckTimer > 2.5 && !(car as any).isFireDispatch && !isQueuedForRedLight && (!isQueuedBehindCar || isLeadDisabled)) {
        let recoveryObs = leadObstacle;
        if (
          !recoveryObs &&
          leadVehicleRef &&
          Math.abs(leadVehicleRef.speed) < 4.5 &&
          leadVehicleRef.aiState !== 'stopping_light' &&
          !(leadVehicleRef as any).isQueuedForRedLight
        ) {
          const rX = leadVehicleRef.x - car.x;
          const rY = leadVehicleRef.y - car.y;
          const dL = rX * carCos + rY * carSin;
          const sL = rX * -carSin + rY * carCos;
          const aD = Math.abs(angleDiff(leadVehicleRef.angle, car.angle));
          const effHW = Math.abs(Math.sin(aD)) * (leadVehicleRef.length * 0.5) + Math.abs(Math.cos(aD)) * (leadVehicleRef.width * 0.5);
          if (dL > 4 && dL < 135) {
            recoveryObs = {
              id: leadVehicleRef.id,
              type: 'vehicle',
              x: leadVehicleRef.x,
              y: leadVehicleRef.y,
              distLong: dL,
              distLat: Math.abs(sL),
              signedLat: sL,
              minLatSpan: sL - effHW,
              maxLatSpan: sL + effHW,
              width: effHW * 2,
              length: leadVehicleRef.length,
              speed: Math.max(0, leadVehicleRef.speed),
              acceleration: 0,
              isStationary: true,
              isSlow: false,
              isHeadOnThreat: false,
              isParked: !!leadVehicleRef.isParked,
              isCrashed: isVehicleDisabledOrCrashed(leadVehicleRef),
              isBypassableStationary: true,
            };
          }
        }

        if (!car.inIntersection && !car.currentConnection && (car.avoidancePhase === 'none' || car.avoidancePhase === 'returning') && recoveryObs) {
          const carHalfW = car.width * 0.5;
          const margin = 5.5;
          const leftMag = Math.min(42.0, Math.max(0, -recoveryObs.minLatSpan + carHalfW + margin));
          const rightMag = Math.min(42.0, Math.max(0, recoveryObs.maxLatSpan + carHalfW + margin));
          const leftOk = leftMag > 3.5 && !isOncomingConflictWithOffset(car, -leftMag, world, vehGrid) && isBypassCorridorClear(car, -leftMag, world, propGrid, vehGrid, recoveryObs.id);
          const rightOk = rightMag > 3.5 && isBypassCorridorClear(car, +rightMag, world, propGrid, vehGrid, recoveryObs.id);
          const chosenOffset = rightOk && (!leftOk || recoveryObs.signedLat < 0) ? +rightMag : (leftOk ? -leftMag : (rightOk ? +rightMag : null));
          if (chosenOffset !== null) {
            const tightHorizon = Math.max(32, Math.min(72, Math.max(32, recoveryObs.distLong * 0.88)));
            car.avoidanceCooldown = 0;
            car.avoidancePhase = 'swerving';
            startLateralSpline(car, chosenOffset, tightHorizon);
            car.avoidanceObstacleId = recoveryObs.id;
            car.turnSignal = chosenOffset > 0 ? 'right' : 'left';
            car.aiState = 'avoiding_obstacle';
            car.targetSpeed = 38;
            car.stuckTimer = 0;
          }
        } else if (!hasLeadCar && !hasStaticPropObstacle && !mustStopAtStopLine && !isYieldingThisFrame && car.stuckTimer > 3.5) {
          // Clear stale hold if forward path is actually unobstructed
          car.avoidanceCooldown = 0;
          car.aiState = (car.inIntersection || car.currentConnection) ? 'in_intersection' : 'driving';
          car.targetSpeed = Math.max(car.targetSpeed, 38);
          car.stuckTimer = 0;
        }
      }

      // Hard deadlock dissolution ONLY for unrecoverable off-screen cars (> 950 px away from all active observers)
      if (car.stuckTimer > 12.0 && distSqToPlayer > 950 * 950 && !(car as any).isFireDispatch && !car.isParked && !isOwnedOrKeyed) {
        intersectionArbiter.releaseReservation(car.id);
        car.intersectionReservationId = null;
        vehiclesToDespawn.push(car.id);
        trafficDiagnostics.log('deadlock', `Gridlock Dissolution: Despawned distant stalled Car #${car.id.slice(-4)}`, car.id);
        continue;
      }
    } else {
      car.stuckTimer = Math.max(0, car.stuckTimer - dt * 2.0);
    }
  }

  if (vehiclesToDespawn.length > 0) {
    const despawnSet = new Set(vehiclesToDespawn);
    world.vehicles = world.vehicles.filter((v) => !despawnSet.has(v.id));
  }

  if (useGeminiTraffic) {
    geminiTrafficController.pruneVehicles(activeAiVehicleIds);
    if (geminiBatchCandidates.length > 0) {
      geminiBatchCandidates.sort((a, b) => a.distToPlayer - b.distToPlayer);
      // Evaluate ALL active AI vehicles (up to 120) in ONE single batched Decisions API request over one shared snapshot
      const allPerceptions = geminiBatchCandidates.slice(0, 120).map((c) => c.perception);
      geminiTrafficController.maybeDispatchBatch(
        allPerceptions,
        (type, msg) => {
          trafficDiagnostics.log(type, msg);
        },
        geminiHasUndecidedVehicle || geminiHasUrgentHazard
      );
    }
    const newErr = geminiTrafficController.consumeNewErrorNotification();
    if (newErr && player) {
      if (!player.notifications) player.notifications = [];
      player.notifications.push({
        id: 'gemini_traffic_err_' + Date.now(),
        text: `Gemini Decisions API: ${newErr}`,
        color: '#ef4444',
        timer: 5.5,
      });
    }
  }

  // Update telemetry stats
  trafficDiagnostics.averageSpeed = movingCars > 0 ? (totalSpeed / movingCars) * PX_S_TO_SPEED_KMH : 0; // km/h
  trafficDiagnostics.gridlockCount = deadlockedCars;
}

// --- EXPERIMENTAL GEMINI DECISIONS API PERCEPTION & ACTUATOR BRIDGE ---
function buildGeminiVehiclePerception(
  car: Vehicle,
  world: GameWorld,
  profile: DriverProfile,
  emergencySirenNearby: boolean,
  vehGrid?: SpatialGrid<Vehicle>,
  pedGrid?: SpatialGrid<Pedestrian>,
  propGrid?: SpatialGrid<StreetProp>
): GeminiVehiclePerception {
  const carCos = Math.cos(car.angle);
  const carSin = Math.sin(car.angle);
  const road = findRoadByLaneId(world, car.currentLaneId || car.currentConnection?.targetLaneId || null);
  const speedLimitKmh = getRoadSpeedLimitKmh(road);
  const speedKmh = Math.max(0, car.speed) * PX_S_TO_SPEED_KMH;
  const isHeavyCar =
    car.length > 52 ||
    (car.wheelBase || 28) > 34 ||
    car.type.startsWith('truck_') ||
    car.type.startsWith('tractor_') ||
    car.type === 'bus';
  const speedMs = speedKmh / 3.6;
  const decelMs2 = isHeavyCar ? 4.8 : 6.5;
  // Stopping distance including ~1.15s reaction/batch-roundtrip buffer + physical braking + safety margin
  const stoppingDistM = Math.round((speedMs * 1.15 + (speedMs * speedMs) / (2 * decelMs2) + 4.5) * 10) / 10;

  // 1. Forward obstacle / ALL lead vehicles radar (moving, braking, stopped, parked, and player vehicles)
  const { leadObstacle, imminentHeadOnThreat, imminentForwardThreat } = scanTrafficObstacles(car, world, vehGrid, propGrid);
  let leadObstacleType: 'vehicle' | 'prop' | 'none' = 'none';
  let leadGapM: number | null = null;
  let leadSpeedKmh: number | null = null;
  let leadClosingTtcSec: number | null = null;

  const updateLead = (
    type: 'vehicle' | 'prop',
    gapPx: number,
    otherFwdSpeedPx: number,
    explicitTtc?: number | null
  ) => {
    const gapM = Math.max(0.2, gapPx / 10);
    if (leadGapM === null || gapM < leadGapM) {
      leadObstacleType = type;
      leadGapM = gapM;
      leadSpeedKmh = Math.max(0, otherFwdSpeedPx) * PX_S_TO_SPEED_KMH;
      const closingPxS = car.speed - otherFwdSpeedPx;
      if (closingPxS > 3) {
        leadClosingTtcSec = gapPx / closingPxS;
      } else if (explicitTtc !== undefined && explicitTtc !== null && explicitTtc < 10) {
        leadClosingTtcSec = explicitTtc;
      } else {
        leadClosingTtcSec = null;
      }
    }
  };

  if (leadObstacle) {
    const rawGapPx = Math.max(2, leadObstacle.distLong - car.length * 0.5 - 12);
    updateLead(leadObstacle.type === 'prop' ? 'prop' : 'vehicle', rawGapPx, Math.max(0, leadObstacle.speed));
  }
  if (imminentForwardThreat) {
    const rawGapPx = Math.max(2, imminentForwardThreat.distLong - car.length * 0.5);
    updateLead(
      imminentForwardThreat.type === 'prop' ? 'prop' : 'vehicle',
      rawGapPx,
      Math.max(0, imminentForwardThreat.speed),
      imminentForwardThreat.ttc ?? 1.0
    );
  }

  // Direct forward-corridor scan over ALL nearby vehicles so normal-speed moving and freshly-braking cars are ALWAYS detected
  const forwardLookaheadPx = Math.max(260, car.speed * 2.2 + 120);
  const nearbyVehs = vehGrid ? vehGrid.queryRadius(car.x, car.y, forwardLookaheadPx + 40) : world.vehicles;
  const hasRoutePoly = Boolean(car.routeWaypoints && car.routeWaypoints.length >= 2);
  const carFrenet = hasRoutePoly
    ? projectPointToFrenet(car.x, car.y, car.routeWaypoints, car.targetWaypointIndex)
    : null;

  let crossTrafficConflict = false;
  let headOnConflict = Boolean(imminentHeadOnThreat);

  for (const other of nearbyVehs) {
    if (other.id === car.id) continue;
    if (other.ghostingAlpha !== undefined && other.ghostingAlpha < 0.7) continue;

    const relX = other.x - car.x;
    const relY = other.y - car.y;
    const distLong = relX * carCos + relY * carSin;
    const distLat = Math.abs(relX * -carSin + relY * carCos);
    const aDiff = Math.abs(angleDiff(other.angle, car.angle));

    // Effective oriented bounding projection along our heading and lateral axis
    const sinRel = Math.abs(Math.sin(other.angle - car.angle));
    const cosRel = Math.abs(Math.cos(other.angle - car.angle));
    const otherEffHalfW = (other.width * cosRel + other.length * sinRel) * 0.5;
    const otherEffHalfL = (other.length * cosRel + other.width * sinRel) * 0.5;
    const corridorHalfW = car.width * 0.5 + otherEffHalfW + 3.5;

    const otherIsSlowOrStopped = other.isParked || Math.abs(other.speed) < 6;
    const isSameDirOrBlocked = aDiff < 1.35 || otherIsSlowOrStopped;

    if (isSameDirOrBlocked && distLong > 0 && distLong < forwardLookaheadPx) {
      let inForwardCorridor = distLat < corridorHalfW;
      let forwardCenterDistPx = distLong;

      // On curved lanes/connections, also check Frenet along-route corridor so lead cars around bends are seen
      if (!inForwardCorridor && carFrenet && !other.isParked && aDiff < 1.15) {
        const otherFrenet = projectPointToFrenet(other.x, other.y, car.routeWaypoints, car.targetWaypointIndex);
        const deltaS = otherFrenet.s - carFrenet.s;
        if (deltaS > 2 && deltaS < forwardLookaheadPx && Math.abs(otherFrenet.d - carFrenet.d) < corridorHalfW) {
          inForwardCorridor = true;
          forwardCenterDistPx = deltaS;
        }
      }

      if (inForwardCorridor) {
        const bumperGapPx = Math.max(2, forwardCenterDistPx - car.length * 0.5 - otherEffHalfL);
        const otherFwdSpeedPx = other.isParked ? 0 : Math.max(0, other.speed * Math.cos(other.angle - car.angle));
        updateLead('vehicle', bumperGapPx, otherFwdSpeedPx);
      }
    }

    if (!other.isParked) {
      if (aDiff > 2.0 && Math.hypot(relX, relY) < 85 && distLong > -10 && distLat < (car.width + other.width) * 0.6) {
        headOnConflict = true;
      }
      if (aDiff > 0.45 && aDiff < 2.5 && distLong > -5 && distLong < Math.max(110, car.speed * 1.3 + 45) && distLat < 68) {
        if (other.inIntersection || Math.abs(other.speed) > 4) {
          crossTrafficConflict = true;
        }
      }
    }
  }

  // 2. Pedestrian ahead radar
  let pedestrianAheadM: number | null = null;
  const pedLookahead = Math.max(95, car.speed * 1.4 + 45);
  const nearbyPeds = pedGrid ? pedGrid.queryRadius(car.x, car.y, pedLookahead + 25) : world.pedestrians;
  for (const ped of nearbyPeds) {
    const relX = ped.x - car.x;
    const relY = ped.y - car.y;
    const dLong = relX * carCos + relY * carSin;
    const dLat = Math.abs(relX * -carSin + relY * carCos);
    if (dLong > -4 && dLong < pedLookahead && dLat < 26) {
      const m = Math.max(0.2, (dLong - car.length * 0.5) / 10);
      if (pedestrianAheadM === null || m < pedestrianAheadM) {
        pedestrianAheadM = m;
      }
    }
  }

  // 2b. Living animals crossing road ahead radar (moose, cows, horses, deer, boars, sheep, dogs)
  if (world.animals && world.animals.length > 0) {
    for (let ai = 0; ai < world.animals.length; ai++) {
      const anim = world.animals[ai];
      if (anim.state === 'dead' || anim.state === 'in_tree' || anim.massKg < 10) continue;
      const relX = anim.x - car.x;
      const relY = anim.y - car.y;
      const dLong = relX * carCos + relY * carSin;
      const dLat = Math.abs(relX * -carSin + relY * carCos);
      if (dLong > -4 && dLong < pedLookahead + 15 && dLat < 24 + anim.radius) {
        const m = Math.max(0.2, (dLong - car.length * 0.5 - anim.radius) / 10);
        if (pedestrianAheadM === null || m < pedestrianAheadM) {
          pedestrianAheadM = m;
        }
      }
    }
  }

  // 4. Intersection / traffic light / available turns / downstream spillback / yield rules
  let distToStopLineM: number | null = null;
  let trafficLight: GeminiVehiclePerception['trafficLight'] = 'none';
  let mustYieldMainRoad = false;
  let downstreamBlocked = false;
  const availableTurns: string[] = [];
  const blockedTurns: string[] = [];

  if (!car.inIntersection && !car.currentConnection) {
    const currentLane = findLaneById(world, car.currentLaneId);
    if (currentLane && currentLane.connections && currentLane.connections.length > 0) {
      for (const c of currentLane.connections) {
        if (
          c.targetLaneId &&
          (c.targetLaneId.startsWith('road_village_') ||
            c.targetLaneId.startsWith('road_forest_') ||
            c.targetLaneId.startsWith('trail_'))
        ) {
          continue;
        }
        if (!availableTurns.includes(c.turnType)) {
          availableTurns.push(c.turnType);
        }
        const tLane = findLaneById(world, c.targetLaneId);
        if (tLane && tLane.waypoints.length >= 2) {
          const w1 = tLane.waypoints[0];
          const w2 = tLane.waypoints[tLane.waypoints.length - 1];
          if (isRoadSegmentBlocked(world, w1.x, w1.y, w2.x, w2.y).isBlocked) {
            if (!blockedTurns.includes(c.turnType)) blockedTurns.push(c.turnType);
          }
        }
      }

      const candidateConn =
        currentLane.connections.find((c) => c.turnType === car.plannedTurn) || currentLane.connections[0];
      if (candidateConn) {
        downstreamBlocked = predictDownstreamSpillback(car, candidateConn.targetLaneId, world).willSpillback;
        if (candidateConn.intersectionId && (candidateConn.stopLineId || candidateConn.stopLineDirection)) {
          const inter = world.intersections.find((i) => i.id === candidateConn.intersectionId);
          const stopLine = inter ? findStopLineForConnection(inter, candidateConn) : undefined;
          if (inter && stopLine) {
            const midX = (stopLine.x1 + stopLine.x2) / 2;
            const midY = (stopLine.y1 + stopLine.y2) / 2;
            const dx = midX - car.x;
            const dy = midY - car.y;
            const longitudinalDist = dx * carCos + dy * carSin;
            const dLine = Math.hypot(dx, dy);
            if (longitudinalDist >= -18 && dLine < 420) {
              distToStopLineM = Math.max(0, (dLine - car.length * 0.5) / 10);
              const nearbyLightProps = propGrid
                ? propGrid.queryRadius(inter.x, inter.y, Math.max(inter.width, inter.height) + 60)
                : world.props;
              const isLightBroken =
                inter.isSignalLost ||
                nearbyLightProps.some(
                  (p) =>
                    p.type === 'traffic_light' &&
                    p.intersectionId === inter.id &&
                    (stopLine.armId && p.armId ? p.armId === stopLine.armId : p.direction === candidateConn.stopLineDirection) &&
                    p.isBroken
                );
              if (inter.hasLights && !isLightBroken && stopLine.lightState) {
                const st = stopLine.lightState;
                if (st === 'red' || st === 'yellow' || st === 'red_yellow' || st === 'green') {
                  trafficLight = st;
                }
              }
              if (
                candidateConn.priority === 'yield' ||
                candidateConn.priority === 'stop' ||
                candidateConn.yieldRule === 'yield_to_main' ||
                candidateConn.isSecondaryMerge
              ) {
                const nearInterCars = vehGrid
                  ? vehGrid.queryRadius(inter.x, inter.y, inter.width / 2 + 320)
                  : world.vehicles;
                for (const mCar of nearInterCars) {
                  if (mCar.id === car.id || mCar.isParked) continue;
                  if (
                    mCar.currentLaneId === candidateConn.targetLaneId ||
                    mCar.currentLaneId === candidateConn.yieldToLaneId ||
                    mCar.currentConnection?.targetLaneId === candidateConn.targetLaneId
                  ) {
                    if (Math.hypot(mCar.x - car.x, mCar.y - car.y) < Math.max(220, 80 + Math.abs(mCar.speed) * 2.0)) {
                      mustYieldMainRoad = true;
                      break;
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  // 5. Railway level crossing sensor
  let railwayCrossingClosed = false;
  let distToCrossingM: number | null = null;
  const crossings = getLevelCrossings(world);
  for (const cross of crossings) {
    const distToCenter = Math.hypot(car.x - cross.centerX, car.y - cross.centerY);
    if (distToCenter > 420) continue;
    const isClosed =
      (world.railwaySignals &&
        world.railwaySignals.some(
          (s) =>
            (s.id === cross.signalNorthId ||
              s.id === cross.signalSouthId ||
              (Math.hypot(s.x - cross.centerX, s.y - cross.centerY) < 220 && s.type === 'crossing')) &&
            (s.currentAspect === 'red_alternating' ||
              s.currentAspect === 'red_alternating_flashing' ||
              s.currentAspect === 'red' ||
              (s.barrierProgress !== undefined && s.barrierProgress > 0.05))
        )) ||
      isCrossingApproachOccupied(cross, world);
    if (isClosed) {
      const toCX = cross.centerX - car.x;
      const toCY = cross.centerY - car.y;
      const fwd = toCX * carCos + toCY * carSin;
      if (fwd > -20) {
        railwayCrossingClosed = true;
        distToCrossingM = Math.max(0, (fwd - 110) / 10);
        break;
      }
    }
  }

  // 6. Adjacent same-direction lane sensing & oncoming check
  const { leftLane, rightLane } = getAdjacentSameDirectionLanes(world, car.currentLaneId);
  const leftLaneClear = leftLane ? isLaneClearForMerge(car, leftLane, world, vehGrid, propGrid) : false;
  const rightLaneClear = rightLane ? isLaneClearForMerge(car, rightLane, world, vehGrid, propGrid) : false;
  const oncomingConflict = !leftLane ? isOncomingConflictWithOffset(car, -16, world, vehGrid) : false;

  // 7. Front building contact & rear clearance
  let frontWallBlocked = false;
  const frontX = car.x + carCos * (car.length * 0.5 + 3);
  const frontY = car.y + carSin * (car.length * 0.5 + 3);
  for (const bld of world.buildings) {
    if (
      frontX >= bld.x - 2 &&
      frontX <= bld.x + bld.width + 2 &&
      frontY >= bld.y - 2 &&
      frontY <= bld.y + bld.height + 2
    ) {
      frontWallBlocked = true;
      break;
    }
  }
  const rearClear = isVehicleRearPathClear(car, world, nearbyVehs, 30);

  return {
    vehId: car.id,
    type: car.type,
    archetype: profile.archetype,
    speedKmh,
    speedLimitKmh,
    stoppingDistM,
    inIntersection: Boolean(car.inIntersection),
    distToStopLineM,
    trafficLight,
    railwayCrossingClosed,
    distToCrossingM,
    mustYieldMainRoad,
    availableTurns,
    blockedTurns,
    currentPlannedTurn: car.plannedTurn || 'straight',
    hasLeftSameDirLane: Boolean(leftLane),
    leftLaneClear,
    hasRightSameDirLane: Boolean(rightLane),
    rightLaneClear,
    downstreamBlocked,
    leadObstacleType,
    leadGapM,
    leadSpeedKmh,
    leadClosingTtcSec,
    pedestrianAheadM,
    crossTrafficConflict,
    oncomingConflict,
    emergencySirenNearby,
    stuckSec: car.stuckTimer || 0,
    headOnConflict,
    rearClear,
    frontWallBlocked,
  };
}

function applyGeminiDecisionToVehicle(
  car: Vehicle,
  world: GameWorld,
  profile: DriverProfile,
  perception: GeminiVehiclePerception,
  decision: ReturnType<typeof geminiTrafficController.getDecision>,
  dt: number,
  vehGrid?: SpatialGrid<Vehicle>,
  propGrid?: SpatialGrid<StreetProp>
) {
  const road = findRoadByLaneId(world, car.currentLaneId || car.currentConnection?.targetLaneId || null);
  const cruisePx = getVehicleCruiseSpeedPx(car, road);
  const isHeavyCar =
    car.length > 52 ||
    (car.wheelBase || 28) > 34 ||
    car.type.startsWith('truck_') ||
    car.type.startsWith('tractor_') ||
    car.type === 'bus';
  const maxAccel = (isHeavyCar ? 90 : 145) * profile.accelFactor;

  // Before the first real Gemini Decisions response arrives for a freshly spawned vehicle:
  // hold its initial spawn momentum briefly while the urgent batch is in flight so it doesn't
  // slam brakes to 0 in front of trailing traffic. If an API error occurred or timeout >= 2.5s,
  // decelerate smoothly to a stop — NEVER silently substitute built-in AI heuristics.
  if (!decision) {
    const waitSec = ((car as any)._geminiSpawnWaitSec || 0) + dt;
    (car as any)._geminiSpawnWaitSec = waitSec;

    if (!geminiTrafficController.hasError() && waitSec < 2.5) {
      if (
        perception.leadGapM !== null &&
        perception.leadGapM <= Math.max(8, perception.stoppingDistM * 0.9) &&
        (perception.leadSpeedKmh === null || perception.leadSpeedKmh < perception.speedKmh - 3)
      ) {
        const leadPx = (perception.leadSpeedKmh ?? 0) * SPEED_KMH_TO_PX_S;
        car.targetSpeed = Math.max(0, leadPx);
        car.idmAcceleration = isHeavyCar ? -280 : -360;
        car.aiState = 'stopping_obstacle';
      } else {
        car.targetSpeed = Math.max(0, car.speed);
        car.idmAcceleration = 0;
        car.aiState = 'driving';
      }
      return;
    }

    car.targetSpeed = 0;
    car.idmAcceleration = car.speed > 1.5 ? -160 : 0;
    if (car.speed < 1.5) {
      car.speed = 0;
      car.vx = 0;
      car.vy = 0;
    }
    car.aiState = 'yielding';
    return;
  }

  (car as any)._geminiSpawnWaitSec = 0;

  // 1. Apply turn choice chosen by gemini-decision-1
  if (decision.turnChoice && !car.inIntersection && !car.currentConnection) {
    const mappedTurn: 'straight' | 'left' | 'right' =
      decision.turnChoice === 'turnaround' ? 'left' : decision.turnChoice;
    car.plannedTurn = mappedTurn;
    if (mappedTurn === 'left') car.turnSignal = 'left';
    else if (mappedTurn === 'right') car.turnSignal = 'right';
    else if (car.aiState !== 'lane_changing' && car.aiState !== 'yielding') car.turnSignal = 'none';
  }

  // 2. Apply horn decision (noul)
  if (decision.shouldHonk && (!car.honkTimer || car.honkTimer <= 0)) {
    car.honkTimer = 0.65;
    car.isHonking = true;
  }

  // 3. Translate Gemini maneuver + rubric speedRatio into longitudinal & lateral actuators
  const isTurn = Boolean(car.inIntersection || car.currentConnection);
  const maxAllowedSpeed = isTurn
    ? getTurnSpeedPx(car, car.currentConnection?.turnType === 'right' || car.plannedTurn === 'right', car.currentConnection?.turnType === 'turnaround')
    : cruisePx;
  const desiredSpeedFromRubric = maxAllowedSpeed * Math.max(0, Math.min(1, decision.speedRatio));
  const v = Math.max(0, car.speed);

  switch (decision.maneuver) {
    case 'stop_hold': {
      car.targetSpeed = 0;
      car.aiState = 'stopping_light';
      if (v < 2.0) {
        car.speed = 0;
        car.vx = 0;
        car.vy = 0;
        car.idmAcceleration = 0;
      } else {
        car.idmAcceleration = -Math.min(380, Math.max(180, v * 3.8));
      }
      break;
    }
    case 'hard_brake': {
      car.targetSpeed = 0;
      car.aiState = 'stopping_obstacle';
      if (v < 1.5) {
        car.speed = 0;
        car.vx = 0;
        car.vy = 0;
        car.idmAcceleration = 0;
      } else {
        car.idmAcceleration = isHeavyCar ? -480 : -620;
      }
      break;
    }
    case 'slow_down': {
      let target = Math.min(desiredSpeedFromRubric, maxAllowedSpeed * 0.55);
      if (
        perception.leadGapM !== null &&
        perception.leadSpeedKmh !== null &&
        perception.leadGapM <= perception.stoppingDistM * 1.7
      ) {
        const leadPx = Math.max(0, perception.leadSpeedKmh) * SPEED_KMH_TO_PX_S;
        const safeLeadTarget = perception.leadGapM <= perception.stoppingDistM ? Math.max(0, leadPx * 0.7) : leadPx;
        target = Math.min(target, safeLeadTarget);
      }
      car.targetSpeed = target;
      car.aiState = isTurn ? 'in_intersection' : (target < 4 ? 'stopping_obstacle' : 'driving');
      const diff = target - v;
      const maxDecel = perception.leadGapM !== null && perception.leadGapM <= perception.stoppingDistM ? -340 : -240;
      car.idmAcceleration = Math.max(maxDecel, Math.min(maxAccel * 0.6, diff * 2.5));
      break;
    }
    case 'cruise': {
      const target = Math.max(Math.min(maxAllowedSpeed, 22), desiredSpeedFromRubric);
      car.targetSpeed = target;
      car.aiState = isTurn ? 'in_intersection' : 'driving';
      const diff = target - v;
      car.idmAcceleration = Math.max(-180, Math.min(maxAccel * 0.9, diff * 1.8));
      break;
    }
    case 'accelerate': {
      const target = Math.max(maxAllowedSpeed * 0.65, desiredSpeedFromRubric);
      car.targetSpeed = target;
      car.aiState = isTurn ? 'in_intersection' : 'driving';
      const diff = target - v;
      car.idmAcceleration = Math.max(-160, Math.min(maxAccel * 1.25, diff * 2.4 + 30));
      break;
    }
    case 'yield_shoulder': {
      const target = Math.min(desiredSpeedFromRubric, 24);
      car.targetSpeed = target;
      car.aiState = 'yielding';
      car.turnSignal = 'right';
      if (!car.inIntersection && !car.currentConnection && Math.abs((car.targetAvoidanceOffset || 0) - 12) > 2) {
        startLateralSpline(car, 12, Math.max(45, v * 0.9 + 25));
      }
      const diff = target - v;
      car.idmAcceleration = Math.max(-280, Math.min(maxAccel * 0.5, diff * 2.4));
      break;
    }
    case 'lane_left': {
      const target = Math.max(24, desiredSpeedFromRubric);
      car.targetSpeed = target;
      car.turnSignal = 'left';
      if (!car.inIntersection && !car.currentConnection && (!car.laneChangeCooldown || car.laneChangeCooldown <= 0)) {
        const { leftLane } = getAdjacentSameDirectionLanes(world, car.currentLaneId);
        if (leftLane && isLaneClearForMerge(car, leftLane, world, vehGrid, propGrid)) {
          executeLaneChange(car, leftLane, 'left');
          car.aiState = 'lane_changing';
        } else if (car.avoidancePhase === 'none' && !car.avoidanceSpline) {
          car.avoidancePhase = 'swerving';
          startLateralSpline(car, -14, Math.max(60, v * 1.1 + 30));
          car.aiState = 'avoiding_obstacle';
        }
      }
      const diff = target - v;
      car.idmAcceleration = Math.max(-180, Math.min(maxAccel * 1.1, diff * 2.0));
      break;
    }
    case 'lane_right': {
      const target = Math.max(24, desiredSpeedFromRubric);
      car.targetSpeed = target;
      car.turnSignal = 'right';
      if (!car.inIntersection && !car.currentConnection && (!car.laneChangeCooldown || car.laneChangeCooldown <= 0)) {
        const { rightLane } = getAdjacentSameDirectionLanes(world, car.currentLaneId);
        if (rightLane && isLaneClearForMerge(car, rightLane, world, vehGrid, propGrid)) {
          executeLaneChange(car, rightLane, 'right');
          car.aiState = 'lane_changing';
        } else if (car.avoidancePhase === 'none' && !car.avoidanceSpline) {
          car.avoidancePhase = 'swerving';
          startLateralSpline(car, 14, Math.max(60, v * 1.1 + 30));
          car.aiState = 'avoiding_obstacle';
        }
      }
      const diff = target - v;
      car.idmAcceleration = Math.max(-180, Math.min(maxAccel * 1.1, diff * 2.0));
      break;
    }
    case 'reverse_recover': {
      // Forward bypass / creep recovery instead of reversing in traffic
      const target = Math.max(24, desiredSpeedFromRubric * 0.45);
      car.targetSpeed = target;
      if (!car.inIntersection && !car.currentConnection && car.avoidancePhase === 'none' && !car.avoidanceSpline) {
        car.avoidancePhase = 'swerving';
        startLateralSpline(car, 14, 42);
        car.aiState = 'avoiding_obstacle';
      }
      const diff = target - v;
      car.idmAcceleration = Math.max(-180, Math.min(maxAccel, diff * 1.8));
      break;
    }
  }

  // Smoothly return lateral shoulder yield offset once Gemini resumes normal driving
  if (
    decision.maneuver !== 'yield_shoulder' &&
    decision.maneuver !== 'lane_left' &&
    decision.maneuver !== 'lane_right' &&
    Math.abs(car.avoidanceOffset || 0) > 1.0 &&
    !car.avoidanceSpline &&
    car.avoidancePhase === 'none'
  ) {
    startLateralSpline(car, 0, Math.max(55, v * 1.1 + 20));
  }

  // Keep dt referenced cleanly if needed for future damping
  void dt;
}

// Update turn signal indicator and pre-planned turn when approaching intersections or standing at red lights (ПДД)
function updateTurnSignalAndIntent(car: Vehicle, world: GameWorld) {
  if (car.turnSignal === 'hazard'&& isVehicleDisabledOrCrashed(car)) {
    return;
  }
  // If actively on a connection / in intersection
  if (car.currentConnection) {
    if (car.currentConnection.turnType === 'left'|| car.currentConnection.turnType === 'turnaround') {
      car.turnSignal = 'left';
    } else if (car.currentConnection.turnType === 'right') {
      car.turnSignal = 'right';
    } else {
      car.turnSignal = 'none';
    }
    return;
  }

  // If cruising along a road lane
  const currentLane = findLaneById(world, car.currentLaneId);
  if (!currentLane || !currentLane.connections || currentLane.connections.length === 0) {
    car.turnSignal = 'none';
    car.plannedTurn = 'straight';
    return;
  }

  // Distance from vehicle to the end of the current lane / stop line
  const endWp = currentLane.waypoints[currentLane.waypoints.length - 1];
  const distToEnd = Math.hypot(endWp.x - car.x, endWp.y - car.y);

  // Pre-plan turn intent 320px ahead so multi-lane MOBIL alignment can move into the proper turn lane early;
  // activate physical turn signal blinkers at 180px ahead or when stopping/yielding.
  if (distToEnd < 320 || car.aiState === 'stopping_light'|| car.aiState === 'yielding') {
    // If turn has not been pre-selected yet or is straight, pick candidate
    if (currentLane.connections.length === 1) {
      const conn = currentLane.connections[0];
      car.plannedTurn = conn.turnType === 'turnaround'? 'left': conn.turnType;
    } else if (car.plannedTurn === 'straight') {
      // Avoid straight if the target road has an accident or traffic jam
      const straightConn = currentLane.connections.find((c) => c.turnType === 'straight');
      let straightBlocked = false;
      if (straightConn) {
        const tLane = findLaneById(world, straightConn.targetLaneId);
        if (tLane && tLane.waypoints.length >= 2) {
          const w1 = tLane.waypoints[0];
          const w2 = tLane.waypoints[tLane.waypoints.length - 1];
          straightBlocked = isRoadSegmentBlocked(world, w1.x, w1.y, w2.x, w2.y).isBlocked;
        }
      }

      const leftConn = currentLane.connections.find((c) => c.turnType === 'left');
      const rightConn = currentLane.connections.find((c) => c.turnType === 'right');

      if (straightBlocked) {
        if (rightConn && leftConn) {
          car.plannedTurn = Math.random() > 0.5 ? 'right': 'left';
        } else if (rightConn) {
          car.plannedTurn = 'right';
        } else if (leftConn) {
          car.plannedTurn = 'left';
        } else {
          car.plannedTurn = 'straight';
        }
      } else {
        // Pick based on car ID and lane properties
        const idNum = parseInt(car.id.replace(/\D/g, ''), 10) || 0;
        const seed = (idNum + Math.floor(endWp.x * 0.05 + endWp.y * 0.05)) % 10;
        
        if (rightConn && seed < 3) {
          car.plannedTurn = 'right';
        } else if (leftConn && seed >= 3 && seed < 6) {
          car.plannedTurn = 'left';
        } else {
          car.plannedTurn = 'straight';
        }
      }
    }

    if (distToEnd < 185 || car.aiState === 'stopping_light' || car.aiState === 'yielding') {
      if (car.plannedTurn === 'left') {
        car.turnSignal = 'left';
      } else if (car.plannedTurn === 'right') {
        car.turnSignal = 'right';
      } else {
        car.turnSignal = 'none';
      }
    }
  } else {
    // Cruising far from intersection
    car.turnSignal = 'none';
    car.plannedTurn = 'straight';
  }
}

type LaneOfWorld = NonNullable<ReturnType<typeof findLaneById>>;
type LaneConnection = NonNullable<LaneOfWorld['connections']>[number];

/** Exits an AI car must not take. Checked when the turn is planned, so it never reserves one it will refuse later. */
function isExitForbidden(car: Vehicle, lane: LaneOfWorld, conn: LaneConnection, world: GameWorld): boolean {
  // Anti-loop: never a third right or a third left turn in a row (breaks 1x1 block loops)
  const turns = car.recentTurns || [];
  if (
    (conn.turnType === 'right' || conn.turnType === 'left') &&
    turns.length >= 2 && turns[turns.length - 1] === conn.turnType && turns[turns.length - 2] === conn.turnType
  ) return true;

  // Village & forest dirt trails are not for ordinary traffic
  if (
    conn.targetLaneId &&
    (conn.targetLaneId.startsWith('road_village_') || conn.targetLaneId.startsWith('road_forest_') || conn.targetLaneId.startsWith('trail_'))
  ) return true;

  const target = findLaneById(world, conn.targetLaneId);
  if (!target || target.waypoints.length < 2) return false;

  if (lane.waypoints.length >= 2) {
    const in1 = lane.waypoints[lane.waypoints.length - 2];
    const in2 = lane.waypoints[lane.waypoints.length - 1];
    const out1 = target.waypoints[0];
    const out2 = target.waypoints[1];
    const turn = Math.abs(angleDiff(Math.atan2(out2.y - out1.y, out2.x - out1.x), Math.atan2(in2.y - in1.y, in2.x - in1.x)));
    const inter = conn.intersectionId ? world.intersections.find((i) => i.id === conn.intersectionId) : null;
    const isFork = inter?.type === 'fork' || conn.yieldRule === 'yield_to_main' || lane.laneId.includes('fork') ||
      conn.targetLaneId.includes('fork') || conn.targetLaneId.includes('ramp') || conn.targetLaneId.includes('suburban_y');
    // Forks and ramps are built for small angles (max ~57 deg); hairpins are out everywhere but turnarounds
    if (isFork && turn > 1.0) return true;
    if (turn > 2.0 && conn.turnType !== 'turnaround') return true;
  }

  // Accident or traffic jam on the exit road
  const first = target.waypoints[0];
  const last = target.waypoints[target.waypoints.length - 1];
  return isRoadSegmentBlocked(world, first.x, first.y, last.x, last.y).isBlocked;
}

// Several exits can share a turn type at angled junctions: spread cars over them, the same way every frame
function pickPlannedConnection(car: Vehicle, lane: LaneOfWorld, world: GameWorld): LaneConnection {
  const all = lane.connections;
  if (all.length === 1) return all[0];
  const allowed = all.filter((c) => !isExitForbidden(car, lane, c, world));
  const matching = allowed.filter((c) => c.turnType === car.plannedTurn);
  const pool = matching.length > 0 ? matching : allowed.length > 0 ? allowed : [all[0]];
  const idNum = parseInt(car.id.slice(-4).replace(/\D/g, ''), 10) || 0;
  return pool[idNum % pool.length];
}

const TURNAROUND_HOLD_DIST = 130;

// A dead-end loop starts and ends side by side, so it takes one vehicle at a time: two of them meet nose to nose
// in its mouth and the queue behind never clears. Busy: someone is in the loop, closer to it, or just leaving it
function isTurnaroundBusy(car: Vehicle, conn: LaneConnection, laneEnd: Vector2D, distToLoop: number, world: GameWorld): boolean {
  return world.vehicles.some((v) => {
    if (v.id === car.id || v.isParked || v.isPlayerControlled || isVehicleDisabledOrCrashed(v)) return false;
    // Abandoned or jammed in the loop: do not wait for it forever, drive up and let obstacle avoidance decide
    if ((v.stoppedYieldTimer || 0) > 20) return false;
    if (v.currentConnection) {
      return v.currentConnection.turnType === 'turnaround' && v.currentConnection.targetLaneId === conn.targetLaneId;
    }
    const dist = Math.hypot(laneEnd.x - v.x, laneEnd.y - v.y);
    if (v.currentLaneId === car.currentLaneId) return dist < TURNAROUND_HOLD_DIST && dist < distToLoop;
    return v.currentLaneId === conn.targetLaneId && dist < TURNAROUND_HOLD_DIST;
  });
}

// Transition vehicle onto its next connected lane or curve with anti-loop intelligence and load balancing
function advanceCarRoute(car: Vehicle, world: GameWorld) {
  // Case A: Finished an intersection connection or turnaround curve -> Enter target lane
  if (car.currentConnection) {
    // Release any active intersection reservation
    intersectionArbiter.releaseReservation(car.id);
    car.intersectionReservationId = null;

    const targetLane = findLaneById(world, car.currentConnection.targetLaneId);
    if (targetLane) {
      const smoothedTargetPts = getSmoothedLaneWaypoints(targetLane);
      const proj = projectPointToFrenet(car.x, car.y, smoothedTargetPts, 0);
      car.currentLaneId = targetLane.laneId;
      car.routeWaypoints = smoothedTargetPts;
      car.targetWaypointIndex = Math.min(smoothedTargetPts.length - 1, Math.max(1, proj.segmentIndex + 1));
      // NOTE: Do not snap car.angle or car.steerAngle abruptly. Pure pursuit will naturally straighten wheels and smoothly align heading.
      car.currentConnection = null;
      car.inIntersection = false;
      car.hasExclusiveIntersectionToken = false;
      car.intersectionReservationToken = null;
      if (car.intersectionReservationId) {
        intersectionArbiter.releaseReservation(car.id, car.intersectionReservationId);
        car.intersectionReservationId = null;
      }
      car.plannedTurn = 'straight';
      car.turnSignal = 'none';
      trafficDiagnostics.totalPassedThrough++;
      return;
    }
  }

  // Case B: Reached end of current road lane -> Pick one of the connected options intelligently
  const currentLane = findLaneById(world, car.currentLaneId);
  if (currentLane && currentLane.connections && currentLane.connections.length > 0) {
    car.recentTurns = car.recentTurns || [];
    car.visitedIntersections = car.visitedIntersections || [];

    const now = performance.now() / 1000;
    // Clean old visited intersections (> 30s ago)
    car.visitedIntersections = car.visitedIntersections.filter((vi) => now - vi.time < 30);

    // Count recent turn patterns to prevent endless circular loops
    let consecutiveStraights = 0;
    for (let i = car.recentTurns.length - 1; i >= 0; i--) {
      if (car.recentTurns[i] === 'straight') consecutiveStraights++;
      else break;
    }

    let selectedConn = currentLane.connections[0];

    if (geminiTrafficController.isEnabled()) {
      const validConns = currentLane.connections.filter(
        (c) =>
          !c.targetLaneId ||
          (!c.targetLaneId.startsWith('road_village_') &&
            !c.targetLaneId.startsWith('road_forest_') &&
            !c.targetLaneId.startsWith('trail_'))
      );
      const pool = validConns.length > 0 ? validConns : currentLane.connections;
      const gDec = geminiTrafficController.getDecision(car.id);
      const desiredTurn = gDec?.turnChoice || car.plannedTurn || 'straight';
      selectedConn = pool.find((c) => c.turnType === desiredTurn) || pool[0];

      // Gate entering intersection strictly by Gemini Decisions API directive
      const isStoppingManeuver =
        !gDec ||
        gDec.maneuver === 'stop_hold' ||
        gDec.maneuver === 'hard_brake' ||
        gDec.maneuver === 'yield_shoulder' ||
        gDec.maneuver === 'reverse_recover';

      if (selectedConn.intersectionId && isStoppingManeuver) {
        car.targetWaypointIndex = car.routeWaypoints.length - 1;
        car.targetSpeed = 0;
        car.aiState = gDec?.maneuver === 'yield_shoulder' ? 'yielding' : 'stopping_light';
        if (car.speed < 4) {
          car.speed = 0;
        }
        return;
      }
    } else if (currentLane.connections.length > 1) {
      // Score each available connection based on route variety, loop avoidance, and lane capacity
      const scored = currentLane.connections.map((conn) => {
        let weight = 1.0;
        if (conn.turnType === 'straight') weight = 0.50;
        else if (conn.turnType === 'right') weight = 0.28;
        else if (conn.turnType === 'left') weight = 0.22;

        // Strongly honor the driver's pre-planned turn intent if already aligned
        if (car.plannedTurn && conn.turnType === car.plannedTurn) {
          weight *= 2.8;
        }

        // Anti-Loop Rule 3: If car went straight 3 times in a row, encourage turning onto cross streets
        if (conn.turnType === 'straight'&& consecutiveStraights >= 3) {
          weight = 0.08;
        }

        // Anti-Loop Rule 4: If this intersection was visited recently, avoid repeating the loop turn
        if (conn.intersectionId) {
          const pastVisits = car.visitedIntersections?.filter((vi) => vi.id === conn.intersectionId).length || 0;
          if (pastVisits > 0) {
            if (conn.turnType === 'straight') weight *= 3.0;
            else weight *= 0.15;
          }
        }

        // Anti-Loop Rule 5: If the car just came from a world boundary turnaround, strongly prefer turning onto a cross street
        if (car.justTurnedAround) {
          if (conn.turnType === 'right'|| conn.turnType === 'left') {
            weight *= 4.5;
          } else {
            weight *= 0.05;
          }
        }

        // Capacity & Load Balancing Rule: check how many cars are on the target lane
        const carsOnTargetLane = world.vehicles.filter(
          (v) => !v.isParked && v.id !== car.id && v.currentLaneId === conn.targetLaneId
        ).length;
        if (carsOnTargetLane >= 2) weight *= 0.3;
        if (carsOnTargetLane >= 4) weight *= 0.02;

        if (isExitForbidden(car, currentLane, conn, world)) weight = 0.0;

        return { conn, weight };
      });

      const totalWeight = scored.reduce((sum, s) => sum + s.weight, 0);
      // Drive the path the junction was cleared for, unless that exit is forbidden or blocked by now
      const reservedConn = intersectionArbiter.getReservedConnection(car, currentLane.connections);
      if (reservedConn && !isExitForbidden(car, currentLane, reservedConn, world)) {
        selectedConn = reservedConn;
      } else if (totalWeight > 0) {
        let r = Math.random() * totalWeight;
        for (const s of scored) {
          if (r < s.weight) {
            selectedConn = s.conn;
            break;
          }
          r -= s.weight;
        }
      } else {
        // If all connections lead to blocked roads, fallback to the first connection
        selectedConn = scored[0].conn;
      }
    }

    // Stop Line & Arbiter Verification before stepping onto intersection connection (built-in AI only)
    if (!geminiTrafficController.isEnabled() && selectedConn.intersectionId && (selectedConn.stopLineId || selectedConn.stopLineDirection)) {
      const inter = world.intersections.find((i) => i.id === selectedConn.intersectionId);
      if (inter) {
        const stopLine = findStopLineForConnection(inter, selectedConn);
        let isPastLine = false;
        let distToStopLine = 0;
        if (stopLine) {
          const midX = (stopLine.x1 + stopLine.x2) / 2;
          const midY = (stopLine.y1 + stopLine.y2) / 2;
          const dx = midX - car.x;
          const dy = midY - car.y;
          const hasArmAngle = typeof stopLine.angle === 'number';
          const projCos = hasArmAngle ? -Math.cos(stopLine.angle!) : Math.cos(car.angle);
          const projSin = hasArmAngle ? -Math.sin(stopLine.angle!) : Math.sin(car.angle);
          const longDistToStopLine = dx * projCos + dy * projSin;
          distToStopLine = Math.max(0, longDistToStopLine);
          // Match main loop stop-line past threshold (-12) so long buses/trucks aren't frozen mid-crosswalk
          if (longDistToStopLine < (car.speed > 10 ? -(car.length * 0.25) : -12)) {
            isPastLine = true;
          }
        }
        
        let isLightBroken = !!inter.isSignalLost;
        if (!isLightBroken) {
          let tlCache: { len: number; byInter: Map<string, any[]> } | undefined = (world as any)._trafficLightPropIndex;
          if (!tlCache || tlCache.len !== world.props.length) {
            const byInter = new Map<string, any[]>();
            for (let pi = 0; pi < world.props.length; pi++) {
              const p = world.props[pi];
              if (p.type === 'traffic_light' && p.intersectionId) {
                let arr = byInter.get(p.intersectionId);
                if (!arr) {
                  arr = [];
                  byInter.set(p.intersectionId, arr);
                }
                arr.push(p);
              }
            }
            tlCache = { len: world.props.length, byInter };
            (world as any)._trafficLightPropIndex = tlCache;
          }
          const lights = tlCache.byInter.get(inter.id);
          if (lights) {
            for (let li = 0; li < lights.length; li++) {
              const p = lights[li];
              const matchArm = stopLine?.armId && p.armId ? p.armId === stopLine.armId : p.direction === selectedConn.stopLineDirection;
              if (matchArm && p.isBroken) {
                isLightBroken = true;
                break;
              }
            }
          }
        }

        // Honor Yellow-Light Dilemma Zone at connection entry so fast-moving cars at the line don't lock up abruptly
        const profile = ensureDriverProfile(car);
        const isYellowDilemmaEntry =
          inter.hasLights &&
          !isLightBroken &&
          stopLine?.lightState === 'yellow' &&
          car.speed > 28 &&
          distToStopLine < Math.max(28, car.speed * 0.9);

        const isRedOrYellow =
          inter.hasLights &&
          !isLightBroken &&
          !isYellowDilemmaEntry &&
          (stopLine?.lightState === 'red'|| stopLine?.lightState === 'yellow'|| stopLine?.lightState === 'red_yellow');
        
        // Check reservation with arbiter
        let reservationGranted = true;
        if (!isRedOrYellow) {
          const res = intersectionArbiter.requestReservation(car, selectedConn.intersectionId, selectedConn, world);
          reservationGranted = res.granted;
        }

        if (!isPastLine && (isRedOrYellow || !reservationGranted)) {
          // Do not enter yet: hold safely at stop line waypoint
          car.targetWaypointIndex = car.routeWaypoints.length - 1;
          car.targetSpeed = 0;
          car.aiState = isRedOrYellow ? 'stopping_light': 'yielding';
          if (car.speed < 4 * profile.comfortBrakeFactor) {
            car.speed = 0;
          }
          return;
        }
      }
    } else if (
      !geminiTrafficController.isEnabled() &&
      selectedConn.priority === 'yield' &&
      selectedConn.yieldToLaneIds &&
      selectedConn.yieldToLaneIds.length > 0 &&
      currentLane.waypoints.length > 0
    ) {
      // Prevent entering a roundabout merge corridor while another vehicle is actively crossing or stalled right inside it
      const entryPt = currentLane.waypoints[currentLane.waypoints.length - 1];
      const connPts = selectedConn.pathWaypoints;
      const mergeEndPt = connPts && connPts.length > 0 ? connPts[connPts.length - 1] : entryPt;
      const mergeMidPt = connPts && connPts.length > 2 ? connPts[Math.floor(connPts.length / 2)] : mergeEndPt;
      const profile = ensureDriverProfile(car);
      const isZipperMerge = selectedConn.yieldRule === 'zipper_merge';
      const isMergeTimedOut = (car.stoppedYieldTimer || 0) >= (isZipperMerge ? 2.5 : 6.0);
      for (const mCar of world.vehicles) {
        if (mCar.isParked || mCar.id === car.id) continue;
        if (mCar.ghostingAlpha !== undefined && mCar.ghostingAlpha < 0.82) continue;
        const onYieldLane =
          selectedConn.yieldToLaneIds.includes(mCar.currentLaneId) ||
          (mCar.currentConnection && selectedConn.yieldToLaneIds.includes(mCar.currentConnection.targetLaneId));
        const dToEntry = Math.hypot(mCar.x - entryPt.x, mCar.y - entryPt.y);
        const dToMid = Math.hypot(mCar.x - mergeMidPt.x, mCar.y - mergeMidPt.y);
        const dToEnd = Math.hypot(mCar.x - mergeEndPt.x, mCar.y - mergeEndPt.y);
        const minMergeDist = Math.min(dToEntry, dToMid, dToEnd);
        if (!onYieldLane) {
          if (Math.abs(mCar.speed) < 6 && Math.min(dToMid, dToEnd) < (isZipperMerge ? 48 : 64)) {
            car.targetWaypointIndex = car.routeWaypoints.length - 1;
            car.targetSpeed = 0;
            car.aiState = 'yielding';
            if (car.speed < 4 * profile.comfortBrakeFactor) car.speed = 0;
            return;
          }
          continue;
        }
        const mCos = Math.cos(mCar.angle);
        const mSin = Math.sin(mCar.angle);
        const appEntry = (entryPt.x - mCar.x) * mCos + (entryPt.y - mCar.y) * mSin;
        const appEnd = (mergeEndPt.x - mCar.x) * mCos + (mergeEndPt.y - mCar.y) * mSin;
        if (appEntry <= -30 && appEnd <= -20 && minMergeDist > 38) continue;
        if (isZipperMerge) {
          const carToEnd = Math.hypot(mergeEndPt.x - car.x, mergeEndPt.y - car.y);
          if (dToEnd > carToEnd + 16) continue;
        }
        const blockDist = isMergeTimedOut
          ? Math.max(isZipperMerge ? 55 : 70, Math.abs(mCar.speed) * (isZipperMerge ? 0.8 : 1.1))
          : (isZipperMerge ? 78 : 145);
        if (minMergeDist < blockDist && (Math.abs(mCar.speed) >= 4.5 || minMergeDist < 48)) {
          car.targetWaypointIndex = car.routeWaypoints.length - 1;
          car.targetSpeed = 0;
          car.aiState = 'yielding';
          if (car.speed < 4 * profile.comfortBrakeFactor) {
            car.speed = 0;
          }
          return;
        }
      }
    }

    // Track turnaround state
    if (selectedConn.turnType === 'turnaround') {
      car.justTurnedAround = true;
    } else if (car.justTurnedAround && (selectedConn.turnType === 'left'|| selectedConn.turnType === 'right')) {
      car.justTurnedAround = false;
    }

    if (selectedConn.intersectionId) {
      car.visitedIntersections.push({ id: selectedConn.intersectionId, time: now });
    }

    car.recentTurns.push(selectedConn.turnType);
    if (car.recentTurns.length > 8) car.recentTurns.shift();

    const smoothedConnPts = getSmoothedConnectionWaypoints(world, selectedConn, currentLane);
    car.currentConnection = selectedConn;
    car.routeWaypoints = smoothedConnPts;
    // Start tracking past waypoint 0 using continuous projection along the smoothed connection curve
    const connProj = projectPointToFrenet(car.x, car.y, smoothedConnPts, 0);
    car.targetWaypointIndex = Math.min(smoothedConnPts.length - 1, Math.max(1, connProj.segmentIndex + 1));
    car.plannedTurn = selectedConn.turnType === 'turnaround'? 'left': (selectedConn.turnType as 'straight'| 'left'| 'right');
    car.inIntersection = selectedConn.turnType !== 'turnaround';
    return;
  }

  // Case C: Reacquire closest lane in world
  reacquireClosestLane(car, world);
}

// Reacquire closest valid aligned lane (Fallback safety net)
function reacquireClosestLane(car: Vehicle, world: GameWorld) {
  // 1. EXTREME OUT-OF-WORLD SANCTUARY RECOVERY (respects negative-X west perimeter ring roads up to x = -400!)
  if (car.x < -600 || car.x > world.width + 600 || car.y < -600 || car.y > world.height + 600) {
    const hRoad = world.roads
      .filter((r) => r.direction === 'horizontal' && r.lanePaths && r.lanePaths.length > 0)
      .sort((a, b) => Math.abs(a.y1 - car.y) - Math.abs(b.y1 - car.y))[0];
    if (hRoad) {
      const targetLane = car.x < 0
        ? hRoad.lanePaths.find((lp) => Math.cos(lp.direction) > 0.5)
        : hRoad.lanePaths.find((lp) => Math.cos(lp.direction) < -0.5);
      const chosen = targetLane || hRoad.lanePaths[0];
      if (chosen) {
        const smoothedPts = getSmoothedLaneWaypoints(chosen);
        car.currentLaneId = chosen.laneId;
        car.routeWaypoints = smoothedPts;
        car.targetWaypointIndex = Math.min(smoothedPts.length - 1, 1);
        car.angle = chosen.direction;
        car.currentConnection = null;
        car.inIntersection = false;
        car.plannedTurn = 'straight';
        car.turnSignal = 'none';
        car.speed = Math.max(15, car.speed);
        return;
      }
    }
  }

  // 2. GENERAL IN-CITY RECOVERY
  let bestCandidate: {
    lane: RoadSegment['lanePaths'][0];
    targetWpIndex: number;
    score: number;
  } | null = null;

  for (const road of world.roads) {
    if (!road.lanePaths || road.aiRestricted) continue;
    for (const lane of road.lanePaths) {
      if (!lane.waypoints || lane.waypoints.length < 2) continue;

      let bestSegDist = Infinity;
      let bestSegAngle = lane.direction;
      let bestWpIdx = 1;
      let bestRatio = 0;

      for (let wi = 0; wi < lane.waypoints.length - 1; wi++) {
        const pA = lane.waypoints[wi];
        const pB = lane.waypoints[wi + 1];
        const sDx = pB.x - pA.x;
        const sDy = pB.y - pA.y;
        const sLenSq = sDx * sDx + sDy * sDy;
        if (sLenSq < 0.01) continue;
        const t = Math.max(0, Math.min(1, ((car.x - pA.x) * sDx + (car.y - pA.y) * sDy) / sLenSq));
        const px = pA.x + sDx * t;
        const py = pA.y + sDy * t;
        const d = Math.hypot(car.x - px, car.y - py);
        if (d < bestSegDist) {
          bestSegDist = d;
          bestSegAngle = Math.atan2(sDy, sDx);
          bestWpIdx = wi + 1;
          bestRatio = (wi + t) / (lane.waypoints.length - 1);
        }
      }

      const headingDiff = Math.abs(angleDiff(bestSegAngle, car.angle));
      let endPenalty = 0;
      if (bestRatio > 0.96 && bestWpIdx === lane.waypoints.length - 1) {
        const pLast = lane.waypoints[lane.waypoints.length - 1];
        const wpAhead = (pLast.x - car.x) * Math.cos(bestSegAngle) + (pLast.y - car.y) * Math.sin(bestSegAngle);
        if (wpAhead <= 0) endPenalty = 2000;
      }

      // Heavy penalty for perpendicular or opposing lanes to prevent turning onto cross-streets
      const anglePenalty = headingDiff > 0.75 ? 8000 + headingDiff * 500 : headingDiff * 150;
      const totalScore = bestSegDist + anglePenalty + endPenalty;

      if (!bestCandidate || totalScore < bestCandidate.score) {
        bestCandidate = {
          lane,
          targetWpIndex: bestWpIdx,
          score: totalScore
        };
      }
    }
  }

  if (bestCandidate) {
    const lane = bestCandidate.lane;
    const smoothedPts = getSmoothedLaneWaypoints(lane);
    const proj = projectPointToFrenet(car.x, car.y, smoothedPts, 0);
    car.currentLaneId = lane.laneId;
    car.routeWaypoints = smoothedPts;
    car.targetWaypointIndex = Math.min(smoothedPts.length - 1, Math.max(1, proj.segmentIndex + 1));
    car.currentConnection = null;
    car.inIntersection = false;
    car.plannedTurn = 'straight';
    car.turnSignal = 'none';
  }
}

// Emergency Gridlock Flush Utility (called from Debug Console)
export function flushCityGridlocks(world: GameWorld) {
  let flushed = 0;
  for (const car of world.vehicles) {
    if (car.isPlayerControlled) continue;
    if (car.speed < 5 || car.stuckTimer > 0.5) {
      car.stuckTimer = 0;
      car.speed = 45;
      car.targetSpeed = 80;
      car.aiState = 'driving';
      flushed++;
    }
  }
  trafficDiagnostics.log('deadlock', `Manual Flush: Unblocked ${flushed} vehicles across the city`);
}

// Respawn Stalled Traffic to outer lanes
export function respawnStalledVehicles(world: GameWorld, playerPos?: Vector2D) {
  let respawned = 0;
  const pPos = playerPos || { x: 4400, y: 2800 };

  for (const car of world.vehicles) {
    if (car.isPlayerControlled || (car as any).isRemoteControlled || car.isParked) continue;
    // Genuinely stuck for more than 6.0 seconds
    if (car.stuckTimer > 6.0) {
      if (respawnCarNearPlayer(car, pPos, world)) {
        respawned++;
      } else {
        car.stuckTimer = 0;
        car.speed = 35;
        car.aiState = 'driving';
      }
    }
  }
  if (respawned > 0) {
    trafficDiagnostics.log('info', `Respawned ${respawned} stalled vehicles to open roads`);
  }
}

// Helper to compute crosswalk curb endpoints
function getCrosswalkEndpoints(
  inter: Intersection,
  cw: Intersection['crosswalks'][0]
): { p1: Vector2D; p2: Vector2D } {
  const halfW = inter.width / 2;
  const halfH = inter.height / 2;
  const cwWidth = 22;

  if (cw.direction === 'north') {
    const y = inter.y - halfH - cwWidth / 2;
    return {
      p1: { x: inter.x - halfW - 14, y }, // West curb
      p2: { x: inter.x + halfW + 14, y }  // East curb
    };
  } else if (cw.direction === 'south') {
    const y = inter.y + halfH + cwWidth / 2;
    return {
      p1: { x: inter.x - halfW - 14, y }, // West curb
      p2: { x: inter.x + halfW + 14, y }  // East curb
    };
  } else if (cw.direction === 'west') {
    const x = inter.x - halfW - cwWidth / 2;
    return {
      p1: { x, y: inter.y - halfH - 14 }, // North curb
      p2: { x, y: inter.y + halfH + 14 }  // South curb
    };
  } else {
    // East
    const x = inter.x + halfW + cwWidth / 2;
    return {
      p1: { x, y: inter.y - halfH - 14 }, // North curb
      p2: { x, y: inter.y + halfH + 14 }  // South curb
    };
  }
}

// Dynamically create a new weather-dressed, biopsychosocial pedestrian on a sidewalk path near the observer
export function createNewPedestrianNearPlayer(targetPos: Vector2D, world: GameWorld): Pedestrian | null {
  return spawnWeatherAwarePedestrianNear(targetPos, world);
}

// Respawn / recycle a pedestrian to a sidewalk path near the player
function respawnPedestrianNearPlayer(ped: Pedestrian, targetPos: Vector2D, world: GameWorld): boolean {
  const newPed = createNewPedestrianNearPlayer(targetPos, world);
  if (newPed) {
    const id = ped.id;
    Object.assign(ped, newPed);
    ped.id = id;
    return true;
  }
  return false;
}

// Pedestrian AI, Biology, Psychology, Weather Adaptation & Multi-Layer Collisions
export function updatePedestrians(
  world: GameWorld,
  dt: number,
  vehGrid?: SpatialGrid<Vehicle>,
  pedGrid?: SpatialGrid<Pedestrian>,
  bldGrid?: SpatialGrid<Building>,
  playerPos?: Vector2D,
  propGrid?: SpatialGrid<StreetProp>,
  player?: any
) {
  updatePedestriansSystem(
    world,
    dt,
    vehGrid,
    pedGrid,
    bldGrid,
    playerPos,
    propGrid,
    player,
    {
      isFireEngineDispatchedFor,
      dispatchFireEngine,
      reacquireClosestLane,
    }
  );
}

interface CandidateSpawn {
  lane: RoadSegment['lanePaths'][0];
  spawnX: number;
  spawnY: number;
  targetWpIndex: number;
  angle: number;
}

function getCandidateSpawnPoints(
  playerPos: Vector2D,
  world: GameWorld,
  minRadius = 600,
  maxRadius = 1400,
  allowBlocked = false
): CandidateSpawn[] {
  const candidates: CandidateSpawn[] = [];

  for (const road of world.roads) {
    if (
      road.id.startsWith('road_village_') ||
      road.id.startsWith('road_forest_') ||
      road.id.startsWith('trail_') ||
      road.isDirt ||
      road.isGravel ||
      road.aiRestricted ||
      !road.lanePaths
    ) continue;
    for (const lane of road.lanePaths) {
      if (!lane.waypoints || lane.waypoints.length < 2) continue;
      const firstWp = lane.waypoints[0];
      const lastWp = lane.waypoints[lane.waypoints.length - 1];

      // Never spawn ordinary traffic on road segments with an accident or traffic jam
      if (!allowBlocked && isRoadSegmentBlocked(world, firstWp.x, firstWp.y, lastWp.x, lastWp.y).isBlocked) {
        continue;
      }

      const isForest = hasFlatbodyStatics(world) && firstWp.x < 3800 && firstWp.y < 3800;
      if (isForest && Math.random() > 0.15) continue;

      const spawnPts = getSmoothedLaneWaypoints(lane);
      for (let i = 0; i < spawnPts.length - 1; i++) {
        const wp1 = spawnPts[i];
        const wp2 = spawnPts[i + 1];
        const segDx = wp2.x - wp1.x;
        const segDy = wp2.y - wp1.y;
        const segLen = Math.hypot(segDx, segDy);
        if (segLen < 8) continue;

        const samples = segLen < 24 ? [0.5] : [0.2, 0.5, 0.8];
        for (const prog of samples) {
          const px = wp1.x + segDx * prog;
          const py = wp1.y + segDy * prog;
          const dist = Math.hypot(px - playerPos.x, py - playerPos.y);

          if (dist >= minRadius && dist <= maxRadius) {
            candidates.push({
              lane,
              spawnX: px,
              spawnY: py,
              targetWpIndex: i + 1,
              angle: Math.atan2(segDy, segDx)
            });
          }
        }
      }
    }
  }

  return candidates;
}

function isSpawnPositionClear(x: number, y: number, world: GameWorld, spawnAngle?: number, spawnLaneId?: string): boolean {
  for (const v of world.vehicles) {
    const dx = v.x - x;
    const dy = v.y - y;
    const dist = Math.hypot(dx, dy);
    const sameLaneOrHeading =
      (spawnLaneId && v.currentLaneId === spawnLaneId) ||
      (spawnAngle !== undefined && Math.abs(angleDiff(v.angle, spawnAngle)) < 0.65);
    const requiredDist = v.isParked ? 58 : (sameLaneOrHeading ? 195 : 145);
    if (dist < requiredDist) {
      return false;
    }
  }
  // Ensure vehicle spawn point is completely free of any nearby solid props (fences, poles, barriers)
  if (world.props) {
    for (const p of world.props) {
      const dx = Math.abs(p.x - x);
      const dy = Math.abs(p.y - y);
      if (dx < 36 && dy < 36) {
        if (Math.hypot(dx, dy) < 32) {
          return false;
        }
      }
    }
  }
  // Also check buildings bounding boxes so cars never spawn inside buildings
  if (world.buildings) {
    for (const b of world.buildings) {
      if (
        x >= b.x - 25 &&
        x <= b.x + b.width + 25 &&
        y >= b.y - 25 &&
        y <= b.y + b.height + 25
      ) {
        return false;
      }
    }
  }
  return true;
}

function getSafeSpawnSpeed(x: number, y: number, angle: number, laneId: string, baseSpeed: number, world: GameWorld): number {
  let safeSpeed = baseSpeed;
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  for (const v of world.vehicles) {
    if (v.isParked) continue;
    const dx = v.x - x;
    const dy = v.y - y;
    const distLong = dx * cosA + dy * sinA;
    if (distLong <= 0 || distLong > 340) continue;
    const distLat = Math.abs(dx * -sinA + dy * cosA);
    if (v.currentLaneId === laneId || (distLat < 34 && Math.abs(angleDiff(v.angle, angle)) < 0.7)) {
      safeSpeed = Math.min(safeSpeed, Math.max(0, v.speed * 0.9));
    }
  }
  return safeSpeed;
}

function respawnCarNearPlayer(car: Vehicle, playerPos: Vector2D, world: GameWorld): boolean {
  const candidates = getCandidateSpawnPoints(playerPos, world, 600, 1400);

  if (candidates.length > 0) {
    for (let attempts = 0; attempts < 15; attempts++) {
      const chosen = candidates[Math.floor(Math.random() * candidates.length)];

      if (isSpawnPositionClear(chosen.spawnX, chosen.spawnY, world, chosen.angle, chosen.lane.laneId)) {
        const road = findRoadByLaneId(world, chosen.lane.laneId);
        const targetCruisePx = getVehicleCruiseSpeedPx(car, road);
        const rawSpeedVal = targetCruisePx * (0.85 + Math.random() * 0.12);
        const speedVal = getSafeSpawnSpeed(chosen.spawnX, chosen.spawnY, chosen.angle, chosen.lane.laneId, rawSpeedVal, world);

        car.x = chosen.spawnX;
        car.y = chosen.spawnY;
        car.angle = chosen.angle;
        car.speed = speedVal;
        car.vx = Math.cos(car.angle) * car.speed;
        car.vy = Math.sin(car.angle) * car.speed;
        car.steerAngle = 0;
        car.targetSteerAngle = 0;
        car.currentLaneId = chosen.lane.laneId;
        car.routeWaypoints = getSmoothedLaneWaypoints(chosen.lane);
        car.targetWaypointIndex = chosen.targetWpIndex;
        car.currentConnection = null;
        car.inIntersection = false;
        car.aiState = 'driving';
        car.stuckTimer = 0;
        car.reverseTimer = 0;
        car.targetSpeed = targetCruisePx;
        car.idmAcceleration = 0;
        car.turnSignal = 'none';
        car.turnSignalTimer = 0;
        car.brakeLightsOn = false;
        car.ghostingAlpha = 1.0;
        car.damage = createDefaultVehicleDamage(car.length, car.width);
        car.engineState = createDefaultEngineState(car.type, true, false);
        car.hasGBO =
          car.liveryId === 'taxi' ||
          ['sedan_classic', 'wagon_classic', 'delivery_truck', 'van_cargo_old', 'gazelle_old', 'gazelle_business'].includes(car.type)
            ? Math.random() < 0.45
            : false;
        car.fuelSystem = createDefaultFuelSystem(car.type, false);
        applyPowertrain(car);
        car.damage = createDefaultVehicleDamage(car.length, car.width);
        return true;
      }
    }
  }
  return false;
}

// Checks if an active fire engine is already dispatched for a specific fire coordinate
export function isFireEngineDispatchedFor(world: GameWorld, fireX: number, fireY: number, radius: number = 550, maxNeeded: number = 1): boolean {
  let activeDispatchesCount = 0;
  
  // Also count total global fire dispatches to prevent world-wide traffic collapse
  let totalGlobalDispatches = 0;
  
  for (const v of world.vehicles) {
    if ((v as any).isFireDispatch && (!v.damage || !v.damage.isFullyBurnt)) {
      totalGlobalDispatches++;
      
      const dist = Math.hypot((v as any).targetFireX - fireX, (v as any).targetFireY - fireY);
      if (dist < radius) {
        activeDispatchesCount++;
      }
    }
  }
  
  // Limit to 1 engine per fire area by default, and max 4 engines globally for the whole map
  return activeDispatchesCount >= maxNeeded || totalGlobalDispatches >= 4;
}

// Spawns and dispatches a fire engine to drive to the given fire location using directed lane-aware pathfinding
export function dispatchFireEngine(world: GameWorld, targetPos: Vector2D, fireX: number, fireY: number, player?: any): boolean {
  const firePoint = { x: fireX, y: fireY };
  // Allow spawning upstream on the same highway/road segment as the fire
  let candidates = getCandidateSpawnPoints(firePoint, world, 450, 1200, true);
  if (candidates.length === 0) {
    candidates = getCandidateSpawnPoints(targetPos, world, 300, 2500, true);
  }
  if (candidates.length === 0) return false;

  const cType: CarType = 'truck_zil_dump';
  const cfg = CAR_CONFIGS[cType] || CAR_CONFIGS.sedan;
  const color = '#dc2626';
  const roofColor = '#dc2626';

  const clearPool = candidates.filter(c => isSpawnPositionClear(c.spawnX, c.spawnY, world, c.angle, c.lane.laneId));
  const pool = clearPool.length > 0 ? clearPool : candidates;

  const sampled: CandidateSpawn[] = [];
  const usedLanes = new Set<string>();
  const shuffled = [...pool].sort(() => Math.random() - 0.5);
  for (const c of shuffled) {
    if (sampled.length >= 12) break;
    if (!usedLanes.has(c.lane.laneId) || shuffled.length <= 12) {
      sampled.push(c);
      usedLanes.add(c.lane.laneId);
    }
  }
  for (const c of shuffled) {
    if (sampled.length >= 12) break;
    if (!sampled.includes(c)) sampled.push(c);
  }

  let bestChosen: CandidateSpawn | null = null;
  let bestPath: Vector2D[] | null = null;
  let bestScore = Infinity;

  for (const cand of sampled) {
    const startPoint = { x: cand.spawnX, y: cand.spawnY };
    const gpsPath = calculateGpsRoute(world, startPoint, firePoint, true, {
      startAngle: cand.angle,
      startLaneId: cand.lane.laneId,
    });
    if (!gpsPath || gpsPath.length < 2) continue;

    let pathLen = 0;
    for (let i = 1; i < gpsPath.length; i++) {
      pathLen += Math.hypot(gpsPath[i].x - gpsPath[i - 1].x, gpsPath[i].y - gpsPath[i - 1].y);
    }
    const endPt = gpsPath[gpsPath.length - 1];
    const endDistToFire = Math.hypot(endPt.x - fireX, endPt.y - fireY);
    const score = pathLen + endDistToFire * 3;
    if (score < bestScore) {
      bestScore = score;
      bestChosen = cand;
      bestPath = gpsPath;
    }
  }

  if (!bestChosen || !bestPath) return false;

  const chosen = bestChosen;
  const smoothPath = buildSmoothArcLengthPolyline(bestPath, 12);
  const id = `fire_dispatch_${Date.now()}_${Math.floor(Math.random() * 1000)}`;
  const speedVal = 56;
  const defaultFuelSys = createDefaultFuelSystem(cType, false);

  const spawnedFireEngine: Vehicle = {
    id,
    type: cType,
    frameId: 'frm_zil130_std_3800',
    bodyId: 'body_fire_pumper',
    roofLightbarId: 'police_blue',
    liveryId: 'none',
    x: chosen.spawnX,
    y: chosen.spawnY,
    vx: Math.cos(chosen.angle) * speedVal,
    vy: Math.sin(chosen.angle) * speedVal,
    angle: chosen.angle,
    steerAngle: 0,
    targetSteerAngle: 0,
    speed: speedVal,
    lateralVelocity: 0,
    angularVelocity: 0,
    isDrifting: false,
    driftFactor: 0,
    mass: cfg.mass,
    width: cfg.width,
    length: cfg.length,
    wheelBase: cfg.wheelBase,
    color,
    roofColor,
    headlightsOn: true,
    headlightMode: 'high',
    brakeLightsOn: false,
    isReversing: false,
    turnSignal: 'hazard',
    turnSignalTimer: 0,
    isParked: false,
    isPlayerControlled: false,
    requiredFuel: defaultFuelSys.fuelType === 'diesel' ? 'diesel' : (defaultFuelSys.octaneNumber === 92 ? 'ai92' : 'ai95'),
    engineState: createDefaultEngineState(cType, true, false),
    fuelSystem: defaultFuelSys,
    targetSpeed: speedVal,
    currentLaneId: chosen.lane.laneId,
    targetWaypointIndex: Math.min(smoothPath.length - 1, 1),
    routeWaypoints: smoothPath,
    currentConnection: null,
    inIntersection: false,
    plannedTurn: 'straight',
    aiState: 'driving',
    stuckTimer: 0,
    reverseTimer: 0,
    targetChaseVehicleId: null,
    ghostingAlpha: 1.0,
    honkTimer: 0,
    isHonking: false,
    hornEffectTimer: 0,
    sirenOn: true,
    sirenStrobe: 0,
    damage: createDefaultVehicleDamage(cfg.length, cfg.width)
  };
  applyPowertrain(
    spawnedFireEngine,
    buildPowertrainPick(cType, {
      frameId: 'frm_zil130_std_3800',
      bodyId: 'body_fire_pumper',
    })
  );
  ensureVehicleFluidTank(spawnedFireEngine);
  spawnedFireEngine.damage = createDefaultVehicleDamage(spawnedFireEngine.length, spawnedFireEngine.width);

  (spawnedFireEngine as any).isFireDispatch = true;
  (spawnedFireEngine as any).targetFireX = fireX;
  (spawnedFireEngine as any).targetFireY = fireY;
  (spawnedFireEngine as any).firefighterSpawned = false;

  world.vehicles.push(spawnedFireEngine);

  try {
    if (sound && typeof sound.startSiren === 'function') {
      sound.startSiren({ x: spawnedFireEngine.x, y: spawnedFireEngine.y });
    }
  } catch (e) {
    console.error(e);
  }

  return true;
}

interface TrafficChassisPreset {
  weight: number;
  frameId: string;
  bodyId: string;
  colors: string[];
  roofLightbarId?: RoofLightbarId;
  liveryId?: VehicleLiveryId;
  beaconActiveChance?: number;
}

interface TrafficModifierRoll {
  frameId?: string;
  bodyId?: string;
  color: string;
  roofLightbarId: RoofLightbarId;
  liveryId: VehicleLiveryId;
  sirenOn: boolean;
}

function pickWeightedItem<T extends { weight: number }>(items: T[]): T {
  let total = 0;
  for (let i = 0; i < items.length; i++) total += items[i].weight;
  let r = Math.random() * total;
  for (let i = 0; i < items.length; i++) {
    if (r < items[i].weight) return items[i];
    r -= items[i].weight;
  }
  return items[0];
}

function pickRandomColor(colors: string[]): string {
  return colors[Math.floor(Math.random() * colors.length)];
}

/**
 * Selects realistic modular frame/body combinations (never bare frames) and
 * independent roof lightbar / body decal livery modifiers for AI traffic vehicles.
 * User-spawned vehicles remain unaffected by this helper.
 */
function rollTrafficVehicleModifiers(
  cType: CarType,
  territory: TrafficTerritory,
  baseColor: string
): TrafficModifierRoll {
  const isIndustrial = territory === 'industrial';
  const isHighway = territory === 'highway';
  const isCity = territory === 'city';
  const isResidential = territory === 'residential';

  // 1. GAZ-53 (truck_flatbed)
  if (cType === 'truck_flatbed') {
    const presets: TrafficChassisPreset[] = [
      { weight: 28, frameId: 'frm_gaz53_std_3700', bodyId: 'body_flatbed_wood', colors: ['#0284c7', '#2563eb', '#4b5563', '#3f6212'] },
      { weight: isResidential ? 24 : 15, frameId: 'frm_gaz53_std_3700', bodyId: 'body_covered_slate', colors: ['#3b82f6', '#0284c7', '#4d7c0f', '#475569'] },
      { weight: 16, frameId: 'frm_gaz53_std_3700', bodyId: 'body_box_insulated', colors: ['#e2e8f0', '#0284c7', '#d97706', '#64748b'] },
      { weight: isIndustrial ? 18 : 11, frameId: 'frm_gaz53_short_3300', bodyId: 'body_dump_zil_mmz', colors: ['#0284c7', '#0369a1', '#4d7c0f'] },
      { weight: isHighway ? 14 : 8, frameId: 'frm_gaz53_long_4500', bodyId: 'body_flatbed_wood', colors: ['#0284c7', '#334155', '#1d4ed8'] },
      { weight: isHighway ? 12 : 7, frameId: 'frm_gaz53_long_4500', bodyId: 'body_box_insulated', colors: ['#f1f5f9', '#0284c7', '#cbd5e1'] },
      { weight: isResidential ? 14 : 6, frameId: 'frm_gaz_awd_4x4', bodyId: 'body_flatbed_wood', colors: ['#3f6212', '#365314', '#475569', '#0284c7'] },
      { weight: isResidential ? 10 : 4, frameId: 'frm_gaz_awd_4x4', bodyId: 'body_covered_slate', colors: ['#3f6212', '#4d7c0f', '#334155'] },
      { weight: isCity ? 10 : 7, frameId: 'frm_gaz53_std_3700', bodyId: 'body_tanker_water', colors: ['#0284c7', '#ea580c', '#0369a1'], roofLightbarId: 'amber_beacon', liveryId: Math.random() < 0.4 ? 'road_service' : 'none', beaconActiveChance: 0.45 },
      { weight: isIndustrial ? 10 : 5, frameId: 'frm_gaz53_std_3700', bodyId: 'body_tanker_fuel', colors: ['#ea580c', '#d97706', '#0284c7'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.35 },
      { weight: isResidential || isCity ? 11 : 6, frameId: 'frm_gaz53_std_3700', bodyId: 'body_vacuum_ko503', colors: ['#0284c7', '#ea580c', '#15803d', '#0369a1'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.45 },
      { weight: isCity || isHighway ? 6 : 3, frameId: 'frm_gaz53_long_4500', bodyId: 'body_tow_platform', colors: ['#eab308', '#f59e0b', '#0284c7'], roofLightbarId: 'amber_bar', liveryId: Math.random() < 0.55 ? 'road_service' : 'none', beaconActiveChance: 0.6 },
    ];
    const pick = pickWeightedItem(presets);
    const roofLightbarId = pick.roofLightbarId || 'none';
    return {
      frameId: pick.frameId,
      bodyId: pick.bodyId,
      color: pickRandomColor(pick.colors),
      roofLightbarId,
      liveryId: pick.liveryId || 'none',
      sirenOn: roofLightbarId !== 'none' && !!pick.beaconActiveChance && Math.random() < pick.beaconActiveChance,
    };
  }

  // 2. ZIL-130 (truck_zil_dump)
  if (cType === 'truck_zil_dump') {
    const presets: TrafficChassisPreset[] = [
      { weight: isIndustrial ? 30 : 22, frameId: 'frm_zil130_dump_3300', bodyId: 'body_dump_zil_mmz', colors: ['#0284c7', '#0369a1', '#2563eb', '#3f6212'] },
      { weight: 18, frameId: 'frm_zil130_std_3800', bodyId: 'body_flatbed_wood', colors: ['#0284c7', '#0369a1', '#4d7c0f'] },
      { weight: 10, frameId: 'frm_zil130_std_3800', bodyId: 'body_covered_slate', colors: ['#0284c7', '#3b82f6', '#3f6212'] },
      { weight: 12, frameId: 'frm_zil130_std_3800', bodyId: 'body_box_insulated', colors: ['#0284c7', '#e2e8f0', '#64748b'] },
      { weight: isHighway ? 12 : 7, frameId: 'frm_zil130_long_4500', bodyId: 'body_flatbed_wood', colors: ['#0284c7', '#0369a1', '#334155'] },
      { weight: isHighway ? 11 : 6, frameId: 'frm_zil130_long_4500', bodyId: 'body_box_insulated', colors: ['#e2e8f0', '#0284c7', '#cbd5e1'] },
      { weight: isIndustrial ? 8 : 4, frameId: 'frm_zil4327_awd_4x4', bodyId: 'body_flatbed_wood', colors: ['#3f6212', '#365314', '#0284c7'] },
      { weight: isCity ? 10 : 6, frameId: 'frm_zil130_std_3800', bodyId: 'body_tanker_water', colors: ['#0284c7', '#ea580c'], roofLightbarId: 'amber_beacon', liveryId: Math.random() < 0.45 ? 'road_service' : 'none', beaconActiveChance: 0.5 },
      { weight: isIndustrial ? 9 : 5, frameId: 'frm_zil130_std_3800', bodyId: 'body_tanker_fuel', colors: ['#ea580c', '#d97706', '#0284c7'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.35 },
      { weight: isCity ? 11 : 6, frameId: 'frm_zil130_std_3800', bodyId: 'body_garbage_compactor', colors: ['#16a34a', '#ea580c', '#0284c7'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.5 },
      { weight: isCity ? 9 : 6, frameId: 'frm_zil130_std_3800', bodyId: 'body_vacuum_ko503', colors: ['#0284c7', '#ea580c', '#15803d'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.45 },
      { weight: isCity ? 7 : 4, frameId: 'frm_zil130_std_3800', bodyId: 'body_vacuum_kombi_ko560', colors: ['#ea580c', '#0284c7', '#d97706'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.5 },
      { weight: isIndustrial ? 9 : 5, frameId: 'frm_zil130_std_3800', bodyId: 'body_crane_ks3577', colors: ['#eab308', '#ea580c', '#0284c7'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.45 },
      { weight: isCity || isHighway ? 6 : 3, frameId: 'frm_zil130_long_4500', bodyId: 'body_tow_platform', colors: ['#eab308', '#f59e0b', '#0284c7'], roofLightbarId: 'amber_bar', liveryId: Math.random() < 0.5 ? 'road_service' : 'none', beaconActiveChance: 0.6 },
      { weight: isHighway || isIndustrial ? 7 : 3, frameId: 'frm_zil133_tandem_6x4', bodyId: 'body_flatbed_wood', colors: ['#0284c7', '#0369a1', '#475569'] },
      { weight: isIndustrial ? 6 : 3, frameId: 'frm_zil133_tandem_6x4', bodyId: 'body_vacuum_twin_ko505', colors: ['#0284c7', '#ea580c', '#15803d'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.45 },
      { weight: isHighway ? 5 : 2, frameId: 'frm_zil130_tractor_3300', bodyId: 'body_fifth_wheel', colors: ['#0284c7', '#1d4ed8', '#475569'] },
      { weight: isCity ? 3 : 2, frameId: 'frm_zil130_std_3800', bodyId: 'body_fire_pumper', colors: ['#dc2626'], roofLightbarId: 'police_blue', liveryId: 'none', beaconActiveChance: 0.25 },
    ];
    const pick = pickWeightedItem(presets);
    const roofLightbarId = pick.roofLightbarId || 'none';
    return {
      frameId: pick.frameId,
      bodyId: pick.bodyId,
      color: pickRandomColor(pick.colors),
      roofLightbarId,
      liveryId: pick.liveryId || 'none',
      sirenOn: roofLightbarId !== 'none' && !!pick.beaconActiveChance && Math.random() < pick.beaconActiveChance,
    };
  }

  // 3. ZIL-4331 (truck_water)
  if (cType === 'truck_water') {
    const presets: TrafficChassisPreset[] = [
      { weight: isCity ? 20 : 14, frameId: 'frm_zil4331_std_3800', bodyId: 'body_tanker_water', colors: ['#0284c7', '#ea580c', '#f59e0b'], roofLightbarId: 'amber_beacon', liveryId: Math.random() < 0.55 ? 'road_service' : 'none', beaconActiveChance: 0.55 },
      { weight: isIndustrial || isHighway ? 16 : 10, frameId: 'frm_zil4331_std_3800', bodyId: 'body_tanker_fuel', colors: ['#ea580c', '#d97706', '#dc2626'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.4 },
      { weight: isCity || isHighway ? 14 : 9, frameId: 'frm_zil4331_std_3800', bodyId: 'body_tow_platform', colors: ['#eab308', '#f59e0b', '#0284c7', '#f8fafc'], roofLightbarId: 'amber_bar', liveryId: Math.random() < 0.6 ? 'road_service' : 'none', beaconActiveChance: 0.65 },
      { weight: 15, frameId: 'frm_zil4331_std_3800', bodyId: 'body_box_insulated', colors: ['#cbd5e1', '#f1f5f9', '#0284c7', '#64748b'] },
      { weight: 11, frameId: 'frm_zil4331_std_3800', bodyId: 'body_flatbed_wood', colors: ['#0284c7', '#334155', '#475569'] },
      { weight: isCity ? 14 : 8, frameId: 'frm_zil4331_std_3800', bodyId: 'body_garbage_compactor', colors: ['#16a34a', '#ea580c', '#0284c7'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.5 },
      { weight: isCity ? 10 : 7, frameId: 'frm_zil4331_std_3800', bodyId: 'body_vacuum_ko503', colors: ['#0284c7', '#ea580c', '#15803d'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.45 },
      { weight: isCity ? 9 : 6, frameId: 'frm_zil4331_std_3800', bodyId: 'body_vacuum_kombi_ko560', colors: ['#ea580c', '#d97706', '#0284c7'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.5 },
      { weight: isIndustrial ? 11 : 6, frameId: 'frm_zil4331_std_3800', bodyId: 'body_crane_ks3577', colors: ['#eab308', '#ea580c', '#0284c7'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.45 },
      { weight: isCity ? 8 : 4, frameId: 'frm_zil4331_std_3800', bodyId: 'body_armored_vault', colors: ['#f8fafc', '#e2e8f0', '#1e3a5f', '#14532d'], roofLightbarId: 'security_bar', liveryId: 'incassation', beaconActiveChance: 0 },
      { weight: isIndustrial ? 9 : 5, frameId: 'frm_zil133_tandem_6x4', bodyId: 'body_vacuum_twin_ko505', colors: ['#0284c7', '#ea580c', '#15803d'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.45 },
      { weight: isIndustrial ? 8 : 4, frameId: 'frm_zil133_tandem_6x4', bodyId: 'body_vacuum_sludge_ko505', colors: ['#ea580c', '#d97706', '#0284c7'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.45 },
      { weight: isIndustrial ? 10 : 4, frameId: 'frm_zil130_dump_3300', bodyId: 'body_dump_zil_mmz', colors: ['#0284c7', '#ea580c', '#475569'] },
      { weight: isCity ? 2 : 1, frameId: 'frm_zil4331_std_3800', bodyId: 'body_fire_rescue', colors: ['#dc2626'], roofLightbarId: 'police_blue', liveryId: 'none', beaconActiveChance: 0.25 },
    ];
    const pick = pickWeightedItem(presets);
    const roofLightbarId = pick.roofLightbarId || 'none';
    return {
      frameId: pick.frameId,
      bodyId: pick.bodyId,
      color: pickRandomColor(pick.colors),
      roofLightbarId,
      liveryId: pick.liveryId || 'none',
      sirenOn: roofLightbarId !== 'none' && !!pick.beaconActiveChance && Math.random() < pick.beaconActiveChance,
    };
  }

  // 4. KAMAZ (truck_semi)
  if (cType === 'truck_semi') {
    const presets: TrafficChassisPreset[] = [
      { weight: isHighway ? 22 : 14, frameId: 'frm_kamaz_5320_std', bodyId: 'body_box_insulated', colors: ['#ea580c', '#f8fafc', '#2563eb', '#475569'] },
      { weight: isHighway ? 18 : 10, frameId: 'frm_kamaz_53212_long', bodyId: 'body_box_insulated', colors: ['#f1f5f9', '#ea580c', '#1d4ed8', '#334155'] },
      { weight: 14, frameId: 'frm_kamaz_5320_std', bodyId: 'body_flatbed_wood', colors: ['#ea580c', '#d97706', '#2563eb', '#3f6212'] },
      { weight: isHighway || isIndustrial ? 11 : 6, frameId: 'frm_kamaz_53212_long', bodyId: 'body_flatbed_wood', colors: ['#ea580c', '#334155', '#1d4ed8'] },
      { weight: isHighway ? 14 : 7, frameId: 'frm_kamaz_5410_semi', bodyId: 'body_fifth_wheel', colors: ['#ea580c', '#dc2626', '#2563eb', '#f8fafc'] },
      { weight: isIndustrial ? 24 : 13, frameId: 'frm_kamaz_5511_dump', bodyId: 'body_dump_kamaz_5511', colors: ['#ea580c', '#d97706', '#eab308', '#2563eb'] },
      { weight: isIndustrial ? 14 : 6, frameId: 'frm_kamaz_65201_8x4', bodyId: 'body_dump_kamaz_5511', colors: ['#ea580c', '#d97706', '#f8fafc', '#dc2626'] },
      { weight: isIndustrial ? 14 : 7, frameId: 'frm_kamaz_5511_dump', bodyId: 'body_cement_mixer', colors: ['#2563eb', '#ea580c', '#f8fafc', '#eab308'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.45 },
      { weight: isIndustrial ? 8 : 3, frameId: 'frm_kamaz_65201_8x4', bodyId: 'body_cement_mixer', colors: ['#f8fafc', '#2563eb', '#ea580c'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.5 },
      { weight: isCity ? 14 : 7, frameId: 'frm_kamaz_5320_std', bodyId: 'body_garbage_compactor', colors: ['#16a34a', '#ea580c', '#2563eb'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.5 },
      { weight: isCity ? 10 : 5, frameId: 'frm_kamaz_43253_4x2', bodyId: 'body_garbage_compactor', colors: ['#16a34a', '#ea580c', '#eab308'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.5 },
      { weight: isCity ? 10 : 6, frameId: 'frm_kamaz_43253_4x2', bodyId: 'body_box_insulated', colors: ['#f8fafc', '#ea580c', '#2563eb'] },
      { weight: isIndustrial || isHighway ? 11 : 6, frameId: 'frm_kamaz_5320_std', bodyId: 'body_tanker_fuel', colors: ['#ea580c', '#dc2626', '#d97706'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.4 },
      { weight: isIndustrial ? 9 : 4, frameId: 'frm_kamaz_4310_6x6', bodyId: 'body_flatbed_wood', colors: ['#3f6212', '#365314', '#ea580c'] },
      { weight: isIndustrial ? 6 : 3, frameId: 'frm_kamaz_4310_6x6', bodyId: 'body_tanker_fuel', colors: ['#ea580c', '#3f6212', '#d97706'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.35 },
      { weight: isCity ? 8 : 5, frameId: 'frm_kamaz_5320_std', bodyId: 'body_tanker_water', colors: ['#0284c7', '#ea580c'], roofLightbarId: 'amber_beacon', liveryId: Math.random() < 0.45 ? 'road_service' : 'none', beaconActiveChance: 0.5 },
      { weight: isIndustrial ? 10 : 5, frameId: 'frm_kamaz_5320_std', bodyId: 'body_crane_ks3577', colors: ['#eab308', '#ea580c', '#2563eb'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.45 },
      { weight: isIndustrial ? 8 : 4, frameId: 'frm_kamaz_53212_long', bodyId: 'body_crane_ks3577', colors: ['#eab308', '#dc2626', '#ea580c'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.45 },
      { weight: isHighway || isCity ? 7 : 4, frameId: 'frm_kamaz_53212_long', bodyId: 'body_tow_platform', colors: ['#eab308', '#f59e0b', '#ea580c'], roofLightbarId: 'amber_bar', liveryId: Math.random() < 0.6 ? 'road_service' : 'none', beaconActiveChance: 0.6 },
      { weight: isIndustrial || isCity ? 7 : 4, frameId: 'frm_kamaz_5320_std', bodyId: 'body_vacuum_twin_ko505', colors: ['#ea580c', '#0284c7', '#15803d'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.45 },
      { weight: isIndustrial ? 7 : 4, frameId: 'frm_kamaz_53212_long', bodyId: 'body_vacuum_sludge_ko505', colors: ['#ea580c', '#d97706', '#0284c7'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.45 },
      { weight: isCity ? 7 : 4, frameId: 'frm_kamaz_43253_4x2', bodyId: 'body_vacuum_kombi_ko560', colors: ['#ea580c', '#0284c7', '#eab308'], roofLightbarId: 'amber_beacon', beaconActiveChance: 0.5 },
      { weight: isCity ? 2 : 1, frameId: 'frm_kamaz_53212_long', bodyId: 'body_fire_ladder', colors: ['#dc2626'], roofLightbarId: 'police_blue', liveryId: 'none', beaconActiveChance: 0.25 },
    ];
    const pick = pickWeightedItem(presets);
    const roofLightbarId = pick.roofLightbarId || 'none';
    return {
      frameId: pick.frameId,
      bodyId: pick.bodyId,
      color: pickRandomColor(pick.colors),
      roofLightbarId,
      liveryId: pick.liveryId || 'none',
      sirenOn: roofLightbarId !== 'none' && !!pick.beaconActiveChance && Math.random() < pick.beaconActiveChance,
    };
  }

  // 5. GAZelle (gazelle_old & gazelle_business)
  if (cType === 'gazelle_old' || cType === 'gazelle_business') {
    const gazelleFleetColors = ['#f8fafc', '#e2e8f0', '#cbd5e1', '#1d4ed8', '#0284c7', '#334155', '#15803d', '#b91c1c'];
    const presets: TrafficChassisPreset[] = [
      { weight: 22, frameId: 'frm_gazelle_std_2900', bodyId: 'body_gazelle_tent', colors: gazelleFleetColors },
      { weight: isHighway || isIndustrial ? 18 : 12, frameId: 'frm_gazelle_long_3500', bodyId: 'body_gazelle_tent', colors: gazelleFleetColors },
      { weight: isHighway ? 11 : 6, frameId: 'frm_gazelle_xl_4200', bodyId: 'body_gazelle_tent', colors: ['#f8fafc', '#e2e8f0', '#1d4ed8', '#334155'] },
      { weight: isCity || isHighway ? 16 : 11, frameId: 'frm_gazelle_std_2900', bodyId: 'body_gazelle_box_iso', colors: ['#f8fafc', '#e2e8f0', '#0284c7', '#cbd5e1'] },
      { weight: isHighway || isCity ? 13 : 8, frameId: 'frm_gazelle_long_3500', bodyId: 'body_gazelle_box_iso', colors: ['#f8fafc', '#e2e8f0', '#1d4ed8'] },
      { weight: isHighway ? 8 : 4, frameId: 'frm_gazelle_xl_4200', bodyId: 'body_gazelle_box_iso', colors: ['#f8fafc', '#e2e8f0'] },
      { weight: isIndustrial || isResidential ? 14 : 9, frameId: 'frm_gazelle_std_2900', bodyId: 'body_gazelle_flatbed', colors: gazelleFleetColors },
      { weight: isResidential || isIndustrial ? 12 : 7, frameId: 'frm_gazelle_fermer_3500', bodyId: 'body_gazelle_flatbed', colors: ['#f8fafc', '#0284c7', '#334155', '#3f6212'] },
      { weight: isResidential ? 10 : 5, frameId: 'frm_gazelle_fermer_3500', bodyId: 'body_gazelle_tent', colors: ['#f8fafc', '#1d4ed8', '#475569'] },
      { weight: isResidential ? 9 : 4, frameId: 'frm_gazelle_fermer_4x4', bodyId: 'body_gazelle_flatbed', colors: ['#3f6212', '#475569', '#0284c7', '#f8fafc'] },
      { weight: isResidential ? 8 : 4, frameId: 'frm_gazelle_awd_4x4', bodyId: 'body_gazelle_cargo_cmf', colors: ['#3f6212', '#f8fafc', '#475569', '#0284c7'] },
      { weight: isCity ? 12 : 7, frameId: 'frm_gazelle_std_2900', bodyId: 'body_gazelle_bread', colors: ['#f8fafc', '#fef3c7', '#e2e8f0', '#d97706'] },
      { weight: isCity ? 18 : 12, frameId: 'frm_gazelle_std_2900', bodyId: 'body_gazelle_cargo_cmf', colors: gazelleFleetColors },
      { weight: isCity || isHighway ? 11 : 7, frameId: 'frm_gazelle_long_3500', bodyId: 'body_gazelle_cargo_cmf', colors: gazelleFleetColors },
      { weight: isCity ? 16 : isHighway ? 9 : 7, frameId: 'frm_gazelle_std_2900', bodyId: 'body_gazelle_pass_bus', colors: ['#facc15', '#f8fafc', '#e2e8f0', '#38bdf8', '#f59e0b'] },
      { weight: isCity ? 9 : 5, frameId: 'frm_gazelle_long_3500', bodyId: 'body_gazelle_pass_bus', colors: ['#f8fafc', '#facc15', '#e2e8f0'] },
      { weight: isIndustrial || isResidential ? 10 : 5, frameId: 'frm_gazelle_tipper_2900', bodyId: 'body_gazelle_tipper', colors: ['#0284c7', '#f8fafc', '#ea580c', '#475569'] },
      { weight: isResidential || isCity ? 7 : 4, frameId: 'frm_gazelle_std_2900', bodyId: 'body_gazelle_tanker_milk', colors: ['#f8fafc', '#0284c7', '#e2e8f0'] },
      { weight: isCity || isHighway ? 9 : 5, frameId: 'frm_gazelle_long_3500', bodyId: 'body_gazelle_tow', colors: ['#eab308', '#f59e0b', '#f8fafc', '#0284c7'], roofLightbarId: 'amber_bar', liveryId: Math.random() < 0.6 ? 'road_service' : 'none', beaconActiveChance: 0.6 },
      { weight: isCity || isIndustrial ? 9 : 6, frameId: 'frm_gazelle_std_2900', bodyId: 'body_gazelle_utility', colors: ['#ea580c', '#eab308', '#f8fafc', '#0284c7'], roofLightbarId: 'amber_beacon', liveryId: Math.random() < 0.7 ? 'road_service' : 'none', beaconActiveChance: 0.5 },
      { weight: isResidential ? 6 : 3, frameId: 'frm_gazelle_fermer_4x4', bodyId: 'body_gazelle_utility', colors: ['#ea580c', '#3f6212', '#eab308'], roofLightbarId: 'amber_beacon', liveryId: 'road_service', beaconActiveChance: 0.45 },
      { weight: isCity ? 9 : isHighway ? 5 : 2, frameId: 'frm_gazelle_std_2900', bodyId: 'body_gazelle_armored_incass', colors: ['#f8fafc', '#e2e8f0', '#14532d', '#1e3a5f', '#334155'], roofLightbarId: 'security_bar', liveryId: 'incassation', beaconActiveChance: 0 },
    ];
    const pick = pickWeightedItem(presets);
    const roofLightbarId = pick.roofLightbarId || 'none';
    return {
      frameId: pick.frameId,
      bodyId: pick.bodyId,
      color: pickRandomColor(pick.colors),
      roofLightbarId,
      liveryId: pick.liveryId || 'none',
      sirenOn: roofLightbarId !== 'none' && !!pick.beaconActiveChance && Math.random() < pick.beaconActiveChance,
    };
  }

  // 6. Civilian passenger cars, SUVs & light commercial vehicles:
  // Apply independent roof lightbar + decal livery modifiers realistically
  const taxiEligibleTypes: CarType[] = [
    'sedan_polo',
    'sedan_accent',
    'sedan_logan',
    'sedan_compact',
    'sedan',
    'wagon_modern',
    'sedan_nexia',
  ];
  const dpsEligibleTypes: CarType[] = [
    'sedan_polo',
    'sedan_accent',
    'sedan',
    'sedan_samara',
    'suv',
    'suv_classic_box',
  ];
  const roadServiceEligibleTypes: CarType[] = [
    'pickup',
    'pickup_heavy',
    'van_cargo_old',
    'delivery_truck',
  ];
  const securityEligibleTypes: CarType[] = [
    'suv',
    'suv_classic_box',
    'van',
    'van_cargo_old',
  ];

  // Patrol DPS (white/silver paint + DPS decals + blue/red lightbar, silent normal patrol)
  if (dpsEligibleTypes.includes(cType)) {
    const dpsChance = isCity || isHighway ? 0.028 : 0.012;
    if (Math.random() < dpsChance) {
      return {
        color: Math.random() < 0.72 ? '#f8fafc' : '#e2e8f0',
        roofLightbarId: 'dps_blue_red',
        liveryId: 'dps',
        sirenOn: false,
      };
    }
  }

  // Taxi (taxi decals + illuminated roof checker sign — silent)
  if (taxiEligibleTypes.includes(cType)) {
    const taxiChance = isCity ? 0.14 : isHighway ? 0.06 : isResidential ? 0.04 : 0.03;
    if (Math.random() < taxiChance) {
      const rPaint = Math.random();
      const taxiColor = rPaint < 0.48 ? '#facc15' : rPaint < 0.78 ? '#f8fafc' : baseColor;
      return {
        color: taxiColor,
        roofLightbarId: 'taxi_sign',
        liveryId: 'taxi',
        sirenOn: true,
      };
    }
  }

  // Road service / technical support pickups & vans (amber lightbar/beacon + road service livery)
  if (roadServiceEligibleTypes.includes(cType)) {
    const roadSvcChance = isIndustrial ? 0.14 : 0.08;
    if (Math.random() < roadSvcChance) {
      const bar: RoofLightbarId = Math.random() < 0.55 ? 'amber_bar' : 'amber_beacon';
      return {
        color: Math.random() < 0.55 ? pickRandomColor(['#f59e0b', '#ea580c', '#f8fafc']) : baseColor,
        roofLightbarId: bar,
        liveryId: 'road_service',
        sirenOn: Math.random() < 0.5,
      };
    }
  }

  // Cash-in-transit / security vans & SUVs
  if (securityEligibleTypes.includes(cType)) {
    const secChance = isCity ? 0.035 : 0.015;
    if (Math.random() < secChance) {
      return {
        color: pickRandomColor(['#f8fafc', '#e2e8f0', '#1e3a5f', '#14532d']),
        roofLightbarId: Math.random() < 0.7 ? 'security_bar' : 'none',
        liveryId: 'incassation',
        sirenOn: false,
      };
    }
  }

  return {
    color: baseColor,
    roofLightbarId: 'none',
    liveryId: 'none',
    sirenOn: false,
  };
}

// Spawns a brand new AI vehicle dynamically near the player to keep the traffic density alive
export function spawnNewCarNearPlayer(playerPos: Vector2D, world: GameWorld): boolean {
  // Count only active AI traffic vehicles (never count parked map vehicles against the active traffic cap!)
  let activeAiCount = 0;
  for (let i = 0; i < world.vehicles.length; i++) {
    const v = world.vehicles[i];
    if (!v.isParked && !v.isPlayerControlled && !(v as any).isRemoteControlled && !v.isTrailer) {
      activeAiCount++;
    }
  }
  if (activeAiCount >= 48) return false;
  const candidates = getCandidateSpawnPoints(playerPos, world, 600, 1400);
  if (candidates.length === 0) return false;

  for (let attempts = 0; attempts < 15; attempts++) {
    const chosen = candidates[Math.floor(Math.random() * candidates.length)];

    if (isSpawnPositionClear(chosen.spawnX, chosen.spawnY, world, chosen.angle, chosen.lane.laneId)) {
      const road = findRoadByLaneId(world, chosen.lane.laneId);
      const territory = classifyTrafficTerritory(road, chosen.spawnX, chosen.spawnY);
      const archetypes = getTerritoryVehicleArchetypes(road, chosen.spawnX, chosen.spawnY);
      const cType = pickWeightedVehicleType(archetypes);
      const cfg = CAR_CONFIGS[cType] || CAR_CONFIGS.sedan;

      let baseColor = CAR_PALETTE[Math.floor(Math.random() * CAR_PALETTE.length)];
      if (cType === 'bus') baseColor = '#eab308';
      else if (cType === 'bus_minibus') baseColor = '#f59e0b';
      else if (cType === 'van_camper') baseColor = '#fef08a';
      else if (cType === 'van_cargo_old') baseColor = '#94a3b8';
      else if (cType === 'muscle' || cType === 'muscle_classic') baseColor = '#991b1b';
      else if (cType === 'delivery_truck') baseColor = '#78350f';
      else if (cType === 'supercar') baseColor = '#ef4444';
      else if (cType === 'retro_bubble') baseColor = '#38bdf8';
      else if (cType === 'sedan_luxury') baseColor = '#1e293b';
      // Tractors Authentic Colors
      else if (cType === 'tractor_mtz82') baseColor = '#2563eb'; // Belarus Blue
      else if (cType === 'tractor_mtz80') baseColor = '#dc2626'; // Red
      else if (cType === 'tractor_mtz80_old') baseColor = '#0284c7'; // Faded Blue
      // Motorcycles & Mopeds
      else if (cType === 'moto_jawa350') baseColor = '#991b1b'; // Cherry Red
      else if (cType === 'moto_izh_jupiter') baseColor = '#0284c7'; // Soviet Sky Blue
      else if (cType === 'moto_ural_sidecar') baseColor = '#3f6212'; // Military Khaki Olive
      else if (cType === 'moto_sport') baseColor = '#10b981'; // Green Kawasaki / Racing
      else if (cType === 'moto_chopper') baseColor = '#0f172a'; // Midnight Black
      else if (cType === 'moped_soviet') baseColor = '#f97316'; // Orange-Red Karpaty

      const rolled = rollTrafficVehicleModifiers(cType, territory, baseColor);
      const frameId = rolled.frameId;
      const bodyId = rolled.bodyId;
      const color = rolled.color;
      const roofLightbarId = rolled.roofLightbarId;
      const liveryId = rolled.liveryId;
      const sirenOn = rolled.sirenOn;

      let roofColor = color;
      if (cType === 'truck_zil_dump' && !(typeof bodyId === 'string' && bodyId.startsWith('body_fire_'))) roofColor = '#f8fafc';
      if (cType === 'suv_classic_box') roofColor = '#ffffff';
      if (cType === 'classic_compact') roofColor = '#f1f5f9';
      if (cType === 'wagon_allroad') roofColor = '#0f172a';

      const id = `veh_dynamic_${Date.now()}_${Math.floor(Math.random() * 10000)}`;
      const targetCruisePx = getVehicleCruiseSpeedPx({ type: cType, id, bodyId, liveryId } as any, road);
      const rawSpeedVal = targetCruisePx * (0.85 + Math.random() * 0.12);
      const speedVal = getSafeSpawnSpeed(chosen.spawnX, chosen.spawnY, chosen.angle, chosen.lane.laneId, rawSpeedVal, world);

      const dynamicCar: Vehicle = {
        id,
        type: cType,
        frameId,
        bodyId,
        roofLightbarId,
        liveryId,
        sirenOn,
        sirenStrobe: sirenOn ? Math.random() * Math.PI * 2 : 0,
        x: chosen.spawnX,
        y: chosen.spawnY,
        vx: Math.cos(chosen.angle) * speedVal,
        vy: Math.sin(chosen.angle) * speedVal,
        angle: chosen.angle,
        steerAngle: 0,
        targetSteerAngle: 0,
        speed: speedVal,
        lateralVelocity: 0,
        angularVelocity: 0,
        isDrifting: false,
        driftFactor: 0,
        mass: cfg.mass,
        width: cfg.width,
        length: cfg.length,
        wheelBase: cfg.wheelBase,
        color,
        roofColor,
        dumpColor: cType === 'truck_zil_dump' ? (cfg.dumpColor || '#d97706') : undefined,
        headlightsOn: true,
        headlightMode: 'low',
        brakeLightsOn: false,
        isReversing: false,
        turnSignal: 'none',
        turnSignalTimer: 0,
        isParked: false,
        isPlayerControlled: false,
        requiredFuel: createDefaultFuelSystem(cType).fuelType === 'diesel' ? 'diesel' : (createDefaultFuelSystem(cType).octaneNumber === 92 ? 'ai92' : 'ai95'),
        hasGBO:
          liveryId === 'taxi' ||
          ['sedan_classic', 'wagon_classic', 'delivery_truck', 'van_cargo_old', 'gazelle_old', 'gazelle_business'].includes(cType)
            ? Math.random() < 0.45
            : false,
        engineState: createDefaultEngineState(cType, true, false),
        fuelSystem: createDefaultFuelSystem(cType, false),
        targetSpeed: targetCruisePx,
        currentLaneId: chosen.lane.laneId,
        targetWaypointIndex: chosen.targetWpIndex,
        routeWaypoints: getSmoothedLaneWaypoints(chosen.lane),
        currentConnection: null,
        inIntersection: false,
        plannedTurn: 'straight',
        aiState: 'driving',
        stuckTimer: 0,
        reverseTimer: 0,
        targetChaseVehicleId: null,
        ghostingAlpha: 1.0,
        honkTimer: 0,
        isHonking: false,
        hornEffectTimer: 0,
        damage: createDefaultVehicleDamage(cfg.length, cfg.width)
      };
      applyPowertrain(dynamicCar);
      if (typeof bodyId === 'string' && bodyId.startsWith('body_fire_')) {
        ensureVehicleFluidTank(dynamicCar);
      }
      // Sync damage zone geometry with resolved modular chassis length
      dynamicCar.damage = createDefaultVehicleDamage(dynamicCar.length, dynamicCar.width);
      world.vehicles.push(dynamicCar);
      return true;
    }
  }
  return false;
}
