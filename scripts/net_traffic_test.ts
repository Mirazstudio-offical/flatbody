/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// Bots on a guest's screen must not roll back or hitch, whatever the network and the host's fps.
// Feeds the real packet handler on a virtual clock. Run: npx tsx scripts/net_traffic_test.ts
const store = new Map<string, string>();
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, String(v)),
  removeItem: (k: string) => void store.delete(k),
};

interface Net {
  name: string;
  delay: number;
  jitter: number;
  loss: number;
  /** Host frames per second; below 20 the host simulates slower than real time. */
  hostFps: number;
  /** Largest share of frames allowed to move at under half or over 1.5 of the host's real pace. */
  maxHitchPct: number;
  maxLagMs: number;
}

const SPEED = 222; // px/s, 50 km/h
const CASES: Net[] = [
  { name: 'ровная сеть', delay: 20, jitter: 0, loss: 0, hostFps: 60, maxHitchPct: 1, maxLagMs: 260 },
  { name: 'обычная сеть', delay: 40, jitter: 60, loss: 0.01, hostFps: 60, maxHitchPct: 1, maxLagMs: 500 },
  { name: 'плохая мобильная', delay: 80, jitter: 250, loss: 0.05, hostFps: 60, maxHitchPct: 5, maxLagMs: 1050 },
  { name: 'хост 14 fps', delay: 20, jitter: 20, loss: 0, hostFps: 14, maxHitchPct: 1, maxLagMs: 450 },
  { name: 'хост 9 fps', delay: 120, jitter: 60, loss: 0.02, hostFps: 9, maxHitchPct: 5, maxLagMs: 1100 },
];

async function main() {
  await import('../src/softbodyDamage'); // load order used by the game
  const { onlineManager } = await import('../src/onlineSystem');
  const net = onlineManager as any;
  const HOST = 'm2d_test_host';
  let failed = 0;
  const check = (name: string, ok: boolean) => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}`);
    if (!ok) failed++;
  };

  const realNow = Date.now;
  let clock = realNow();
  Date.now = () => clock;
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  net.roomCode = 'test';
  net.status = 'connected';
  net.isHost = false;
  net.localPeerId = 'm2d_test_cli';
  net.activeHostPeerId = HOST;
  net.sendDirectPacket = () => {};
  let packetNo = 0;
  const send = (body: object) =>
    net.handleIncomingPacket({ type: 'traffic_sync', packetId: `t${++packetNo}`, trafficEnabled: true, pedestrians: [], ...body }, 'webrtc', HOST);
  const bot = (over: object) => ({ id: 'bot', x: 0, y: 0, vx: SPEED, vy: 0, angle: 0, speed: SPEED, ...over });
  const newWorld = (): any => ({ vehicles: [], pedestrians: [], props: [], trees: [], groundItems: [] });

  for (const c of CASES) {
    clock += 100_000;
    net.trafficPlayback.reset();
    net.lastTrafficSync = null;
    const world = newWorld();
    const start = clock;
    const simStart = clock;
    const queue: { at: number; sim: number }[] = [];
    // Host: the same loop as in the game, where a frame simulates at most 50 ms
    const frame = 1000 / c.hostFps;
    const simStep = Math.min(frame, 50);
    for (let t = 0, sim = 0, acc = 0; t < 40_000; t += frame) {
      acc += simStep;
      if (acc >= 140) {
        acc = 0;
        if (random() >= c.loss) queue.push({ at: t + c.delay + random() * c.jitter, sim });
      }
      sim += simStep;
    }
    queue.sort((a, b) => a.at - b.at);

    const pace = simStep / frame;
    let prev: number | null = null;
    let back = 0, hitch = 0, frames = 0, lag = 0;
    for (let ms = 0; ms < 40_000; ms += 1000 / 60) {
      while (queue.length && queue[0].at <= ms) {
        const p = queue.shift()!;
        clock = start + p.at;
        const x = (SPEED * p.sim) / 1000;
        send({
          simTime: simStart + p.sim,
          vehicles: [bot({ x })],
          pedestrians: [{ id: 'ped', x, y: 9, vx: SPEED, vy: 0, angle: 0, speed: SPEED, walkCycle: 0 }],
        });
      }
      clock = start + ms;
      net.peerLastActivityAt.set(HOST, clock);
      net.update(1 / 60, world);
      const car = world.vehicles[0];
      if (!car || ms < 6000) continue;
      if (prev !== null) {
        const moved = (car.x - prev) / ((SPEED * pace) / 60);
        if (moved < -0.001) back++;
        if (moved < 0.5 || moved > 1.5) hitch++;
        frames++;
        lag = Math.max(lag, ms - car.x / SPEED / pace * 1000);
      }
      if (Math.abs(world.pedestrians[0].x - car.x) > 0.01) back++;
      prev = car.x;
    }
    const pct = (100 * hitch) / Math.max(1, frames);
    check(
      `${c.name}: откатов ${back}, рывков ${pct.toFixed(1)}%, отставание до ${Math.round(lag)} мс`,
      frames > 1000 && back === 0 && pct <= c.maxHitchPct && lag <= c.maxLagMs
    );
  }

  // Ordering and one-time fields
  clock += 100_000;
  net.trafficPlayback.reset();
  const world = newWorld();
  const base = clock;
  send({ simTime: base + 150, vehicles: [bot({ x: 33 })] });
  send({ simTime: base, vehicles: [bot({ x: 0, type: 'bus', color: '#123456' })] });
  check('опоздавший пакет не заменяет новый', net.lastTrafficSync.vehicles[0].x === 33);
  net.peerLastActivityAt.set(HOST, clock);
  net.update(1 / 60, world);
  check('тип и цвет из опоздавшего пакета не теряются', world.vehicles[0]?.type === 'bus' && world.vehicles[0]?.color === '#123456');
  send({ simTime: base + 150, trafficEnabled: false, vehicles: [] });
  net.update(1 / 60, world);
  check('выключение трафика проходит с тем же временем', world.vehicles.length === 0);

  // A host of an older version sends no clock
  net.trafficPlayback.reset();
  const legacy = newWorld();
  let last = -Infinity, rolled = 0;
  for (let i = 0; i < 600; i++) {
    clock += 1000 / 60;
    if (i % 9 === 0) send({ vehicles: [bot({ x: (SPEED * i) / 60 })] });
    net.serverSettings.trafficEnabled = true;
    net.peerLastActivityAt.set(HOST, clock);
    net.update(1 / 60, legacy);
    const x = legacy.vehicles[0].x;
    if (x < last) rolled++;
    last = x;
  }
  check('хост старой версии: боты едут без откатов', rolled === 0 && last > SPEED * 9);

  Date.now = realNow;
  console.log(failed ? `Провалено: ${failed}` : 'Все проверки прошли');
  process.exit(failed ? 1 : 0);
}

main();
