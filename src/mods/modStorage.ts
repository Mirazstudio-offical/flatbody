/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/** Installed mods live in their own IndexedDB database, apart from saves, maps and account data. */
import type { ModManifest } from './modPackage';

export interface InstalledMod {
  id: string;
  manifest: ModManifest;
  files: Map<string, Uint8Array>;
  enabled: boolean;
  /** Load order: later mods override earlier ones. */
  order: number;
  size: number;
}

const DB_NAME = 'flatbody_mods';
const MODS = 'mods';
const DATA = 'data';

let dbPromise: Promise<IDBDatabase> | null = null;

function openDB(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(MODS, { keyPath: 'id' });
        req.result.createObjectStore(DATA);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Хранилище модов недоступно'));
    }).catch(err => { dbPromise = null; throw err; });
  }
  return dbPromise;
}

async function run<T>(store: string, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest | void): Promise<T> {
  const db = await openDB();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = fn(tx.objectStore(store));
    tx.oncomplete = () => resolve((req ? req.result : undefined) as T);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('Недостаточно места в хранилище'));
  });
}

type Listener = () => void;
const listeners = new Set<Listener>();
export const onModsChanged = (fn: Listener) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const changed = () => listeners.forEach(fn => fn());

export async function listMods(): Promise<InstalledMod[]> {
  if (typeof indexedDB === 'undefined') return [];
  const all = await run<InstalledMod[]>(MODS, 'readonly', s => s.getAll());
  return all.sort((a, b) => a.order - b.order);
}

export async function saveMod(mod: InstalledMod): Promise<void> {
  await run(MODS, 'readwrite', s => s.put(mod));
  changed();
}

export async function installMod(manifest: ModManifest, files: Map<string, Uint8Array>): Promise<InstalledMod> {
  const all = await listMods();
  const previous = all.find(m => m.id === manifest.id);
  const mod: InstalledMod = {
    id: manifest.id,
    manifest,
    files,
    enabled: previous ? previous.enabled : true,
    order: previous ? previous.order : all.reduce((n, m) => Math.max(n, m.order), 0) + 1,
    size: [...files.values()].reduce((n, f) => n + f.length, 0)
  };
  await saveMod(mod);
  return mod;
}

export async function removeMod(id: string): Promise<void> {
  await run(MODS, 'readwrite', s => s.delete(id));
  await run(DATA, 'readwrite', s => s.delete(id));
  changed();
}

/** Moves a mod one step up (-1) or down (+1) in the load order. */
export async function moveMod(id: string, dir: -1 | 1): Promise<void> {
  const all = await listMods();
  const i = all.findIndex(m => m.id === id);
  const j = i + dir;
  if (i < 0 || j < 0 || j >= all.length) return;
  const a = all[i], b = all[j];
  await run(MODS, 'readwrite', s => {
    s.put({ ...a, order: b.order });
    s.put({ ...b, order: a.order });
  });
  changed();
}

export const loadModData = (id: string) => run<Record<string, unknown> | undefined>(DATA, 'readonly', s => s.get(id));
export const storeModData = (id: string, data: Record<string, unknown>) => run<void>(DATA, 'readwrite', s => s.put(data, id));
