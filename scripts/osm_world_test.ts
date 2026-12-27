/**
 * Открытая карта: мир из памяти отдаётся только для той области, которую просили.
 * Запуск: npx tsx scripts/osm_world_test.ts
 * Сеть и IndexedDB не нужны: ответы сервисов подставные.
 */
import { generateOsmWorld, getCachedOsmWorldTemplate, type OsmMapConfig } from '../src/osmMapGenerator';

// IndexedDB в памяти: ровно то, чем пользуется кэш миров.
const stored = new Map<string, unknown>();
const later = <T extends object>(req: T, done: keyof T) => {
  setTimeout(() => (req[done] as unknown as () => void)?.(), 0);
  return req;
};
const store = {
  get: (key: string) => later({ result: structuredClone(stored.get(key)), onsuccess: null }, 'onsuccess'),
  put: (value: unknown, key: string) => void stored.set(key, structuredClone(value)),
};
Object.assign(globalThis, {
  indexedDB: {
    open: () =>
      later(
        { result: { transaction: () => later({ objectStore: () => store, oncomplete: null }, 'oncomplete') }, onsuccess: null },
        'onsuccess'
      ),
  },
});

let elevationUp = true;
let overtureUp = true;

// Одна прямая дорога посередине запрошенной области: по названию видно, чей это мир.
globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = String(input);
  if (url.startsWith('/api/')) return new Response('', { status: 404 });
  if (url.includes('open-meteo')) {
    if (!elevationUp) return new Response('', { status: 503 });
    const count = new URL(url).searchParams.get('latitude')!.split(',').length;
    return Response.json({ elevation: Array.from({ length: count }, (_, i) => i % 7) });
  }
  if (url.includes('interpreter')) {
    const box = decodeURIComponent(String(init?.body)).match(/(-?\d+\.\d{6}),(-?\d+\.\d{6}),(-?\d+\.\d{6}),(-?\d+\.\d{6})/)!;
    const [s, w, n, e] = box.slice(1).map(Number);
    const lat = (s + n) / 2;
    const road = {
      type: 'way',
      id: 1,
      tags: { highway: 'residential', name: `road-${lat.toFixed(2)}` },
      geometry: [{ lat, lon: w }, { lat, lon: e }],
    };
    return Response.json({ elements: [road] });
  }
  if (url.includes('overturemaps') && !overtureUp) throw new Error('offline');
  return new Response('', { status: 404 });
}) as typeof fetch;

let failed = 0;
function check(name: string, ok: boolean, got?: unknown): void {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok ? '' : ` -> ${JSON.stringify(got)}`}`);
  if (!ok) failed++;
}

const area = (lat: number): OsmMapConfig => ({
  lat,
  lon: 49,
  radiusM: 400,
  label: `area-${lat}`,
  source: 'osm',
  includeBuildings: true,
  includeFootways: true,
  includeProps: false,
  enableTraffic: false,
});
// Ровно то, что делает loadMap: берёт мир из памяти для настроек сессии, а если он не тот, строит заново.
const worldFor = async (cfg: OsmMapConfig) => getCachedOsmWorldTemplate(cfg) || (await generateOsmWorld(cfg)).world;
const roadName = async (cfg: OsmMapConfig) => (await worldFor(cfg)).roads[0]?.name;

async function main(): Promise<void> {
  await generateOsmWorld(area(55));
  await generateOsmWorld(area(56));
  check('сохранение области A после генерации B открывает A', (await roadName(area(55))) === 'road-55.00', await roadName(area(55)));
  check('та же область берётся из памяти', getCachedOsmWorldTemplate(area(55)) !== null);
  const traffic = { ...area(55), enableTraffic: true };
  check('трафик берётся из настроек сессии, а не из мира в памяти', (await worldFor(traffic)).aiTrafficEnabled === true);

  elevationUp = false;
  const flat = await generateOsmWorld(area(57));
  elevationUp = true;
  const repaired = await generateOsmWorld(area(57));
  check('плоский рельеф после сбоя догружается', flat.world.heightfield?.source === 'flat' && repaired.world.heightfield?.source === 'open-meteo', repaired.world.heightfield?.source);
  check('догрузка рельефа не перестраивает мир', repaired.fromCache);

  overtureUp = false;
  const hybrid: OsmMapConfig = { ...area(58), source: 'hybrid', overture: true };
  const degraded = await generateOsmWorld(hybrid);
  check('мир без Overture получает свой ключ', Boolean(degraded.config.cacheTag), degraded.config);
  overtureUp = true;
  const reopened = await generateOsmWorld(degraded.config);
  check('сохранение открывает тот же мир', reopened.fromCache);
  const fresh = await generateOsmWorld(hybrid);
  check('новая генерация пробует Overture снова', !fresh.fromCache);

  if (failed) process.exit(1);
}

void main();
