/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Mod archive format (see docs/MODS.md):
 *
 *   mod.json                 manifest (required)
 *   icon.png                 optional icon
 *   scripts/*.js             code, entry point is manifest.main
 *   data/items.json          new or changed items
 *   data/vehicles.json       new or changed vehicles
 *   map/<mapId>/*.json       new maps or replaced parts of built-in maps
 *   textures/  sounds/       assets used by scripts
 */
import { readZip } from './zip';

export interface ModManifest {
  id: string;
  name: string;
  version: string;
  author: string;
  description: string;
  main: string | null;
}

export interface ModPackage {
  manifest: ModManifest;
  files: Map<string, Uint8Array>;
}

export interface ModContents {
  scripts: number;
  maps: string[];
  items: boolean;
  vehicles: boolean;
  textures: number;
  sounds: number;
}

const ID_RE = /^[a-z0-9][a-z0-9_.-]{1,47}$/;
const MAP_ID_RE = /^[a-z0-9][a-z0-9_-]{0,47}$/i;

export const decodeText = (data: Uint8Array) => new TextDecoder('utf-8').decode(data).replace(/^\uFEFF/, '');

export function readJson(files: Map<string, Uint8Array>, path: string): any {
  const data = files.get(path);
  if (!data) return undefined;
  try {
    return JSON.parse(decodeText(data));
  } catch (e: any) {
    throw new Error(`Ошибка в ${path}: ${e?.message || 'неверный JSON'}`);
  }
}

const str = (v: unknown, max: number, fallback = '') => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : fallback);

/** Map ids that have at least one file under map/<id>/. */
export function mapIdsOf(files: Map<string, Uint8Array>): string[] {
  const ids = new Set<string>();
  for (const path of files.keys()) {
    const m = /^map\/([^/]+)\/.+\.json$/.exec(path);
    if (m && MAP_ID_RE.test(m[1])) ids.add(m[1]);
  }
  return [...ids];
}

export function describeContents(files: Map<string, Uint8Array>): ModContents {
  const paths = [...files.keys()];
  return {
    scripts: paths.filter(p => p.endsWith('.js')).length,
    maps: mapIdsOf(files),
    items: files.has('data/items.json'),
    vehicles: files.has('data/vehicles.json'),
    textures: paths.filter(p => /\.(png|jpe?g|webp|gif)$/i.test(p)).length,
    sounds: paths.filter(p => /\.(mp3|ogg|wav|m4a)$/i.test(p)).length
  };
}

export function validateFiles(source: Map<string, Uint8Array>): ModPackage {
  let files = source;
  // People often zip the folder itself: accept a single wrapper directory.
  if (!files.has('mod.json')) {
    const roots = new Set([...files.keys()].map(p => p.split('/')[0]));
    const root = roots.size === 1 ? [...roots][0] : '';
    if (root && files.has(root + '/mod.json')) {
      files = new Map([...files].map(([p, d]) => [p.slice(root.length + 1), d]));
    }
  }
  const raw = readJson(files, 'mod.json');
  if (!raw || typeof raw !== 'object') throw new Error('В корне архива нет файла mod.json');
  const id = str(raw.id, 64);
  if (!ID_RE.test(id)) throw new Error('mod.json: поле id — от 2 до 48 символов: a-z, 0-9, точка, дефис, подчёркивание');
  const name = str(raw.name, 60);
  if (!name) throw new Error('mod.json: не указано поле name');
  let main: string | null = str(raw.main, 200) || (files.has('scripts/main.js') ? 'scripts/main.js' : null);
  if (main) {
    main = main.replace(/^\.\//, '');
    if (!files.has(main)) throw new Error(`mod.json: файл ${main} отсутствует в архиве`);
  }
  // Fail at install time, not in the middle of a game
  for (const path of files.keys()) {
    if (path.endsWith('.json')) readJson(files, path);
  }
  return {
    manifest: {
      id,
      name,
      version: str(raw.version, 20, '1.0.0'),
      author: str(raw.author, 60, 'Неизвестный автор'),
      description: str(raw.description, 600),
      main
    },
    files
  };
}

export async function parseModArchive(buffer: ArrayBuffer): Promise<ModPackage> {
  return validateFiles(await readZip(buffer));
}
