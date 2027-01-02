/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { GameWorld, Intersection, RoadSegment, Roundabout, StreetProp, Vector2D } from './types';
import { crosswalkFrame, type JunctionShape } from './junctionGeometry';
import { getLevelCrossings } from './levelCrossingSystem';
import type { RoundaboutArmMouth } from './roundaboutGeometry';

export interface MarkingPalette {
  white: string;
  edgeWhite: string;
  yellow: string;
  alphaScale: number;
  isMinimalConcrete: boolean;
}

export interface CrosswalkRect {
  cx: number;
  cy: number;
  ux: number; // unit vector along zebra length (across road)
  uy: number;
  nx: number; // unit vector along zebra depth (along road)
  ny: number;
  halfLen: number;
  halfDepth: number;
}

export interface MarkingCutouts {
  crosswalks: CrosswalkRect[];
  crossingPoints: Vector2D[];
}

export function getMarkingPalette(road: RoadSegment, roadSnow: number): MarkingPalette | null {
  if (road.isDirt || road.isGravel || road.width < 20) return null;

  let surfAlpha = 0.82;
  let isMinimalConcrete = false;
  if (road.surface === 'rough_asphalt') surfAlpha = 0.44;
  else if (road.surface === 'patched_asphalt') surfAlpha = 0.68;
  else if (road.surface === 'concrete_plates') {
    surfAlpha = 0.30;
    isMinimalConcrete = true;
  }

  const snowFade = Math.max(0.32, 1 - roadSnow * 0.58);
  const alphaScale = surfAlpha * snowFade;

  return {
    white: `rgba(232, 234, 236, ${alphaScale.toFixed(3)})`,
    edgeWhite: `rgba(224, 226, 229, ${(alphaScale * 0.88).toFixed(3)})`,
    yellow: `rgba(228, 186, 56, ${(alphaScale * 0.92).toFixed(3)})`,
    alphaScale,
    isMinimalConcrete
  };
}

export function buildMarkingCutouts(
  world: GameWorld,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): MarkingCutouts {
  const crosswalks: CrosswalkRect[] = [];
  const pad = 260;

  for (const inter of world.intersections || []) {
    if (inter.x + inter.width / 2 + pad < minX || inter.x - inter.width / 2 - pad > maxX ||
        inter.y + inter.height / 2 + pad < minY || inter.y - inter.height / 2 - pad > maxY) {
      continue;
    }
    for (const cw of inter.crosswalks || []) {
      const f = crosswalkFrame(cw);
      const ux = Math.cos(f.angle);
      const uy = Math.sin(f.angle);
      crosswalks.push({
        cx: f.x,
        cy: f.y,
        ux,
        uy,
        nx: -uy,
        ny: ux,
        halfLen: f.length * 0.5 + 2,
        halfDepth: f.depth * 0.5 + 2.5
      });
    }
  }

  for (const p of world.pedestrianPaths || []) {
    if (!p.visual || !p.isCrosswalk || !p.waypoints || p.waypoints.length < 2) continue;
    const depth = p.width || 16;
    for (let j = 1; j < p.waypoints.length; j++) {
      const a = p.waypoints[j - 1];
      const b = p.waypoints[j];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 12) continue;
      const cx = (a.x + b.x) * 0.5;
      const cy = (a.y + b.y) * 0.5;
      if (cx + len < minX || cx - len > maxX || cy + len < minY || cy - len > maxY) continue;
      const ux = (b.x - a.x) / len;
      const uy = (b.y - a.y) / len;
      crosswalks.push({
        cx,
        cy,
        ux,
        uy,
        nx: -uy,
        ny: ux,
        halfLen: len * 0.5 + 2,
        halfDepth: depth * 0.5 + 2.5
      });
    }
  }

  const crossingPoints: Vector2D[] = [];
  for (const cross of getLevelCrossings(world)) {
    if (cross.centerX + 300 < minX || cross.centerX - 300 > maxX ||
        cross.centerY + 300 < minY || cross.centerY - 300 > maxY) {
      continue;
    }
    crossingPoints.push({ x: cross.centerX, y: cross.centerY });
  }

  return { crosswalks, crossingPoints };
}

function isPointInCrosswalk(x: number, y: number, cw: CrosswalkRect): boolean {
  const dx = x - cw.cx;
  const dy = y - cw.cy;
  const alongLen = Math.abs(dx * cw.ux + dy * cw.uy);
  if (alongLen > cw.halfLen) return false;
  const alongDepth = Math.abs(dx * cw.nx + dy * cw.ny);
  return alongDepth <= cw.halfDepth;
}

interface AxisSpan {
  a: number;
  b: number;
  approachA: boolean;
  approachB: boolean;
}

function subtractAxisSpan(
  spans: AxisSpan[],
  cutA: number,
  cutB: number,
  markApproach: boolean
): AxisSpan[] {
  if (cutB <= cutA) return spans;
  const next: AxisSpan[] = [];
  for (let i = 0; i < spans.length; i++) {
    const s = spans[i];
    if (cutB <= s.a || cutA >= s.b) {
      next.push(s);
      continue;
    }
    if (cutA > s.a + 0.5) {
      next.push({
        a: s.a,
        b: cutA,
        approachA: s.approachA,
        approachB: markApproach ? true : s.approachB
      });
    }
    if (cutB < s.b - 0.5) {
      next.push({
        a: cutB,
        b: s.b,
        approachA: markApproach ? true : s.approachA,
        approachB: s.approachB
      });
    }
  }
  return next;
}

function computeStraightPaintSpans(
  road: RoadSegment,
  ax: number,
  ay: number,
  ux: number,
  uy: number,
  len: number,
  lat: number,
  intersections: Intersection[],
  roundabouts: Roundabout[],
  junctionShapes: Map<string, JunctionShape>,
  cutouts: MarkingCutouts
): AxisSpan[] {
  const nx = -uy;
  const ny = ux;
  const linePtX = ax + nx * lat;
  const linePtY = ay + ny * lat;

  const endTouchesJunction = (px: number, py: number): boolean => {
    for (let i = 0; i < intersections.length; i++) {
      const it = intersections[i];
      if (it.type === 'turnaround' || it.shape === 'circle') continue;
      if (Math.hypot(px - it.x, py - it.y) <= Math.max(it.width, it.height) * 0.75 + 16) return true;
    }
    for (let i = 0; i < roundabouts.length; i++) {
      const rb = roundabouts[i];
      if (Math.abs(Math.hypot(px - rb.x, py - rb.y) - rb.radius) <= 24) return true;
    }
    return false;
  };

  let spans: AxisSpan[] = [{
    a: 0,
    b: len,
    approachA: endTouchesJunction(ax, ay),
    approachB: endTouchesJunction(ax + ux * len, ay + uy * len)
  }];

  for (let i = 0; i < intersections.length; i++) {
    const it = intersections[i];
    if (junctionShapes.has(it.id)) continue;
    const hw = it.width * 0.5;
    const hh = it.height * 0.5;
    const dx = it.x - linePtX;
    const dy = it.y - linePtY;
    const latDist = Math.abs(dx * nx + dy * ny);
    const maxNormalProj = Math.abs(nx) * hw + Math.abs(ny) * hh;
    if (latDist > maxNormalProj + 1) continue;

    const centerS = dx * ux + dy * uy;
    const maxAxisProj = Math.abs(ux) * hw + Math.abs(uy) * hh;
    spans = subtractAxisSpan(spans, centerS - maxAxisProj, centerS + maxAxisProj, true);
    if (spans.length === 0) return spans;
  }

  for (let i = 0; i < roundabouts.length; i++) {
    const rb = roundabouts[i];
    const dx = rb.x - linePtX;
    const dy = rb.y - linePtY;
    const latDist = Math.abs(dx * nx + dy * ny);
    if (latDist >= rb.radius) continue;
    const centerS = dx * ux + dy * uy;
    const chordHalf = Math.sqrt(rb.radius * rb.radius - latDist * latDist);
    spans = subtractAxisSpan(spans, centerS - chordHalf, centerS + chordHalf, true);
    if (spans.length === 0) return spans;
  }

  for (let i = 0; i < cutouts.crosswalks.length; i++) {
    const cw = cutouts.crosswalks[i];
    const dx = cw.cx - linePtX;
    const dy = cw.cy - linePtY;
    const maxLat = Math.abs(nx * cw.ux + ny * cw.uy) * cw.halfLen + Math.abs(nx * cw.nx + ny * cw.ny) * cw.halfDepth;
    const latDist = Math.abs(dx * nx + dy * ny);
    if (latDist > maxLat) continue;
    const centerS = dx * ux + dy * uy;
    const maxAxis = Math.abs(ux * cw.ux + uy * cw.uy) * cw.halfLen + Math.abs(ux * cw.nx + uy * cw.ny) * cw.halfDepth;
    spans = subtractAxisSpan(spans, centerS - maxAxis, centerS + maxAxis, true);
    if (spans.length === 0) return spans;
  }

  for (const shape of junctionShapes.values()) {
    const dx = shape.x - linePtX;
    const dy = shape.y - linePtY;
    const dist = Math.hypot(dx, dy);
    if (dist > 520) continue;
    const sCenter = dx * ux + dy * uy;
    for (let i = 0; i < spans.length; i++) {
      const sp = spans[i];
      if (Math.abs(sp.a - sCenter) < 280) sp.approachA = true;
      if (Math.abs(sp.b - sCenter) < 280) sp.approachB = true;
    }
  }

  void road;
  return spans;
}

function drawGostLineOnAxis(
  ctx: CanvasRenderingContext2D,
  ax: number,
  ay: number,
  ux: number,
  uy: number,
  span: AxisSpan,
  lat: number,
  isCountry: boolean,
  forceSolid: boolean,
  crossingPoints: Vector2D[],
  lineWidth: number,
  strokeStyle: string
) {
  const nx = -uy;
  const ny = ux;
  const px0 = ax + nx * lat;
  const py0 = ay + ny * lat;
  const segLen = span.b - span.a;
  if (segLen < 2) return;

  const drawSeg = (s0: number, s1: number, dash: number[] | null, lw = lineWidth) => {
    if (s1 - s0 < 1.5) return;
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = lw;
    ctx.setLineDash(dash || []);
    ctx.beginPath();
    ctx.moveTo(px0 + ux * s0, py0 + uy * s0);
    ctx.lineTo(px0 + ux * s1, py0 + uy * s1);
    ctx.stroke();
  };

  if (forceSolid) {
    drawSeg(span.a, span.b, null, lineWidth);
    ctx.setLineDash([]);
    return;
  }

  const solidZones: Array<[number, number]> = [];
  if (span.approachA) {
    const sLen = Math.min(isCountry ? 64 : 46, segLen * 0.45);
    solidZones.push([span.a, span.a + sLen]);
  }
  if (span.approachB) {
    const sLen = Math.min(isCountry ? 64 : 46, segLen * 0.45);
    solidZones.push([span.b - sLen, span.b]);
  }
  for (let i = 0; i < crossingPoints.length; i++) {
    const cp = crossingPoints[i];
    const latDist = Math.abs((cp.x - px0) * nx + (cp.y - py0) * ny);
    if (latDist > 110) continue;
    const cs = (cp.x - px0) * ux + (cp.y - py0) * uy;
    if (cs + 125 < span.a || cs - 125 > span.b) continue;
    solidZones.push([Math.max(span.a, cs - 125), Math.min(span.b, cs + 125)]);
  }

  solidZones.sort((x, y) => x[0] - y[0]);
  const mergedSolid: Array<[number, number]> = [];
  for (const z of solidZones) {
    if (mergedSolid.length === 0 || z[0] > mergedSolid[mergedSolid.length - 1][1] + 2) {
      mergedSolid.push([z[0], z[1]]);
    } else {
      mergedSolid[mergedSolid.length - 1][1] = Math.max(mergedSolid[mergedSolid.length - 1][1], z[1]);
    }
  }

  const dash15 = isCountry ? [14, 34] : [10, 22];
  const dash16 = isCountry ? [22, 7] : [16, 5];
  const approachLen = isCountry ? 54 : 42;

  let cursor = span.a;
  for (const [szA, szB] of mergedSolid) {
    if (szA > cursor) {
      const gapLen = szA - cursor;
      const hasLeftSolid = cursor > span.a + 0.5;
      if (gapLen < 42) {
        drawSeg(cursor, szA, null, lineWidth);
      } else {
        let midA = cursor;
        let midB = szA;
        if (hasLeftSolid && gapLen > approachLen * 2 + 28) {
          drawSeg(cursor, cursor + approachLen, dash16, lineWidth);
          midA += approachLen;
        }
        if (midB - midA > approachLen + 28) {
          drawSeg(midB - approachLen, midB, dash16, lineWidth);
          midB -= approachLen;
        }
        drawSeg(midA, midB, dash15, lineWidth * 0.94);
      }
    }
    drawSeg(szA, szB, null, lineWidth);
    cursor = szB;
  }

  if (cursor < span.b) {
    const tailLen = span.b - cursor;
    const hasLeftSolid = cursor > span.a + 0.5;
    if (hasLeftSolid && tailLen > approachLen + 28) {
      drawSeg(cursor, cursor + approachLen, dash16, lineWidth);
      drawSeg(cursor + approachLen, span.b, dash15, lineWidth * 0.94);
    } else {
      drawSeg(cursor, span.b, dash15, lineWidth * 0.94);
    }
  }
  ctx.setLineDash([]);
}

export function drawStraightRoadMarkings(
  ctx: CanvasRenderingContext2D,
  road: RoadSegment,
  world: GameWorld,
  isCountry: boolean,
  palette: MarkingPalette,
  junctionShapes: Map<string, JunctionShape>,
  cutouts: MarkingCutouts
) {
  const dx = road.x2 - road.x1;
  const dy = road.y2 - road.y1;
  const len = Math.hypot(dx, dy);
  if (len < 0.5) return;

  const ux = dx / len;
  const uy = dy / len;
  const intersections = world.intersections || [];
  const roundabouts = world.roundabouts || [];
  const roads = world.roads || [];
  const isBridge = Boolean(road.isBridge || (road.layer ?? 0) > 0);
  const halfW = road.width * 0.5;

  if (road.lanes >= 2 && !road.isOneWay && !road.isService) {
    const centerSpans = computeStraightPaintSpans(
      road, road.x1, road.y1, ux, uy, len, 0,
      intersections, roundabouts, junctionShapes, cutouts
    );

    if (road.lanes >= 4 && !palette.isMinimalConcrete) {
      ctx.strokeStyle = palette.white;
      ctx.lineWidth = 1.65;
      ctx.beginPath();
      const nx = -uy;
      const ny = ux;
      for (const sp of centerSpans) {
        for (const off of [-2.2, 2.2]) {
          ctx.moveTo(road.x1 + nx * off + ux * sp.a, road.y1 + ny * off + uy * sp.a);
          ctx.lineTo(road.x1 + nx * off + ux * sp.b, road.y1 + ny * off + uy * sp.b);
        }
      }
      ctx.stroke();
    } else if (road.lanes >= 2) {
      for (const sp of centerSpans) {
        drawGostLineOnAxis(
          ctx, road.x1, road.y1, ux, uy, sp, 0,
          isCountry, isBridge, cutouts.crossingPoints,
          palette.isMinimalConcrete ? 1.4 : 1.75, palette.white
        );
      }
    }
  }

  if (!road.isService && !palette.isMinimalConcrete && (road.lanes >= 4 || (road.isOneWay && road.lanes >= 2) || road.lanes === 3)) {
    const totalLanes = road.lanes;
    const laneW = road.width / totalLanes;
    for (let div = 1; div < totalLanes; div++) {
      if (!road.isOneWay && Math.abs(div - totalLanes * 0.5) < 0.01) continue;
      const lat = (div - totalLanes * 0.5) * laneW;
      const laneSpans = computeStraightPaintSpans(
        road, road.x1, road.y1, ux, uy, len, lat,
        intersections, roundabouts, junctionShapes, cutouts
      );
      for (const sp of laneSpans) {
        drawGostLineOnAxis(
          ctx, road.x1, road.y1, ux, uy, sp, lat,
          isCountry, isBridge, cutouts.crossingPoints,
          1.55, palette.white
        );
      }
    }
  }

  const edgeWidth = isCountry || isBridge ? 2.0 : 1.55;
  const edgeOffset = halfW - (isCountry || isBridge ? 2.2 : 1.8);
  const nx = -uy;
  const ny = ux;

  ctx.strokeStyle = palette.edgeWhite;
  ctx.lineWidth = edgeWidth;
  ctx.beginPath();

  for (const sideSign of [-1, 1] as const) {
    const lat = sideSign * edgeOffset;
    const ptX = road.x1 + nx * lat;
    const ptY = road.y1 + ny * lat;
    let spans: Array<[number, number]> = [[0, len]];

    const subtractRaw = (cutA: number, cutB: number) => {
      if (cutB <= cutA) return;
      const next: Array<[number, number]> = [];
      for (const [sa, sb] of spans) {
        if (cutB <= sa || cutA >= sb) { next.push([sa, sb]); continue; }
        if (cutA > sa) next.push([sa, cutA]);
        if (cutB < sb) next.push([cutB, sb]);
      }
      spans = next;
    };

    for (let i = 0; i < roads.length; i++) {
      const other = roads[i];
      if (other === road || other.isRoundabout) continue;
      if ((other.layer ?? (other.isBridge ? 1 : 0)) !== (road.layer ?? (road.isBridge ? 1 : 0))) continue;
      if (road.direction === 'horizontal' && other.direction === 'vertical') {
        const minY = Math.min(other.y1, other.y2);
        const maxY = Math.max(other.y1, other.y2);
        if (ptY < minY - 2 || ptY > maxY + 2) continue;
        const c = other.x1 - road.x1;
        subtractRaw(c - other.width * 0.5, c + other.width * 0.5);
      } else if (road.direction === 'vertical' && other.direction === 'horizontal') {
        const minX = Math.min(other.x1, other.x2);
        const maxX = Math.max(other.x1, other.x2);
        if (ptX < minX - 2 || ptX > maxX + 2) continue;
        const c = other.y1 - road.y1;
        subtractRaw(c - other.width * 0.5, c + other.width * 0.5);
      }
    }

    for (let i = 0; i < roundabouts.length; i++) {
      const rb = roundabouts[i];
      const latDist = Math.abs((rb.x - ptX) * nx + (rb.y - ptY) * ny);
      if (latDist >= rb.radius) continue;
      const cs = (rb.x - ptX) * ux + (rb.y - ptY) * uy;
      const chordHalf = Math.sqrt(rb.radius * rb.radius - latDist * latDist);
      subtractRaw(cs - chordHalf, cs + chordHalf);
    }

    for (const [sa, sb] of spans) {
      if (sb - sa < 1) continue;
      ctx.moveTo(ptX + ux * sa, ptY + uy * sa);
      ctx.lineTo(ptX + ux * sb, ptY + uy * sb);
    }
  }
  ctx.stroke();
}

export function drawCurvedRoadMarkings(
  ctx: CanvasRenderingContext2D,
  road: RoadSegment,
  world: GameWorld,
  isCountry: boolean,
  palette: MarkingPalette,
  cutouts: MarkingCutouts,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
) {
  const pts = road.curvePoints;
  if (!pts || pts.length < 2) return;
  const n = pts.length;
  const halfW = road.width * 0.5;

  let minPX = Infinity, maxPX = -Infinity, minPY = Infinity, maxPY = -Infinity;
  for (let i = 0; i < n; i++) {
    if (pts[i].x < minPX) minPX = pts[i].x;
    if (pts[i].x > maxPX) maxPX = pts[i].x;
    if (pts[i].y < minPY) minPY = pts[i].y;
    if (pts[i].y > maxPY) maxPY = pts[i].y;
  }
  if (maxPX + halfW < minX || minPX - halfW > maxX || maxPY + halfW < minY || minPY - halfW > maxY) return;

  const nx = new Float64Array(n);
  const ny = new Float64Array(n);
  const arc = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let dx = 0, dy = 0;
    if (i === 0) { dx = pts[1].x - pts[0].x; dy = pts[1].y - pts[0].y; }
    else if (i === n - 1) { dx = pts[n - 1].x - pts[n - 2].x; dy = pts[n - 1].y - pts[n - 2].y; }
    else { dx = pts[i + 1].x - pts[i - 1].x; dy = pts[i + 1].y - pts[i - 1].y; }
    const l = Math.hypot(dx, dy) || 1;
    nx[i] = -dy / l;
    ny[i] = dx / l;
    if (i > 0) arc[i] = arc[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  const totalLen = arc[n - 1];
  const isBridge = Boolean(road.isBridge || (road.layer ?? 0) > 0);

  const intersections = world.intersections || [];
  const roundabouts = world.roundabouts || [];
  const endNearJunction = (pt: Vector2D): boolean => {
    for (let i = 0; i < intersections.length; i++) {
      const it = intersections[i];
      if (it.type === 'turnaround' || it.shape === 'circle') continue;
      if (Math.hypot(pt.x - it.x, pt.y - it.y) <= Math.max(it.width, it.height) * 0.75 + 18) return true;
    }
    for (let i = 0; i < roundabouts.length; i++) {
      const rb = roundabouts[i];
      if (Math.abs(Math.hypot(pt.x - rb.x, pt.y - rb.y) - rb.radius) <= 24) return true;
    }
    return false;
  };
  const startIsJunction = endNearJunction(pts[0]);
  const endIsJunction = endNearJunction(pts[n - 1]);

  const hitsCrosswalk = (x: number, y: number): boolean => {
    for (let i = 0; i < cutouts.crosswalks.length; i++) {
      if (isPointInCrosswalk(x, y, cutouts.crosswalks[i])) return true;
    }
    return false;
  };

  const vertexSolid = new Uint8Array(n);
  if (isBridge) {
    vertexSolid.fill(1);
  } else {
    for (let i = 0; i < n; i++) {
      const s = arc[i];
      if (startIsJunction && s < 52) { vertexSolid[i] = 1; continue; }
      if (endIsJunction && totalLen - s < 52) { vertexSolid[i] = 1; continue; }

      let nearRail = false;
      for (let c = 0; c < cutouts.crossingPoints.length; c++) {
        const cp = cutouts.crossingPoints[c];
        if (Math.hypot(pts[i].x - cp.x, pts[i].y - cp.y) <= 135) { nearRail = true; break; }
      }
      if (nearRail) { vertexSolid[i] = 1; continue; }

      let prevIdx = i;
      while (prevIdx > 0 && arc[i] - arc[prevIdx] < 45) prevIdx--;
      let nextIdx = i;
      while (nextIdx < n - 1 && arc[nextIdx] - arc[i] < 45) nextIdx++;
      if (nextIdx > prevIdx && i > prevIdx && nextIdx > i) {
        const dx1 = pts[i].x - pts[prevIdx].x;
        const dy1 = pts[i].y - pts[prevIdx].y;
        const dx2 = pts[nextIdx].x - pts[i].x;
        const dy2 = pts[nextIdx].y - pts[i].y;
        const l1 = Math.hypot(dx1, dy1);
        const l2 = Math.hypot(dx2, dy2);
        if (l1 > 10 && l2 > 10) {
          const cos = Math.max(-1, Math.min(1, (dx1 * dx2 + dy1 * dy2) / (l1 * l2)));
          const angle = Math.acos(cos);
          if (angle > 0.25) vertexSolid[i] = 1;
        }
      }
    }
  }

  const vertexApproach = new Uint8Array(n);
  if (!isBridge) {
    const approachDist = isCountry ? 54 : 42;
    for (let i = 0; i < n; i++) {
      if (vertexSolid[i]) continue;
      for (let j = i - 1; j >= 0 && arc[i] - arc[j] <= approachDist; j--) {
        if (vertexSolid[j]) { vertexApproach[i] = 1; break; }
      }
      if (!vertexApproach[i]) {
        for (let j = i + 1; j < n && arc[j] - arc[i] <= approachDist; j++) {
          if (vertexSolid[j]) { vertexApproach[i] = 1; break; }
        }
      }
    }
  }

  const tracePolyOffset = (
    lat: number,
    filter: ((segIdx: number) => boolean) | null,
    cutCrosswalks: boolean
  ) => {
    ctx.beginPath();
    let drawing = false;
    for (let i = 0; i < n - 1; i++) {
      const x0 = pts[i].x + nx[i] * lat;
      const y0 = pts[i].y + ny[i] * lat;
      const x1 = pts[i + 1].x + nx[i + 1] * lat;
      const y1 = pts[i + 1].y + ny[i + 1] * lat;
      const mx = (x0 + x1) * 0.5;
      const my = (y0 + y1) * 0.5;

      const allowed =
        (!filter || filter(i)) &&
        (!cutCrosswalks || (!hitsCrosswalk(mx, my) && !hitsCrosswalk(x0, y0) && !hitsCrosswalk(x1, y1)));

      if (allowed) {
        if (!drawing) {
          ctx.moveTo(x0, y0);
          drawing = true;
        }
        ctx.lineTo(x1, y1);
      } else {
        drawing = false;
      }
    }
    ctx.stroke();
  };

  if (road.lanes >= 2 && !road.isOneWay && !road.isService) {
    if (road.lanes >= 4 && !palette.isMinimalConcrete) {
      ctx.strokeStyle = palette.white;
      ctx.lineWidth = 1.65;
      tracePolyOffset(-2.2, null, true);
      tracePolyOffset(2.2, null, true);
    } else {
      const lw = palette.isMinimalConcrete ? 1.4 : 1.75;
      ctx.strokeStyle = palette.white;

      ctx.lineWidth = lw;
      ctx.setLineDash([]);
      tracePolyOffset(0, (i) => vertexSolid[i] === 1 || vertexSolid[i + 1] === 1, true);

      ctx.lineWidth = lw * 0.96;
      ctx.setLineDash(isCountry ? [22, 7] : [16, 5]);
      tracePolyOffset(0, (i) => vertexSolid[i] === 0 && vertexSolid[i + 1] === 0 && (vertexApproach[i] === 1 || vertexApproach[i + 1] === 1), true);

      ctx.lineWidth = lw * 0.92;
      ctx.setLineDash(isCountry ? [14, 34] : [10, 22]);
      tracePolyOffset(0, (i) => vertexSolid[i] === 0 && vertexSolid[i + 1] === 0 && vertexApproach[i] === 0 && vertexApproach[i + 1] === 0, true);
      ctx.setLineDash([]);
    }
  }

  if (!road.isService && !palette.isMinimalConcrete && (road.lanes >= 4 || (road.isOneWay && road.lanes >= 2) || road.lanes === 3)) {
    const totalLanes = road.lanes;
    const laneW = road.width / totalLanes;
    ctx.strokeStyle = palette.white;
    for (let div = 1; div < totalLanes; div++) {
      if (!road.isOneWay && Math.abs(div - totalLanes * 0.5) < 0.01) continue;
      const lat = (div - totalLanes * 0.5) * laneW;
      ctx.lineWidth = 1.55;
      ctx.setLineDash([]);
      tracePolyOffset(lat, (i) => isBridge || (startIsJunction && arc[i] < 46) || (endIsJunction && totalLen - arc[i] < 46), true);

      ctx.setLineDash(isCountry ? [14, 34] : [10, 22]);
      tracePolyOffset(lat, (i) => !(isBridge || (startIsJunction && arc[i] < 46) || (endIsJunction && totalLen - arc[i] < 46)), true);
    }
    ctx.setLineDash([]);
  }

  const edgeWidth = isCountry || isBridge ? 2.0 : 1.55;
  const edgeOffset = halfW - (isCountry || isBridge ? 2.2 : 1.8);
  ctx.strokeStyle = palette.edgeWhite;
  ctx.lineWidth = edgeWidth;
  ctx.setLineDash([]);
  tracePolyOffset(-edgeOffset, null, false);
  tracePolyOffset(edgeOffset, null, false);
}

export function drawCrosswalkZebra(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  angle: number,
  length: number,
  depth: number,
  hasTrafficLights: boolean,
  roadSnow: number
) {
  if (length < 10 || depth < 6) return;
  const snowFade = Math.max(0.36, 1 - roadSnow * 0.55);
  const whiteFill = `rgba(248, 250, 252, ${(0.94 * snowFade).toFixed(3)})`;
  const yellowFill = `rgba(250, 204, 21, ${(0.90 * snowFade).toFixed(3)})`;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  const usableDepth = Math.max(4, depth - 3);
  const y0 = -usableDepth * 0.5;

  if (!hasTrafficLights) {
    const numPairs = Math.max(2, Math.floor(length / 13));
    const step = length / numPairs;
    const whiteW = Math.min(6.2, step * 0.46);
    const yellowW = Math.min(5.2, step * 0.38);

    ctx.fillStyle = yellowFill;
    for (let s = 0; s < numPairs - 1; s++) {
      const wxCenter = -length * 0.5 + (s + 0.5) * step;
      const yxCenter = wxCenter + step * 0.5;
      ctx.fillRect(yxCenter - yellowW * 0.5, y0 + 0.8, yellowW, usableDepth - 1.6);
    }

    ctx.fillStyle = whiteFill;
    for (let s = 0; s < numPairs; s++) {
      const wxCenter = -length * 0.5 + (s + 0.5) * step;
      ctx.fillRect(wxCenter - whiteW * 0.5, y0, whiteW, usableDepth);
    }
  } else {
    const numStripes = Math.max(2, Math.floor(length / 12));
    const step = length / numStripes;
    const stripeW = Math.min(6.6, step * 0.54);

    ctx.fillStyle = whiteFill;
    for (let s = 0; s < numStripes; s++) {
      const sx = -length * 0.5 + s * step + (step - stripeW) * 0.5;
      ctx.fillRect(sx, y0, stripeW, usableDepth);
    }
  }

  ctx.restore();
}

export function drawYieldLine113(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  intoInterX: number,
  intoInterY: number,
  whiteColor: string
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 10) return;

  const ux = dx / len;
  const uy = dy / len;
  const step = 10;
  const count = Math.max(2, Math.floor(len / step));
  const actualStep = len / count;
  const triBase = Math.min(6.2, actualStep * 0.62);
  const triHeight = 5.5;

  ctx.save();
  ctx.fillStyle = whiteColor;
  for (let i = 0; i < count; i++) {
    const cx = x1 + ux * ((i + 0.5) * actualStep);
    const cy = y1 + uy * ((i + 0.5) * actualStep);
    const bx = cx + intoInterX * (triHeight * 0.35);
    const by = cy + intoInterY * (triHeight * 0.35);
    const ax = cx - intoInterX * (triHeight * 0.65);
    const ay = cy - intoInterY * (triHeight * 0.65);
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx + ux * (triBase * 0.5), by + uy * (triBase * 0.5));
    ctx.lineTo(bx - ux * (triBase * 0.5), by - uy * (triBase * 0.5));
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

export function drawYieldWarning120(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  travelAngle: number,
  whiteColor: string
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(travelAngle);
  ctx.strokeStyle = whiteColor;
  ctx.lineWidth = 1.8;
  ctx.lineJoin = 'miter';
  ctx.beginPath();
  ctx.moveTo(-9, 0);
  ctx.lineTo(6, -6.5);
  ctx.lineTo(6, 6.5);
  ctx.closePath();
  ctx.stroke();
  ctx.restore();
}

export function drawCisArrow118(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  travelAngle: number,
  kind: 'straight' | 'left' | 'right' | 'straight_left' | 'straight_right',
  whiteColor = '#f8fafc'
) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(travelAngle);
  ctx.fillStyle = whiteColor;
  ctx.strokeStyle = whiteColor;

  if (kind === 'straight' || kind === 'straight_left' || kind === 'straight_right') {
    ctx.beginPath();
    ctx.moveTo(13, 0);
    ctx.lineTo(5, -4.5);
    ctx.lineTo(6.2, -1.6);
    ctx.lineTo(-12, -1.6);
    ctx.lineTo(-12, 1.6);
    ctx.lineTo(6.2, 1.6);
    ctx.lineTo(5, 4.5);
    ctx.closePath();
    ctx.fill();
  }

  if (kind === 'left' || kind === 'straight_left') {
    const startX = kind === 'straight_left' ? -4 : -11;
    ctx.lineWidth = 3.0;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(startX, 0);
    ctx.quadraticCurveTo(0, 0, 1.5, -5.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(2.5, -11.5);
    ctx.lineTo(-2.5, -5.2);
    ctx.lineTo(5.8, -5.5);
    ctx.closePath();
    ctx.fill();
  }

  if (kind === 'right' || kind === 'straight_right') {
    const startX = kind === 'straight_right' ? -4 : -11;
    ctx.lineWidth = 3.0;
    ctx.lineCap = 'butt';
    ctx.beginPath();
    ctx.moveTo(startX, 0);
    ctx.quadraticCurveTo(0, 0, 1.5, 5.5);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(2.5, 11.5);
    ctx.lineTo(5.8, 5.5);
    ctx.lineTo(-2.5, 5.2);
    ctx.closePath();
    ctx.fill();
  }

  ctx.restore();
}

export function drawCisMergeArrow119(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  travelAngle: number,
  mergeSide: 'left' | 'right',
  whiteColor = 'rgba(248, 250, 252, 0.90)'
) {
  const s = mergeSide === 'left' ? -1 : 1;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(travelAngle);
  ctx.strokeStyle = whiteColor;
  ctx.fillStyle = whiteColor;
  ctx.lineWidth = 3.0;
  ctx.lineCap = 'butt';

  ctx.beginPath();
  ctx.moveTo(-14, 0);
  ctx.quadraticCurveTo(-2, 0, 7, s * 7.5);
  ctx.stroke();

  ctx.save();
  ctx.translate(7, s * 7.5);
  ctx.rotate(s * 0.72);
  ctx.beginPath();
  ctx.moveTo(7.5, 0);
  ctx.lineTo(-1.5, -4.2);
  ctx.lineTo(-1.5, 4.2);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

export function isYieldArmAtUnsignalizedIntersection(
  inter: Intersection,
  sl: Intersection['stopLines'][number]
): boolean {
  if (inter.hasLights) return false;
  if (inter.priorityRules) {
    const yieldIds = inter.priorityRules.yieldLaneIds || [];
    const yieldRoads = inter.priorityRules.yieldRoads || [];
    if (sl.armId && (yieldIds.includes(sl.armId) || yieldRoads.includes(sl.armId))) return true;
    const mainIds = inter.priorityRules.mainLaneIds || [];
    if (sl.armId && mainIds.includes(sl.armId)) return false;
  }

  if (inter.type === '3way_T_south') return inter.height <= inter.width + 8 ? sl.direction === 'south' : sl.direction !== 'south';
  if (inter.type === '3way_T_north') return inter.height <= inter.width + 8 ? sl.direction === 'north' : sl.direction !== 'north';
  if (inter.type === '3way_T_east') return inter.width <= inter.height + 8 ? sl.direction === 'east' : sl.direction !== 'east';
  if (inter.type === '3way_T_west') return inter.width <= inter.height + 8 ? sl.direction === 'west' : sl.direction !== 'west';

  if (inter.type === '4way' && Math.abs(inter.width - inter.height) > 20) {
    if (inter.width < inter.height) return sl.direction === 'north' || sl.direction === 'south';
    return sl.direction === 'east' || sl.direction === 'west';
  }

  return false;
}

export function drawIntersectionStopAndArrowMarkings(
  ctx: CanvasRenderingContext2D,
  inter: Intersection,
  roadSnow: number
) {
  const snowFade = Math.max(0.36, 1 - roadSnow * 0.55);
  const white = `rgba(248, 250, 252, ${(0.94 * snowFade).toFixed(3)})`;
  const arrowWhite = `rgba(248, 250, 252, ${(0.86 * snowFade).toFixed(3)})`;

  for (const sl of inter.stopLines || []) {
    const dx = sl.x2 - sl.x1;
    const dy = sl.y2 - sl.y1;
    const span = Math.hypot(dx, dy);
    if (span < 8) continue;

    const midX = (sl.x1 + sl.x2) * 0.5;
    const midY = (sl.y1 + sl.y2) * 0.5;
    let intoX = 0;
    let intoY = 0;
    if (typeof sl.angle === 'number') {
      intoX = -Math.cos(sl.angle);
      intoY = -Math.sin(sl.angle);
    } else {
      const toCenterX = inter.x - midX;
      const toCenterY = inter.y - midY;
      const l = Math.hypot(toCenterX, toCenterY) || 1;
      const ux = dx / span;
      const uy = dy / span;
      const n1x = -uy;
      const n1y = ux;
      const dot = n1x * (toCenterX / l) + n1y * (toCenterY / l);
      const sign = dot >= 0 ? 1 : -1;
      intoX = n1x * sign;
      intoY = n1y * sign;
    }

    if (inter.hasLights) {
      ctx.strokeStyle = white;
      ctx.lineWidth = 3.8;
      ctx.lineCap = 'butt';
      ctx.beginPath();
      ctx.moveTo(sl.x1, sl.y1);
      ctx.lineTo(sl.x2, sl.y2);
      ctx.stroke();

      if (span >= 72) {
        const travelAngle = Math.atan2(intoY, intoX);
        const rightX = -intoY;
        const rightY = intoX;
        const backDist = 30;
        const laneOffset = span * 0.25;

        const noStraight =
          (inter.type === '3way_T_south' && sl.direction === 'south') ||
          (inter.type === '3way_T_north' && sl.direction === 'north') ||
          (inter.type === '3way_T_east' && sl.direction === 'east') ||
          (inter.type === '3way_T_west' && sl.direction === 'west');

        const baseX = midX - intoX * backDist;
        const baseY = midY - intoY * backDist;

        drawCisArrow118(
          ctx,
          baseX - rightX * laneOffset,
          baseY - rightY * laneOffset,
          travelAngle,
          noStraight ? 'left' : 'straight_left',
          arrowWhite
        );
        drawCisArrow118(
          ctx,
          baseX + rightX * laneOffset,
          baseY + rightY * laneOffset,
          travelAngle,
          noStraight ? 'right' : 'straight_right',
          arrowWhite
        );
      }
    } else if (isYieldArmAtUnsignalizedIntersection(inter, sl)) {
      drawYieldLine113(ctx, sl.x1, sl.y1, sl.x2, sl.y2, intoX, intoY, white);
      const travelAngle = Math.atan2(intoY, intoX);
      if (span >= 72) {
        const rightX = -intoY;
        const rightY = intoX;
        drawYieldWarning120(ctx, midX - intoX * 26 - rightX * (span * 0.25), midY - intoY * 26 - rightY * (span * 0.25), travelAngle, arrowWhite);
        drawYieldWarning120(ctx, midX - intoX * 26 + rightX * (span * 0.25), midY - intoY * 26 + rightY * (span * 0.25), travelAngle, arrowWhite);
      } else {
        drawYieldWarning120(ctx, midX - intoX * 24, midY - intoY * 24, travelAngle, arrowWhite);
      }
    }
  }
}

export function drawRoundaboutEntryMarkings(
  ctx: CanvasRenderingContext2D,
  rb: Roundabout,
  armMouths: RoundaboutArmMouth[],
  roadSnow: number
) {
  const snowFade = Math.max(0.36, 1 - roadSnow * 0.55);
  const white = `rgba(248, 250, 252, ${(0.92 * snowFade).toFixed(3)})`;
  const softWhite = `rgba(248, 250, 252, ${(0.84 * snowFade).toFixed(3)})`;

  for (const arm of armMouths) {
    const vx = -arm.uy;
    const vy = arm.ux;
    const entryDirX = -arm.ux;
    const entryDirY = -arm.uy;
    const rightX = -vx;
    const rightY = -vy;

    const lineS = rb.radius + 4;
    const cx = rb.x + arm.ux * lineS;
    const cy = rb.y + arm.uy * lineS;
    const x1 = cx + rightX * 3;
    const y1 = cy + rightY * 3;
    const x2 = cx + rightX * (arm.hw - 3);
    const y2 = cy + rightY * (arm.hw - 3);

    drawYieldLine113(ctx, x1, y1, x2, y2, entryDirX, entryDirY, white);

    const travelAngle = Math.atan2(entryDirY, entryDirX);
    const triBaseX = rb.x + arm.ux * (lineS + 26);
    const triBaseY = rb.y + arm.uy * (lineS + 26);
    if (arm.lanes >= 4) {
      drawYieldWarning120(ctx, triBaseX + rightX * (arm.hw * 0.25), triBaseY + rightY * (arm.hw * 0.25), travelAngle, softWhite);
      drawYieldWarning120(ctx, triBaseX + rightX * (arm.hw * 0.75), triBaseY + rightY * (arm.hw * 0.75), travelAngle, softWhite);
    } else {
      drawYieldWarning120(ctx, triBaseX + rightX * (arm.hw * 0.5), triBaseY + rightY * (arm.hw * 0.5), travelAngle, softWhite);
    }

    ctx.strokeStyle = white;
    ctx.lineWidth = 1.65;
    if (arm.lanes >= 4) {
      ctx.beginPath();
      for (const off of [-2.2, 2.2]) {
        ctx.moveTo(rb.x + arm.ux * rb.radius + rightX * off, rb.y + arm.uy * rb.radius + rightY * off);
        ctx.lineTo(rb.x + arm.ux * arm.e + rightX * off, rb.y + arm.uy * arm.e + rightY * off);
      }
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.moveTo(rb.x + arm.ux * rb.radius, rb.y + arm.uy * rb.radius);
      ctx.lineTo(rb.x + arm.ux * arm.e, rb.y + arm.uy * arm.e);
      ctx.stroke();
    }
  }
}

export function drawBusStopMarkings(
  ctx: CanvasRenderingContext2D,
  props: StreetProp[] | undefined,
  roads: RoadSegment[],
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  roadSnow: number
) {
  if (!props || props.length === 0) return;
  const snowFade = Math.max(0.35, 1 - roadSnow * 0.55);
  const yellow = `rgba(250, 204, 21, ${(0.92 * snowFade).toFixed(3)})`;

  for (let i = 0; i < props.length; i++) {
    const p = props[i];
    if (p.type !== 'bus_stop') continue;
    if (p.x + 100 < minX || p.x - 100 > maxX || p.y + 100 < minY || p.y - 100 > maxY) continue;

    let bestRoad: RoadSegment | null = null;
    let bestDist = 85;
    let bestProjX = 0;
    let bestProjY = 0;
    let bestUx = 1;
    let bestUy = 0;
    let bestSide = 1;

    for (let rIdx = 0; rIdx < roads.length; rIdx++) {
      const road = roads[rIdx];
      if (road.isDirt || road.isGravel || road.isRoundabout) continue;
      const pts = road.curvePoints && road.curvePoints.length > 1
        ? road.curvePoints
        : [{ x: road.x1, y: road.y1 }, { x: road.x2, y: road.y2 }];
      const hw = road.width * 0.5;
      for (let k = 0; k < pts.length - 1; k++) {
        const a = pts[k];
        const b = pts[k + 1];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const segLen = Math.hypot(dx, dy);
        if (segLen < 4) continue;
        const ux = dx / segLen;
        const uy = dy / segLen;
        const t = ((p.x - a.x) * ux + (p.y - a.y) * uy) / segLen;
        if (t < 0 || t > 1) continue;
        const cx = a.x + dx * t;
        const cy = a.y + dy * t;
        const nx = -uy;
        const ny = ux;
        const signedLat = (p.x - cx) * nx + (p.y - cy) * ny;
        const edgeGap = Math.abs(signedLat) - hw;
        if (edgeGap >= -6 && edgeGap < bestDist) {
          bestDist = edgeGap;
          bestRoad = road;
          bestProjX = cx;
          bestProjY = cy;
          bestUx = ux;
          bestUy = uy;
          bestSide = signedLat >= 0 ? 1 : -1;
        }
      }
    }

    if (!bestRoad) continue;
    const hw = bestRoad.width * 0.5;
    const nx = -bestUy * bestSide;
    const ny = bestUx * bestSide;
    const baseEdgeX = bestProjX + nx * (hw - 2.2);
    const baseEdgeY = bestProjY + ny * (hw - 2.2);
    const insetX = -nx;
    const insetY = -ny;

    const zigLen = 52;
    const toothStep = 8.6;
    const teeth = Math.floor(zigLen / toothStep);
    const amp = 7.0;

    ctx.save();
    ctx.strokeStyle = yellow;
    ctx.lineWidth = 1.8;
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    const startX = baseEdgeX - bestUx * (zigLen * 0.5);
    const startY = baseEdgeY - bestUy * (zigLen * 0.5);
    ctx.moveTo(startX, startY);
    for (let t = 0; t < teeth; t++) {
      const sMid = (t + 0.5) * toothStep;
      const sEnd = (t + 1) * toothStep;
      ctx.lineTo(startX + bestUx * sMid + insetX * amp, startY + bestUy * sMid + insetY * amp);
      ctx.lineTo(startX + bestUx * sEnd, startY + bestUy * sEnd);
    }
    ctx.stroke();
    ctx.restore();
  }
}
