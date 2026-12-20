/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { GameWorld, Player } from '../types';
import type { RemotePlayerState } from '../onlineSystem';
import { isVehicleInAccident } from '../navigation';
import { RIVER_WAYPOINTS } from '../riverSystem';
import { MAP_COLORS as C, MAP_FONT } from './mapTheme';
import type { LandmarkIconKey } from './landmarks';

/** World-space rectangle that is currently visible (used for culling). */
export interface View { minX: number; maxX: number; minY: number; maxY: number }

/** `px` below = size of one screen pixel in world units (1 / scale). */

const roadColor = (r: { isDirt?: boolean; isGravel?: boolean }) =>
  r.isDirt ? C.roadDirt : r.isGravel ? C.roadGravel : C.roadAsphalt;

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

  // pass 1: casing, pass 2: surface (keeps junctions clean)
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < visibleRoadsScratch.length; i++) {
      const r = visibleRoadsScratch[i];
      const w = Math.max(r.width, minW);
      const pts = r.curvePoints && r.curvePoints.length > 1 ? r.curvePoints : null;
      if (pass === 0) {
        if (r.isDirt || r.isGravel || w < 6 * px) continue;
        ctx.strokeStyle = C.roadAsphaltEdge;
        ctx.lineWidth = w + 3 * px;
        strokeSegmentOrCurve(ctx, r.x1, r.y1, r.x2, r.y2, pts);
      } else {
        ctx.strokeStyle = roadColor(r);
        ctx.lineWidth = w;
        strokeSegmentOrCurve(ctx, r.x1, r.y1, r.x2, r.y2, pts);
      }
    }
    if (pass === 1 && world.roundabouts) {
      for (const rb of world.roundabouts) {
        if (rb.x + rb.radius < v.minX || rb.x - rb.radius > v.maxX || rb.y + rb.radius < v.minY || rb.y - rb.radius > v.maxY) continue;
        ctx.fillStyle = C.roadAsphalt;
        ctx.beginPath(); ctx.arc(rb.x, rb.y, rb.radius, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = C.bg;
        ctx.beginPath(); ctx.arc(rb.x, rb.y, rb.innerRadius, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
  if (!detail) return;
  // centre lines on wide asphalt roads
  ctx.strokeStyle = C.roadMark;
  ctx.lineWidth = Math.max(1.4 * px, 2);
  ctx.setLineDash([14 * Math.max(px, 1), 12 * Math.max(px, 1)]);
  ctx.beginPath();
  for (let i = 0; i < visibleRoadsScratch.length; i++) {
    const r = visibleRoadsScratch[i];
    if (r.isDirt || r.isGravel || r.width < 40) continue;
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

  for (let pass = 0; pass < 2; pass++) {
    if (pass === 0) {
      ctx.strokeStyle = C.railBed;
      ctx.lineWidth = Math.max(12, 3 * px);
      ctx.setLineDash([]);
    } else {
      ctx.strokeStyle = C.rail;
      ctx.lineWidth = Math.max(2.5, 1.2 * px);
      ctx.setLineDash([Math.max(10, 5 * px), Math.max(10, 5 * px)]);
    }
    ctx.beginPath();
    for (let i = 0; i < visibleRailsScratch.length; i++) {
      const t = visibleRailsScratch[i];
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
  ctx.setLineDash([]);
}

export function drawBuildings(ctx: CanvasRenderingContext2D, world: GameWorld, v: View, px: number) {
  const shadow = px < 4;
  for (const b of world.buildings) {
    if (b.type === 'park_monument') continue;
    if (b.x + b.width < v.minX || b.x > v.maxX || b.y + b.height < v.minY || b.y > v.maxY) continue;
    if (shadow) { ctx.fillStyle = C.buildingShadow; ctx.fillRect(b.x + 3 * px, b.y + 3 * px, b.width, b.height); }
    let fill: string = C.building;
    let edge: string = C.buildingEdge;
    switch (b.type) {
      case 'hospital': fill = 'rgba(122,60,60,0.9)'; edge = '#d9745a'; break;
      case 'police_station': fill = 'rgba(52,70,108,0.92)'; edge = '#6aa7e0'; break;
      case 'fire_station': fill = 'rgba(130,52,40,0.92)'; edge = '#e0583c'; break;
      case 'car_dealership':
      case 'real_estate_agency': fill = 'rgba(120,92,36,0.92)'; edge = C.amberHi; break;
      case 'shopping_mall':
      case 'shop': fill = 'rgba(78,64,104,0.92)'; edge = '#b99be0'; break;
      case 'railway_station': fill = 'rgba(48,84,96,0.92)'; edge = '#6ab0c0'; break;
      case 'garage_substation': fill = 'rgba(130,108,42,0.92)'; edge = '#eab308'; break;
      case 'industrial': fill = 'rgba(78,70,58,0.92)'; edge = '#8f8570'; break;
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
  }
}

export function drawParkings(ctx: CanvasRenderingContext2D, world: GameWorld, v: View, px: number, label: boolean) {
  for (const p of world.parkings) {
    if (p.x + p.width < v.minX || p.x > v.maxX || p.y + p.height < v.minY || p.y > v.maxY) continue;
    if (p.polygon && p.polygon.length >= 3) {
      ctx.beginPath();
      ctx.moveTo(p.polygon[0].x, p.polygon[0].y);
      for (let i = 1; i < p.polygon.length; i++) ctx.lineTo(p.polygon[i].x, p.polygon[i].y);
      ctx.closePath();
      ctx.fillStyle = C.parking;
      ctx.fill();
      ctx.strokeStyle = C.parkingEdge;
      ctx.lineWidth = Math.max(1 * px, 1.2);
      ctx.stroke();
    } else {
      ctx.fillStyle = C.parking;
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

export function drawTraffic(ctx: CanvasRenderingContext2D, world: GameWorld, v: View, px: number, time: number, size: number) {
  const L = size * px, Wd = size * 0.5 * px;
  for (const veh of world.vehicles) {
    if (veh.isPlayerControlled) continue;
    if (veh.x < v.minX || veh.x > v.maxX || veh.y < v.minY || veh.y > v.maxY) continue;
    const crash = isVehicleInAccident(veh);
    const jam = !crash && !veh.isParked && (Math.abs(veh.speed) < 15 || veh.aiState === 'stopping_obstacle');
    ctx.save();
    ctx.translate(veh.x, veh.y);
    if (crash) {
      const p = (time % 1000) / 1000;
      ctx.strokeStyle = `rgba(224,88,60,${0.9 - p * 0.8})`;
      ctx.lineWidth = 1.6 * px;
      ctx.beginPath(); ctx.arc(0, 0, (8 + p * 12) * px, 0, Math.PI * 2); ctx.stroke();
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
    ctx.beginPath();
    ctx.moveTo(a.polygon[0].x, a.polygon[0].y);
    for (let j = 1; j < a.polygon.length; j++) ctx.lineTo(a.polygon[j].x, a.polygon[j].y);
    ctx.closePath();
    switch (a.kind) {
      case 'water':
        ctx.fillStyle = C.water;
        ctx.fill();
        ctx.strokeStyle = C.waterLine;
        ctx.lineWidth = Math.max(1.2, 1.2 * px);
        ctx.stroke();
        break;
      case 'forest':
        ctx.fillStyle = C.forest;
        ctx.fill();
        break;
      case 'park':
      case 'grass':
        ctx.fillStyle = C.park;
        ctx.fill();
        break;
      case 'sand':
        ctx.fillStyle = 'rgba(194,172,122,0.55)';
        ctx.fill();
        break;
      case 'plaza':
        ctx.fillStyle = 'rgba(148,140,132,0.52)';
        ctx.fill();
        break;
      case 'pitch':
        ctx.fillStyle = 'rgba(52,122,68,0.65)';
        ctx.fill();
        break;
      case 'industrial':
        ctx.fillStyle = 'rgba(84,80,74,0.42)';
        ctx.fill();
        break;
      case 'retail':
        ctx.fillStyle = 'rgba(110,92,84,0.34)';
        ctx.fill();
        break;
      case 'residential':
        ctx.fillStyle = 'rgba(72,78,66,0.22)';
        ctx.fill();
        break;
      case 'construction':
        ctx.fillStyle = 'rgba(138,108,68,0.42)';
        ctx.fill();
        break;
      case 'cemetery':
        ctx.fillStyle = 'rgba(62,82,58,0.48)';
        ctx.fill();
        break;
      case 'substation':
        ctx.fillStyle = 'rgba(92,98,108,0.68)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(234,179,8,0.75)';
        ctx.lineWidth = Math.max(1.2, 1.4 * px);
        ctx.stroke();
        break;
      case 'solar_farm':
        ctx.fillStyle = 'rgba(30,58,138,0.52)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(96,165,250,0.6)';
        ctx.lineWidth = Math.max(1.2, 1.2 * px);
        ctx.stroke();
        break;
      case 'water_works':
        ctx.fillStyle = 'rgba(24,78,104,0.62)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(56,189,248,0.72)';
        ctx.lineWidth = Math.max(1.2, 1.4 * px);
        ctx.stroke();
        break;
    }
  }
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
    case 'mall': case 'food': case 'pharmacy': {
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
