/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Per-map switches for behaviour that used to be hardcoded for Flatbody.
 * A map declares them in its manifest.json ("features"); anything it leaves out falls back to the
 * neutral defaults, so a new map never inherits Flatbody's gas station, biomes, wildlife or margins.
 * Flatbody itself (and legacy map files without an id) keeps the old behaviour.
 */
export interface MapFeatures {
  /** Draw the hardcoded Flatbody ground and buildings (fields, lakes, gas station lot, concrete yard...). */
  flatbodyStatics: boolean;
  /** Off-road ground: 'flatbody' = coordinate-driven biomes, 'uniform' = one neutral grass. */
  biomes: 'flatbody' | 'uniform';
  /** Spawn wildlife (driven by Flatbody biomes). */
  wildlife: boolean;
  /** Playable area starts here; Flatbody extends into its northern wilderness at negative coordinates. */
  bounds: { minX: number; minY: number };
}

export const FLATBODY_FEATURES: MapFeatures = {
  flatbodyStatics: true,
  biomes: 'flatbody',
  wildlife: true,
  bounds: { minX: -4000, minY: -5000 },
};

export const NEUTRAL_FEATURES: MapFeatures = {
  flatbodyStatics: false,
  biomes: 'uniform',
  wildlife: false,
  bounds: { minX: 0, minY: 0 },
};

const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);

/** Merges the manifest's `features` over the defaults for this map (Flatbody or neutral). */
export function resolveMapFeatures(mapId: string | undefined, raw: any, defaultMapId = 'flatbody'): MapFeatures {
  const base = !mapId || mapId === defaultMapId ? FLATBODY_FEATURES : NEUTRAL_FEATURES;
  const f = raw && typeof raw === 'object' ? raw : {};
  return {
    flatbodyStatics: typeof f.flatbodyStatics === 'boolean' ? f.flatbodyStatics : base.flatbodyStatics,
    biomes: f.biomes === 'flatbody' || f.biomes === 'uniform' ? f.biomes : base.biomes,
    wildlife: typeof f.wildlife === 'boolean' ? f.wildlife : base.wildlife,
    bounds: { minX: num(f.bounds?.minX, base.bounds.minX), minY: num(f.bounds?.minY, base.bounds.minY) },
  };
}
