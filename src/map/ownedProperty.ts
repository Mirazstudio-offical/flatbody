/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { GameWorld } from '../types';
import { getCityApartments } from '../propertySystem';
import type { Landmark } from './landmarks';

/** Map pins of the flats and cottages the player has bought. Other homes are not marked on the map. */
export function ownedPropertyLandmarks(world: GameWorld | null): Landmark[] {
  if (!world) return [];
  const out: Landmark[] = [];
  for (const apt of getCityApartments()) {
    if (!apt.isOwned) continue;
    // Cottages from the map have no entrance point, so fall back to the centre of the building
    const bld = world.buildings.find(b => b.id === apt.buildingId);
    const x = apt.entranceWorldX ?? (bld ? bld.x + bld.width / 2 : undefined);
    const y = apt.entranceWorldY ?? (bld ? bld.y + bld.height / 2 : undefined);
    if (x === undefined || y === undefined) continue;
    out.push({
      id: `owned_apt_${apt.id}`,
      nameRu: `${apt.buildingType === 'suburban' ? 'Мой дом' : 'Моя квартира'} · ${apt.address}`,
      group: 'spawns',
      x,
      y,
      iconKey: 'spawn',
      description: apt.roomsLabel,
    });
  }
  return out;
}
