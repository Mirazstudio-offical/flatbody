/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Проверка того, что мнётся именно ударенное место. Для всех типов ТС:
 *   locality  - смещаются только узлы контура у точки удара;
 *   dent      - вмятина есть;
 *   sliding   - скольжение вдоль препятствия не меняет результат;
 *   fps       - 30 и 120 кадров дают одну и ту же вмятину;
 *   mirror    - левый и правый удары зеркальны.
 * Запуск: npx tsx scripts/softbody/impact_locality.ts   (код 1, если есть провалы)
 */
(globalThis as any).window = globalThis;
(globalThis as any).localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
(globalThis as any).document = { createElement: () => ({ getContext: () => null, style: {}, addEventListener() {} }), addEventListener() {}, body: {} };

async function main() {
  // Порядок важен: иначе цикл импортов softbodyDamage <-> vehicleHelpers.
  await import('../../src/softbodyDamage');
  const nbp = await import('../../src/nodeBeamPhysics');
  const dm = await import('../../src/damageModel');
  const vh = await import('../../src/vehicleHelpers');

  const world: any = { vehicles: [], props: [], buildings: [], particles: [], stains: [], groundItems: [] };
  type Hit = { name: string; zone: 'front' | 'rear' | 'side'; x: number; y: number; dirX: number; dirY: number; width: number };
  type Run = { car: any; depth: number; moved: { x: number; y: number; dx: number; dy: number }[] };

  function run(type: string, hit: Hit, kmh: number, opts: { slide?: number; fps?: number } | null): Run {
    const cfg: any = vh.CAR_CONFIGS[type as keyof typeof vh.CAR_CONFIGS];
    const car: any = {
      id: 't', type, x: 0, y: 0, angle: 0, speed: 0, vx: 0, vy: 0, angularVelocity: 0,
      width: cfg.width, length: cfg.length, mass: cfg.mass, damage: { scratches: [], deformedVertices: [] }
    };
    nbp.ensureVehicleNodeBeam(car);
    const v = kmh * vh.SPEED_KMH_TO_PX_S;
    const model = {
      zone: hit.zone, length: car.length, width: car.width, contactWidthPx: hit.width,
      structureStiffness: dm.calculateStructureStiffness(car), intrusionZoneFraction: 0.7, share: 1
    };
    const depth = dm.crushFromEnergy({ ...model, energy: dm.strikeEnergy(car.mass, 1e9, v) }).depthPx;

    if (opts) {
      const dt = 1 / (opts.fps ?? 60);
      car.activeCrumple = {
        timer: 0.3, totalDuration: 0.3, normalX: hit.dirX, normalY: hit.dirY, contactX: hit.x, contactY: hit.y,
        contactWidthPx: hit.width, initialNormalSpeed: v, initialSpeed: v, preserveVelocity: false,
        reboundSpeed: 0, crushStartPx: 0, crushModel: model
      };
      nbp.applyNodeBeamImpact(car, hit.x, hit.y, -hit.dirX, -hit.dirY, v, 0, world, 1e9, hit.width, hit.width, depth);
      while (car.activeCrumple.timer > 0) {
        car.activeCrumple.timer -= dt;
        const s = nbp.advanceCrashStroke(car, dt) ?? 0;
        nbp.stepNodeBeamContinuousContact(car, dt, world);
        car.x += (hit.dirY * (opts.slide ?? 0) - hit.dirX * s) * dt;
        car.y += (-hit.dirX * (opts.slide ?? 0) - hit.dirY * s) * dt;
      }
      car.activeCrumple = undefined;
      nbp.stepNodeBeamSimulation(car.damage.nodeBeam, dt, car, world);
    } else {
      nbp.applyNodeBeamImpact(car, hit.x, hit.y, -hit.dirX, -hit.dirY, v, 0, world, 1e9, hit.width, hit.width, depth);
    }
    const nb = car.damage.nodeBeam;
    const moved = nb.nodes.slice(0, nb.perimeterCount).map((n: any) => ({ x: n.origX, y: n.origY, dx: n.x - n.origX, dy: n.y - n.origY }));
    return { car, depth, moved };
  }

  const len = (n: { dx: number; dy: number }) => Math.hypot(n.dx, n.dy);
  const maxDiff = (a: Run, b: Run) => Math.max(...a.moved.map((n, i) => Math.hypot(n.dx - b.moved[i].dx, n.dy - b.moved[i].dy)));

  function hitsFor(L: number, W: number): Hit[] {
    const hl = L / 2, hw = W / 2;
    const sides = [-1, 1] as const;
    return [
      { name: 'wall front', zone: 'front', x: hl, y: 0, dirX: -1, dirY: 0, width: W },
      { name: 'wall rear', zone: 'rear', x: -hl, y: 0, dirX: 1, dirY: 0, width: W },
      ...sides.flatMap((s): Hit[] => {
        const tag = s < 0 ? 'L' : 'R';
        return [
          { name: `pole nose ${tag}`, zone: 'front', x: hl, y: s * hw * 0.65, dirX: -1, dirY: 0, width: 4 },
          { name: `pole tail ${tag}`, zone: 'rear', x: -hl, y: s * hw * 0.65, dirX: 1, dirY: 0, width: 4 },
          { name: `pole door ${tag}`, zone: 'side', x: 0, y: s * hw, dirX: 0, dirY: -s, width: 4 },
          { name: `pole fender ${tag}`, zone: 'side', x: hl * 0.55, y: s * hw, dirX: 0, dirY: -s, width: 4 }
        ];
      })
    ];
  }

  /**
   * Переносит точку удара на настоящий контур: у грузовика на этой поперечной координате
   * задний борт может отсутствовать, и столб долетает до кабины.
   */
  function onContour(type: string, hit: Hit): Hit {
    const car: any = { type, ...(vh.CAR_CONFIGS[type as keyof typeof vh.CAR_CONFIGS] as any), damage: {} };
    const nb = nbp.ensureVehicleNodeBeam(car);
    const per = nb.nodes.slice(0, nb.perimeterCount);
    const lat = -hit.x * hit.dirY + hit.y * hit.dirX;
    let h = Infinity;
    per.forEach((a: any, i: number) => {
      const b: any = per[(i + 1) % per.length];
      for (let k = 0; k <= 16; k++) {
        const x = a.x + (b.x - a.x) * k / 16, y = a.y + (b.y - a.y) * k / 16;
        if (Math.abs(-x * hit.dirY + y * hit.dirX - lat) <= hit.width / 2) h = Math.min(h, x * hit.dirX + y * hit.dirY);
      }
    });
    if (!Number.isFinite(h)) return hit;
    return { ...hit, x: h * hit.dirX - lat * hit.dirY, y: h * hit.dirY + lat * hit.dirX };
  }

  const failures: string[] = [];
  let checks = 0;
  let skippedMirror = 0;
  const expect = (ok: boolean, what: string) => { checks++; if (!ok) failures.push(what); };

  for (const type of Object.keys(vh.CAR_CONFIGS)) {
    const cfg: any = vh.CAR_CONFIGS[type as keyof typeof vh.CAR_CONFIGS];
    const hits = hitsFor(cfg.length, cfg.width).map(h => onContour(type, h));
    for (const kmh of [30, 80]) {
      const results = new Map<string, Run>();
      for (const hit of hits) {
        for (const mode of ['instant', 'continuous'] as const) {
          const res = run(type, hit, kmh, mode === 'continuous' ? {} : null);
          const tag = `${type} ${hit.name} ${kmh} ${mode}`;
          // Поперечная координата вдоль борта; край вмятины не шире 0.8 хода препятствия.
          const lat0 = -hit.x * hit.dirY + hit.y * hit.dirX;
          const deepest = Math.max(...res.moved.map(len));
          const reach = hit.width / 2 + Math.max(3, Math.max(deepest, res.depth) * 0.8) + 0.01;
          const stray = res.moved.filter(n => len(n) > 0.05 && (
            Math.abs(-n.x * hit.dirY + n.y * hit.dirX - lat0) > reach ||
            n.x * hit.dirX + n.y * hit.dirY > hit.x * hit.dirX + hit.y * hit.dirY + deepest + 0.5
          ));
          expect(stray.length === 0, `locality: ${tag}: ${stray.length} nodes moved away from the hit`);
          expect(deepest > 0.2, `dent: ${tag}: max ${deepest.toFixed(2)} px`);
          if (mode === 'continuous') results.set(hit.name, res);
        }
        const base = results.get(hit.name)!;
        expect(maxDiff(base, run(type, hit, kmh, { slide: 150 })) < 0.05, `sliding: ${type} ${hit.name} ${kmh}`);
        expect(maxDiff(run(type, hit, kmh, { fps: 30 }), run(type, hit, kmh, { fps: 120 })) < 0.3, `fps: ${type} ${hit.name} ${kmh}`);
      }
      for (const hit of hits.filter(h => h.name.endsWith(' L'))) {
        const left = results.get(hit.name)!;
        const right = results.get(hit.name.replace(/ L$/, ' R'))!;
        // У части моделей сам контур несимметричен (детали одного борта) - зеркальности там нет по построению.
        if (!left.moved.every(n => right.moved.some(o => Math.hypot(o.x - n.x, o.y + n.y) < 0.05))) {
          skippedMirror++;
          continue;
        }
        let worst = 0;
        for (const n of left.moved) {
          const m = right.moved.find(o => Math.hypot(o.x - n.x, o.y + n.y) < 0.05);
          if (m) worst = Math.max(worst, Math.hypot(n.dx - m.dx, n.dy + m.dy));
        }
        expect(worst < 0.3, `mirror: ${type} ${hit.name.slice(0, -2)} ${kmh}: ${worst.toFixed(2)} px`);
      }
    }
  }

  const byKind = new Map<string, number>();
  for (const f of failures) byKind.set(f.split(':')[0], (byKind.get(f.split(':')[0]) ?? 0) + 1);
  console.log(failures.slice(0, 30).join('\n'));
  console.log(`checks=${checks} failed=${failures.length} mirrorSkippedAsymmetricBody=${skippedMirror}`, Object.fromEntries(byKind));
  process.exit(failures.length ? 1 : 0);
}
main();
