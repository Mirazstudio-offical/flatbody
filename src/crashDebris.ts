/**
 * Искры и осколки при авариях: что летит, откуда, куда и как падает.
 * Масштаб мира 16 px = 1 м, поэтому g = 9.81 * 16.
 */
import type { GameWorld, Particle, Vehicle } from './types';

export type ContactMaterial = 'metal' | 'concrete' | 'wood' | 'soft';

const PX_PER_M = 16;
const GRAVITY = 9.81 * PX_PER_M;
/** Скольжение, с которого металл даёт искры (2 м/с). */
export const SPARK_SLIDE_MIN = 2 * PX_PER_M;
/** Удар без скольжения даёт искры только с 25 км/ч. */
const SPARK_IMPACT_MIN = 110;
/** Лежащие осколки живут своим лимитом и не вытесняются дымом. */
export const RESTING_DEBRIS_LIMIT = 700;

export function isRestingDebris(p: Particle): boolean {
  return !!p.splatted && (p.type === 'glass_shard' || p.type === 'debris');
}

export function propContactMaterial(type: string): ContactMaterial {
  if (/cone|bush|shrub|hay|sandbox|flower|anthill/.test(type)) return 'soft';
  if (/wood|fence|bench|log|picket|tree|stump/.test(type)) return 'wood';
  if (/concrete|bollard|stone|brick|rock/.test(type)) return 'concrete';
  return 'metal';
}

const rand = (a: number, b: number) => a + Math.random() * (b - a);

interface Track {
  /** Скорость до удара: держится, пока физика уже погасила скорость машины. */
  vx: number;
  vy: number;
  flags: number;
  sparkAt: number;
  sparkCarry: number;
  burstAt: number;
  chipsAt: number;
}

const tracks = new WeakMap<Vehicle, Track>();

const F_HEAD_L = 1, F_HEAD_R = 2, F_TAIL_L = 4, F_TAIL_R = 8, F_WINDSHIELD = 16,
  F_WIN_L = 32, F_WIN_R = 64, F_WIN_REAR = 128, F_RADIATOR = 256;

function damageFlags(v: Vehicle): number {
  const d = v.damage;
  if (!d) return 0;
  // Стёкол мотоциклу и прицепу не положено, фары и фонари у них бьются по своим флагам
  const glazed = !/^(moto_|moped_|trailer_|tractor_|excavator)/.test(v.type || '');
  return (d.leftHeadlightBroken ? F_HEAD_L : 0) |
    (d.rightHeadlightBroken ? F_HEAD_R : 0) |
    (d.leftTaillightBroken ? F_TAIL_L : 0) |
    (d.rightTaillightBroken ? F_TAIL_R : 0) |
    (glazed && d.windshieldCracked ? F_WINDSHIELD : 0) |
    (glazed && d.leftDent > 4 ? F_WIN_L : 0) |
    (glazed && d.rightDent > 4 ? F_WIN_R : 0) |
    (glazed && d.rearGlassCracked ? F_WIN_REAR : 0) |
    (v.engineState?.radiatorPunctured ? F_RADIATOR : 0);
}

function getTrack(v: Vehicle): Track {
  let t = tracks.get(v);
  if (!t) {
    t = { vx: v.vx || 0, vy: v.vy || 0, flags: damageFlags(v), sparkAt: 0, sparkCarry: 0, burstAt: 0, chipsAt: 0 };
    tracks.set(v, t);
  }
  return t;
}

export function carrierVelocity(v: Vehicle): { x: number; y: number } {
  const t = getTrack(v);
  const vx = v.vx || 0;
  const vy = v.vy || 0;
  return vx * vx + vy * vy >= t.vx * t.vx + t.vy * t.vy ? { x: vx, y: vy } : { x: t.vx, y: t.vy };
}

// --- ИСКРЫ ---

function pushSpark(world: GameWorld, x: number, y: number, vx: number, vy: number): void {
  // Крупных раскалённых частиц мало, мелких много: отсюда разная длина и жизнь
  const big = Math.random() ** 2;
  world.particles.push({
    x: x + rand(-1.5, 1.5),
    y: y + rand(-1.5, 1.5),
    vx,
    vy,
    radius: 0.25 + big * 0.5,
    color: '#ffffff',
    alpha: 1,
    life: 0,
    maxLife: 0.12 + big * 0.55,
    type: 'spark',
    z: rand(1, 6),
    vz: rand(-8, 30),
    bounces: Math.random() < 0.6 ? 2 : 1,
    shapeSeed: (Math.random() * 16384) | 0,
  });
}

/**
 * Искры контакта. Вызывать можно хоть на каждом подшаге: поток считается по времени,
 * а не по числу вызовов. Нормаль (nx, ny) смотрит от кузова в препятствие.
 */
export function emitContactSparks(
  world: GameWorld,
  v: Vehicle,
  x: number,
  y: number,
  nx: number,
  ny: number,
  impactSpeed: number,
  slideSpeed: number,
  material: ContactMaterial,
): void {
  if (!world.particles || (material !== 'metal' && material !== 'concrete')) return;
  const t = getTrack(v);
  const now = performance.now() / 1000;
  const car = carrierVelocity(v);

  let tx = -ny;
  let ty = nx;
  const along = car.x * tx + car.y * ty;
  if (along < 0) {
    tx = -tx;
    ty = -ty;
  }

  // Стоящую машину, по которой проехали боком, обслуживает вызов для той, что едет
  if (slideSpeed > SPARK_SLIDE_MIN && Math.hypot(car.x, car.y) > slideSpeed * 0.5) {
    const elapsed = now - t.sparkAt;
    if (elapsed > 0.004) {
      t.sparkAt = now;
      const rate = Math.min(170, (slideSpeed - SPARK_SLIDE_MIN) * 0.55 + 12) * (material === 'concrete' ? 0.7 : 1);
      t.sparkCarry += rate * Math.min(elapsed, 1 / 30);
      const count = Math.floor(t.sparkCarry);
      t.sparkCarry -= count;
      // Сорванная частица летит вперёд по ходу скольжения, но медленнее металла
      const baseX = car.x - tx * slideSpeed;
      const baseY = car.y - ty * slideSpeed;
      for (let i = 0; i < count; i++) {
        const f = rand(0.3, 0.9);
        const side = rand(-0.16, 0.16) * slideSpeed;
        pushSpark(world, x, y, baseX + tx * slideSpeed * f - ty * side, baseY + ty * slideSpeed * f + tx * side);
      }
    }
  }

  if (impactSpeed > SPARK_IMPACT_MIN && now - t.burstAt > 0.4) {
    t.burstAt = now;
    const count = Math.min(16, Math.floor(3 + (impactSpeed - SPARK_IMPACT_MIN) * 0.05));
    for (let i = 0; i < count; i++) {
      // Выдавливаются из шва вдоль поверхности, в обе стороны
      const across = rand(-0.6, 0.6) * impactSpeed;
      const back = rand(0, 0.15) * impactSpeed;
      pushSpark(world, x, y,
        car.x * rand(0.1, 0.4) - ny * across - nx * back,
        car.y * rand(0.1, 0.4) + nx * across - ny * back);
    }
  }
}

/** Искры из-под оторванной стальной детали, волочащейся по асфальту. */
export function emitDraggedPartSparks(
  world: GameWorld,
  part: { x: number; y: number; vx: number; vy: number; angle: number; length: number; width: number; partType: string },
  dt: number,
): void {
  const speed = Math.hypot(part.vx, part.vy);
  if (speed < SPARK_SLIDE_MIN * 1.5 || !world.particles) return;
  // Бампер пластиковый: искрит лишь крепёж
  const share = part.partType.startsWith('bumper') ? 0.15 : 1;
  const expected = Math.min(60, speed * 0.3) * share * dt;
  let count = Math.floor(expected);
  if (Math.random() < expected - count) count++;
  const c = Math.cos(part.angle);
  const s = Math.sin(part.angle);
  for (let i = 0; i < count; i++) {
    const u = rand(-0.5, 0.5) * part.length;
    const w = rand(-0.5, 0.5) * part.width;
    const f = rand(0.3, 0.9);
    pushSpark(world, part.x + c * u - s * w, part.y + s * u + c * w,
      part.vx * f + rand(-15, 15), part.vy * f + rand(-15, 15));
  }
}

// --- ОСКОЛКИ ---

interface FragmentSpec {
  x: number;
  y: number;
  /** Скорость машины, которую осколок сохраняет по инерции. */
  vx: number;
  vy: number;
  /** Разлёт от самого разрушения, px/с. */
  scatter: number;
  height: number;
  radius: number;
  color: string;
}

function pushFragment(world: GameWorld, s: FragmentSpec, extra: Partial<Particle>): void {
  const a = Math.random() * Math.PI * 2;
  const sp = Math.random() * s.scatter;
  const keep = rand(0.55, 1);
  world.particles.push({
    x: s.x + rand(-2, 2),
    y: s.y + rand(-2, 2),
    vx: s.vx * keep + Math.cos(a) * sp,
    vy: s.vy * keep + Math.sin(a) * sp,
    radius: s.radius,
    color: s.color,
    alpha: 0.95,
    initialAlpha: 0.95,
    life: 0,
    maxLife: rand(240, 320),
    type: 'debris',
    z: s.height * rand(0.6, 1.1),
    vz: rand(-10, 35),
    bounces: 2,
    splatted: false,
    angle: Math.random() * Math.PI * 2,
    angularVelocity: rand(-16, 16),
    shapeSeed: (Math.random() * 16384) | 0,
    ...extra,
  });
}

/** Закалённое стекло (боковое, заднее, остановки): россыпь кубиков около сантиметра. */
export function spawnTemperedGlass(world: GameWorld, x: number, y: number, vx: number, vy: number, height = 16, count = 36): void {
  for (let i = 0; i < count; i++) {
    // Несколько кубиков держатся пластинкой
    const clump = i % 12 === 0;
    pushFragment(world, {
      x, y, vx, vy, scatter: 55, height, radius: clump ? rand(0.8, 1.2) : rand(0.3, 0.55),
      color: i % 3 === 0 ? '#d1fae5' : '#cfe8f3',
    }, { type: 'glass_shard', glassSubtype: 'safety_pebble', aspect: 1.1 });
  }
}

/** Рассеиватель фары или фонаря: несколько неровных кусков пластика и мелочь. */
export function spawnLensShards(world: GameWorld, x: number, y: number, vx: number, vy: number, rear: boolean): void {
  for (let i = 0; i < 14; i++) {
    const big = i < 4;
    pushFragment(world, {
      x, y, vx, vy, scatter: 45, height: 11, radius: big ? rand(0.8, 1.3) : rand(0.3, 0.5),
      color: rear ? (i % 5 === 0 ? '#f59e0b' : '#b91c1c') : '#e8f1f8',
    }, { type: 'glass_shard', glassSubtype: rear ? 'taillight' : 'headlight', aspect: big ? rand(1.3, 1.8) : 1.1 });
  }
}

/** Чешуйки краски, обломки чёрного пластика и, от бетона, крошка. */
function spawnImpactChips(world: GameWorld, v: Vehicle, x: number, y: number, vx: number, vy: number,
  impactSpeed: number, material: ContactMaterial): void {
  const strength = Math.min(1, (impactSpeed - 5 * PX_PER_M) / (15 * PX_PER_M));
  const base = { x, y, vx, vy, scatter: 20 + impactSpeed * 0.25, height: 9 };
  for (let i = 0; i < 3 + Math.floor(strength * 10); i++) {
    pushFragment(world, { ...base, radius: rand(0.35, 0.7), color: v.color },
      { debrisSubtype: 'metal_flake', secondaryColor: '#6b7280', aspect: rand(1.1, 1.6) });
  }
  for (let i = 0; i < 1 + Math.floor(strength * 6); i++) {
    pushFragment(world, { ...base, radius: rand(0.6, i === 0 ? 1.8 : 1.1), color: '#1f2428' },
      { debrisSubtype: 'plastic_chunk', aspect: rand(1.3, 2.1) });
  }
  if (material === 'concrete') {
    for (let i = 0; i < 3 + Math.floor(strength * 6); i++) {
      pushFragment(world, { x, y, vx: vx * 0.15, vy: vy * 0.15, scatter: 40, height: 7, radius: rand(0.4, 1), color: '#a8a29e' },
        { debrisSubtype: 'concrete_chip', secondaryColor: '#6f6a66' });
    }
  }
}

/** Всё, что даёт один удар: искры по материалу и отколовшееся в точке контакта. */
export function emitImpactEffects(
  world: GameWorld,
  v: Vehicle,
  x: number,
  y: number,
  nx: number,
  ny: number,
  impactSpeed: number,
  slideSpeed: number,
  material: ContactMaterial,
): void {
  if (!world.particles) return;
  emitContactSparks(world, v, x, y, nx, ny, impactSpeed, slideSpeed, material);

  const t = getTrack(v);
  const now = performance.now() / 1000;
  if (material !== 'soft' && impactSpeed > 5 * PX_PER_M && now - t.chipsAt > 0.5) {
    t.chipsAt = now;
    const car = carrierVelocity(v);
    spawnImpactChips(world, v, x, y, car.x, car.y, impactSpeed, material);
  }
}

// Где что стоит на кузове: доля полудлины, доля полуширины
const GLASS_SPOTS: ReadonlyArray<readonly [number, number, number]> = [
  [F_HEAD_L, 0.96, -0.68],
  [F_HEAD_R, 0.96, 0.68],
  [F_TAIL_L, -0.96, -0.68],
  [F_TAIL_R, -0.96, 0.68],
  [F_WINDSHIELD, 0.28, 0],
  [F_WIN_L, -0.05, -0.92],
  [F_WIN_R, -0.05, 0.92],
  [F_WIN_REAR, -0.5, 0],
  [F_RADIATOR, 0.95, 0],
];

/**
 * Раз в кадр: то, что разбилось именно сейчас, сыплется из своего места.
 * Повторные удары по уже разбитой фаре стекла не дают.
 */
export function trackVehicleBreakage(world: GameWorld, dt: number): void {
  if (!world.vehicles) return;
  const decay = Math.exp(-dt / 0.2);
  for (const v of world.vehicles) {
    const known = tracks.has(v);
    const t = getTrack(v);
    const flags = damageFlags(v);
    const fresh = known ? flags & ~t.flags : 0;
    t.flags = flags;

    if (fresh) {
      const car = carrierVelocity(v);
      const c = Math.cos(v.angle);
      const s = Math.sin(v.angle);
      for (const [flag, fl, fw] of GLASS_SPOTS) {
        if (!(fresh & flag)) continue;
        const lx = fl * v.length * 0.5;
        const ly = fw * v.width * 0.5;
        const x = v.x + c * lx - s * ly;
        const y = v.y + s * lx + c * ly;
        if (flag <= F_TAIL_R) {
          spawnLensShards(world, x, y, car.x, car.y, flag >= F_TAIL_L);
        } else if (flag === F_WINDSHIELD) {
          // Многослойное лобовое трескается и остаётся в проёме, отлетают только крошки
          spawnTemperedGlass(world, x, y, car.x, car.y, 18, 6);
        } else if (flag === F_RADIATOR) {
          for (let i = 0; i < 4; i++) {
            world.particles.push({
              x: x + rand(-4, 4), y: y + rand(-4, 4),
              vx: car.x * 0.2 + rand(-35, 35), vy: car.y * 0.2 + rand(-35, 35),
              radius: rand(7, 14), color: '#f8fafc', alpha: 0.65, initialAlpha: 0.65,
              life: 0, maxLife: rand(1, 1.7), type: 'engine_smoke', isSteam: true,
              tempC: 108, buoyancy: 16, expansionRate: 15,
            });
          }
        } else {
          spawnTemperedGlass(world, x, y, car.x, car.y);
        }
      }
    }

    const vx = v.vx || 0;
    const vy = v.vy || 0;
    if (vx * vx + vy * vy >= t.vx * t.vx + t.vy * t.vy) {
      t.vx = vx;
      t.vy = vy;
    } else {
      t.vx = vx + (t.vx - vx) * decay;
      t.vy = vy + (t.vy - vy) * decay;
    }
  }
}

// --- ПОЛЁТ ---

export function stepSpark(p: Particle, dt: number): void {
  const drag = Math.exp(-2.2 * dt);
  p.vx *= drag;
  p.vy *= drag;
  p.vz = (p.vz ?? 15) - GRAVITY * dt;
  p.z = (p.z ?? 2) + p.vz * dt;
  if (p.z <= 0) {
    p.z = 0;
    if ((p.bounces ?? 1) > 0) {
      p.bounces = (p.bounces ?? 1) - 1;
      p.vz = -p.vz * 0.45;
      p.vx = p.vx * 0.75 + rand(-18, 18);
      p.vy = p.vy * 0.75 + rand(-18, 18);
    } else {
      p.vz = 0;
      const grip = Math.exp(-6 * dt);
      p.vx *= grip;
      p.vy *= grip;
    }
  }
  p.life += dt;
  p.alpha = Math.max(0, 1 - (p.life / p.maxLife) ** 3);
}

/** Осколок: полёт, отскок, скольжение по асфальту до остановки. */
export function stepFragment(p: Particle, dt: number): void {
  p.life += dt;
  if (p.splatted) {
    p.vx = 0;
    p.vy = 0;
    p.alpha = (p.initialAlpha ?? 0.92) * Math.min(1, Math.max(0, p.maxLife - p.life) / 20);
    return;
  }

  p.alpha = p.initialAlpha ?? 0.92;
  p.angle = (p.angle ?? 0) + (p.angularVelocity ?? 0) * dt;
  p.z = p.z ?? 1.4;
  p.vz = p.vz ?? 25;

  if (p.z > 0 || p.vz > 0) {
    // Чешуйка краски лёгкая и тормозится воздухом сильнее стекла и пластика
    const drag = Math.exp(-(p.debrisSubtype === 'metal_flake' ? 2.5 : 0.5) * dt);
    p.vx *= drag;
    p.vy *= drag;
    p.vz -= GRAVITY * dt;
    p.z += p.vz * dt;
    if (p.z <= 0) {
      p.z = 0;
      const soft = p.debrisSubtype === 'sand_grain' || p.debrisSubtype === 'liquid_drop';
      if (!soft && (p.bounces ?? 2) > 0 && p.vz < -20) {
        p.bounces = (p.bounces ?? 2) - 1;
        p.vz = -p.vz * 0.3;
        p.vx = p.vx * 0.8 + rand(-10, 10);
        p.vy = p.vy * 0.8 + rand(-10, 10);
        p.angularVelocity = (p.angularVelocity ?? 0) * 0.7;
      } else {
        p.vz = 0;
        if (soft) {
          p.vx = 0;
          p.vy = 0;
        }
      }
    }
    return;
  }

  // Трение скольжения около 0.55 g
  const speed = Math.hypot(p.vx, p.vy);
  const next = speed - 0.55 * GRAVITY * dt;
  if (next <= 2) {
    p.vx = 0;
    p.vy = 0;
    p.angularVelocity = 0;
    p.splatted = true;
    p.isGrounded = true;
  } else {
    p.vx *= next / speed;
    p.vy *= next / speed;
    p.angularVelocity = (p.angularVelocity ?? 0) * Math.exp(-4 * dt);
  }
}
