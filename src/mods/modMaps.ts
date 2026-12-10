/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/** Maps shipped by enabled mods: new maps and replaced parts of built-in ones. */
import { readJson, mapIdsOf } from './modPackage';
import { listMods, onModsChanged, type InstalledMod } from './modStorage';
import { setModMaps, type MapOverlay, type MapCatalogEntry } from '../loadMap';

const PART_RE = /^[\w-]+(\.[\w-]+)*\.json$/;

export function buildMapOverlay(mods: InstalledMod[]): MapOverlay {
  const files = new Map<string, unknown>();
  const catalog = new Map<string, MapCatalogEntry>();
  for (const mod of mods) {
    if (!mod.enabled) continue;
    try {
      for (const id of mapIdsOf(mod.files)) {
        const prefix = `map/${id}/`;
        for (const path of mod.files.keys()) {
          const rel = path.slice(prefix.length);
          if (path.startsWith(prefix) && PART_RE.test(rel)) files.set(`${id}/${rel}`, readJson(mod.files, path));
        }
        const manifest = files.get(`${id}/manifest.json`) as any;
        if (manifest && typeof manifest === 'object') {
          catalog.set(id, {
            id,
            name: String(manifest.name || id),
            nameRu: String(manifest.nameRu || manifest.name || id),
            description: String(manifest.description || `Карта из мода «${mod.manifest.name}»`),
            manifest: `${id}/manifest.json`,
            width: Number(manifest.width) || 8000,
            height: Number(manifest.height) || 8000,
            defaultSpawnId: typeof manifest.defaultSpawnId === 'string' ? manifest.defaultSpawnId : undefined,
            thumb: typeof manifest.thumb === 'string' ? manifest.thumb : 'm8',
            stats: manifest.stats && typeof manifest.stats === 'object' ? manifest.stats : undefined
          });
        }
      }
    } catch (e) {
      console.warn(`[Mods] Карты мода ${mod.id} пропущены:`, e);
    }
  }
  return { files, catalog: [...catalog.values()] };
}

export async function refreshModMaps(): Promise<MapOverlay> {
  const overlay = buildMapOverlay(await listMods().catch(() => []));
  setModMaps(overlay);
  return overlay;
}

onModsChanged(() => { void refreshModMaps(); });
