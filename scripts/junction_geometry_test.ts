/**
 * Форма косых перекрёстков: контур, сцепление, препятствия на новом асфальте, траектории ИИ-машин.
 * Запуск: npx tsx scripts/junction_geometry_test.ts
 */
import { readFileSync } from 'node:fs';
Object.assign(globalThis, {
  localStorage: { getItem: () => null, setItem: () => undefined, removeItem: () => undefined }
});
await import('../src/softbodyDamage'); // порядок загрузки: иначе цикл импортов
const { getSurfaceTypeAt } = await import('../src/physics');
const { computeJunctionShape, crosswalkFrame, getJunctionShapes, isInsideJunction } = await import('../src/junctionGeometry');
import type { GameWorld, Intersection, RoadSegment } from '../src/types';

const part = (name: string) => JSON.parse(readFileSync(new URL(`../public/map/flatbody/${name}.json`, import.meta.url), 'utf8'));
const roadsPart = part('roads');
const world = { ...roadsPart, ...part('buildings'), ...part('props') } as GameWorld;
const shapes = getJunctionShapes(world);

let failed = 0;
const check = (ok: boolean, name: string, details: string[] = []) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
  if (!ok) {
    failed++;
    for (const d of details.slice(0, 20)) console.log(`       ${d}`);
  }
};

const distToRoad = (r: RoadSegment, x: number, y: number) => {
  const pts = r.curvePoints && r.curvePoints.length > 1 ? r.curvePoints : [{ x: r.x1, y: r.y1 }, { x: r.x2, y: r.y2 }];
  let best = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) {
    const dx = pts[i + 1].x - pts[i].x;
    const dy = pts[i + 1].y - pts[i].y;
    const t = Math.max(0, Math.min(1, ((x - pts[i].x) * dx + (y - pts[i].y) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(x - pts[i].x - dx * t, y - pts[i].y - dy * t));
  }
  return best;
};
const wasPaved = (x: number, y: number) =>
  world.roads.some((r) => distToRoad(r, x, y) <= r.width / 2) ||
  world.intersections.some((i) => Math.abs(x - i.x) <= i.width / 2 && Math.abs(y - i.y) <= i.height / 2);

console.log(`shapes: ${shapes.size} of ${world.intersections.length} junctions`);
check(shapes.size >= 20, 'angled junctions of the map get a shape');

// 1. Outline
const crossings: string[] = [];
const broken: string[] = [];
for (const s of shapes.values()) {
  const p = s.outline;
  if (p.some((v) => !Number.isFinite(v))) broken.push(`${s.id}: not finite`);
  if (!isInsideJunction(s, s.x, s.y)) broken.push(`${s.id}: centre is outside`);
  const n = p.length / 2;
  const side = (a: number, b: number, c: number) =>
    (p[b * 2] - p[a * 2]) * (p[c * 2 + 1] - p[a * 2 + 1]) - (p[b * 2 + 1] - p[a * 2 + 1]) * (p[c * 2] - p[a * 2]);
  outer: for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      const i2 = (i + 1) % n;
      const j2 = (j + 1) % n;
      if (j2 === i) continue;
      if (side(i, i2, j) * side(i, i2, j2) < -1e-3 && side(j, j2, i) * side(j, j2, i2) < -1e-3) {
        crossings.push(`${s.id} near ${Math.round(p[i * 2])},${Math.round(p[i * 2 + 1])}`);
        break outer;
      }
    }
  }
}
check(broken.length === 0, 'outlines are finite and contain the centre', broken);
check(crossings.length === 0, 'outlines do not cross themselves', crossings);

// 2. The tyre sees the same surface as the eye
const grip: string[] = [];
const obstacles: string[] = [];
for (const s of shapes.values()) {
  const want = s.surface === 'dirt' ? 'dirt_road' : s.surface === 'gravel' ? 'gravel_road' : 'asphalt';
  for (let x = s.minX; x <= s.maxX; x += 8) {
    for (let y = s.minY; y <= s.maxY; y += 8) {
      if (!isInsideJunction(s, x, y)) continue;
      const got = getSurfaceTypeAt(world, x, y).type;
      if (got !== want) grip.push(`${s.id} ${Math.round(x)},${Math.round(y)}: ${got}, expected ${want}`);
      if (wasPaved(x, y)) continue;
      const b = world.buildings.find((k) => x >= k.x && x <= k.x + k.width && y >= k.y && y <= k.y + k.height);
      if (b) obstacles.push(`${s.id}: building ${b.id}`);
    }
  }
  for (const prop of world.props || []) {
    if (isInsideJunction(s, prop.x, prop.y) && !wasPaved(prop.x, prop.y) && prop.type !== 'manhole') {
      obstacles.push(`${s.id}: ${prop.type} ${prop.id} at ${Math.round(prop.x)},${Math.round(prop.y)}`);
    }
  }
}
check(grip.length === 0, 'grip matches the drawn surface', grip);
check(obstacles.length === 0, 'new asphalt does not swallow buildings and props', [...new Set(obstacles)]);

// 3. AI paths through the junction stay on the road
const offRoad: string[] = [];
for (const r of world.roads) {
  for (const lane of r.lanePaths || []) {
    for (const c of lane.connections || []) {
      const s = c.intersectionId ? shapes.get(c.intersectionId) : undefined;
      if (!s) continue;
      const bad = c.pathWaypoints.find((p) => !isInsideJunction(s, p.x, p.y) && !world.roads.some((q) => distToRoad(q, p.x, p.y) <= q.width / 2));
      if (bad) offRoad.push(`${s.id}: ${lane.laneId} -> ${c.targetLaneId} at ${Math.round(bad.x)},${Math.round(bad.y)}`);
    }
  }
}
check(offRoad.length === 0, 'AI turn paths stay on the road', offRoad);

// 4. Zebras and stop lines lie across a road of their junction
const acrossRoad = (x: number, y: number, angle: number, maxDist: (r: RoadSegment) => number) =>
  world.roads.some((r) => {
    const pts = r.curvePoints && r.curvePoints.length > 1 ? r.curvePoints : [{ x: r.x1, y: r.y1 }, { x: r.x2, y: r.y2 }];
    return pts.slice(1).some((b, i) => {
      const a = pts[i];
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 1) return false;
      const ux = (b.x - a.x) / len;
      const uy = (b.y - a.y) / len;
      const along = (x - a.x) * ux + (y - a.y) * uy;
      if (along < -2 || along > len + 2) return false;
      const dist = Math.abs((y - a.y) * ux - (x - a.x) * uy);
      return dist <= maxDist(r) && Math.abs(ux * Math.cos(angle) + uy * Math.sin(angle)) < 0.15;
    });
  });
const crooked: string[] = [];
const cutShort: string[] = [];
for (const i of world.intersections) {
  for (const cw of i.crosswalks || []) {
    const f = crosswalkFrame(cw);
    if (!acrossRoad(f.x, f.y, f.angle, () => 8)) crooked.push(`${i.id}: zebra ${cw.direction}`);
    const s = shapes.get(i.id);
    if (!s) continue;
    for (const end of [-1, 1]) {
      const reach = end * (f.length / 2 + 12);
      const x = f.x + Math.cos(f.angle) * reach;
      const y = f.y + Math.sin(f.angle) * reach;
      if (isInsideJunction(s, x, y)) cutShort.push(`${i.id}: zebra ${cw.direction} ends at ${Math.round(x)},${Math.round(y)}`);
    }
  }
  for (const sl of i.stopLines || []) {
    const angle = Math.atan2(sl.y2 - sl.y1, sl.x2 - sl.x1);
    if (!acrossRoad((sl.x1 + sl.x2) / 2, (sl.y1 + sl.y2) / 2, angle, (r) => r.width / 4 + 8)) crooked.push(`${i.id}: stop line ${sl.direction}`);
  }
}
check(crooked.length === 0, 'zebras and stop lines lie across a road', crooked);
check(cutShort.length === 0, 'zebras reach from curb to curb', cutShort);

// 5. Lane graph: every turn leads to a lane that exists and starts where the turn ends
const lanes = new Map(world.roads.flatMap((r) => (r.lanePaths || []).map((l) => [l.laneId, l] as const)));
const graph: string[] = [];
for (const [id, lane] of lanes) {
  const from = lane.waypoints[lane.waypoints.length - 1];
  for (const c of lane.connections || []) {
    const to = lanes.get(c.targetLaneId);
    if (!to) { graph.push(`${id} -> ${c.targetLaneId}: no such lane`); continue; }
    if (c.intersectionId && !world.intersections.some((i) => i.id === c.intersectionId)) graph.push(`${id}: no junction ${c.intersectionId}`);
    // The lanes of the village have had gaps from the start, see docs/ROADMAP_JUNCTIONS.md
    if (id.startsWith('road_village_') || c.targetLaneId.startsWith('road_village_')) continue;
    const p = c.pathWaypoints[0];
    const q = c.pathWaypoints[c.pathWaypoints.length - 1];
    if (Math.hypot(p.x - from.x, p.y - from.y) > 12 || Math.hypot(q.x - to.waypoints[0].x, q.y - to.waypoints[0].y) > 12) graph.push(`${id} -> ${c.targetLaneId}: gap`);
  }
}
check(graph.length === 0, 'turns connect existing lanes without gaps', graph);

// 6. Junctions with right angles keep the old box
const road = (id: string, x1: number, y1: number, x2: number, y2: number) =>
  ({ id, x1, y1, x2, y2, width: 96, lanes: 2, direction: 'diagonal' }) as RoadSegment;
const inter = { id: 't', x: 0, y: 0, width: 96, height: 96, type: '3way' } as Intersection;
const straight = [road('a', 0, 0, 500, 0), road('b', -500, 0, 0, 0)];
check(computeJunctionShape(inter, [...straight, road('c', 0, 0, 0, 500)]) === null, 'a 90 degree junction keeps its box');
check(computeJunctionShape(inter, [...straight, road('c', 0, 0, 350, 350)]) !== null, 'a 45 degree junction gets a shape');

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log('\nall checks passed');
process.exit(0);
