/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * The only door between a mod and the game. Mods never get object references: they send paths and
 * plain data. Paths walk own properties of plain objects and arrays only, so there is no way from
 * a game object to a constructor, a prototype, the DOM or anything holding account data.
 */

const BANNED = new Set(['__proto__', 'prototype', 'constructor', '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__']);
const MAX_NODES = 300_000;
const MAX_DEPTH = 40;

const isPlain = (v: unknown): v is Record<string, unknown> => {
  if (v === null || typeof v !== 'object') return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};
const isNode = (v: unknown): v is any => Array.isArray(v) || isPlain(v);
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

export function parsePath(path: unknown): string[] {
  const parts = Array.isArray(path) ? path.map(String) : typeof path === 'string' ? path.split('.') : null;
  if (!parts || !parts.length || parts.length > MAX_DEPTH) throw new Error('Неверный путь');
  for (const p of parts) {
    if (!p || BANNED.has(p)) throw new Error('Недопустимый путь: ' + parts.join('.'));
  }
  return parts;
}

/** One step down. In arrays `#abc` selects the element whose id is "abc". */
function step(node: unknown, key: string): { key: string; value: unknown } {
  if (!isNode(node)) throw new Error('Путь недоступен');
  let k = key;
  if (Array.isArray(node)) {
    if (k.startsWith('#')) {
      const id = k.slice(1);
      k = String(node.findIndex((e: any) => e && String(e.id) === id));
    }
    if (k !== 'length' && !/^\d+$/.test(k)) throw new Error('Неверный индекс массива: ' + key);
  }
  return { key: k, value: own(node, k) ? (node as any)[k] : undefined };
}

export type Roots = Record<string, unknown>;

export function resolve(roots: Roots, parts: string[]): unknown {
  if (!own(roots, parts[0])) throw new Error('Неизвестный раздел: ' + parts[0]);
  let node: unknown = roots[parts[0]];
  for (let i = 1; i < parts.length; i++) {
    if (node === undefined || node === null) return undefined;
    node = step(node, parts[i]).value;
  }
  return node;
}

/** Copy of game data that is safe to send to a mod: functions and class instances are dropped. */
export function exportValue(value: unknown, depth = MAX_DEPTH): unknown {
  let nodes = 0;
  const seen = new Set<object>();
  const walk = (v: unknown, d: number): unknown => {
    if (v === null || typeof v !== 'object') return typeof v === 'function' || typeof v === 'symbol' ? undefined : v;
    if (ArrayBuffer.isView(v)) return (v as any).slice?.();
    if (!isNode(v) || seen.has(v) || d <= 0) return undefined;
    if (++nodes > MAX_NODES) throw new Error('Слишком большой объём данных, уточните путь');
    seen.add(v);
    let out: any;
    if (Array.isArray(v)) out = v.map(e => walk(e, d - 1));
    else {
      out = {};
      for (const k of Object.keys(v)) {
        if (BANNED.has(k)) continue;
        const c = walk((v as any)[k], d - 1);
        if (c !== undefined) out[k] = c;
      }
    }
    seen.delete(v);
    return out;
  };
  return walk(value, depth);
}

/** Copy of mod data that is safe to put into the game. */
export function importValue(value: unknown): any {
  let nodes = 0;
  const walk = (v: unknown, d: number): any => {
    if (v === null || v === undefined || typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v;
    if (!isNode(v)) throw new Error('Можно передавать только простые данные');
    if (d <= 0 || ++nodes > MAX_NODES) throw new Error('Слишком сложные данные');
    if (Array.isArray(v)) return v.map(e => walk(e, d - 1));
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v)) {
      if (!BANNED.has(k)) out[k] = walk((v as any)[k], d - 1);
    }
    return out;
  };
  return walk(value, MAX_DEPTH);
}

function writableParent(roots: Roots, parts: string[]): { node: any; key: string } {
  if (parts.length < 2) throw new Error('Раздел нельзя заменить целиком');
  const node = resolve(roots, parts.slice(0, -1));
  const { key, value } = step(node, parts[parts.length - 1]);
  if (typeof value === 'function') throw new Error('Функции игры изменять нельзя');
  if (key === '-1') throw new Error('Элемент не найден');
  return { node, key };
}

function arrayAt(roots: Roots, parts: string[]): unknown[] {
  const a = resolve(roots, parts);
  if (!Array.isArray(a)) throw new Error(parts.join('.') + ' — не массив');
  return a;
}

export interface BridgeRequest { op: string; path?: unknown; value?: unknown; depth?: number; start?: number; count?: number; query?: any; }

export const WRITE_OPS = new Set(['set', 'merge', 'delete', 'push', 'splice']);

export function applyOp(roots: Roots, req: BridgeRequest): unknown {
  const parts = parsePath(req.path);
  switch (req.op) {
    case 'get':
      return exportValue(resolve(roots, parts), Math.max(1, Math.min(MAX_DEPTH, req.depth ?? MAX_DEPTH)));
    case 'keys': {
      const v = resolve(roots, parts);
      return isNode(v) ? Object.keys(v) : [];
    }
    case 'find': {
      const q = req.query || {};
      const where: [string, unknown][] = isPlain(q.where) ? Object.entries(q.where) : [];
      const near = q.near && Number.isFinite(q.near.x) && Number.isFinite(q.near.y) ? q.near : null;
      const radius = Number.isFinite(q.radius) ? q.radius : Infinity;
      const limit = Math.max(1, Math.min(500, q.limit ?? 50));
      let hits = arrayAt(roots, parts)
        .map((e: any, index) => ({ e, index, dist: near ? Math.hypot((e?.x ?? Infinity) - near.x, (e?.y ?? Infinity) - near.y) : 0 }))
        .filter(h => isPlain(h.e) && h.dist <= radius && where.every(([k, v]) => own(h.e as object, k) && (h.e as any)[k] === v));
      if (near) hits = hits.sort((a, b) => a.dist - b.dist);
      return hits.slice(0, limit).map(h => ({ index: h.index, value: exportValue(h.e) }));
    }
    case 'set': {
      const { node, key } = writableParent(roots, parts);
      if (Array.isArray(node) && key !== 'length' && Number(key) > node.length + 1000) throw new Error('Индекс слишком большой');
      if (Array.isArray(node) && key === 'length' && !(Number.isInteger(req.value) && (req.value as number) >= 0 && (req.value as number) <= node.length)) {
        throw new Error('Длину массива можно только уменьшать');
      }
      node[key] = importValue(req.value);
      return true;
    }
    case 'merge': {
      const target = resolve(roots, parts);
      if (!isPlain(target)) throw new Error(parts.join('.') + ' — не объект');
      const patch = importValue(req.value);
      if (!isPlain(patch)) throw new Error('merge ожидает объект');
      for (const [k, v] of Object.entries(patch)) {
        if (typeof (own(target, k) ? target[k] : undefined) !== 'function') target[k] = v;
      }
      return true;
    }
    case 'delete': {
      const { node, key } = writableParent(roots, parts);
      if (Array.isArray(node)) Array.prototype.splice.call(node, Number(key), 1);
      else delete node[key];
      return true;
    }
    case 'push': {
      const a = arrayAt(roots, parts);
      return Array.prototype.push.call(a, importValue(req.value));
    }
    case 'splice': {
      const a = arrayAt(roots, parts);
      return exportValue(Array.prototype.splice.call(a, Number(req.start) || 0, Math.max(0, Number(req.count) || 0)));
    }
    default:
      throw new Error('Неизвестная операция: ' + req.op);
  }
}
