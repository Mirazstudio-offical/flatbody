/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// Checks the map markers and spawn points of Flatbody: npx tsx scripts/map_markers_test.ts
import fs from 'fs';
import { SPAWN_LOCATIONS } from '../src/spawnLocations';

const read = (name: string) => JSON.parse(fs.readFileSync(`public/map/flatbody/${name}.json`, 'utf8'));
const { spawnPoints, minimapMarkers } = read('spawns');
const buildings: any[] = read('buildings').buildings;

/** Distance from a point to the nearest wall of a building, 0 inside it. */
const gap = (x: number, y: number) => Math.min(...buildings.map(b =>
  Math.hypot(Math.max(b.x - x, 0, x - b.x - b.width), Math.max(b.y - y, 0, y - b.y - b.height))));

const errors: string[] = [];
for (const m of minimapMarkers) {
  if (gap(m.x, m.y) > 150) errors.push(`marker ${m.id}: no building at ${Math.round(m.x)},${Math.round(m.y)}`);
  if (/^(Коттеджный дом|Капитальный гараж|Бревенчатая баня|Заброшенная)|изба|сарай/i.test(m.nameRu)) errors.push(`marker ${m.id}: private house or outbuilding`);
}
for (const s of spawnPoints) {
  if (gap(s.x, s.y) === 0) errors.push(`spawn ${s.id}: inside a building`);
  const preset = SPAWN_LOCATIONS.find(p => p.id === s.id);
  if (preset && Math.hypot(preset.x - s.x, preset.y - s.y) > 1) errors.push(`spawn ${s.id}: src/spawnLocations.tsx differs from spawns.json`);
}

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`OK: ${minimapMarkers.length} markers, ${spawnPoints.length} spawn points`);
