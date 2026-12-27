/* Излом длинного кузова: автобус получает удар в середину борта. npx tsx scripts/crashTests/bus_fold.ts [out.json] */
import { writeFileSync } from 'node:fs';
Object.assign(globalThis, { window: globalThis, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, document: { createElement: () => ({ getContext: () => null, style: {}, addEventListener() {} }), addEventListener() {}, removeEventListener() {}, body: {}, documentElement: { style: {} } } });
await import('../../src/softbodyDamage');
const h = await import('./harness');

/** Угол излома (град) и стрела прогиба (px) по узлам контура: нос, середина и корма кузова. */
function bend(v: any) {
  const nb = v.damage.nodeBeam;
  const per = nb.nodes.slice(0, nb.perimeterCount);
  const L = v.length;
  const mean = (f: (n: any) => boolean) => {
    const s = per.filter(f);
    return { x: s.reduce((a: number, n: any) => a + n.x, 0) / s.length, y: s.reduce((a: number, n: any) => a + n.y, 0) / s.length };
  };
  const rear = mean(n => n.origX < -L * 0.3), mid = mean(n => Math.abs(n.origX) < L * 0.2), front = mean(n => n.origX > L * 0.3);
  const a = Math.atan2(front.y - mid.y, front.x - mid.x), b = Math.atan2(mid.y - rear.y, mid.x - rear.x);
  let d = a - b; d = Math.atan2(Math.sin(d), Math.cos(d));
  return Math.abs(d) * 180 / Math.PI;
}

const out: any[] = [];
const SEEDS = 8;
function run(name: string, build: () => { vehicles: any[]; props?: any[] }) {
  const bends: number[] = [], disps: number[] = [], fronts: number[] = [], sides: number[] = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    h.seedRandom(seed);
    const { vehicles, props = [] } = build();
    const r = h.simulate({ vehicles, props, dt: 1 / 60, maxTime: 2.5, record: seed === 1, seed });
    const v: any = vehicles[0];
    bends.push(bend(v));
    disps.push(Math.max(...v.damage.nodeBeam.nodes.map((n: any) => Math.hypot(n.x - n.origX, n.y - n.origY))));
    fronts.push(v.damage.frontCrumple);
    sides.push(Math.max(v.damage.leftDent, v.damage.rightDent));
    if (seed === 1) out.push({ name, frames: r.frames, props });
  }
  const span = (a: number[]) => `${Math.min(...a).toFixed(1)}..${Math.max(...a).toFixed(1)}`;
  console.log(`${name}: излом ${span(bends)}°, макс. смещение узла ${span(disps)} px, перед ${span(fronts)}, борт ${span(sides)}`);
}

for (const kmh of [50, 90]) {
  run(`грузовик в борт автобуса ${kmh}`, () => ({ vehicles: [h.makeVehicle('bus', 0, 0, Math.PI / 2, 0), h.makeVehicle('truck_flatbed', -130, 0, 0, kmh)] }));
}
for (const kmh of [50, 90]) {
  run(`автобус боком в столб ${kmh}`, () => {
    const bus: any = h.makeVehicle('bus', 0, 0, Math.PI / 2, 0);
    bus.vx = kmh * h.KMH_TO_PX_S;
    return { vehicles: [bus], props: [h.makeProp('power_pole', 40, 0)] };
  });
}
for (const kmh of [50, 110]) {
  run(`седан лбом в столб ${kmh}`, () => ({ vehicles: [h.makeVehicle('sedan', 0, 0, 0, kmh)], props: [h.makeProp('power_pole', 75, 0)] }));
}
if (process.argv[2]) writeFileSync(process.argv[2], JSON.stringify(out));
