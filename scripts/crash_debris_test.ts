/** Стенд искр и осколков: npx tsx scripts/crash_debris_test.ts */
import {
  emitContactSparks, emitImpactEffects, stepFragment, stepSpark, trackVehicleBreakage,
} from '../src/crashDebris';

let failed = 0;
function check(name: string, ok: boolean, info = '') {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`);
  if (!ok) failed++;
}

let clock = 0;
performance.now = () => clock;

const car = (vx = 0, vy = 0): any => ({
  x: 0, y: 0, angle: 0, vx, vy, length: 72, width: 29, color: '#c00', type: 'sedan', damage: {}, engineState: {},
});
const world = (v?: any): any => ({ particles: [], vehicles: v ? [v] : [] });
const DT = 1 / 60;

/** Секунда скольжения вдоль стены, вызовы с частотой hz. */
function slide(hz: number, material: 'concrete' | 'wood', v = car(267, 0)): any[] {
  const w = world(v);
  for (let i = 0; i < hz; i++) {
    clock += 1000 / hz;
    emitContactSparks(w, v, 0, 0, 0, 1, 0, 267, material);
  }
  return w.particles;
}

const at60 = slide(60, 'concrete').length;
const at480 = slide(480, 'concrete').length;
check('искр поровну при 60 и 480 вызовах в секунду', Math.abs(at60 - at480) / at60 < 0.15, `${at60} и ${at480}`);
check('о дерево искр нет', slide(60, 'wood').length === 0);

const sparks = slide(60, 'concrete');
const meanVx = sparks.reduce((s, p) => s + p.vx, 0) / sparks.length;
check('искры летят по ходу скольжения и отстают от машины', meanVx > 60 && meanVx < 240, `${meanVx.toFixed(0)} из 267 px/с`);

{
  const p = { ...sparks[0], vx: 200, vy: 0, maxLife: 0.6, life: 0, x: 0 };
  for (let t = 0; t < 0.6; t += DT) { p.x += p.vx * DT; stepSpark(p, DT); }
  check('крупная искра улетает дальше 2 м', p.x > 32, `${(p.x / 16).toFixed(1)} м`);
}

{
  const v = car(220, 0);
  const w = world(v);
  trackVehicleBreakage(w, DT);
  v.damage.leftHeadlightBroken = true;
  v.vx = 0; // удар уже остановил машину
  trackVehicleBreakage(w, DT);
  const glass = w.particles.filter((p: any) => p.type === 'glass_shard');
  check('разбитая фара сыплется из фары', glass.length > 0 && glass.every((p: any) => p.x > 25 && p.y < -4));
  for (let t = 0; t < 4; t += DT) for (const p of glass) { p.x += p.vx * DT; p.y += p.vy * DT; stepFragment(p, DT); }
  const mean = glass.reduce((s: number, p: any) => s + p.x, 0) / glass.length - 35;
  check('осколки улетают вперёд по инерции', mean > 30, `${(mean / 16).toFixed(1)} м`);
  check('и останавливаются на асфальте', glass.every((p: any) => p.splatted));
  const before = w.particles.length;
  clock += 2000;
  trackVehicleBreakage(w, DT);
  emitImpactEffects(w, v, 36, 0, 1, 0, 200, 0, 'metal');
  const added = w.particles.slice(before);
  check('повторный удар стекла не даёт', added.every((p: any) => p.type !== 'glass_shard'));
}

{
  const w = world();
  clock += 2000;
  emitImpactEffects(w, car(), 0, 0, 1, 0, 60, 0, 'metal');
  check('лёгкий толчок ничего не отбивает', w.particles.length === 0, `${w.particles.length}`);
}

process.exit(failed ? 1 : 0);
