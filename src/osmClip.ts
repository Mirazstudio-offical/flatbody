/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { Vector2D } from './types';

/**
 * Обрезка геометрии по прямоугольнику мира. Overpass отдаёт реку, озеро или заповедник целиком, на сотни километров,
 * и пространственные сетки, покрывающие такие габариты, переполняют Map (RangeError).
 */
export interface ClipRect {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Отсечение многоугольника прямоугольником (Sutherland-Hodgman). Пустой массив, если пересечения нет. */
export function clipRingToRect(ring: Vector2D[], rect: ClipRect): Vector2D[] {
  const edges: Array<[(p: Vector2D) => boolean, (a: Vector2D, b: Vector2D) => Vector2D]> = [
    [(p) => p.x >= rect.minX, (a, b) => ({ x: rect.minX, y: a.y + ((b.y - a.y) * (rect.minX - a.x)) / (b.x - a.x) })],
    [(p) => p.x <= rect.maxX, (a, b) => ({ x: rect.maxX, y: a.y + ((b.y - a.y) * (rect.maxX - a.x)) / (b.x - a.x) })],
    [(p) => p.y >= rect.minY, (a, b) => ({ y: rect.minY, x: a.x + ((b.x - a.x) * (rect.minY - a.y)) / (b.y - a.y) })],
    [(p) => p.y <= rect.maxY, (a, b) => ({ y: rect.maxY, x: a.x + ((b.x - a.x) * (rect.maxY - a.y)) / (b.y - a.y) })],
  ];
  let out = ring;
  for (const [inside, cross] of edges) {
    const input = out;
    out = [];
    for (let i = 0; i < input.length; i++) {
      const prev = input[(i + input.length - 1) % input.length];
      const cur = input[i];
      if (inside(cur)) {
        if (!inside(prev)) out.push(cross(prev, cur));
        out.push(cur);
      } else if (inside(prev)) {
        out.push(cross(prev, cur));
      }
    }
    if (out.length === 0) break;
  }
  return out;
}

/** Отсечение ломаной прямоугольником: возвращает отдельные куски, лежащие внутри. */
export function clipPolylineToRect(line: Vector2D[], rect: ClipRect): Vector2D[][] {
  const runs: Vector2D[][] = [];
  let run: Vector2D[] = [];
  const flush = () => {
    if (run.length >= 2) runs.push(run);
    run = [];
  };
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1];
    const b = line[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    // Liang-Barsky: параметры входа и выхода отрезка
    let t0 = 0;
    let t1 = 1;
    let visible = true;
    for (const [p, q] of [[-dx, a.x - rect.minX], [dx, rect.maxX - a.x], [-dy, a.y - rect.minY], [dy, rect.maxY - a.y]]) {
      if (p === 0) {
        if (q < 0) visible = false;
      } else if (p < 0) {
        t0 = Math.max(t0, q / p);
      } else {
        t1 = Math.min(t1, q / p);
      }
    }
    if (!visible || t0 > t1) {
      flush();
      continue;
    }
    if (run.length === 0 || t0 > 0) {
      flush();
      run.push({ x: a.x + dx * t0, y: a.y + dy * t0 });
    }
    run.push({ x: a.x + dx * t1, y: a.y + dy * t1 });
    if (t1 < 1) flush();
  }
  flush();
  return runs;
}
