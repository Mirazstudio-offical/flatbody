/** Стенд отбойников: npx tsx scripts/guardrail_test.ts */
import type { GuardrailSegment } from '../src/types';

Object.assign(globalThis, {
  window: globalThis,
  localStorage: { getItem: () => null, setItem: () => {}, removeItem: () => {} },
});

await import('../src/softbodyDamage'); // порядок загрузки: иначе цикл импортов
const { GuardrailPhysics } = await import('../src/guardrailPhysics');

let failed = 0;
function check(name: string, ok: boolean, info = '') {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`);
  if (!ok) failed++;
}

function rail(extra: Partial<GuardrailSegment> = {}): GuardrailSegment {
  return {
    id: 'r', x1: 0, y1: 0, x2: 2000, y2: 0, width: 6, type: 'w_beam',
    hasStartAttenuator: false, hasEndAttenuator: false,
    startAttenuatorCompression: 0, endAttenuatorCompression: 0, deformations: [], ...extra,
  };
}

function car(x: number, y: number, angle: number, vx: number, vy: number): any {
  return {
    id: 'c', type: 'sedan', x, y, angle, vx, vy, width: 18, length: 46, angularVelocity: 0,
    speed: vx * Math.cos(angle) + vy * Math.sin(angle), health: 100, mass: 1500, isPlayerControlled: true,
  };
}

function step(r: GuardrailSegment, v: any, allowDamage = false): boolean {
  const world: any = { guardrails: [r], vehicles: [v], particles: [] };
  return GuardrailPhysics.updateVehicleGuardrailCollisions(world, undefined as any, 1 / 480, {
    vehicles: [v], skipPlayer: true, allowDamage,
  });
}

// 1. Ломаная из OSM: сталкиваемся с ней, а не с хордой между концами
const bent = () => rail({ x2: 400, y2: 0, curvePoints: [{ x: 0, y: 0 }, { x: 200, y: 200 }, { x: 400, y: 0 }] });
check('на хорде ломаной воздух свободен', !step(bent(), car(200, 0, 0, 100, 0)));
check('сама ломаная твёрдая', step(bent(), car(100, 108, 0, 100, 0)));

// 2. Торец: лоб упирается в конец рейки, машину не выбрасывает вбок
{
  const v = car(-60, 1, 0, 200, 0);
  let maxSide = 0;
  for (let i = 0; i < 480; i++) {
    v.vx = 200; v.vy = 0;
    v.x += v.vx / 480; v.y += v.vy / 480;
    step(rail({ type: 'concrete_jersey' }), v);
    maxSide = Math.max(maxSide, Math.abs(v.y - 1));
  }
  const nose = v.x + v.length / 2;
  check('торец останавливает по бамперу', nose < 4, `нос на x=${nose.toFixed(1)}`);
  check('торец не выбрасывает вбок', maxSide < 1, `сдвиг ${maxSide.toFixed(1)} px`);
}

// 3. Поперёк рейки за её концом - пусто
check('за концом рейки нет невидимой стены', !step(rail(), car(-14, 5, Math.PI / 2, 0, 100)));

// 4. Движение передом против направления рейки: speed остаётся положительной, машину не разворачивает
{
  const v = car(500, 11, Math.PI - 0.05, -200, -10);
  step(rail(), v, true);
  check('передний ход не превращается в задний', v.speed > 0, `speed=${v.speed.toFixed(0)}`);
  const back = car(500, 11, Math.PI - 0.05, 200, -10); // задом вдоль рейки
  step(rail(), back, true);
  check('задним ходом не крутит', Math.abs(back.angle - (Math.PI - 0.05)) < 0.06, `angle=${back.angle.toFixed(2)}`);
}

// 5. Один скользящий удар отнимает скорость один раз, а не на каждом подшаге контакта
{
  const v = car(500, 12.5, 0, 200, -20);
  for (let i = 0; i < 480; i++) {
    v.x += v.vx / 480; v.y += v.vy / 480;
    step(rail(), v, true);
  }
  check('лёгкое касание не тормозит до ползания', v.vx > 185, `vx=${v.vx.toFixed(0)} из 200`);
}

// 6. Вмятины: только от удара, не выпрямляются, рейка сталкивает там же, где нарисована
{
  const r = rail();
  step(r, car(500, 11, 0, 100, -3), true);
  check('царапание не мнёт', r.deformations.length === 0);
  step(r, car(500, 11, 0, 100, -60), true);
  const first = r.deformations[0]?.lateralOffset ?? 0;
  check('удар гнёт рейку от машины', first < 0, `offset=${first.toFixed(1)}`);
  step(r, car(500, 11 + first, 0, 100, -12), true);
  check('слабый удар не выпрямляет вмятину', (r.deformations[0]?.lateralOffset ?? 0) <= first);
  // Короткий щуп в самом дне вмятины: там, где была рейка, теперь пусто
  const probe = car(500, 9 + 3 + first + 1, 0, 100, 0);
  probe.length = 4;
  check('внутри вмятины нет невидимой стены', !step(r, probe));
}

{
  const r = rail({ type: 'concrete_jersey' });
  step(r, car(-22, 0, 0, 200, 0), true);
  check('удар в торец не гнёт конец вбок', r.deformations.length === 0);
}

// 7. Упор в рейку с газом: ни искр, ни повторных ударов
{
  const r = rail();
  const v = car(500, 26, -Math.PI / 2, 0, 0);
  const world: any = { guardrails: [r], vehicles: [v], particles: [] };
  for (let i = 0; i < 480; i++) {
    v.vy = -4;
    v.y += v.vy / 480;
    GuardrailPhysics.updateVehicleGuardrailCollisions(world, undefined as any, 1 / 480, { vehicles: [v], skipPlayer: true });
  }
  check('машина в упоре не искрит', world.particles.length === 0, `частиц ${world.particles.length}`);
}

// 8. Концевой элемент: мнётся в пределах запаса, тяжёлый удар пробивает его
{
  const KMH = 0.225;
  const hit = (r: GuardrailSegment, kmh: number, mass = 1500) => {
    const v = car(-23 - 55 - 4, 0, 0, kmh / KMH, 0);
    v.mass = mass;
    const world: any = { guardrails: [r], vehicles: [v], particles: [] };
    let first = 0;
    for (let i = 0; i < 960; i++) {
      v.x += v.vx / 480; v.y += v.vy / 480;
      GuardrailPhysics.updateVehicleGuardrailCollisions(world, undefined as any, 1 / 480, { vehicles: [v], skipPlayer: true });
      if (!first && r.startAttenuatorCompression > 0) first = v.vx * KMH;
    }
    return { v, first };
  };
  const end = () => rail({ hasStartAttenuator: true, startAttenuatorLength: 55 });
  const slow = end();
  const a = hit(slow, 45);
  check('на 45 км/ч мнётся частично', slow.startAttenuatorCompression > 0.25 && slow.startAttenuatorCompression < 0.45, `сжатие ${slow.startAttenuatorCompression.toFixed(2)}`);
  check('тормозит не мгновенно', a.first > 35, `после первого шага ${a.first.toFixed(0)} км/ч`);
  check('машина целиком за элементом не проходит', a.v.x + 23 < 0);
  const fast = end();
  const b = hit(fast, 120);
  check('на 120 км/ч запас кончается', fast.startAttenuatorCompression > 0.99);
  check('и всё равно останавливает у рейки', b.v.x + 23 < 0, `нос ${(b.v.x + 23).toFixed(1)}`);
  const truck = end();
  hit(truck, 45, 10000);
  check('грузовик на той же скорости проминает насквозь', truck.startAttenuatorCompression > 0.99);
}

// 9. Конец балки в земле: ни стены, ни прыжка вбок, машина сползает и тормозит
{
  const r = rail();
  const v = car(-60, 1, 0, 300, 0);
  const world: any = { guardrails: [r], vehicles: [v], particles: [] };
  let jump = 0;
  for (let i = 0; i < 480; i++) {
    v.x += v.vx / 480; v.y += v.vy / 480;
    const before = v.y;
    GuardrailPhysics.updateVehicleGuardrailCollisions(world, undefined as any, 1 / 480, { vehicles: [v], skipPlayer: true });
    jump = Math.max(jump, Math.abs(v.y - before));
  }
  check('спуск не стена', v.x > 150 && v.vx > 150, `x=${v.x.toFixed(0)} vx=${v.vx.toFixed(0)}`);
  check('машина сползает с балки', v.y >= 11.5, `y=${v.y.toFixed(1)}`);
  check('без прыжка вбок', jump < 1, `${jump.toFixed(2)} px за подшаг`);
  check('спуск тормозит', v.vx < 290);
  check('подвеска получает удар', v.damage?.frontLeftSuspensionDamage > 0);
  check('выше по балке она твёрдая', step(rail(), car(500, 0, Math.PI / 2, 0, 100)));
  check('низ спуска переезжается боком', !step(rail(), car(8, -20, Math.PI / 2, 0, 100)));
}

process.exit(failed ? 1 : 0);
