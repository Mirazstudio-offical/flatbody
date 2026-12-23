/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { BeamLinkType, BeamNodeType, BeamTemplate, NodeTemplate, VehicleNodeBeamDefinition, Vehicle } from '../types';
import { getVehicleBasePolygon } from '../vehicleArchetypes';

/**
 * ============================================================================
 * ГЕНЕРАТОР СОФТБОДИ-СЕТОК ИЗ КОНТУРА МОДЕЛИ
 * ============================================================================
 *
 * Сетка строится из той же геометрии, которую рисует рендерер (getVehicleBasePolygon),
 * а не из рукописных координат. Структура трёхуровневая:
 *
 *   Уровень 0 — КОЖА: узлы лежат ровно на контуре кузова (вершины контура + середины рёбер).
 *               Первые perimeterCount узлов — это кольцо кожи, по нему рендерер и коллизии
 *               сопоставляют вершины контура с узлами (mapPolyToDeformVerts).
 *   Уровень 1 — КАРКАС: ободья салона (лобовое основание, A/B/C-стойки, заднее окно/задний
 *               поперечный) и крыша-«звезда» в центре. Внутри кольца каркаса только
 *               радиальные связи от крыши до углов — никаких хорд через салон.
 *   Уровень 2 — ШАССИ: подрамники у осей, двигатель, центральный тоннель (fixed), промежуточные
 *               узлы лонжеронов.
 *
 * Связи добавляются жадно: сначала обязательные (кольца, лонжероны, звезда крыши), затем
 * опциональные (отказы/замки, триангуляция кожа↔каркас, каркас↔шасси, шасси↔шасси).
 * Опциональная связь принимается только если:
 *   - не пересекает уже принятые связи (планарность: ничего не проходит «сквозь» другую балку);
 *   - не проходит через другой узел (нет T-стыков);
 *   - лежит внутри контура кузова;
 *   - не длиннее допустимого для своей пары уровней (нет связей «через весь кузов»).
 * Разрешённые пары уровней: кожа↔кожа — только соседи по кольцу; кожа↔каркас; каркас↔каркас —
 * только кольцо и крыша; каркас↔шасси; шасси↔шасси; кожа↔шасси — только замки.
 */

export type V2 = { x: number; y: number };

/** Якоря семейства кузова. Продольные — доли длины (+0.5 перед, -0.5 зад). */
export interface BodyFamilySpec {
  presetId: string;
  name: string;
  /** Тип машины, по контуру которого строится сетка (его рисует рендерер). */
  repType: string;
  /** Габариты в px, как в CAR_CONFIGS. Сетка масштабируется по ним. */
  length: number;
  width: number;
  /** Передний край (бампер) и основание капота/лобового. */
  xNose: number;
  xCowl: number;
  /** Основания A-, B- и C-стоек, задний край каркаса крыши (багажник/кузов). */
  xA: number;
  xB: number;
  xC: number;
  xRearHeader: number;
  /** Задний край (бампер). */
  xTail: number;
  /** Оси и силовые узлы шасси. */
  xFrontAxle: number;
  xRearAxle: number;
  xEngine: number;
  xCore: number;
  /** Ширина каркаса и лонжеронов как доля ширины контура на том же x. */
  frameRatio?: number;
  railRatio?: number;
  /** Потолок полуширины каркаса как доля ширины машины — для кузовов со ступенькой (узкая рама под широкой кабиной). */
  frameMaxHalfWidth?: number;
}

export interface BodyMeshReport {
  presetId: string;
  skinNodes: number;
  frameNodes: number;
  chassisNodes: number;
  beams: number;
  crossings: number;
  nodesNearBeams: number;
  beamsOutsideBody: number;
  skinChords: number;
  isolatedNodes: number;
  disconnected: boolean;
  rejectedForced: string[];
  rejectedOptional: number;
  maxBeamLength: number;
}

type EdgeKind = 'ring' | 'frame' | 'roof' | 'rib' | 'rail' | 'frameChassis' | 'chassis' | 'latch';

interface NodeDraft {
  x: number;
  y: number;
  level: 0 | 1 | 2;
  group: BeamNodeType;
  weight: number;
  isFixed?: boolean;
  name: string;
}

interface EdgeDraft {
  a: number;
  b: number;
  kind: EdgeKind;
  partTag?: BeamTemplate['partTag'];
  yieldOverride?: number;
}

// --- Геометрия -------------------------------------------------------------------------

function cross(o: V2, a: V2, b: V2): number {
  return (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);
}

/** Строгое пересечение отрезков (касания концами не считаются). */
function segmentsCrossProperly(p1: V2, p2: V2, q1: V2, q2: V2): boolean {
  const d1 = cross(p1, p2, q1);
  const d2 = cross(p1, p2, q2);
  const d3 = cross(q1, q2, p1);
  const d4 = cross(q1, q2, p2);
  return ((d1 > 1e-9 && d2 < -1e-9) || (d1 < -1e-9 && d2 > 1e-9)) &&
         ((d3 > 1e-9 && d4 < -1e-9) || (d3 < -1e-9 && d4 > 1e-9));
}

function pointSegmentDistance(p: V2, a: V2, b: V2): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  let t = len2 > 0 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(a.x + dx * t - p.x, a.y + dy * t - p.y);
}

function pointInPolygon(p: V2, poly: V2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Полуширина контура на продольной координате x для заданной стороны (sign = +1 или -1). */
function outlineHalfWidthAt(poly: V2[], x: number, sign: 1 | -1): number {
  let best = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    if ((a.x - x) * (b.x - x) > 0) continue;
    const t = Math.abs(b.x - a.x) < 1e-9 ? 0 : (x - a.x) / (b.x - a.x);
    if (t < -1e-9 || t > 1 + 1e-9) continue;
    const y = a.y + (b.y - a.y) * t;
    if (Math.sign(y) === sign) best = Math.max(best, Math.abs(y));
  }
  return best;
}

// --- Классификация зон кожи ------------------------------------------------------------

function skinGroup(spec: BodyFamilySpec, xf: number, yf: number): BeamNodeType {
  if (xf >= spec.xNose - 0.08) return 'bumper';
  if (xf >= spec.xCowl) return Math.abs(yf) <= 0.3 ? 'hood' : 'fender';
  if (xf >= spec.xA) return Math.abs(yf) <= 0.25 ? 'windshield' : 'fender';
  if (xf >= spec.xB + 0.02) return 'door';
  if (xf >= spec.xC) return Math.abs(xf - spec.xB) < 0.04 ? 'pillar' : 'door';
  if (xf > spec.xTail + 0.08) return Math.abs(yf) <= 0.25 ? 'trunk' : 'quarter';
  return 'bumper';
}

// --- Построение сетки ------------------------------------------------------------------

const EDGE_PARAMS: Record<EdgeKind, { type: BeamLinkType; spring: number; damp: number; yieldDist: number; breakDist: number }> = {
  ring:         { type: 'structural',   spring: 2200, damp: 75,  yieldDist: 0.20, breakDist: 9 },
  frame:        { type: 'structural',   spring: 5600, damp: 120, yieldDist: 0.56, breakDist: 22 },
  roof:         { type: 'structural',   spring: 5200, damp: 115, yieldDist: 0.54, breakDist: 22 },
  rib:          { type: 'structural',   spring: 2600, damp: 80,  yieldDist: 0.36, breakDist: 16 },
  rail:         { type: 'chassis_rail', spring: 6800, damp: 160, yieldDist: 0.78, breakDist: 28 },
  frameChassis: { type: 'structural',   spring: 4600, damp: 110, yieldDist: 0.68, breakDist: 28 },
  chassis:      { type: 'chassis_rail', spring: 5400, damp: 140, yieldDist: 0.68, breakDist: 24 },
  latch:        { type: 'latch',        spring: 1900, damp: 70,  yieldDist: 0.35, breakDist: 6.5 }
};

const NODE_NEAR_EPS = 0.8;

class BodyGraph {
  readonly nodes: NodeDraft[] = [];
  readonly edges: EdgeDraft[] = [];
  readonly rejectedForced: string[] = [];
  rejectedOptional = 0;
  private readonly keys = new Set<string>();

  constructor(private readonly poly: V2[], readonly skinCount: number) {}

  private key(a: number, b: number): string {
    return a < b ? `${a}-${b}` : `${b}-${a}`;
  }

  /** Пытается добавить связь. Возвращает true, если связь есть в графе после вызова. */
  add(a: number, b: number, kind: EdgeKind, opts: { forced?: boolean; cap?: number; partTag?: BeamTemplate['partTag'] } = {}): boolean {
    if (a === b) return false;
    const k = this.key(a, b);
    if (this.keys.has(k)) return true;
    const A = this.nodes[a], B = this.nodes[b];
    const len = Math.hypot(A.x - B.x, A.y - B.y);
    const label = `${A.name} ↔ ${B.name} (${kind})`;
    const fail = (reason: string): false => {
      if (opts.forced) this.rejectedForced.push(`${label}: ${reason}`);
      else this.rejectedOptional++;
      return false;
    };
    if (opts.cap !== undefined && len > opts.cap) return fail('длиннее допустимого');
    const pa = { x: A.x, y: A.y }, pb = { x: B.x, y: B.y };
    if (kind !== 'ring' && !pointInPolygon({ x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 }, this.poly)) return fail('выходит за контур');
    for (const e of this.edges) {
      const ea = this.nodes[e.a], eb = this.nodes[e.b];
      if (e.a === a || e.a === b || e.b === a || e.b === b) continue;
      if (segmentsCrossProperly(pa, pb, { x: ea.x, y: ea.y }, { x: eb.x, y: eb.y })) return fail(`пересекает ${ea.name} ↔ ${eb.name}`);
    }
    for (let i = 0; i < this.nodes.length; i++) {
      if (i === a || i === b) continue;
      const n = this.nodes[i];
      if (pointSegmentDistance({ x: n.x, y: n.y }, pa, pb) < NODE_NEAR_EPS) return fail(`проходит через узел ${n.name}`);
    }
    this.edges.push({ a, b, kind, partTag: opts.partTag });
    this.keys.add(k);
    return true;
  }
}

function buildSkinNodes(spec: BodyFamilySpec, poly: V2[], g: BodyGraph): void {
  const N = poly.length;
  const pushSkin = (p: V2, name: string) => {
    const xf = p.x / spec.length, yf = p.y / spec.width;
    g.nodes.push({ x: p.x, y: p.y, level: 0, group: skinGroup(spec, xf, yf), weight: 1, name });
  };
  for (let i = 0; i < N; i++) {
    const a = poly[i], b = poly[(i + 1) % N];
    pushSkin(a, `Skin ${2 * i}`);
    pushSkin({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, `Skin mid ${2 * i + 1}`);
  }
  for (let i = 0; i < g.nodes.length; i++) {
    const n = g.nodes[i];
    if (n.group === 'bumper') n.weight = 1.4;
  }
}

interface FrameIds { center: number; roofCenter: number; A: [number, number]; B: [number, number]; C: [number, number]; rearHeader: number; ring: number[] }

function buildFrame(spec: BodyFamilySpec, poly: V2[], g: BodyGraph): FrameIds {
  const fr = spec.frameRatio ?? 0.78;
  const { length: L } = spec;
  const cap = spec.frameMaxHalfWidth !== undefined ? spec.frameMaxHalfWidth * spec.width : Infinity;
  const side = (x: number, s: 1 | -1) => ({ x, y: s * Math.min(fr * outlineHalfWidthAt(poly, x, s), cap) });
  const xs = { cowl: spec.xCowl * L, A: spec.xA * L, B: spec.xB * L, C: spec.xC * L, rh: spec.xRearHeader * L };
  const add = (x: number, y: number, name: string, group: BeamNodeType, weight: number): number => {
    g.nodes.push({ x, y, level: 1, group, weight, name });
    return g.nodes.length - 1;
  };
  const center = add(xs.cowl, 0, 'Frame windshield base', 'windshield', 0.8);
  const A = [add(xs.A, side(xs.A, 1).y, 'Frame A-pillar R', 'pillar', 1), add(xs.A, side(xs.A, -1).y, 'Frame A-pillar L', 'pillar', 1)] as [number, number];
  const B = [add(xs.B, side(xs.B, 1).y, 'Frame B-pillar R', 'pillar', 1), add(xs.B, side(xs.B, -1).y, 'Frame B-pillar L', 'pillar', 1)] as [number, number];
  const C = [add(xs.C, side(xs.C, 1).y, 'Frame C-pillar R', 'pillar', 1), add(xs.C, side(xs.C, -1).y, 'Frame C-pillar L', 'pillar', 1)] as [number, number];
  const rearHeader = add(xs.rh, 0, 'Frame rear header', 'trunk', 0.8);
  const ring = [center, A[0], B[0], C[0], rearHeader, C[1], B[1], A[1]];
  return { center, roofCenter: -1, A, B, C, rearHeader, ring };
}

interface ChassisIds { FL: number; FR: number; RL: number; RR: number; eng: number; core: number; mL: number; mR: number }

function buildChassis(spec: BodyFamilySpec, poly: V2[], ring: V2[], g: BodyGraph): ChassisIds {
  const rr = spec.railRatio ?? 0.42;
  const { length: L } = spec;
  const clearEps = NODE_NEAR_EPS + 0.25;
  const minDistToRing = (x: number, y: number): number => {
    const p = { x, y };
    let best = Infinity;
    for (let i = 0; i < ring.length; i++) {
      best = Math.min(best, pointSegmentDistance(p, ring[i], ring[(i + 1) % ring.length]));
    }
    return best;
  };
  const safeHalfWidth = (x: number, s: 1 | -1): number | null => {
    const outer = rr * outlineHalfWidthAt(poly, x, s);
    const inner = outlineHalfWidthAt(ring, x, s);
    if (inner <= 0) {
      return outer >= 0.85 && minDistToRing(x, s * outer) >= clearEps ? s * outer : null;
    }
    const maxY = Math.min(outer, inner * 0.82);
    for (let y = maxY; y >= 0.85; y -= 0.05) {
      if (minDistToRing(x, s * y) >= clearEps) return s * y;
    }
    return null;
  };
  const hwOrCenter = (x: number, s: 1 | -1): number => {
    const y = safeHalfWidth(x, s);
    if (y !== null) return y;
    const outer = rr * outlineHalfWidthAt(poly, x, s);
    const inner = outlineHalfWidthAt(ring, x, s);
    return s * (inner > 0 ? Math.min(outer, 0.7 * inner) : outer);
  };
  const add = (x: number, y: number, name: string, group: BeamNodeType, weight: number, isFixed = false): number => {
    g.nodes.push({ x, y, level: 2, group, weight, isFixed, name });
    return g.nodes.length - 1;
  };
  const xCowl = spec.xCowl * L, xA = spec.xA * L, xC = spec.xC * L, xRH = spec.xRearHeader * L;
  let xFA = spec.xFrontAxle * L;
  if (safeHalfWidth(xFA, 1) === null || safeHalfWidth(xFA, -1) === null) {
    xFA = Math.min(spec.xNose * L - 1.5, Math.max(xFA, xCowl + 1.35));
  }
  let xRA = spec.xRearAxle * L;
  if (safeHalfWidth(xRA, 1) === null || safeHalfWidth(xRA, -1) === null) {
    xRA = Math.max(spec.xTail * L + 1.5, Math.min(xRA, xRH - 1.35));
  }
  let xCore = spec.xCore * L;
  const xRoofMid = 0.5 * (xA + spec.xB * L);
  if (minDistToRing(xCore, 0) < clearEps) {
    xCore = 0.5 * (xA + xC);
  }
  if (Math.abs(xCore - xRoofMid) < clearEps + 0.2) {
    xCore = 0.5 * (spec.xB * L + xC);
  }
  let xMid = xCore;
  if (safeHalfWidth(xMid, 1) === null || safeHalfWidth(xMid, -1) === null) {
    const cabinMid = 0.5 * (xA + xC);
    if (safeHalfWidth(cabinMid, 1) !== null && safeHalfWidth(cabinMid, -1) !== null) {
      xMid = cabinMid;
    } else {
      const candidates = [0.65 * xA + 0.35 * xC, 0.35 * xA + 0.65 * xC, spec.xB * L];
      for (const cx of candidates) {
        if (safeHalfWidth(cx, 1) !== null && safeHalfWidth(cx, -1) !== null) {
          xMid = cx;
          break;
        }
      }
    }
  }
  let xE = spec.xEngine * L;
  if (minDistToRing(xE, 0) < clearEps + 0.15) {
    if (xE >= 0) {
      xE = Math.min(spec.xNose * L - 1.4, Math.max(xE, xCowl + 1.35));
    } else {
      xE = Math.max(spec.xTail * L + 1.4, Math.min(xE, xRH - 1.35));
    }
  }

  const FL = add(xFA, hwOrCenter(xFA, -1), 'Front subframe L', 'subframe', 0.05);
  const FR = add(xFA, hwOrCenter(xFA, 1), 'Front subframe R', 'subframe', 0.05);
  const RL = add(xRA, hwOrCenter(xRA, -1), 'Rear subframe L', 'subframe', 0.05);
  const RR = add(xRA, hwOrCenter(xRA, 1), 'Rear subframe R', 'subframe', 0.05);
  const eng = add(xE, 0, 'Engine block', 'engine', 0.18);
  const core = add(xCore, 0, 'Chassis core tunnel', 'chassis_core', 0.12, true);
  const mL = add(xMid, hwOrCenter(xMid, -1), 'Rail mid L', 'subframe', 0.02);
  const mR = add(xMid, hwOrCenter(xMid, 1), 'Rail mid R', 'subframe', 0.02);
  return { FL, FR, RL, RR, eng, core, mL, mR };
}

/** Все пары узлов заданных уровней, отсортированные по длине. */
function pairsSortedByLength(g: BodyGraph, levelsA: number[], levelsB: number[], sameLevel: boolean): [number, number][] {
  const out: [number, number][] = [];
  const n = g.nodes.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const A = g.nodes[i], B = g.nodes[j];
      // Prevent optional diagonal ties from crossing the centerline between opposite Y sides,
      // which breaks L/R symmetry when one diagonal blocks its mirror.
      if (A.y * B.y < -0.25) continue;
      const okPair = sameLevel
        ? levelsA.includes(A.level) && A.level === B.level
        : (levelsA.includes(A.level) && levelsB.includes(B.level)) || (levelsA.includes(B.level) && levelsB.includes(A.level));
      if (okPair) out.push([i, j]);
    }
  }
  const len = (p: [number, number]) => Math.hypot(g.nodes[p[0]].x - g.nodes[p[1]].x, g.nodes[p[0]].y - g.nodes[p[1]].y);
  return out.sort((p, q) => len(p) - len(q));
}

function findNearest(g: BodyGraph, pred: (n: NodeDraft, i: number) => boolean, target: V2): number {
  let best = -1, bestD = Infinity;
  g.nodes.forEach((n, i) => {
    if (!pred(n, i)) return;
    const d = Math.hypot(n.x - target.x, n.y - target.y);
    if (d < bestD) { bestD = d; best = i; }
  });
  return best;
}

function argExtreme(ids: number[], key: (i: number) => number, max: boolean): number {
  if (ids.length === 0) return -1;
  let best = ids[0], bestV = key(ids[0]);
  for (const i of ids) {
    const v = key(i);
    if (max ? v > bestV : v < bestV) { bestV = v; best = i; }
  }
  return best;
}

export function generateBodyMesh(input: BodyFamilySpec): { def: VehicleNodeBeamDefinition; report: BodyMeshReport } {
  const raw = getVehicleBasePolygon({ type: input.repType } as Vehicle, input.length / 2, input.width / 2, 0, 0, 0, 0, 0, 0, 0, 0);
  // Вершины ближе 1.8 px дают рёбра кожи короче порога точности узлов — схлопываем их.
  const poly: V2[] = [];
  for (const p of raw) {
    const q = poly[poly.length - 1];
    if (!q || Math.hypot(p.x - q.x, p.y - q.y) >= 1.8) poly.push(p);
  }
  // Передний и задний край берём по реальному контуру модели: бампер — там, где контур заканчивается.
  const frontExt = Math.max(...poly.map(p => p.x)) / input.length;
  const rearExt = Math.min(...poly.map(p => p.x)) / input.length;
  const spec: BodyFamilySpec = { ...input, xNose: Math.min(input.xNose, frontExt), xTail: Math.max(input.xTail, rearExt) };

  const order = [spec.xNose, spec.xCowl, spec.xA, spec.xB, spec.xC, spec.xRearHeader, spec.xTail];
  for (let i = 1; i < order.length; i++) {
    if (!(order[i - 1] >= order[i])) throw new Error(`${spec.presetId}: продольные якоря не убывают (${order.join(', ')})`);
  }

  const g = new BodyGraph(poly, poly.length * 2);
  buildSkinNodes(spec, poly, g);
  const S = g.skinCount;
  const frame = buildFrame(spec, poly, g);
  const ringPts: V2[] = frame.ring.map(i => ({ x: g.nodes[i].x, y: g.nodes[i].y }));
  const chassis = buildChassis(spec, poly, ringPts, g);

  // --- 1. Обязательная структура: кольцо кожи и кольцо каркаса ---
  for (let i = 0; i < S; i++) g.add(i, (i + 1) % S, 'ring', { forced: true });
  for (let i = 0; i < frame.ring.length; i++) {
    g.add(frame.ring[i], frame.ring[(i + 1) % frame.ring.length], 'frame', { forced: true });
  }

  // --- 2. Замки: панели ↔ опоры. Идут раньше триангуляции, чтобы не быть перекрытыми ---
  const skinIds = Array.from({ length: S }, (_, i) => i);
  const yOf = (i: number) => g.nodes[i].y;
  const xOf = (i: number) => g.nodes[i].x;
  const bumperFront = skinIds.filter(i => g.nodes[i].group === 'bumper' && xOf(i) > 0);
  const bumperRear = skinIds.filter(i => g.nodes[i].group === 'bumper' && xOf(i) <= 0);
  const latchCap = spec.length * 0.7;

  const frontCenter = argExtreme(bumperFront, xOf, true);
  if (frontCenter >= 0) g.add(frontCenter, chassis.eng, 'latch', { partTag: 'front_bumper', cap: latchCap });
  for (const s of [1, -1] as const) {
    const side = bumperFront.filter(i => Math.sign(yOf(i)) === s);
    if (side.length) {
      const corner = argExtreme(side, xOf, true);
      g.add(corner, s > 0 ? chassis.FR : chassis.FL, 'latch', { partTag: 'front_bumper', cap: latchCap });
    }
    const rearSide = bumperRear.filter(i => Math.sign(yOf(i)) === s);
    if (rearSide.length) {
      const corner = argExtreme(rearSide, xOf, false);
      g.add(corner, s > 0 ? chassis.RR : chassis.RL, 'latch', { partTag: 'rear_bumper', cap: latchCap });
    }
  }

  const hoodIds = skinIds.filter(i => g.nodes[i].group === 'hood');
  const bonnetSideIds = hoodIds.length > 0
    ? hoodIds
    : skinIds.filter(i => g.nodes[i].group === 'fender' && xOf(i) >= spec.xCowl * spec.length - spec.length * 0.04);
  if (bonnetSideIds.length) {
    // Only attach a single center hood striker when a real center-line hood node exists;
    // otherwise dual symmetric corner latches prevent asymmetric diagonal bracing.
    const centerCandidates = bonnetSideIds.filter(i => Math.abs(yOf(i)) < spec.width * 0.18);
    if (centerCandidates.length > 0) {
      const hoodFront = argExtreme(centerCandidates, xOf, true);
      if (hoodFront >= 0) {
        if (!g.add(hoodFront, chassis.eng, 'latch', { partTag: 'hood', cap: spec.length * 0.6 })) {
          g.add(hoodFront, frame.center, 'latch', { partTag: 'hood', cap: spec.length * 0.6 });
        }
      }
    }
    // Symmetric left/right hood cowl hinges & front corner strikers
    for (const s of [1, -1] as const) {
      const sideHood = bonnetSideIds.filter(i => Math.sign(yOf(i)) === s);
      if (sideHood.length) {
        const rearCorner = argExtreme(sideHood, xOf, false);
        const frontCorner = argExtreme(sideHood, xOf, true);
        const hingeAnchor = frame.A[s > 0 ? 0 : 1];
        if (!g.add(rearCorner, hingeAnchor, 'latch', { partTag: 'hood_hinge', cap: spec.length * 0.48 })) {
          g.add(rearCorner, frame.center, 'latch', { partTag: 'hood_hinge', cap: spec.length * 0.48 });
        }
        if (centerCandidates.length === 0 || frontCorner !== rearCorner) {
          g.add(frontCorner, s > 0 ? chassis.FR : chassis.FL, 'latch', { partTag: 'hood', cap: spec.length * 0.55 });
        }
      }
    }
  }

  for (const s of [1, -1] as const) {
    const doorTarget = frame.A[s > 0 ? 0 : 1];
    const doorIds = skinIds.filter(i => Math.sign(yOf(i)) === s && (g.nodes[i].group === 'door' || g.nodes[i].group === 'fender'));
    if (doorIds.length) {
      const door = findNearest(g, (_n, i) => doorIds.includes(i), { x: g.nodes[doorTarget].x, y: g.nodes[doorTarget].y });
      if (door >= 0) g.add(door, doorTarget, 'latch', { partTag: s > 0 ? 'door_fr' : 'door_fl', cap: spec.width * 0.8 });
    }
  }

  const trunkIds = skinIds.filter(i => g.nodes[i].group === 'trunk');
  if (trunkIds.length) {
    const trunkCenter = trunkIds.filter(i => Math.abs(yOf(i)) < spec.width * 0.18);
    if (trunkCenter.length > 0) {
      g.add(argExtreme(trunkCenter, xOf, false), frame.rearHeader, 'latch', { partTag: 'trunk', cap: spec.length * 0.6 });
    } else {
      for (const s of [1, -1] as const) {
        const sideTrunk = trunkIds.filter(i => Math.sign(yOf(i)) === s);
        if (sideTrunk.length) {
          g.add(argExtreme(sideTrunk, xOf, false), frame.C[s > 0 ? 0 : 1], 'latch', { partTag: 'trunk', cap: spec.length * 0.55 });
        }
      }
    }
  }

  // --- 3. Шасси: сплошные продольные лонжероны, опоры двигателя (engine_mount), затем каркас ---
  const isRearOrMidEngine = spec.xEngine < 0;
  const railPairs: [number, number, BeamTemplate['partTag']?][] = [
    [chassis.FL, chassis.mL], [chassis.mL, chassis.RL],
    [chassis.FR, chassis.mR], [chassis.mR, chassis.RR],
    [chassis.core, chassis.mL], [chassis.core, chassis.mR],
    [chassis.core, chassis.FL], [chassis.core, chassis.FR],
    [chassis.core, chassis.RL], [chassis.core, chassis.RR],
    [chassis.eng, chassis.mL, 'engine_mount'],
    [chassis.eng, chassis.mR, 'engine_mount'],
    ...(isRearOrMidEngine
      ? ([
          [chassis.eng, chassis.RL, 'engine_mount'],
          [chassis.eng, chassis.RR, 'engine_mount']
        ] as [number, number, BeamTemplate['partTag']?][])
      : ([
          [chassis.eng, chassis.FL, 'engine_mount'],
          [chassis.eng, chassis.FR, 'engine_mount']
        ] as [number, number, BeamTemplate['partTag']?][])),
    [chassis.FL, chassis.FR], [chassis.RL, chassis.RR]
  ];
  // Продольный шаг между осью и центром кузова (mL/core) может достигать ~0.42·L у седанов и ~0.48·L у автобусов.
  const railCap = spec.length * 0.52;
  for (const [a, b, tag] of railPairs) g.add(a, b, 'rail', { cap: railCap, partTag: tag });
  // Симметричные поперечины и треугольная звезда каркаса крыши (предотвращают складывание салона в параллелограмм)
  g.add(frame.A[0], frame.A[1], 'roof', { cap: spec.width * 0.95 });
  g.add(frame.B[0], frame.B[1], 'roof', { cap: spec.width * 0.95 });
  g.add(frame.C[0], frame.C[1], 'roof', { cap: spec.width * 0.95 });
  {
    const xRoofMid = 0.5 * (g.nodes[frame.A[0]].x + g.nodes[frame.B[0]].x);
    const minClear = NODE_NEAR_EPS + 0.35;
    let clearOfNodes = Math.abs(g.nodes[frame.A[0]].x - g.nodes[frame.B[0]].x) > minClear * 2;
    if (clearOfNodes) {
      const pRoof = { x: xRoofMid, y: 0 };
      clearOfNodes = pointInPolygon(pRoof, poly);
      for (const n of g.nodes) {
        if (Math.hypot(n.x - pRoof.x, n.y - pRoof.y) < minClear) { clearOfNodes = false; break; }
      }
      if (clearOfNodes) {
        for (const e of g.edges) {
          if (pointSegmentDistance(pRoof, g.nodes[e.a], g.nodes[e.b]) < minClear) { clearOfNodes = false; break; }
        }
      }
    }
    if (clearOfNodes) {
      const roofIdx = g.nodes.length;
      g.nodes.push({ x: xRoofMid, y: 0, level: 1, group: 'pillar', weight: 0.7, name: 'Frame roof center' });
      const roofCap = Math.max(spec.width, spec.length * 0.45);
      const addedA0 = g.add(roofIdx, frame.A[0], 'roof', { cap: roofCap });
      const addedA1 = g.add(roofIdx, frame.A[1], 'roof', { cap: roofCap });
      const addedB0 = g.add(roofIdx, frame.B[0], 'roof', { cap: roofCap });
      const addedB1 = g.add(roofIdx, frame.B[1], 'roof', { cap: roofCap });
      const symA = addedA0 && addedA1;
      const symB = addedB0 && addedB1;
      if (symA || symB) {
        frame.roofCenter = roofIdx;
      } else {
        while (g.edges.length > 0 && (g.edges[g.edges.length - 1].a === roofIdx || g.edges[g.edges.length - 1].b === roofIdx)) {
          g.edges.pop();
        }
        g.nodes.pop();
      }
    }
  }

  const chassisCap = spec.length * 0.44;
  for (const [a, b] of pairsSortedByLength(g, [2], [1], false)) {
    if (a === frame.roofCenter || b === frame.roofCenter) continue;
    const touchesEngine = a === chassis.eng || b === chassis.eng;
    g.add(a, b, 'frameChassis', { cap: chassisCap, partTag: touchesEngine ? 'engine_mount' : undefined });
  }
  for (const [a, b] of pairsSortedByLength(g, [2], [2], true)) {
    const touchesEngine = a === chassis.eng || b === chassis.eng;
    g.add(a, b, 'chassis', { cap: chassisCap, partTag: touchesEngine ? 'engine_mount' : undefined });
  }

  // --- 4. Кожа↔каркас и кожа↔подрамники: сначала ближайшие к каркасу, затем свесы к подрамникам ---
  const ribCapFrame = Math.max(spec.width * 0.85, spec.length * 0.36);
  for (const [a, b] of pairsSortedByLength(g, [0], [1], false)) g.add(a, b, 'rib', { cap: ribCapFrame });
  const ribCapSubframe = Math.max(spec.width * 0.85, spec.length * 0.34);
  for (const [a, b] of pairsSortedByLength(g, [0], [2], false)) {
    const na = g.nodes[a], nb = g.nodes[b];
    const subNode = na.level === 2 ? na : nb;
    if (subNode.group === 'chassis_core') continue;
    g.add(a, b, 'rib', { cap: ribCapSubframe });
  }

  // --- 5. Масса и выпуск в BeamTemplate ---
  const totalW = g.nodes.reduce((s, n) => s + n.weight, 0);
  const nodes: NodeTemplate[] = g.nodes.map((n, i) => {
    const xf = n.x / spec.length, yf = n.y / spec.width;
    return {
      id: i, xFrac: xf, yFrac: yf, group: n.group,
      massFrac: n.weight / totalW, isFixed: n.isFixed || undefined, name: n.name
    };
  });
  const hoodLatchBeamIds: number[] = [];
  const hoodHingeBeamIds: number[] = [];
  const engineMountBeamIds: number[] = [];
  const beams: BeamTemplate[] = g.edges.map((e, idx) => {
    const p = EDGE_PARAMS[e.kind];
    let yieldDist = p.yieldDist;
    let breakDist = p.breakDist;
    if (e.kind === 'ring') {
      const isBumper = g.nodes[e.a].group === 'bumper' || g.nodes[e.b].group === 'bumper';
      yieldDist = isBumper ? 0.14 : 0.20;
    } else if (e.partTag === 'hood_hinge') {
      // Cowl hood hinges are stronger than the front striker latch so the hood pops & buckles before tearing off
      yieldDist = p.yieldDist * 1.25;
      breakDist = p.breakDist * 1.45;
    }
    if (e.partTag === 'hood') hoodLatchBeamIds.push(idx);
    else if (e.partTag === 'hood_hinge') hoodHingeBeamIds.push(idx);
    else if (e.partTag === 'engine_mount') engineMountBeamIds.push(idx);
    return {
      nodeA: e.a, nodeB: e.b, type: p.type, spring: p.spring, damp: p.damp,
      yieldDist, breakDist, partTag: e.partTag
    };
  });

  // --- 6. Трекинг (узлы для зон деформации, подрамников, двигателя) ---
  const frontBumperIds = bumperFront;
  const rearBumperIds = bumperRear;
  const frontCenterId = argExtreme(frontBumperIds, i => xOf(i) - 0.1 * Math.abs(yOf(i)), true);
  const frontRightId = argExtreme(frontBumperIds, i => yOf(i) + 0.01 * xOf(i), true);
  const frontLeftId = argExtreme(frontBumperIds, i => yOf(i) - 0.01 * xOf(i), false);
  const rearCenterId = argExtreme(rearBumperIds, i => xOf(i) + 0.1 * Math.abs(yOf(i)), false);
  const rearRightId = argExtreme(rearBumperIds, i => yOf(i) - 0.01 * xOf(i), true);
  const rearLeftId = argExtreme(rearBumperIds, i => yOf(i) + 0.01 * xOf(i), false);
  const sideIds = (s: 1 | -1, xs: number[]) => Array.from(new Set(xs.map(x => {
    const hw = outlineHalfWidthAt(poly, x, s);
    return findNearest(g, (n, i) => i < S && Math.sign(n.y) === s && n.group !== 'bumper', { x, y: s * hw });
  }).filter(id => id >= 0)));
  const L = spec.length;
  const sideSamples = [spec.xFrontAxle * L, spec.xA * L, spec.xB * L, spec.xC * L, spec.xRearAxle * L];
  const leftIds = sideIds(-1, sideSamples);
  const rightIds = sideIds(1, sideSamples);

  const def: VehicleNodeBeamDefinition = {
    presetId: spec.presetId,
    name: spec.name,
    perimeterCount: S,
    nodes,
    beams,
    tracking: {
      frontNodeIds: [frontCenterId, frontRightId, frontLeftId],
      rearNodeIds: [rearRightId, rearCenterId, rearLeftId],
      leftNodeIds: leftIds,
      rightNodeIds: rightIds,
      subframeLeftFL: chassis.FL,
      subframeRightFR: chassis.FR,
      subframeLeftRL: chassis.RL,
      subframeRightRR: chassis.RR,
      engineNodeId: chassis.eng,
      chassisCoreNodeId: chassis.core,
      cowlNodeId: frame.center,
      hoodLatchBeamIds,
      hoodHingeBeamIds,
      engineMountBeamIds
    }
  };

  const pxPositions: V2[] = g.nodes.map(n => ({ x: n.x, y: n.y }));
  const report = validateBodyMesh(def, poly, pxPositions);
  report.rejectedForced = g.rejectedForced;
  report.rejectedOptional = g.rejectedOptional;
  report.frameNodes = g.nodes.filter(n => n.level === 1).length;
  report.chassisNodes = g.nodes.filter(n => n.level === 2).length;
  return { def, report };
}

// --- Валидация -------------------------------------------------------------------------

/** Проверяет готовую сетку по её позициям в px. Используется генератором и аудитом. */
export function validateBodyMesh(def: VehicleNodeBeamDefinition, poly: V2[], pos: V2[]): BodyMeshReport {
  const S = def.perimeterCount;
  const bs = def.beams;
  let crossings = 0, beamsOutside = 0, skinChords = 0, maxLen = 0;

  for (const b of bs) {
    maxLen = Math.max(maxLen, Math.hypot(pos[b.nodeA].x - pos[b.nodeB].x, pos[b.nodeA].y - pos[b.nodeB].y));
    const isRing = b.nodeA < S && b.nodeB < S && (Math.abs(b.nodeA - b.nodeB) === 1 || Math.abs(b.nodeA - b.nodeB) === S - 1);
    if (b.nodeA < S && b.nodeB < S && !isRing) skinChords++;
    if (isRing) continue;
    const mid = { x: (pos[b.nodeA].x + pos[b.nodeB].x) / 2, y: (pos[b.nodeA].y + pos[b.nodeB].y) / 2 };
    if (!pointInPolygon(mid, poly)) beamsOutside++;
  }

  for (let i = 0; i < bs.length; i++) {
    const A = bs[i];
    for (let j = i + 1; j < bs.length; j++) {
      const B = bs[j];
      if (new Set([A.nodeA, A.nodeB, B.nodeA, B.nodeB]).size < 4) continue;
      if (segmentsCrossProperly(pos[A.nodeA], pos[A.nodeB], pos[B.nodeA], pos[B.nodeB])) crossings++;
    }
  }

  let nodesNearBeams = 0;
  for (const A of bs) {
    for (let k = 0; k < pos.length; k++) {
      if (k === A.nodeA || k === A.nodeB) continue;
      if (pointSegmentDistance(pos[k], pos[A.nodeA], pos[A.nodeB]) < NODE_NEAR_EPS) nodesNearBeams++;
    }
  }

  const deg = new Array(pos.length).fill(0);
  const adj: number[][] = pos.map(() => []);
  for (const b of bs) {
    deg[b.nodeA]++; deg[b.nodeB]++;
    adj[b.nodeA].push(b.nodeB); adj[b.nodeB].push(b.nodeA);
  }
  const seen = new Set<number>([0]);
  const stack = [0];
  while (stack.length) {
    const v = stack.pop()!;
    for (const w of adj[v]) if (!seen.has(w)) { seen.add(w); stack.push(w); }
  }

  return {
    presetId: def.presetId,
    skinNodes: S,
    frameNodes: 0,
    chassisNodes: 0,
    beams: bs.length,
    crossings,
    nodesNearBeams,
    beamsOutsideBody: beamsOutside,
    skinChords,
    isolatedNodes: deg.filter(d => d < 2).length,
    disconnected: seen.size !== pos.length,
    rejectedForced: [],
    rejectedOptional: 0,
    maxBeamLength: maxLen
  };
}
