import type { RoadSegment, SidewalkBlock } from './types';

/** Шаг проверки вдоль дороги */
const SAMPLE_STEP = 40;
/** Расстояния от кромки асфальта, на которых ищем квартал */
const PROBE_GAPS = [8, 28, 48];
/** Доля длины дороги, занятая кварталами хотя бы с одной стороны, чтобы считать ее городской */
const MIN_URBAN_COVERAGE = 0.3;

const cache = new WeakMap<RoadSegment, { sidewalks: readonly SidewalkBlock[]; count: number; urban: boolean }>();

/**
 * Городская ли это дорога. Определяется по самой карте: вдоль городской улицы стоят
 * кварталы с тротуарами, и загородные щебеночные обочины ей не нужны.
 */
export function isUrbanRoad(road: RoadSegment, sidewalks: readonly SidewalkBlock[] = []): boolean {
  const cached = cache.get(road);
  if (cached && cached.sidewalks === sidewalks && cached.count === sidewalks.length) return cached.urban;

  const points = road.curvePoints && road.curvePoints.length > 1
    ? road.curvePoints
    : [{ x: road.x1, y: road.y1 }, { x: road.x2, y: road.y2 }];
  const halfW = road.width / 2;
  const hasBlockAt = (x: number, y: number) =>
    sidewalks.some(b => x >= b.x && x <= b.x + b.width && y >= b.y && y <= b.y + b.height);

  let samples = 0;
  let left = 0;
  let right = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const dx = points[i].x - a.x;
    const dy = points[i].y - a.y;
    const len = Math.hypot(dx, dy);
    if (len === 0) continue;

    const steps = Math.ceil(len / SAMPLE_STEP);
    for (let s = 0; s < steps; s++) {
      const t = (s + 0.5) / steps;
      const x = a.x + dx * t;
      const y = a.y + dy * t;
      const nx = -dy / len;
      const ny = dx / len;
      samples++;
      if (PROBE_GAPS.some(g => hasBlockAt(x + nx * (halfW + g), y + ny * (halfW + g)))) left++;
      if (PROBE_GAPS.some(g => hasBlockAt(x - nx * (halfW + g), y - ny * (halfW + g)))) right++;
    }
  }

  const urban = samples > 0 && Math.max(left, right) >= samples * MIN_URBAN_COVERAGE;
  cache.set(road, { sidewalks, count: sidewalks.length, urban });
  return urban;
}
