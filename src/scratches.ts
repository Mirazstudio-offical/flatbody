/**
 * Царапины. Неровность препятствия чертит по кузову назад от точки контакта:
 * длина равна пройденному пути, направление обратно движению, вид зависит от материала.
 */
import type { ScratchMark, Vehicle } from './types';
import { ContactMaterial, carrierVelocity } from './crashDebris';

const MAX_MARKS = 28;
/** Скольжение, с которого краска царапается (1 м/с). */
const SLIDE_MIN = 16;

const active = new WeakMap<Vehicle, { mark: ScratchMark; at: number; x: number; y: number }>();

function addMark(marks: ScratchMark[], mark: ScratchMark): void {
  if (marks.length >= MAX_MARKS) {
    // Вытесняется самая незаметная: мелкая и короткая
    let worst = 0;
    for (let i = 1; i < marks.length; i++) {
      if (marks[i].depth * marks[i].length < marks[worst].depth * marks[worst].length) worst = i;
    }
    marks.splice(worst, 1);
  }
  marks.push(mark);
}

/**
 * Один контакт. Можно вызывать на каждом подшаге: путь считается по времени.
 * Нормаль (nx, ny) смотрит от кузова в препятствие.
 */
export function scratchVehicle(
  v: Vehicle,
  contactX: number,
  contactY: number,
  nx: number,
  ny: number,
  impactSpeed: number,
  slideSpeed: number,
  material: ContactMaterial,
  paint?: string,
): void {
  const marks = v.damage?.scratches;
  if (!marks || material === 'soft') return;

  const c = Math.cos(v.angle);
  const s = Math.sin(v.angle);
  const halfL = v.length / 2;
  const halfW = v.width / 2;
  const dx = contactX - v.x;
  const dy = contactY - v.y;
  const x = Math.max(-halfL + 1.2, Math.min(halfL - 1.2, dx * c + dy * s));
  const y = Math.max(-halfW + 1.2, Math.min(halfW - 1.2, -dx * s + dy * c));
  const base = { material, paint, seed: (Math.random() * 16384) | 0 };

  if (slideSpeed < SLIDE_MIN) {
    // Удар без скольжения не чертит: краска лишь скалывается пятнышком
    if (impactSpeed < 40 || marks.some(m => Math.hypot(m.x - x, m.y - y) < 3)) return;
    addMark(marks, { ...base, x, y, length: 1.5 + Math.random() * 1.5, angle: Math.random() * Math.PI,
      depth: Math.min(0.9, impactSpeed / 220) });
    return;
  }

  // Куда кузов движется вдоль поверхности, в его собственных координатах
  const car = carrierVelocity(v);
  let tx = -ny;
  let ty = nx;
  if (car.x * tx + car.y * ty < 0) {
    tx = -tx;
    ty = -ty;
  }
  const ux = tx * c + ty * s;
  const uy = -tx * s + ty * c;
  // По стоящей машине скользит чужая: в какую сторону, по своей скорости не узнать
  const struck = Math.hypot(car.x, car.y) < slideSpeed * 0.5;

  const now = performance.now() / 1000;
  const prev = active.get(v);
  const same = prev && now - prev.at < 0.15 && marks.includes(prev.mark) &&
    prev.mark.material === material && Math.hypot(prev.x - x, prev.y - y) < 7;
  const elapsed = same ? Math.min(1 / 30, now - prev.at) : 1 / 60;

  let mark: ScratchMark;
  let ax = x;
  let ay = y;
  if (same) {
    mark = prev.mark;
    ax = prev.x;
    ay = prev.y;
    prev.at = now;
  } else {
    mark = { ...base, x, y, length: 0, angle: Math.atan2(uy, ux), depth: 0.15 };
    addMark(marks, mark);
    active.set(v, { mark, at: now, x, y });
  }

  const dirX = Math.cos(mark.angle);
  const dirY = Math.sin(mark.angle);
  // Борозда не выходит за кузов
  let room = v.length * 0.9;
  if (Math.abs(dirX) > 0.05) room = Math.min(room, Math.max(0, halfL - 1 + Math.sign(dirX) * ax) / Math.abs(dirX));
  if (Math.abs(dirY) > 0.05) room = Math.min(room, Math.max(0, halfW - 1 + Math.sign(dirY) * ay) / Math.abs(dirY));
  mark.length = Math.max(1, Math.min(room, mark.length + slideSpeed * elapsed));
  // Передний конец остаётся у точки контакта, хвост тянется назад
  const shift = struck ? 0 : mark.length / 2;
  mark.x = ax - dirX * shift;
  mark.y = ay - dirY * shift;
  // Глубже от сильного прижима и долгого трения
  mark.depth = Math.min(1, Math.max(mark.depth, 0.15 + impactSpeed / 180 + mark.length / 90 + slideSpeed / 900));
}

/** Рисует след в координатах кузова; deform переносит точки на смятый металл. */
export function drawScratchMark(
  ctx: CanvasRenderingContext2D,
  mark: ScratchMark,
  deform: (x: number, y: number) => [number, number] = (x, y) => [x, y],
): void {
  const seed = mark.seed ?? ((Math.abs(mark.x * 31 + mark.y * 17) * 10) | 0);
  const cos = Math.cos(mark.angle);
  const sin = Math.sin(mark.angle);
  const half = mark.length / 2;
  const depth = mark.depth;

  /** Одна борозда со сдвигом offset поперёк, с дрожанием и разрывами. */
  const groove = (offset: number, from: number, to: number, color: string, width: number, k: number) => {
    const steps = Math.max(2, Math.min(9, Math.ceil(mark.length / 6)));
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.beginPath();
    let pen = false;
    for (let i = 0; i <= steps; i++) {
      const along = -half + (from + (to - from) * (i / steps)) * mark.length;
      const jitter = offset + (((seed >> ((i + k) % 9)) & 3) - 1.5) * 0.18;
      const [px, py] = deform(mark.x + cos * along - sin * jitter, mark.y + sin * along + cos * jitter);
      // Металл местами отскакивает от неровности, и след прерывается
      const gap = steps > 3 && (seed + i * 7 + k * 5) % 11 === 0;
      if (pen && !gap) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
      pen = true;
    }
    ctx.stroke();
  };

  ctx.lineCap = 'round';
  // Чужая краска остаётся широким мазком
  if (mark.paint) {
    ctx.globalAlpha = 0.55 + depth * 0.25;
    groove(0.3, 0.08, 0.92, mark.paint, 1.1 + depth, 1);
  }

  const rough = mark.material === 'concrete';
  const count = mark.material === 'wood' ? 2 : rough ? 3 + (seed % 3) : 2;
  for (let i = 0; i < count; i++) {
    const offset = (i - (count - 1) / 2) * (rough ? 0.8 : 0.6);
    const from = ((seed >> i) & 7) * 0.04;
    const to = 1 - ((seed >> (i + 3)) & 7) * 0.035;
    // Мелкая: матовый лак. Средняя: серый грунт.
    ctx.globalAlpha = 0.3 + depth * 0.4;
    groove(offset, from, to, depth < 0.4 || mark.material === 'wood' ? '#f1f5f9' : '#9ca3af', 0.35 + depth * 0.25, i);
  }
  // Глубокая: до голого металла с тёмной кромкой
  if (depth > 0.65 && mark.material !== 'wood') {
    ctx.globalAlpha = 0.7;
    groove(0.35, 0.2, 0.8, '#1f2937', 0.5, 4);
    ctx.globalAlpha = 0.95;
    groove(0, 0.2, 0.8, '#e5e7eb', 0.55, 4);
  }
  ctx.globalAlpha = 1;
}
