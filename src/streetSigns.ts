/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { GameWorld } from './types';

export interface StreetSign {
  x: number;
  y: number;
  first: string;
  second: string;
}

/** Имя, которое генератор OSM даёт безымянной дороге. */
const UNNAMED = 'Улица';
/** Не ближе этого ставится любая вторая табличка (около 60 м). */
const MIN_GAP = 650;
/** Одна и та же пара улиц не повторяется ближе этого (около 220 м). */
const SAME_PAIR_GAP = 2400;

interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  half: number;
  name: string;
}

function shortName(name: string): string {
  return name
    .replace(/(^|\s)улица(?=\s|$)/i, '$1ул.')
    .replace(/(^|\s)проспект(?=\s|$)/i, '$1пр.')
    .replace(/(^|\s)переулок(?=\s|$)/i, '$1пер.')
    .replace(/(^|\s)бульвар(?=\s|$)/i, '$1б-р')
    .replace(/(^|\s)шоссе(?=\s|$)/i, '$1ш.')
    .trim();
}

function segmentDistance(px: number, py: number, s: Segment): number {
  const dx = s.x2 - s.x1;
  const dy = s.y2 - s.y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - s.x1) * dx + (py - s.y1) * dy) / len2)) : 0;
  return Math.hypot(px - s.x1 - dx * t, py - s.y1 - dy * t);
}

/** Таблички с настоящими названиями улиц для сгенерированных карт: только на пересечении двух разных улиц и вне асфальта. */
export function buildStreetSigns(world: Pick<GameWorld, 'roads' | 'intersections'>): StreetSign[] {
  const cell = 400;
  const grid = new Map<string, Segment[]>();
  for (const road of world.roads) {
    const pts = road.curvePoints && road.curvePoints.length > 1
      ? road.curvePoints
      : [{ x: road.x1, y: road.y1 }, { x: road.x2, y: road.y2 }];
    const half = (road.width || 60) / 2;
    const name = road.name && road.name !== UNNAMED ? road.name : '';
    for (let i = 1; i < pts.length; i++) {
      const s: Segment = { x1: pts[i - 1].x, y1: pts[i - 1].y, x2: pts[i].x, y2: pts[i].y, half, name };
      const pad = half + 40;
      for (let cx = Math.floor((Math.min(s.x1, s.x2) - pad) / cell); cx <= Math.floor((Math.max(s.x1, s.x2) + pad) / cell); cx++) {
        for (let cy = Math.floor((Math.min(s.y1, s.y2) - pad) / cell); cy <= Math.floor((Math.max(s.y1, s.y2) + pad) / cell); cy++) {
          const key = `${cx}_${cy}`;
          const list = grid.get(key);
          if (list) list.push(s);
          else grid.set(key, [s]);
        }
      }
    }
  }
  const near = (x: number, y: number): Segment[] => grid.get(`${Math.floor(x / cell)}_${Math.floor(y / cell)}`) || [];
  const onRoad = (x: number, y: number): boolean => near(x, y).some((s) => segmentDistance(x, y, s) < s.half + 14);

  const signs: StreetSign[] = [];
  for (const inter of world.intersections) {
    const reach = inter.width / 2;
    // Названия улиц, реально проходящих через перекрёсток: самые широкие первыми
    const streets = new Map<string, number>();
    for (const s of near(inter.x, inter.y)) {
      if (!s.name || segmentDistance(inter.x, inter.y, s) > reach + 6) continue;
      streets.set(s.name, Math.max(streets.get(s.name) || 0, s.half));
    }
    if (streets.size < 2) continue;
    const [first, second] = [...streets].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([n]) => shortName(n));

    const crowded = signs.some((o) => {
      const d = Math.hypot(o.x - inter.x, o.y - inter.y);
      const samePair = (o.first === first && o.second === second) || (o.first === second && o.second === first);
      return d < (samePair ? SAME_PAIR_GAP : MIN_GAP);
    });
    if (crowded) continue;

    // Ищем свободный угол: табличка не должна стоять на проезжей части
    place: for (const extra of [14, 34, 60, 90]) {
      const off = reach * 0.75 + extra;
      for (const [sx, sy] of [[1, -1], [-1, -1], [1, 1], [-1, 1]]) {
        const x = inter.x + sx * off;
        const y = inter.y + sy * off;
        if (onRoad(x, y)) continue;
        signs.push({ x, y, first, second });
        break place;
      }
    }
  }
  return signs;
}
