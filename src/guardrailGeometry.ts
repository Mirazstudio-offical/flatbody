/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { GuardrailSegment, Vector2D } from './types';

/**
 * Единая геометрия отбойника для физики, отрисовки, теней и пешеходов:
 * ломаная curvePoints (OSM) либо отрезок x1,y1 - x2,y2, плюс вмятины.
 * Позиция вдоль отбойника s измеряется в пикселях по длине ломаной.
 */
export interface RailShape {
  pts: Vector2D[];
  cum: number[];
  length: number;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

export interface RailPathPoint {
  x: number;
  y: number;
  s: number;
}

/** Наибольшее смещение вмятины, px. */
export const MAX_DENT_PX = 14;

/** Какую долю длины концевой элемент может смяться. */
export const TERMINAL_CRUSH_FRACTION = 0.75;

/** Текущая длина концевого элемента за концом рейки: ею он и нарисован, и сталкивает. */
export function getTerminalLength(rail: GuardrailSegment, atStart: boolean): number {
  if (!(atStart ? rail.hasStartAttenuator : rail.hasEndAttenuator)) return 0;
  const length = (atStart ? rail.startAttenuatorLength : rail.endAttenuatorLength) || TERMINAL_LENGTH;
  const compression = atStart ? rail.startAttenuatorCompression : rail.endAttenuatorCompression;
  return length * (1 - TERMINAL_CRUSH_FRACTION * Math.max(0, Math.min(1, compression)));
}

/** Длина демпфирующего буфера, если в карте не задана. */
export const TERMINAL_LENGTH = 55;
/** Длина спуска конца балки в землю (ГОСТ: понижение до поверхности дороги). */
export const RAMP_LENGTH = 100;

/** Конец балки без буфера уходит в землю. Заборы и бетон так не делают. */
export function getRampLength(rail: GuardrailSegment, atStart: boolean): number {
  if (atStart ? rail.hasStartAttenuator : rail.hasEndAttenuator) return 0;
  if (rail.type !== 'w_beam' && rail.type !== 'double_w_beam') return 0;
  return Math.min(RAMP_LENGTH, getRailShape(rail).length * 0.25);
}

/** Высота балки в точке s: 0 у земли, 1 полная. */
export function getRailHeight(rail: GuardrailSegment, s: number): number {
  const length = getRailShape(rail).length;
  let height = 1;
  const start = getRampLength(rail, true);
  const end = getRampLength(rail, false);
  if (start) height = Math.min(height, s / start);
  if (end) height = Math.min(height, (length - s) / end);
  return Math.max(0, height);
}

const shapeCache = new WeakMap<GuardrailSegment, RailShape>();

export function getRailShape(rail: GuardrailSegment): RailShape {
  const cached = shapeCache.get(rail);
  if (cached) return cached;
  const src = rail.curvePoints && rail.curvePoints.length >= 2
    ? rail.curvePoints
    : [{ x: rail.x1, y: rail.y1 }, { x: rail.x2, y: rail.y2 }];
  const pts: Vector2D[] = [src[0]];
  const cum: number[] = [0];
  for (let i = 1; i < src.length; i++) {
    const last = pts[pts.length - 1];
    const d = Math.hypot(src[i].x - last.x, src[i].y - last.y);
    if (d < 0.5) continue;
    pts.push(src[i]);
    cum.push(cum[cum.length - 1] + d);
  }
  const shape: RailShape = {
    pts,
    cum,
    length: cum[cum.length - 1],
    minX: Math.min(...pts.map((p) => p.x)),
    minY: Math.min(...pts.map((p) => p.y)),
    maxX: Math.max(...pts.map((p) => p.x)),
    maxY: Math.max(...pts.map((p) => p.y)),
  };
  shapeCache.set(rail, shape);
  return shape;
}

export function railOverlapsRect(rail: GuardrailSegment, minX: number, minY: number, maxX: number, maxY: number): boolean {
  const b = getRailShape(rail);
  return b.maxX >= minX && b.minX <= maxX && b.maxY >= minY && b.minY <= maxY;
}

export function getDentOffset(rail: GuardrailSegment, s: number): number {
  if (!rail.deformations || rail.deformations.length === 0) return 0;
  const length = getRailShape(rail).length;
  let total = 0;
  for (const def of rail.deformations) {
    const dist = Math.abs(s - def.t * length);
    const span = def.extent || 36;
    if (dist < span) total += def.lateralOffset * 0.5 * (1 + Math.cos((dist / span) * Math.PI));
  }
  return Math.max(-MAX_DENT_PX, Math.min(MAX_DENT_PX, total));
}

/** Точка на отбойнике (с вмятинами) и направление участка. */
export function getRailPoint(rail: GuardrailSegment, s: number): { x: number; y: number; tx: number; ty: number } {
  const { pts, cum, length } = getRailShape(rail);
  const cs = Math.max(0, Math.min(length, s));
  let i = 1;
  while (i < pts.length - 1 && cum[i] < cs) i++;
  const a = pts[i - 1];
  const b = pts[i] ?? a;
  const len = (cum[i] ?? 0) - cum[i - 1] || 1;
  const tx = (b.x - a.x) / len;
  const ty = (b.y - a.y) / len;
  const off = getDentOffset(rail, cs);
  return { x: a.x + tx * (cs - cum[i - 1]) - ty * off, y: a.y + ty * (cs - cum[i - 1]) + tx * off, tx, ty };
}

/**
 * Куски отбойника внутри прямоугольника. Каждый кусок - ломаная с вмятинами.
 * Длинные прямые (десятки километров) не разбиваются целиком.
 */
export function getRailRuns(rail: GuardrailSegment, minX: number, minY: number, maxX: number, maxY: number): RailPathPoint[][] {
  const { pts, cum } = getRailShape(rail);
  const length = cum[cum.length - 1];
  const runs: RailPathPoint[][] = [];
  let run: RailPathPoint[] = [];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1];
    const b = pts[i];
    const segLen = cum[i] - cum[i - 1];
    const tx = (b.x - a.x) / segLen;
    const ty = (b.y - a.y) / segLen;
    let lo = 0;
    let hi = segLen;
    for (const [p, d, min, max] of [[a.x, tx, minX, maxX], [a.y, ty, minY, maxY]]) {
      if (Math.abs(d) < 1e-9) {
        if (p < min || p > max) hi = -1;
        continue;
      }
      const u0 = (min - p) / d;
      const u1 = (max - p) / d;
      lo = Math.max(lo, Math.min(u0, u1));
      hi = Math.min(hi, Math.max(u0, u1));
    }
    if (hi < lo) continue;

    const samples = [cum[i - 1] + lo, cum[i - 1] + hi];
    for (const def of rail.deformations || []) {
      const c = def.t * length;
      const span = def.extent || 36;
      const from = Math.max(cum[i - 1] + lo, c - span);
      const to = Math.min(cum[i - 1] + hi, c + span);
      for (let s = from; s < to; s += 6) samples.push(s);
      if (from < to) samples.push(to);
    }
    samples.sort((m, n) => m - n);

    const last = run[run.length - 1];
    if (last && Math.abs(last.s - samples[0]) > 0.5) {
      runs.push(run);
      run = [];
    }
    for (const s of samples) {
      const prev = run[run.length - 1];
      if (prev && s - prev.s < 0.5) continue;
      const off = getDentOffset(rail, s);
      const local = s - cum[i - 1];
      run.push({ x: a.x + tx * local - ty * off, y: a.y + ty * local + tx * off, s });
    }
  }
  if (run.length) runs.push(run);
  return runs;
}

/** Ближайшая точка отбойника к (x, y) в пределах reach. */
export function closestPointOnRail(
  rail: GuardrailSegment,
  x: number,
  y: number,
  reach: number
): { x: number; y: number; dist: number; nx: number; ny: number } | null {
  const pad = reach + MAX_DENT_PX;
  if (!railOverlapsRect(rail, x - pad, y - pad, x + pad, y + pad)) return null;
  let best: { x: number; y: number; dist: number; nx: number; ny: number } | null = null;
  for (const run of getRailRuns(rail, x - pad, y - pad, x + pad, y + pad)) {
    for (let i = 1; i < run.length; i++) {
      const a = run[i - 1];
      const dx = run[i].x - a.x;
      const dy = run[i].y - a.y;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1e-6) continue;
      const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / lenSq));
      const cx = a.x + dx * t;
      const cy = a.y + dy * t;
      const dist = Math.hypot(x - cx, y - cy);
      if (dist < reach && (!best || dist < best.dist)) {
        const len = Math.sqrt(lenSq);
        best = {
          x: cx,
          y: cy,
          dist,
          nx: dist > 0.001 ? (x - cx) / dist : -dy / len,
          ny: dist > 0.001 ? (y - cy) / dist : dx / len,
        };
      }
    }
  }
  return best;
}
