/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { GameWorld, MapLabel, MapPolygonArea, Player } from '../types';
import type { RemotePlayerState } from '../onlineSystem';
import { isVehicleInAccident } from '../navigation';
import { RIVER_WAYPOINTS } from '../riverSystem';
import { MAP_COLORS as C, MAP_FONT } from './mapTheme';
import type { LandmarkIconKey } from './landmarks';

/** World-space rectangle that is currently visible (used for culling). */
export interface View { minX: number; maxX: number; minY: number; maxY: number }

/** `px` below = size of one screen pixel in world units (1 / scale). */

const surfaceIsUnpaved = (surface?: string) => {
  const s = (surface || '').toLowerCase();
  return (
    s === 'dirt' || s === 'ground' || s === 'earth' || s === 'mud' || s === 'grass' || s === 'sand' ||
    s === 'gravel' || s === 'fine_gravel' || s === 'compacted' || s === 'pebblestones' || s === 'unpaved'
  );
};

const roadColor = (r: { isDirt?: boolean; isGravel?: boolean; surface?: string }) => {
  if (r.isDirt) return C.roadDirt;
  if (r.isGravel) return C.roadGravel;
  const s = (r.surface || '').toLowerCase();
  if (s === 'dirt' || s === 'ground' || s === 'earth' || s === 'mud' || s === 'grass') return C.roadDirt;
  if (s === 'sand') return '#8f7f5c';
  if (s === 'gravel' || s === 'fine_gravel' || s === 'compacted' || s === 'pebblestones' || s === 'unpaved') return C.roadGravel;
  if (s === 'cobblestone' || s === 'sett' || s === 'paving_stones' || s === 'bricks' || s === 'stone') return '#4d4a47';
  if (s === 'concrete' || s === 'wood' || s === 'metal') return '#57585c';
  return C.roadAsphalt;
};

const MAP_AREA_STYLES: Record<MapPolygonArea['kind'], { fill: string; stroke?: string; lineWidth?: number }> = {
  water: { fill: C.water, stroke: C.waterLine, lineWidth: 1.2 },
  forest: { fill: C.forest },
  park: { fill: C.park },
  grass: { fill: 'rgba(74, 114, 58, 0.34)' },
  sand: { fill: 'rgba(194, 172, 122, 0.55)' },
  plaza: { fill: 'rgba(148, 140, 132, 0.52)' },
  industrial: { fill: 'rgba(92, 88, 82, 0.42)' },
  retail: { fill: 'rgba(110, 92, 84, 0.34)' },
  residential: { fill: 'rgba(72, 78, 66, 0.22)' },
  construction: { fill: 'rgba(138, 108, 68, 0.42)' },
  pitch: { fill: 'rgba(52, 122, 68, 0.65)' },
  cemetery: { fill: 'rgba(62, 82, 58, 0.48)' },
  substation: { fill: 'rgba(92, 98, 108, 0.68)', stroke: 'rgba(234, 179, 8, 0.75)', lineWidth: 1.4 },
  solar_farm: { fill: 'rgba(30, 58, 138, 0.52)', stroke: 'rgba(96, 165, 250, 0.6)', lineWidth: 1.2 },
  water_works: { fill: 'rgba(24, 78, 104, 0.62)', stroke: 'rgba(56, 189, 248, 0.72)', lineWidth: 1.4 },
  swimming_pool: { fill: 'rgba(56, 142, 176, 0.72)', stroke: 'rgba(125, 211, 252, 0.72)', lineWidth: 1.3 },
  garden: { fill: 'rgba(64, 116, 62, 0.48)' },
  playground: { fill: 'rgba(168, 128, 72, 0.45)' },
  meadow: { fill: 'rgba(104, 132, 64, 0.32)' },
  farmland: { fill: 'rgba(136, 124, 78, 0.32)' },
  orchard: { fill: 'rgba(74, 112, 58, 0.4)' },
  allotment: { fill: 'rgba(96, 120, 66, 0.36)' },
  scrub: { fill: 'rgba(88, 112, 66, 0.34)' },
  heath: { fill: 'rgba(128, 112, 74, 0.3)' },
  wetland: { fill: 'rgba(54, 92, 86, 0.4)' },
  beach: { fill: 'rgba(206, 184, 128, 0.6)' },
  dune: { fill: 'rgba(194, 170, 116, 0.52)' },
  rock: { fill: 'rgba(130, 128, 122, 0.42)' },
  quarry: { fill: 'rgba(142, 128, 112, 0.46)' },
  landfill: { fill: 'rgba(108, 104, 92, 0.44)' },
  railway: { fill: 'rgba(86, 84, 80, 0.4)' },
  military: { fill: 'rgba(120, 84, 84, 0.34)' },
  religious: { fill: 'rgba(120, 104, 72, 0.3)' },
  education: { fill: 'rgba(122, 108, 72, 0.28)' },
  hospital_grounds: { fill: 'rgba(120, 86, 86, 0.26)' },
  sports: { fill: 'rgba(54, 110, 90, 0.45)' },
  commercial: { fill: 'rgba(104, 94, 98, 0.3)' },
  farmyard: { fill: 'rgba(122, 106, 78, 0.36)' },
  brownfield: { fill: 'rgba(124, 104, 82, 0.36)' },
  greenfield: { fill: 'rgba(92, 124, 72, 0.26)' },
  village_green: { fill: 'rgba(72, 118, 62, 0.4)' },
  recreation: { fill: 'rgba(70, 114, 62, 0.36)' },
  dog_park: { fill: 'rgba(116, 128, 72, 0.42)' },
  nature_reserve: { fill: 'rgba(48, 96, 62, 0.42)' },
  aerodrome: { fill: 'rgba(98, 100, 108, 0.42)' },
  marina: { fill: 'rgba(44, 86, 102, 0.5)' },
};

function traceMapAreaPath(ctx: CanvasRenderingContext2D, area: MapPolygonArea) {
  const poly = area.polygon;
  ctx.beginPath();
  ctx.moveTo(poly[0].x, poly[0].y);
  for (let j = 1; j < poly.length; j++) ctx.lineTo(poly[j].x, poly[j].y);
  ctx.closePath();
  if (area.holes && area.holes.length > 0) {
    for (let hi = 0; hi < area.holes.length; hi++) {
      const h = area.holes[hi];
      if (!h || h.length < 3) continue;
      ctx.moveTo(h[0].x, h[0].y);
      for (let j = 1; j < h.length; j++) ctx.lineTo(h[j].x, h[j].y);
      ctx.closePath();
    }
  }
}

function strokePath(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[]) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.stroke();
}

function strokeSegmentOrCurve(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  pts?: { x: number; y: number }[] | null
) {
  ctx.beginPath();
  if (pts && pts.length > 1) {
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  } else {
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
  }
  ctx.stroke();
}

const visibleRoadsScratch: any[] = [];
const visibleRailsScratch: any[] = [];

export function drawRoads(ctx: CanvasRenderingContext2D, world: GameWorld, v: View, px: number, detail: boolean) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  visibleRoadsScratch.length = 0;
  const minW = 2.4 * px;
  for (let i = 0; i < world.roads.length; i++) {
    const r = world.roads[i];
    if (r.isRoundabout) continue;
    if (r._minX === undefined) {
      const pts = r.curvePoints && r.curvePoints.length > 1 ? r.curvePoints : null;
      if (pts) {
        let mnx = Infinity, mxx = -Infinity, mny = Infinity, mxy = -Infinity;
        for (let j = 0; j < pts.length; j++) {
          const p = pts[j];
          if (p.x < mnx) mnx = p.x;
          if (p.x > mxx) mxx = p.x;
          if (p.y < mny) mny = p.y;
          if (p.y > mxy) mxy = p.y;
        }
        r._minX = mnx; r._maxX = mxx; r._minY = mny; r._maxY = mxy;
      } else {
        r._minX = Math.min(r.x1, r.x2);
        r._maxX = Math.max(r.x1, r.x2);
        r._minY = Math.min(r.y1, r.y2);
        r._maxY = Math.max(r.y1, r.y2);
      }
    }
    const pad = Math.max(r.width, minW);
    if (
      r._maxX! + pad < v.minX ||
      r._minX! - pad > v.maxX ||
      r._maxY! + pad < v.minY ||
      r._minY! - pad > v.maxY
    ) {
      continue;
    }
    visibleRoadsScratch.push(r);
  }

  visibleRoadsScratch.sort((a, b) => (a.layer ?? (a.isBridge ? 1 : 0)) - (b.layer ?? (b.isBridge ? 1 : 0)));

  // Draw each layer band (casing -> surface -> optional centre line) so overpasses cleanly cross above lower roads
  let start = 0;
  while (start < visibleRoadsScratch.length) {
    const bandLayer = visibleRoadsScratch[start].layer ?? (visibleRoadsScratch[start].isBridge ? 1 : 0);
    let end = start + 1;
    while (end < visibleRoadsScratch.length && (visibleRoadsScratch[end].layer ?? (visibleRoadsScratch[end].isBridge ? 1 : 0)) === bandLayer) {
      end++;
    }
    for (let pass = 0; pass < 2; pass++) {
      for (let i = start; i < end; i++) {
        const r = visibleRoadsScratch[i];
        const w = Math.max(r.width, minW);
        const pts = r.curvePoints && r.curvePoints.length > 1 ? r.curvePoints : null;
        if (pass === 0) {
          if (r.isDirt || r.isGravel || surfaceIsUnpaved(r.surface) || w < 6 * px) continue;
          ctx.strokeStyle = bandLayer > 0 ? 'rgba(15, 23, 42, 0.55)' : C.roadAsphaltEdge;
          ctx.lineWidth = w + (bandLayer > 0 ? 4.2 : 3) * px;
          strokeSegmentOrCurve(ctx, r.x1, r.y1, r.x2, r.y2, pts);
        } else {
          ctx.strokeStyle = roadColor(r);
          ctx.lineWidth = w;
          strokeSegmentOrCurve(ctx, r.x1, r.y1, r.x2, r.y2, pts);
        }
      }
      if (pass === 1 && bandLayer === 0 && world.roundabouts) {
        for (const rb of world.roundabouts) {
          if (rb.x + rb.radius < v.minX || rb.x - rb.radius > v.maxX || rb.y + rb.radius < v.minY || rb.y - rb.radius > v.maxY) continue;
          ctx.fillStyle = C.roadAsphalt;
          ctx.beginPath(); ctx.arc(rb.x, rb.y, rb.radius, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = C.bg;
          ctx.beginPath(); ctx.arc(rb.x, rb.y, rb.innerRadius, 0, Math.PI * 2); ctx.fill();
        }
      }
    }
    if (detail) {
      ctx.strokeStyle = C.roadMark;
      ctx.lineWidth = Math.max(1.4 * px, 2);
      ctx.setLineDash([14 * Math.max(px, 1), 12 * Math.max(px, 1)]);
      ctx.beginPath();
      for (let i = start; i < end; i++) {
        const r = visibleRoadsScratch[i];
        if (r.isDirt || r.isGravel || surfaceIsUnpaved(r.surface) || r.width < 40) continue;
        const pts = r.curvePoints && r.curvePoints.length > 1 ? r.curvePoints : null;
        if (pts) {
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j].x, pts[j].y);
        } else {
          ctx.moveTo(r.x1, r.y1);
          ctx.lineTo(r.x2, r.y2);
        }
      }
      ctx.stroke();
      ctx.setLineDash([]);
    }
    start = end;
  }
}

export function drawRails(ctx: CanvasRenderingContext2D, world: GameWorld, v: View, px: number) {
  if (!world.railwayTracks) return;
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';
  visibleRailsScratch.length = 0;
  for (let i = 0; i < world.railwayTracks.length; i++) {
    const t = world.railwayTracks[i] as any;
    if (t._minX === undefined) {
      const pts = t.curvePoints && t.curvePoints.length > 1 ? t.curvePoints : null;
      if (pts) {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (let j = 0; j < pts.length; j++) {
          const p = pts[j];
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
        t._minX = minX; t._maxX = maxX; t._minY = minY; t._maxY = maxY;
      } else {
        t._minX = Math.min(t.x1, t.x2);
        t._maxX = Math.max(t.x1, t.x2);
        t._minY = Math.min(t.y1, t.y2);
        t._maxY = Math.max(t.y1, t.y2);
      }
    }
    if (t._maxX + 30 < v.minX || t._minX - 30 > v.maxX || t._maxY + 30 < v.minY || t._minY - 30 > v.maxY) continue;
    visibleRailsScratch.push(t);
  }
  if (visibleRailsScratch.length === 0) return;

  const drawTrackGroup = (tram: boolean) => {
    const group = visibleRailsScratch.filter((t) => (t.isTram === true) === tram);
    if (group.length === 0) return;
    for (let pass = 0; pass < 2; pass++) {
      if (pass === 0) {
        ctx.strokeStyle = tram ? 'rgba(70, 92, 84, 0.35)' : C.railBed;
        ctx.lineWidth = tram ? Math.max(7, 2 * px) : Math.max(12, 3 * px);
        ctx.setLineDash([]);
      } else {
        ctx.strokeStyle = tram ? 'rgba(148, 196, 176, 0.85)' : C.rail;
        ctx.lineWidth = tram ? Math.max(1.8, 0.85 * px) : Math.max(2.5, 1.2 * px);
        ctx.setLineDash(tram ? [] : [Math.max(10, 5 * px), Math.max(10, 5 * px)]);
      }
      ctx.beginPath();
      for (let i = 0; i < group.length; i++) {
        const t = group[i];
        const pts = t.curvePoints && t.curvePoints.length > 1 ? t.curvePoints : null;
        if (pts) {
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j].x, pts[j].y);
        } else {
          ctx.moveTo(t.x1, t.y1);
          ctx.lineTo(t.x2, t.y2);
        }
      }
      ctx.stroke();
    }
  };
  drawTrackGroup(false);
  drawTrackGroup(true);
  ctx.setLineDash([]);
}

export function drawBuildings(ctx: CanvasRenderingContext2D, world: GameWorld, v: View, px: number) {
  const shadow = px < 4;
  for (const b of world.buildings) {
    if (b.type === 'park_monument') continue;
    if (b.x + b.width < v.minX || b.x > v.maxX || b.y + b.height < v.minY || b.y > v.maxY) continue;
    if (shadow && !(b.polygon && b.polygon.length >= 3)) { ctx.fillStyle = C.buildingShadow; ctx.fillRect(b.x + 3 * px, b.y + 3 * px, b.width, b.height); }
    let fill: string = C.building;
    let edge: string = C.buildingEdge;
    switch (b.type) {
      case 'hospital': fill = 'rgba(122,60,60,0.9)'; edge = '#d9745a'; break;
      case 'police_station': fill = 'rgba(52,70,108,0.92)'; edge = '#6aa7e0'; break;
      case 'fire_station': fill = 'rgba(130,52,40,0.92)'; edge = '#e0583c'; break;
      case 'car_dealership':
      case 'real_estate_agency': fill = 'rgba(120,92,36,0.92)'; edge = C.amberHi; break;
      case 'shopping_mall':
      case 'shop':
      case 'supermarket_store':
      case 'bakery_cafe':
      case 'coffee_bistro':
      case 'fast_food_restaurant':
      case 'pizzeria_restaurant':
      case 'electronics_store':
      case 'sports_store':
      case 'commercial_gallery':
      case 'gas_station_shop':
      case 'tactical_store': fill = 'rgba(78,64,104,0.92)'; edge = '#b99be0'; break;
      case 'railway_station':
      case 'transit_hub': fill = 'rgba(48,84,96,0.92)'; edge = '#6ab0c0'; break;
      case 'railway_platform': fill = 'rgba(60,88,98,0.92)'; edge = '#7fc0cf'; break;
      case 'garage_substation': fill = 'rgba(130,108,42,0.92)'; edge = '#eab308'; break;
      case 'garage_cooperative':
      case 'garage_box':
      case 'garage_workshop':
      case 'garage_gatehouse':
      case 'garage_ramp': fill = 'rgba(96,88,68,0.92)'; edge = '#b4a780'; break;
      case 'gas_station_canopy':
      case 'gas_station_island': fill = 'rgba(112,88,42,0.9)'; edge = '#e0a94a'; break;
      case 'railway_warehouse': fill = 'rgba(78,70,58,0.92)'; edge = '#8f8570'; break;
      case 'railway_crossing_post': fill = 'rgba(128,94,40,0.92)'; edge = C.amberHi; break;
      case 'industrial': fill = 'rgba(78,70,58,0.92)'; edge = '#8f8570'; break;
      case 'school_kindergarten': fill = 'rgba(118,96,46,0.92)'; edge = '#e0b25a'; break;
      case 'sports_stadium': fill = 'rgba(38,92,88,0.92)'; edge = '#5ec9b5'; break;
      case 'cultural_center': fill = 'rgba(96,66,112,0.92)'; edge = '#c59be0'; break;
      case 'commercial':
      case 'business_center':
      case 'office': fill = 'rgba(64,78,98,0.92)'; edge = '#8fa6c6'; break;
      case 'auto_service_center':
      case 'car_wash_station': fill = 'rgba(104,84,52,0.92)'; edge = '#d0a460'; break;
      case 'pharmacy_store': fill = 'rgba(48,96,78,0.92)'; edge = '#5ec99a'; break;
    }
    const poly = b.polygon;
    if (poly && poly.length >= 3) {
      if (shadow) {
        const sOff = 3 * px;
        ctx.fillStyle = C.buildingShadow;
        ctx.beginPath();
        ctx.moveTo(poly[0].x + sOff, poly[0].y + sOff);
        for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x + sOff, poly[i].y + sOff);
        ctx.closePath();
        ctx.fill();
      }
      ctx.beginPath();
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = edge;
      ctx.lineWidth = Math.max(1 * px, 1.2);
      ctx.stroke();
    } else {
      ctx.fillStyle = fill;
      ctx.fillRect(b.x, b.y, b.width, b.height);
      ctx.strokeStyle = edge;
      ctx.lineWidth = Math.max(1 * px, 1.2);
      ctx.strokeRect(b.x, b.y, b.width, b.height);
    }
    if (px < 1.35 && b.entrances && b.entrances.length > 0 && !b.isCanopy) {
      const er = Math.max(2.6, 2.2 * px);
      for (let ei = 0; ei < b.entrances.length; ei++) {
        const ent = b.entrances[ei];
        let ex = typeof ent.x === 'number' && Number.isFinite(ent.x) ? ent.x : NaN;
        let ey = typeof ent.y === 'number' && Number.isFinite(ent.y) ? ent.y : NaN;
        if (!Number.isFinite(ex) || !Number.isFinite(ey)) {
          const ratio = Number.isFinite(ent.offsetRatio) ? ent.offsetRatio : 0.5;
          if (ent.side === 'north') { ex = b.x + b.width * ratio; ey = b.y; }
          else if (ent.side === 'west') { ex = b.x; ey = b.y + b.height * ratio; }
          else if (ent.side === 'east') { ex = b.x + b.width; ey = b.y + b.height * ratio; }
          else { ex = b.x + b.width * ratio; ey = b.y + b.height; }
        }
        ctx.fillStyle = ent.kind === 'main' ? C.amberHi : '#f1f5f9';
        ctx.strokeStyle = '#0f172a';
        ctx.lineWidth = Math.max(0.8, 0.7 * px);
        ctx.beginPath();
        ctx.arc(ex, ey, ent.kind === 'main' ? er * 1.18 : er, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
    }
  }
}

export function drawParkings(ctx: CanvasRenderingContext2D, world: GameWorld, v: View, px: number, label: boolean) {
  for (const p of world.parkings) {
    if (p.x + p.width < v.minX || p.x > v.maxX || p.y + p.height < v.minY || p.y > v.maxY) continue;
    const surface = (p.surface || '').toLowerCase();
    const fill =
      surface === 'grass' || surface === 'ground' || surface === 'dirt' || surface === 'earth'
        ? 'rgba(72,104,64,0.32)'
        : surface === 'gravel' || surface === 'compacted' || surface === 'pebblestones'
          ? 'rgba(112,106,94,0.34)'
          : C.parking;
    if (p.polygon && p.polygon.length >= 3) {
      ctx.beginPath();
      ctx.moveTo(p.polygon[0].x, p.polygon[0].y);
      for (let i = 1; i < p.polygon.length; i++) ctx.lineTo(p.polygon[i].x, p.polygon[i].y);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = C.parkingEdge;
      ctx.lineWidth = Math.max(1 * px, 1.2);
      ctx.stroke();
    } else {
      ctx.fillStyle = fill;
      ctx.fillRect(p.x, p.y, p.width, p.height);
      ctx.strokeStyle = C.parkingEdge;
      ctx.lineWidth = Math.max(1 * px, 1.2);
      ctx.strokeRect(p.x, p.y, p.width, p.height);
    }
    if (label) {
      ctx.fillStyle = C.parkingEdge;
      ctx.font = `700 ${Math.round(18 * px * 1.1)}px ${MAP_FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('P', p.x + p.width / 2, p.y + p.height / 2);
    }
  }
}

export function drawSignals(ctx: CanvasRenderingContext2D, world: GameWorld, v: View, px: number) {
  const r = Math.max(5, 3 * px);
  for (const i of world.intersections) {
    if (i.x < v.minX || i.x > v.maxX || i.y < v.minY || i.y > v.maxY) continue;
    const ph = i.phases?.[i.currentPhaseIndex] || i.phases?.[0];
    const green = ph ? ph.nsState === 'green' || ph.nsState === 'green_flashing' : false;
    ctx.fillStyle = green ? C.signalGreen : C.signalRed;
    ctx.beginPath(); ctx.arc(i.x, i.y, r, 0, Math.PI * 2); ctx.fill();
  }
}

export function drawRoute(ctx: CanvasRenderingContext2D, world: GameWorld, px: number, time: number) {
  const pts = world.gpsPath;
  if (!pts || pts.length < 2) return;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = C.routeGlow; ctx.lineWidth = 11 * px; strokePath(ctx, pts);
  ctx.strokeStyle = C.route; ctx.lineWidth = 5 * px; strokePath(ctx, pts);
  ctx.strokeStyle = '#1a1409'; ctx.lineWidth = 1.6 * px;
  ctx.setLineDash([7 * px, 11 * px]);
  ctx.lineDashOffset = -(time / 40) * px;
  strokePath(ctx, pts);
  ctx.setLineDash([]); ctx.lineDashOffset = 0;
}

/** Destination flag. Drawn in world space but sized in screen pixels. */
export function drawDestination(ctx: CanvasRenderingContext2D, world: GameWorld, px: number, time: number) {
  const d = world.gpsDestination;
  if (!d) return;
  const pulse = (time % 1400) / 1400;
  ctx.save();
  ctx.translate(d.x, d.y);
  ctx.strokeStyle = `rgba(224,171,69,${1 - pulse})`;
  ctx.lineWidth = 2 * px;
  ctx.beginPath(); ctx.arc(0, 0, (10 + pulse * 18) * px, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = C.amberHi; ctx.strokeStyle = '#1a1409'; ctx.lineWidth = 2 * px;
  ctx.beginPath(); ctx.arc(0, 0, 8 * px, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#1a1409';
  ctx.beginPath(); ctx.arc(0, 0, 2.6 * px, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

/** Vehicles at their real footprint; `size` is the minimum on-screen length (px), so they stay visible when zoomed out. */
export function drawTraffic(ctx: CanvasRenderingContext2D, world: GameWorld, v: View, px: number, time: number, size: number) {
  const minL = size * px, minW = size * 0.5 * px;
  for (const veh of world.vehicles) {
    if (veh.isPlayerControlled) continue;
    if (veh.x < v.minX || veh.x > v.maxX || veh.y < v.minY || veh.y > v.maxY) continue;
    const L = Math.max(minL, veh.length || 0), Wd = Math.max(minW, veh.width || 0);
    const crash = isVehicleInAccident(veh);
    const jam = !crash && !veh.isParked && (Math.abs(veh.speed) < 15 || veh.aiState === 'stopping_obstacle');
    ctx.save();
    ctx.translate(veh.x, veh.y);
    if (crash) {
      const p = (time % 1000) / 1000;
      ctx.strokeStyle = `rgba(224,88,60,${0.9 - p * 0.8})`;
      ctx.lineWidth = 1.6 * px;
      ctx.beginPath(); ctx.arc(0, 0, Math.max(8 * px, L * 0.6) + p * 12 * px, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.rotate(veh.angle);
    ctx.fillStyle = crash ? C.accident : jam ? C.trafficJam : veh.isParked ? C.trafficParked : C.traffic;
    ctx.fillRect(-L / 2, -Wd / 2, L, Wd);
    ctx.restore();
  }
}

export function drawPedestrians(ctx: CanvasRenderingContext2D, world: GameWorld, v: View, px: number) {
  ctx.fillStyle = C.pedestrian;
  for (const p of world.pedestrians) {
    if (p.x < v.minX || p.x > v.maxX || p.y < v.minY || p.y > v.maxY) continue;
    ctx.beginPath(); ctx.arc(p.x, p.y, 1.8 * px, 0, Math.PI * 2); ctx.fill();
  }
}

/** Player arrow (amber, dark outline). `px` = world units per screen pixel; `pulse` draws a radar ring. */
/**
 * Heading for the local player's map arrow. In a vehicle `player.angle` is not updated while driving,
 * so the arrow must follow the car's angle (same convention as `remotePlayerMapPos`).
 */
export function playerMapAngle(world: GameWorld, player: Player): number {
  if (player.isInVehicle && player.currentVehicleId) {
    const veh = world.vehicles.find(v => v.id === player.currentVehicleId);
    if (veh) return veh.angle;
  }
  return player.angle;
}

export function drawPlayer(ctx: CanvasRenderingContext2D, player: Player, px: number, time: number, pulse: boolean, rotation = player.angle) {
  ctx.save();
  ctx.translate(player.x, player.y);
  if (pulse) {
    const p = (time % 1800) / 1800;
    ctx.strokeStyle = `rgba(224,171,69,${0.7 - p * 0.7})`;
    ctx.lineWidth = 2 * px;
    ctx.beginPath(); ctx.arc(0, 0, (10 + p * 26) * px, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.rotate(rotation);
  ctx.beginPath();
  ctx.moveTo(11 * px, 0);
  ctx.lineTo(-7 * px, -7 * px);
  ctx.lineTo(-3 * px, 0);
  ctx.lineTo(-7 * px, 7 * px);
  ctx.closePath();
  ctx.fillStyle = C.player; ctx.fill();
  ctx.lineWidth = 1.8 * px; ctx.strokeStyle = C.playerEdge; ctx.lineJoin = 'round'; ctx.stroke();
  ctx.restore();
}

/**
 * World position of another online player on the map: the vehicle they drive (so the marker does not
 * lag behind the car) or their own position on foot / inside a bus saloon.
 */
export function remotePlayerMapPos(world: GameWorld, rp: RemotePlayerState): { x: number; y: number; angle: number } {
  if (rp.isInVehicle && rp.currentVehicleId) {
    const veh = world.vehicles.find(v => v.id === rp.currentVehicleId);
    if (veh) return { x: veh.x, y: veh.y, angle: veh.angle };
  } else if (rp.insideBusId) {
    const bus = world.vehicles.find(v => v.id === rp.insideBusId);
    if (bus) {
      const lx = rp.busLocalX ?? 0, ly = rp.busLocalY ?? 0;
      const cos = Math.cos(bus.angle), sin = Math.sin(bus.angle);
      return { x: bus.x + lx * cos - ly * sin, y: bus.y + lx * sin + ly * cos, angle: bus.angle };
    }
  }
  return { x: rp.x, y: rp.y, angle: rp.angle };
}

/** Other online players: green arrows (the local player stays amber). */
export function drawRemotePlayers(
  ctx: CanvasRenderingContext2D, world: GameWorld, remotes: RemotePlayerState[], view: View, px: number
) {
  for (let i = 0; i < remotes.length; i++) {
    const rp = remotes[i];
    const pos = remotePlayerMapPos(world, rp);
    const m = 40 * px;
    if (pos.x < view.minX - m || pos.x > view.maxX + m || pos.y < view.minY - m || pos.y > view.maxY + m) continue;
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(pos.angle);
    ctx.beginPath();
    ctx.moveTo(10 * px, 0);
    ctx.lineTo(-6.5 * px, -6.5 * px);
    ctx.lineTo(-2.5 * px, 0);
    ctx.lineTo(-6.5 * px, 6.5 * px);
    ctx.closePath();
    ctx.fillStyle = C.remotePlayer; ctx.fill();
    ctx.lineWidth = 1.8 * px; ctx.strokeStyle = C.remotePlayerEdge; ctx.lineJoin = 'round'; ctx.stroke();
    ctx.restore();
  }
}

/** Terrain + water + parks for the big map. */
export function drawTerrain(ctx: CanvasRenderingContext2D, world: GameWorld, px: number, includeBuiltin = true) {
  if (!includeBuiltin) {
    // Any map other than Flatbody: plain ground exactly the size of the world, with real polygon layers and a border.
    ctx.fillStyle = C.bg; ctx.fillRect(-2000, -2000, world.width + 4000, world.height + 4000);
    ctx.fillStyle = C.steppe; ctx.fillRect(0, 0, world.width, world.height);
    drawMapAreasOnMap(ctx, world, px);
    ctx.strokeStyle = 'rgba(255,255,255,0.18)'; ctx.lineWidth = Math.max(2, 2 * px);
    ctx.strokeRect(0, 0, world.width, world.height);
    return;
  }
  const minX = -4000, minY = -5000;
  const W = Math.max(56000, world.width + 4000), H = Math.max(35000, world.height + 5000);
  ctx.fillStyle = C.bg; ctx.fillRect(minX, minY, W, H);
  ctx.fillStyle = C.forestDeep; ctx.fillRect(minX, minY, W, 8400);
  ctx.fillStyle = C.forest; ctx.fillRect(minX, 0, 8200, 8800);
  ctx.fillStyle = C.park; ctx.fillRect(3800, 3400, 4400, 5000);
  ctx.fillStyle = C.steppe; ctx.fillRect(8000, 3400, W - 12000, 9600);
  ctx.fillStyle = C.badlands; ctx.fillRect(minX, 13500, W, H - 18500);
  ctx.fillStyle = C.water; ctx.fillRect(17000, 7200, 18000, 1100);

  // parks and ponds of the city core
  ctx.fillStyle = 'rgba(70,110,60,0.38)';
  ctx.fillRect(3700, 2100, 1400, 1400);
  ctx.fillStyle = C.water; ctx.strokeStyle = C.waterLine; ctx.lineWidth = Math.max(2, 1.5 * px);
  ctx.beginPath(); ctx.arc(600, 600, 190, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.arc(4400, 2800, 42, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

  if (RIVER_WAYPOINTS.length > 1) {
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    ctx.strokeStyle = C.water; ctx.lineWidth = 140; strokePath(ctx, RIVER_WAYPOINTS);
    ctx.strokeStyle = C.waterLine; ctx.lineWidth = Math.max(10, 2 * px); strokePath(ctx, RIVER_WAYPOINTS);
  }

  drawMapAreasOnMap(ctx, world, px);
  ctx.strokeStyle = 'rgba(255,255,255,0.08)'; ctx.lineWidth = Math.max(2, 2 * px);
  ctx.strokeRect(minX, minY, W, H);
}

function drawMapAreasOnMap(ctx: CanvasRenderingContext2D, world: GameWorld, px: number) {
  const areas = world.mapAreas;
  if (!areas || areas.length === 0) return;
  for (let i = 0; i < areas.length; i++) {
    const a = areas[i];
    if (!a.polygon || a.polygon.length < 3) continue;
    const style = MAP_AREA_STYLES[a.kind] || MAP_AREA_STYLES.grass;
    traceMapAreaPath(ctx, a);
    ctx.fillStyle = a.color || style.fill;
    ctx.fill('evenodd');
    if (style.stroke) {
      const lw = style.lineWidth ?? 1.2;
      ctx.strokeStyle = style.stroke;
      ctx.lineWidth = Math.max(lw, lw * px);
      ctx.stroke();
    }
  }
}

const LABEL_STYLES: Record<MapLabel['kind'], { color: string; weight: number; alpha: number }> = {
  place: { color: '#f0d9a8', weight: 700, alpha: 0.95 },
  water: { color: '#8ec5da', weight: 600, alpha: 0.9 },
  area: { color: '#a9c79a', weight: 600, alpha: 0.78 },
  road: { color: '#c9c5ba', weight: 600, alpha: 0.78 },
  rail: { color: '#b9b4a8', weight: 600, alpha: 0.72 },
  building: { color: '#b5b1a6', weight: 600, alpha: 0.8 },
};
const LABEL_KIND_ORDER: Record<MapLabel['kind'], number> = {
  place: 0, water: 1, area: 2, road: 3, rail: 4, building: 5,
};

/** Draws OSM/Overture place, road, water and building names in world space (kept at a readable screen size). */
export function drawMapLabels(
  ctx: CanvasRenderingContext2D,
  world: GameWorld,
  v: View,
  px: number,
  zoom: number,
  opts?: { maxLabels?: number }
) {
  const labels = world.mapLabels;
  if (!labels || labels.length === 0) return;
  const maxLabels = opts?.maxLabels ?? 160;
  if (maxLabels <= 0) return;
  const candidates: MapLabel[] = [];
  for (let i = 0; i < labels.length; i++) {
    const l = labels[i];
    if (!l || !l.text) continue;
    if ((l.minZoom ?? 0.25) > zoom) continue;
    if (l.x < v.minX || l.x > v.maxX || l.y < v.minY || l.y > v.maxY) continue;
    candidates.push(l);
  }
  if (candidates.length === 0) return;
  candidates.sort((a, b) => (LABEL_KIND_ORDER[a.kind] ?? 9) - (LABEL_KIND_ORDER[b.kind] ?? 9));
  const placed: Array<{ x0: number; y0: number; x1: number; y1: number }> = [];
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  let drawn = 0;
  for (const l of candidates) {
    if (drawn >= maxLabels) break;
    const style = LABEL_STYLES[l.kind] || LABEL_STYLES.area;
    const screenSize = Math.max(8, Math.min(22, l.size ?? 11));
    const worldFont = screenSize * px;
    ctx.font = `${style.weight} ${worldFont}px ${MAP_FONT}`;
    const angle = l.angle ?? 0;
    const wWorld = ctx.measureText(l.text).width;
    const hWorld = worldFont * 1.2;
    const cos = Math.abs(Math.cos(angle));
    const sin = Math.abs(Math.sin(angle));
    const bw = (wWorld * cos + hWorld * sin) * 0.5;
    const bh = (wWorld * sin + hWorld * cos) * 0.5;
    const pad = worldFont * 0.3;
    const box = { x0: l.x - bw - pad, y0: l.y - bh - pad, x1: l.x + bw + pad, y1: l.y + bh + pad };
    if (placed.some((p) => box.x0 < p.x1 && box.x1 > p.x0 && box.y0 < p.y1 && box.y1 > p.y0)) continue;
    placed.push(box);
    ctx.save();
    ctx.translate(l.x, l.y);
    if (angle) ctx.rotate(angle);
    ctx.globalAlpha = style.alpha;
    ctx.lineWidth = Math.max(1.4, worldFont * 0.22);
    ctx.strokeStyle = 'rgba(11,12,14,0.82)';
    ctx.strokeText(l.text, 0, 0);
    ctx.fillStyle = style.color;
    ctx.fillText(l.text, 0, 0);
    ctx.restore();
    drawn++;
  }
  ctx.restore();
}

/** Draws high-voltage and minor overhead power lines on minimap & fullscreen map. */
export function drawPowerLines(ctx: CanvasRenderingContext2D, world: GameWorld, v: View, px: number) {
  const lines = world.powerLines;
  if (!lines || lines.length === 0) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let pass = 0; pass < 2; pass++) {
    const wantTrans = pass === 0;
    ctx.strokeStyle = wantTrans ? 'rgba(234, 179, 8, 0.58)' : 'rgba(234, 179, 8, 0.32)';
    ctx.lineWidth = wantTrans ? Math.max(1.6, 1.3 * px) : Math.max(1.0, 0.85 * px);
    ctx.setLineDash(wantTrans ? [10 * Math.max(px, 1), 6 * Math.max(px, 1)] : [5 * Math.max(px, 1), 5 * Math.max(px, 1)]);
    ctx.beginPath();
    for (let i = 0; i < lines.length; i++) {
      const pl = lines[i];
      if ((pl.kind === 'transmission') !== wantTrans) continue;
      const pts = pl.points;
      if (!pts || pts.length < 2) continue;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (let j = 0; j < pts.length; j++) {
        const p = pts[j];
        if (p.x < minX) minX = p.x;
        if (p.x > maxX) maxX = p.x;
        if (p.y < minY) minY = p.y;
        if (p.y > maxY) maxY = p.y;
      }
      if (maxX < v.minX || minX > v.maxX || maxY < v.minY || minY > v.maxY) continue;
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j].x, pts[j].y);
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
}

/** Draws water, hot-water & utility pipelines (solid surface/bridge, dashed underground) on minimap & fullscreen map. */
export function drawWaterPipelines(ctx: CanvasRenderingContext2D, world: GameWorld, v: View, px: number) {
  const pipes = world.waterPipelines;
  if (!pipes || pipes.length === 0) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 0; i < pipes.length; i++) {
    const wp = pipes[i];
    const pts = wp.points;
    if (!pts || pts.length < 2) continue;
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let j = 0; j < pts.length; j++) {
      const p = pts[j];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    if (maxX < v.minX || minX > v.maxX || maxY < v.minY || minY > v.maxY) continue;

    const isHeat = wp.substance === 'hot_water' || wp.substance === 'steam';
    const isSewage = wp.substance === 'sewage';
    const isUnder = wp.kind === 'underground';

    ctx.strokeStyle = isHeat
      ? isUnder ? 'rgba(249, 115, 22, 0.45)' : 'rgba(249, 115, 22, 0.78)'
      : isSewage
        ? isUnder ? 'rgba(180, 128, 60, 0.42)' : 'rgba(180, 128, 60, 0.72)'
        : isUnder ? 'rgba(56, 189, 248, 0.42)' : 'rgba(56, 189, 248, 0.80)';
    ctx.lineWidth = wp.kind === 'overhead' ? Math.max(2.0, 1.5 * px) : Math.max(1.3, 1.0 * px);
    ctx.setLineDash(isUnder ? [6 * Math.max(px, 1), 5 * Math.max(px, 1)] : []);

    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let j = 1; j < pts.length; j++) ctx.lineTo(pts[j].x, pts[j].y);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.restore();
}

/** Vector glyph for a landmark, centred at (0,0), `s` = half-size in screen px. Never uses emoji. */
export function drawGlyph(ctx: CanvasRenderingContext2D, key: LandmarkIconKey, s: number) {
  ctx.save();
  ctx.lineWidth = Math.max(1.4, s * 0.2);
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.strokeStyle = '#141416'; ctx.fillStyle = '#141416';
  switch (key) {
    case 'hospital': {
      const a = s * 0.28, b = s * 0.78;
      ctx.fillRect(-a, -b, a * 2, b * 2); ctx.fillRect(-b, -a, b * 2, a * 2); break;
    }
    case 'fuel': {
      ctx.strokeRect(-s * 0.4, -s * 0.7, s * 0.6, s * 1.4);
      ctx.beginPath(); ctx.moveTo(s * 0.2, -s * 0.2); ctx.lineTo(s * 0.62, -s * 0.2); ctx.lineTo(s * 0.62, s * 0.4); ctx.stroke(); break;
    }
    case 'police': {
      ctx.beginPath(); ctx.moveTo(0, -s * 0.8); ctx.lineTo(s * 0.65, -s * 0.45); ctx.lineTo(s * 0.5, s * 0.35); ctx.lineTo(0, s * 0.8);
      ctx.lineTo(-s * 0.5, s * 0.35); ctx.lineTo(-s * 0.65, -s * 0.45); ctx.closePath(); ctx.stroke(); break;
    }
    case 'fire': {
      ctx.beginPath(); ctx.moveTo(0, -s * 0.85); ctx.quadraticCurveTo(s * 0.8, 0, s * 0.45, s * 0.7);
      ctx.quadraticCurveTo(0, s * 0.95, -s * 0.45, s * 0.7); ctx.quadraticCurveTo(-s * 0.8, 0, 0, -s * 0.85); ctx.fill(); break;
    }
    case 'car': {
      ctx.fillRect(-s * 0.8, -s * 0.1, s * 1.6, s * 0.5); ctx.fillRect(-s * 0.45, -s * 0.5, s * 0.9, s * 0.4); break;
    }
    case 'garage': {
      ctx.beginPath(); ctx.moveTo(-s * 0.6, s * 0.6); ctx.lineTo(s * 0.35, -s * 0.35); ctx.stroke();
      ctx.beginPath(); ctx.arc(s * 0.45, -s * 0.45, s * 0.3, 0, Math.PI * 2); ctx.stroke(); break;
    }
    case 'nature': {
      ctx.beginPath(); ctx.moveTo(0, -s * 0.85); ctx.lineTo(s * 0.62, s * 0.3); ctx.lineTo(-s * 0.62, s * 0.3); ctx.closePath(); ctx.fill();
      ctx.fillRect(-s * 0.12, s * 0.3, s * 0.24, s * 0.4); break;
    }
    case 'mountain': {
      ctx.beginPath(); ctx.moveTo(-s * 0.85, s * 0.6); ctx.lineTo(-s * 0.2, -s * 0.6); ctx.lineTo(s * 0.25, s * 0.15); ctx.lineTo(s * 0.5, -s * 0.2); ctx.lineTo(s * 0.9, s * 0.6); ctx.closePath(); ctx.fill(); break;
    }
    case 'pharmacy': {
      ctx.strokeRect(-s * 0.6, -s * 0.15, s * 1.2, s * 0.85);
      ctx.beginPath(); ctx.arc(0, -s * 0.15, s * 0.32, Math.PI, 0); ctx.stroke(); break;
    }
    case 'industrial': {
      ctx.fillRect(-s * 0.75, -s * 0.1, s * 1.5, s * 0.8);
      ctx.fillRect(-s * 0.6, -s * 0.7, s * 0.28, s * 0.6); break;
    }
    case 'agency': {
      ctx.strokeRect(-s * 0.5, -s * 0.1, s, s * 0.75);
      ctx.beginPath(); ctx.moveTo(-s * 0.65, -s * 0.1); ctx.lineTo(0, -s * 0.7); ctx.lineTo(s * 0.65, -s * 0.1); ctx.stroke(); break;
    }
    case 'train': {
      ctx.beginPath(); ctx.moveTo(-s * 0.45, -s * 0.7); ctx.lineTo(-s * 0.45, s * 0.7); ctx.moveTo(s * 0.45, -s * 0.7); ctx.lineTo(s * 0.45, s * 0.7);
      for (const y of [-0.35, 0, 0.35]) { ctx.moveTo(-s * 0.7, s * y); ctx.lineTo(s * 0.7, s * y); }
      ctx.stroke(); break;
    }
    case 'power': {
      ctx.beginPath();
      ctx.moveTo(s * 0.15, -s * 0.85);
      ctx.lineTo(-s * 0.48, s * 0.08);
      ctx.lineTo(s * 0.05, s * 0.08);
      ctx.lineTo(-s * 0.18, s * 0.85);
      ctx.lineTo(s * 0.48, -s * 0.08);
      ctx.lineTo(-s * 0.05, -s * 0.08);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'water': {
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.85);
      ctx.quadraticCurveTo(s * 0.72, s * 0.08, s * 0.48, s * 0.56);
      ctx.arc(0, s * 0.34, s * 0.52, 0.25, Math.PI - 0.25, false);
      ctx.quadraticCurveTo(-s * 0.72, s * 0.08, 0, -s * 0.85);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case 'worship': {
      ctx.fillRect(-s * 0.45, -s * 0.05, s * 0.9, s * 0.75);
      ctx.beginPath(); ctx.moveTo(-s * 0.45, -s * 0.05); ctx.lineTo(0, -s * 0.55); ctx.lineTo(s * 0.45, -s * 0.05); ctx.closePath(); ctx.fill();
      ctx.fillRect(-s * 0.1, -s * 0.88, s * 0.2, s * 0.36);
      ctx.fillRect(-s * 0.28, -s * 0.75, s * 0.56, s * 0.15);
      break;
    }
    case 'education': {
      ctx.beginPath(); ctx.moveTo(0, -s * 0.72); ctx.lineTo(s * 0.85, -s * 0.28); ctx.lineTo(0, s * 0.14); ctx.lineTo(-s * 0.85, -s * 0.28); ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-s * 0.38, s * 0.02); ctx.lineTo(-s * 0.38, s * 0.45);
      ctx.quadraticCurveTo(0, s * 0.78, s * 0.38, s * 0.45); ctx.lineTo(s * 0.38, s * 0.02);
      ctx.stroke();
      ctx.beginPath(); ctx.moveTo(s * 0.72, -s * 0.2); ctx.lineTo(s * 0.72, s * 0.38); ctx.stroke();
      break;
    }
    case 'sport': {
      ctx.fillRect(-s * 0.5, -s * 0.12, s * 1.0, s * 0.24);
      ctx.fillRect(-s * 0.78, -s * 0.45, s * 0.24, s * 0.9);
      ctx.fillRect(s * 0.54, -s * 0.45, s * 0.24, s * 0.9);
      break;
    }
    case 'culture':
    case 'theatre': {
      ctx.strokeRect(-s * 0.5, -s * 0.65, s, s * 1.3);
      ctx.beginPath(); ctx.arc(0, s * 0.1, s * 0.3, 0.15 * Math.PI, 0.85 * Math.PI); ctx.stroke();
      ctx.beginPath();
      ctx.arc(-s * 0.2, -s * 0.28, s * 0.09, 0, Math.PI * 2);
      ctx.arc(s * 0.2, -s * 0.28, s * 0.09, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'parking': {
      ctx.lineWidth = Math.max(1.6, s * 0.24);
      ctx.beginPath();
      ctx.moveTo(-s * 0.32, -s * 0.55); ctx.lineTo(-s * 0.32, s * 0.55);
      ctx.moveTo(-s * 0.32, -s * 0.55); ctx.lineTo(s * 0.08, -s * 0.55);
      ctx.arc(s * 0.08, -s * 0.2, s * 0.35, -Math.PI / 2, Math.PI / 2);
      ctx.lineTo(-s * 0.32, s * 0.15);
      ctx.stroke();
      break;
    }
    case 'food': {
      ctx.beginPath();
      ctx.moveTo(-s * 0.45, -s * 0.8); ctx.lineTo(-s * 0.45, -s * 0.15);
      ctx.moveTo(-s * 0.25, -s * 0.8); ctx.lineTo(-s * 0.25, -s * 0.15);
      ctx.quadraticCurveTo(-s * 0.35, -s * 0.02, -s * 0.35, s * 0.12);
      ctx.lineTo(-s * 0.35, s * 0.8);
      ctx.moveTo(s * 0.35, -s * 0.8); ctx.lineTo(s * 0.35, s * 0.8);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(s * 0.35, -s * 0.8);
      ctx.quadraticCurveTo(s * 0.68, -s * 0.55, s * 0.35, -s * 0.05);
      ctx.closePath(); ctx.fill();
      break;
    }
    case 'cafe': {
      ctx.beginPath();
      ctx.moveTo(-s * 0.55, -s * 0.3); ctx.lineTo(-s * 0.42, s * 0.45);
      ctx.lineTo(s * 0.22, s * 0.45); ctx.lineTo(s * 0.35, -s * 0.3); ctx.closePath();
      ctx.stroke();
      ctx.beginPath(); ctx.arc(s * 0.4, 0.02, s * 0.26, -Math.PI * 0.45, Math.PI * 0.45); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(-s * 0.72, s * 0.68); ctx.lineTo(s * 0.55, s * 0.68); ctx.stroke();
      break;
    }
    case 'hotel': {
      ctx.fillRect(-s * 0.8, -s * 0.05, s * 1.6, s * 0.5);
      ctx.fillRect(-s * 0.8, -s * 0.5, s * 0.18, s * 0.6);
      ctx.fillRect(-s * 0.45, -s * 0.35, s * 0.45, s * 0.3);
      break;
    }
    case 'bank':
    case 'museum': {
      ctx.beginPath(); ctx.moveTo(-s * 0.78, -s * 0.38); ctx.lineTo(0, -s * 0.8); ctx.lineTo(s * 0.78, -s * 0.38); ctx.closePath(); ctx.fill();
      for (const x of [-0.5, 0, 0.5]) ctx.fillRect(s * x - s * 0.08, -s * 0.28, s * 0.16, s * 0.6);
      ctx.fillRect(-s * 0.78, s * 0.4, s * 1.56, s * 0.18);
      break;
    }
    case 'post': {
      ctx.strokeRect(-s * 0.75, -s * 0.5, s * 1.5, s * 1.0);
      ctx.beginPath(); ctx.moveTo(-s * 0.75, -s * 0.5); ctx.lineTo(0, s * 0.08); ctx.lineTo(s * 0.75, -s * 0.5); ctx.stroke();
      break;
    }
    case 'library': {
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.5);
      ctx.quadraticCurveTo(-s * 0.45, -s * 0.72, -s * 0.8, -s * 0.45);
      ctx.lineTo(-s * 0.8, s * 0.45);
      ctx.quadraticCurveTo(-s * 0.45, s * 0.22, 0, s * 0.5);
      ctx.quadraticCurveTo(s * 0.45, s * 0.22, s * 0.8, s * 0.45);
      ctx.lineTo(s * 0.8, -s * 0.45);
      ctx.quadraticCurveTo(s * 0.45, -s * 0.72, 0, -s * 0.5);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -s * 0.5); ctx.lineTo(0, s * 0.5); ctx.stroke();
      break;
    }
    case 'cinema': {
      ctx.strokeRect(-s * 0.75, -s * 0.55, s * 1.5, s * 1.1);
      ctx.beginPath(); ctx.moveTo(-s * 0.2, -s * 0.25); ctx.lineTo(s * 0.35, 0); ctx.lineTo(-s * 0.2, s * 0.25); ctx.closePath(); ctx.fill();
      break;
    }
    case 'attraction': {
      ctx.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 === 0 ? s * 0.85 : s * 0.38;
        const a = -Math.PI / 2 + (i * Math.PI) / 5;
        const px = Math.cos(a) * r, py = Math.sin(a) * r;
        if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      ctx.closePath(); ctx.fill();
      break;
    }
    case 'viewpoint': {
      ctx.beginPath();
      ctx.moveTo(-s * 0.85, 0);
      ctx.quadraticCurveTo(0, -s * 0.75, s * 0.85, 0);
      ctx.quadraticCurveTo(0, s * 0.75, -s * 0.85, 0);
      ctx.closePath(); ctx.stroke();
      ctx.beginPath(); ctx.arc(0, 0, s * 0.28, 0, Math.PI * 2); ctx.fill();
      break;
    }
    case 'camp': {
      ctx.beginPath(); ctx.moveTo(0, -s * 0.72); ctx.lineTo(s * 0.85, s * 0.6); ctx.lineTo(-s * 0.85, s * 0.6); ctx.closePath(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, -s * 0.05); ctx.lineTo(0, s * 0.6); ctx.stroke();
      break;
    }
    case 'picnic': {
      ctx.fillRect(-s * 0.8, -s * 0.25, s * 1.6, s * 0.18);
      ctx.beginPath();
      ctx.moveTo(-s * 0.55, -s * 0.1); ctx.lineTo(-s * 0.7, s * 0.55);
      ctx.moveTo(s * 0.55, -s * 0.1); ctx.lineTo(s * 0.7, s * 0.55);
      ctx.stroke();
      break;
    }
    case 'toilets': {
      ctx.font = `700 ${Math.round(s * 1.15)}px ${MAP_FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('WC', 0, s * 0.05);
      break;
    }
    case 'veterinary': {
      ctx.beginPath(); ctx.ellipse(0, s * 0.28, s * 0.42, s * 0.34, 0, 0, Math.PI * 2); ctx.fill();
      for (const [dx, dy] of [[-0.52, -0.18], [-0.2, -0.55], [0.2, -0.55], [0.52, -0.18]]) {
        ctx.beginPath(); ctx.ellipse(s * dx, s * dy, s * 0.16, s * 0.22, 0, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'dentist': {
      ctx.beginPath();
      ctx.moveTo(-s * 0.55, -s * 0.55);
      ctx.quadraticCurveTo(0, -s * 0.85, s * 0.55, -s * 0.55);
      ctx.quadraticCurveTo(s * 0.65, -s * 0.05, s * 0.42, s * 0.6);
      ctx.quadraticCurveTo(s * 0.15, s * 0.3, 0, s * 0.08);
      ctx.quadraticCurveTo(-s * 0.15, s * 0.3, -s * 0.42, s * 0.6);
      ctx.quadraticCurveTo(-s * 0.65, -s * 0.05, -s * 0.55, -s * 0.55);
      ctx.closePath(); ctx.fill();
      break;
    }
    case 'bus': {
      ctx.strokeRect(-s * 0.55, -s * 0.75, s * 1.1, s * 1.5);
      ctx.fillRect(-s * 0.38, -s * 0.5, s * 0.76, s * 0.45);
      ctx.beginPath();
      ctx.arc(-s * 0.32, s * 0.45, s * 0.13, 0, Math.PI * 2);
      ctx.arc(s * 0.32, s * 0.45, s * 0.13, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case 'airport': {
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.85);
      ctx.lineTo(s * 0.2, -s * 0.15);
      ctx.lineTo(s * 0.85, s * 0.2); ctx.lineTo(s * 0.85, s * 0.4);
      ctx.lineTo(s * 0.18, s * 0.2); ctx.lineTo(s * 0.15, s * 0.65);
      ctx.lineTo(s * 0.4, s * 0.85); ctx.lineTo(s * 0.4, s * 0.98);
      ctx.lineTo(0, s * 0.85);
      ctx.lineTo(-s * 0.4, s * 0.98); ctx.lineTo(-s * 0.4, s * 0.85);
      ctx.lineTo(-s * 0.15, s * 0.65); ctx.lineTo(-s * 0.18, s * 0.2);
      ctx.lineTo(-s * 0.85, s * 0.4); ctx.lineTo(-s * 0.85, s * 0.2);
      ctx.lineTo(-s * 0.2, -s * 0.15);
      ctx.closePath(); ctx.fill();
      break;
    }
    case 'office': {
      ctx.strokeRect(-s * 0.55, -s * 0.75, s * 1.1, s * 1.5);
      for (const y of [-0.38, 0.02, 0.42]) {
        ctx.beginPath(); ctx.moveTo(-s * 0.3, s * y); ctx.lineTo(s * 0.3, s * y); ctx.stroke();
      }
      break;
    }
    case 'shop':
    case 'mall': {
      ctx.strokeRect(-s * 0.75, -s * 0.2, s * 1.5, s * 0.9);
      ctx.beginPath();
      ctx.moveTo(-s * 0.88, -s * 0.2); ctx.lineTo(-s * 0.65, -s * 0.65);
      ctx.lineTo(s * 0.65, -s * 0.65); ctx.lineTo(s * 0.88, -s * 0.2);
      ctx.closePath(); ctx.fill();
      break;
    }
    case 'playground': {
      ctx.beginPath();
      ctx.moveTo(-s * 0.55, -s * 0.7); ctx.lineTo(s * 0.55, -s * 0.7);
      ctx.lineTo(s * 0.8, s * 0.6); ctx.moveTo(s * 0.55, -s * 0.7); ctx.lineTo(-s * 0.8, s * 0.6);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-s * 0.12, -s * 0.65); ctx.lineTo(-s * 0.12, s * 0.15);
      ctx.moveTo(s * 0.12, -s * 0.65); ctx.lineTo(s * 0.12, s * 0.15);
      ctx.stroke();
      ctx.fillRect(-s * 0.32, s * 0.15, s * 0.64, s * 0.16);
      break;
    }
    case 'monument': {
      ctx.beginPath(); ctx.moveTo(0, -s * 0.85); ctx.lineTo(s * 0.2, s * 0.3); ctx.lineTo(-s * 0.2, s * 0.3); ctx.closePath(); ctx.fill();
      ctx.fillRect(-s * 0.45, s * 0.3, s * 0.9, s * 0.25);
      break;
    }
    case 'information': {
      ctx.beginPath(); ctx.arc(0, 0, s * 0.78, 0, Math.PI * 2); ctx.stroke();
      ctx.font = `700 ${Math.round(s * 1.25)}px ${MAP_FONT}`;
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('i', 0, s * 0.06);
      break;
    }
    case 'beach': {
      ctx.beginPath(); ctx.arc(0, -s * 0.2, s * 0.75, Math.PI, 0); ctx.closePath(); ctx.fill();
      ctx.beginPath();
      ctx.moveTo(0, -s * 0.2); ctx.lineTo(0, s * 0.65);
      ctx.moveTo(0, s * 0.65); ctx.quadraticCurveTo(s * 0.25, s * 0.8, s * 0.35, s * 0.55);
      ctx.stroke();
      break;
    }
    case 'swimming': {
      ctx.lineWidth = Math.max(1.6, s * 0.22);
      for (const y of [-0.35, 0.05, 0.45]) {
        ctx.beginPath();
        ctx.moveTo(-s * 0.8, s * y);
        ctx.quadraticCurveTo(-s * 0.4, s * y - s * 0.25, 0, s * y);
        ctx.quadraticCurveTo(s * 0.4, s * y + s * 0.25, s * 0.8, s * y);
        ctx.stroke();
      }
      break;
    }
    case 'market': {
      ctx.beginPath();
      ctx.moveTo(-s * 0.8, -s * 0.42); ctx.lineTo(-s * 0.55, -s * 0.75);
      ctx.lineTo(s * 0.55, -s * 0.75); ctx.lineTo(s * 0.8, -s * 0.42);
      ctx.closePath(); ctx.fill();
      ctx.fillRect(-s * 0.68, -s * 0.3, s * 1.36, s * 0.16);
      ctx.beginPath();
      ctx.moveTo(-s * 0.62, -s * 0.14); ctx.lineTo(-s * 0.62, s * 0.5);
      ctx.moveTo(s * 0.62, -s * 0.14); ctx.lineTo(s * 0.62, s * 0.5);
      ctx.stroke();
      ctx.fillRect(-s * 0.72, s * 0.5, s * 1.44, s * 0.16);
      break;
    }
    default: {
      ctx.beginPath(); ctx.arc(0, 0, s * 0.38, 0, Math.PI * 2); ctx.fill();
    }
  }
  ctx.restore();
}

/** Round marker pin in screen space. */
export function drawPin(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, key: LandmarkIconKey, active: boolean) {
  ctx.save();
  ctx.translate(x, y);
  if (active) {
    ctx.strokeStyle = C.amberHi; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, r + 4, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = active ? '#ffffff' : 'rgba(10,10,12,0.9)'; ctx.lineWidth = 1.8; ctx.stroke();
  if (r >= 7) drawGlyph(ctx, key, r * 0.58);
  ctx.restore();
}
