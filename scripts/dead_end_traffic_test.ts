// Тупики с разворотом: очередь из легковых и грузовиков разворачивается и уезжает, петля остаётся на асфальте.
// Запуск: npx tsx scripts/dead_end_traffic_test.ts
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GameWorld, InputState, Player, Vehicle } from '../src/types';

const noop = () => undefined;
const element = { appendChild: noop, click: noop, getContext: () => null, style: {} };
let clock = 0;
let seed = 1;
Object.assign(globalThis, {
  window: globalThis,
  addEventListener: noop,
  localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
  document: { createElement: () => element, body: { appendChild: noop, removeChild: noop } }
});
// Время и случайность свои: каждый прогон одинаковый
performance.now = () => clock * 1000;
Date.now = () => 1.7e12 + clock * 1000;
Math.random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 4294967296;
};

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const manifest = JSON.parse(readFileSync(join(root, 'public/map/flatbody/manifest.json'), 'utf8')) as { width: number; height: number };
const roads = JSON.parse(readFileSync(join(root, 'public/map/flatbody/roads.json'), 'utf8')) as Pick<GameWorld, 'roads' | 'intersections'>;

const QUEUE: Vehicle['type'][] = ['truck_zil_dump', 'bus', 'sedan', 'truck_semi', 'suv'];
const LANES = ['road_deadend_east_f'];
const LIMIT_SEC = 90;
const DT = 1 / 60;

async function main() {
  await import('../src/softbodyDamage');
  const { updateAITraffic } = await import('../src/aiTraffic');
  const { stepWorldVehiclesAndCollisions } = await import('../src/physics');
  const { performanceConfig } = await import('../src/performanceConfig');
  const { CAR_CONFIGS } = await import('../src/vehicleHelpers');
  const { createDefaultEngineState, createDefaultFuelSystem, createDefaultVehicleDamage } = await import('../src/vehicleHelpers');
  const { applyPowertrain } = await import('../src/powertrainVariants');
  performanceConfig.nearbyVehiclesTarget = 0;
  performanceConfig.maxVehicles = 100;

  let failed = 0;
  const check = (name: string, ok: boolean) => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
    if (!ok) failed++;
  };

  for (const laneId of LANES) {
    clock = 0;
    seed = 1;
    const road = roads.roads.find((r) => r.lanePaths?.some((l) => l.laneId === laneId));
    const lane = road?.lanePaths?.find((l) => l.laneId === laneId);
    const loop = lane?.connections?.find((c) => c.turnType === 'turnaround');
    const pad = roads.intersections.find((i) => i.id === loop?.intersectionId);
    if (!road || !lane || !loop || !pad) throw new Error(`нет петли разворота у ${laneId}`);

    const outside = (loop.pathWaypoints || []).filter((p) => Math.hypot(p.x - pad.x, p.y - pad.y) > pad.width / 2 + 5);
    check(`${laneId}: петля внутри площадки (точек снаружи ${outside.length})`, outside.length === 0);

    const pts = lane.waypoints;
    const vehicles = QUEUE.map((type, n) => {
      let back = 200 + n * 90;
      let i = pts.length - 1;
      while (i > 1) {
        const d = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
        if (d >= back) break;
        back -= d;
        i--;
      }
      const angle = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
      const cfg = CAR_CONFIGS[type];
      const speed = 60;
      const vehicle = {
        id: `veh_dynamic_${1000 + n}`, type,
        x: pts[i].x - Math.cos(angle) * back, y: pts[i].y - Math.sin(angle) * back,
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, angle, speed,
        steerAngle: 0, targetSteerAngle: 0, lateralVelocity: 0, angularVelocity: 0,
        mass: cfg.mass, width: cfg.width, length: cfg.length, wheelBase: cfg.wheelBase, color: '#ffffff',
        isParked: false, isPlayerControlled: false,
        engineState: createDefaultEngineState(type, true, false),
        fuelSystem: createDefaultFuelSystem(type, false),
        damage: createDefaultVehicleDamage(cfg.length, cfg.width),
        targetSpeed: speed, currentLaneId: laneId, targetWaypointIndex: 0, routeWaypoints: undefined,
        currentConnection: null, inIntersection: false, aiState: 'driving',
        stuckTimer: 0, reverseTimer: 0, ghostingAlpha: 1, honkTimer: 0, turnSignal: 'none', turnSignalTimer: 0
      } as unknown as Vehicle;
      applyPowertrain(vehicle);
      return vehicle;
    });
    const world = {
      width: manifest.width, height: manifest.height, weather: 'clear', ...roads, vehicles,
      trees: [], buildings: [], props: [], pedestrians: [], stains: [], particles: [], skidMarks: [], groundItems: []
    } as unknown as GameWorld;
    const watcher = { x: pad.x + 150, y: pad.y + 150 };
    const player = { ...watcher, isInVehicle: false, currentVehicleId: null, needs: { health: 100 } } as unknown as Player;

    const left = new Set(vehicles);
    const passed: string[] = [];
    let placed = false;
    while (clock < LIMIT_SEC && left.size) {
      clock += DT;
      updateAITraffic(world, DT, undefined, undefined, watcher);
      if (!placed) {
        // Маршрут строит сама игра, но ищет машину от начала полосы. Очередь стоит в конце: ставим ближайшую точку
        placed = true;
        for (const v of vehicles) {
          const route = v.routeWaypoints || [];
          const dist = route.map((p) => Math.hypot(p.x - v.x, p.y - v.y));
          v.targetWaypointIndex = Math.min(route.length - 1, dist.indexOf(Math.min(...dist)) + 1);
          v.steerAngle = 0;
        }
      }
      stepWorldVehiclesAndCollisions(world, {} as InputState, DT, player, {});
      for (const v of left) {
        const away = Math.hypot(v.x - pad.x, v.y - pad.y);
        if (v.currentLaneId === loop.targetLaneId && !v.currentConnection && away > 260) {
          left.delete(v);
          passed.push(v.type);
        }
      }
    }
    check(`${laneId}: развернулись ${passed.length} из ${QUEUE.length} за ${clock.toFixed(0)} с${left.size ? `, стоят: ${[...left].map((v) => v.type).join(', ')}` : ''}`, left.size === 0);
  }

  console.log(failed ? `\n${failed} checks failed` : '\nall checks passed');
  process.exit(failed ? 1 : 0);
}

main();
