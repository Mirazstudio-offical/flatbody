// Проезд косых перекрёстков: разрешение не мигает между машинами, пересекающиеся пути не пускаются вместе.
// Запуск: npx tsx scripts/junction_traffic_test.ts
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { GameWorld, Vehicle } from '../src/types';

const noop = () => undefined;
const element = { appendChild: noop, click: noop, getContext: () => null };
Object.assign(globalThis, {
  window: globalThis,
  localStorage: { getItem: () => null, setItem: noop, removeItem: noop },
  document: { createElement: () => element, body: { appendChild: noop, removeChild: noop } }
});

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const roads = JSON.parse(readFileSync(join(root, 'public/map/flatbody/roads.json'), 'utf8'));

async function main() {
  await import('../src/softbodyDamage');
  const { IntersectionReservationManager } = await import('../src/aiTraffic');

  let failed = 0;
  const check = (name: string, ok: boolean) => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
    if (!ok) failed++;
  };

  const lanes = new Map<string, NonNullable<GameWorld['roads'][number]['lanePaths']>[number]>();
  for (const road of roads.roads) for (const lane of road.lanePaths || []) lanes.set(lane.laneId, lane);

  const setup = (cars: { id: string; from: string; to: string; back: number }[]) => {
    const arbiter = new IntersectionReservationManager();
    const list = cars.map(({ id, from, to, back }) => {
      const lane = lanes.get(from);
      const conn = lane?.connections?.find((c) => c.targetLaneId === to);
      if (!lane || !conn) throw new Error(`нет соединения ${from} > ${to}`);
      const pts = lane.waypoints;
      // Точка на полосе за back пикселей до её конца
      let left = back;
      let i = pts.length - 1;
      while (i > 1 && Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y) < left) {
        left -= Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
        i--;
      }
      const angle = Math.atan2(pts[i].y - pts[i - 1].y, pts[i].x - pts[i - 1].x);
      const car = {
        id, x: pts[i].x - Math.cos(angle) * left, y: pts[i].y - Math.sin(angle) * left, angle,
        speed: 60, length: 42, width: 20, currentLaneId: from, currentConnection: null, inIntersection: false,
        aiState: 'driving', isParked: false, stuckTimer: 0, stoppedYieldTimer: 0
      } as unknown as Vehicle;
      return { car, conn };
    });
    const world = { ...roads, vehicles: list.map((c) => c.car), props: [] } as unknown as GameWorld;
    arbiter.update(1 / 30, world);
    const ask = (n: number) => arbiter.requestReservation(list[n].car, 'inter_2_2', list[n].conn, world).granted;
    return { arbiter, world, ask, list };
  };

  // Съезд с Берёзового Бульвара на запад перекрывает выезд с Сосновой Аллеи
  const mid = { id: 'car_1', from: 'road_nw_forest_mid_f0', to: 'road_h_2_2_w0', back: 160 };
  const diag = { id: 'car_2', from: 'road_nw_forest_diag_f0', to: 'road_h_2_3_e1', back: 200 };

  const a = setup([mid, diag]);
  check('первая машина получает проезд', a.ask(0));
  check('встречная по пересекающемуся пути ждёт', !a.ask(1));
  let flips = 0;
  for (let frame = 0; frame < 30; frame++) {
    a.arbiter.update(1 / 30, a.world);
    // Вторая спрашивает раньше первой: разрешение не должно к ней перейти
    if (a.ask(1) || !a.ask(0)) flips++;
  }
  check(`разрешение держится, пока машина подъезжает (сбоев ${flips} из 30)`, flips === 0);

  // Машина уже сошла с соединения, но стоит на выездной полосе посреди узла
  const b = setup([mid, diag]);
  Object.assign(b.list[0].car, { currentLaneId: 'road_h_2_2_w0', x: 2320, y: 2328, angle: Math.PI, speed: 0 });
  check('вставшая на выезде внутри узла машина считается помехой', !b.ask(1));

  // Непересекающиеся пути по-прежнему едут вместе
  const c = setup([
    { id: 'car_1', from: 'road_h_2_2_e0', to: 'road_h_2_3_e0', back: 260 },
    { id: 'car_2', from: 'road_h_2_3_w0', to: 'road_h_2_2_w0', back: 60 }
  ]);
  check('встречные прямо проезжают одновременно', c.ask(0) && c.ask(1));

  console.log(failed ? `\n${failed} проверок не прошло` : '\nall checks passed');
  process.exit(failed ? 1 : 0);
}

void main();
