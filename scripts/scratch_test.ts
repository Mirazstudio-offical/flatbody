/** Стенд царапин: npx tsx scripts/scratch_test.ts */
import { scratchVehicle } from '../src/scratches';

let failed = 0;
function check(name: string, ok: boolean, info = '') {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? `  (${info})` : ''}`);
  if (!ok) failed++;
}
let clock = 0;
performance.now = () => clock;
const car = (vx: number): any => ({ x: 0, y: 0, angle: 0, vx, vy: 0, length: 72, width: 29, damage: { scratches: [] } });

/** Правый борт чиркает о стену duration секунд. */
function scrape(hz: number, duration: number, v = car(200)) {
  for (let i = 0; i < hz * duration; i++) {
    clock += 1000 / hz;
    scratchVehicle(v, 30, 16, 0, 1, 0, 200, 'concrete');
  }
  return v.damage.scratches;
}

const a = scrape(60, 0.15);
const b = scrape(480, 0.15);
check('один непрерывный след', a.length === 1 && b.length === 1, `${a.length} и ${b.length}`);
check('длина равна пути и не зависит от частоты', Math.abs(a[0].length - b[0].length) < 5, `${a[0].length.toFixed(0)} и ${b[0].length.toFixed(0)} px`);
check('след идёт назад от точки контакта', a[0].x < 30 && Math.abs(a[0].x + a[0].length / 2 - 30) < 0.5);
const long = scrape(60, 3)[0];
check('след не выходит за кузов', long.x - long.length / 2 >= -36, `${(long.x - long.length / 2).toFixed(1)}`);

const v = car(200);
clock += 1000;
scratchVehicle(v, 36, 0, 1, 0, 150, 0, 'metal');
check('лобовой удар без скольжения даёт только скол', v.damage.scratches[0].length <= 3);
clock += 1000;
scratchVehicle(v, 30, 16, 0, 1, 100, 200, 'soft');
check('о мягкое царапин нет', v.damage.scratches.length === 1);

process.exit(failed ? 1 : 0);
