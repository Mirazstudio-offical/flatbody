/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Physical body of an animal: a capsule along the spine (nose to rump), shared by
 * the player physics and the animal system. Imports types only, so it cannot
 * join the physics / animalSystem import cycle.
 */
import type { Animal } from './types';

/** Lighter animals (cats, hares, squirrels, hedgehogs) never block the player. */
export const ANIMAL_BLOCK_MASS_KG = 8;
const PLAYER_RADIUS = 4.6;
const PLAYER_MASS_KG = 75;

export function animalBodyRadius(a: Animal): number {
  return a.bodyWidth * 0.5;
}

/** Distance from the body centre to the centre of each end cap. */
function spineHalf(a: Animal): number {
  return Math.max(0, a.bodyLength * 0.5 - animalBodyRadius(a));
}

/** Standing bodies are solid; carcasses and downed animals can be stepped over. */
export function isAnimalSolid(a: Animal): boolean {
  return a.state !== 'dead' && a.state !== 'knocked_down' && a.state !== 'in_tree';
}

/** Rump, centre and nose points: circles of animalBodyRadius at these cover the body. */
export function animalBodyPoints(a: Animal): Array<{ x: number; y: number }> {
  const half = spineHalf(a);
  const dx = Math.cos(a.angle) * half;
  const dy = Math.sin(a.angle) * half;
  return [
    { x: a.x, y: a.y },
    { x: a.x + dx, y: a.y + dy },
    { x: a.x - dx, y: a.y - dy },
  ];
}

function closestOnSpine(a: Animal, px: number, py: number): { x: number; y: number } {
  const half = spineHalf(a);
  const cos = Math.cos(a.angle);
  const sin = Math.sin(a.angle);
  const along = Math.max(-half, Math.min(half, (px - a.x) * cos + (py - a.y) * sin));
  return { x: a.x + cos * along, y: a.y + sin * along };
}

/** Distance from a point to the hide; negative when the point is inside the body. */
export function animalGapTo(a: Animal, px: number, py: number): number {
  const q = closestOnSpine(a, px, py);
  return Math.hypot(px - q.x, py - q.y) - animalBodyRadius(a);
}

/** Overlap of a circle with the body; the normal points from the animal to the circle. */
export function circleAnimalOverlap(
  a: Animal,
  px: number,
  py: number,
  radius: number
): { nx: number; ny: number; depth: number } | null {
  const q = closestOnSpine(a, px, py);
  const dx = px - q.x;
  const dy = py - q.y;
  const dist = Math.hypot(dx, dy);
  const depth = radius + animalBodyRadius(a) - dist;
  if (depth <= 0) return null;
  if (dist < 0.0001) return { nx: -Math.sin(a.angle), ny: Math.cos(a.angle), depth };
  return { nx: dx / dist, ny: dy / dist, depth };
}

/**
 * Pushes the walking player out of solid animals. The overlap is split by mass:
 * a moose barely moves, a dog is shouldered aside. Returns the new player
 * position; animals are moved in place.
 */
export function separatePlayerFromAnimals(
  animals: Animal[] | undefined,
  x: number,
  y: number
): { x: number; y: number } {
  if (!animals) return { x, y };
  for (let i = 0; i < animals.length; i++) {
    const a = animals[i];
    if (!isAnimalSolid(a) || a.massKg < ANIMAL_BLOCK_MASS_KG) continue;
    if (Math.abs(a.x - x) > 60 || Math.abs(a.y - y) > 60) continue;
    const hit = circleAnimalOverlap(a, x, y, PLAYER_RADIUS);
    if (!hit) continue;
    const playerShare = Math.max(0.35, a.massKg / (a.massKg + PLAYER_MASS_KG));
    x += hit.nx * hit.depth * playerShare;
    y += hit.ny * hit.depth * playerShare;
    a.x -= hit.nx * hit.depth * (1 - playerShare);
    a.y -= hit.ny * hit.depth * (1 - playerShare);
  }
  return { x, y };
}

/**
 * The animal's side of the same contact: it never walks into the player, and it
 * is the one to give way when the player is held by a wall.
 */
export function separateAnimalFromPlayer(a: Animal, px: number, py: number): void {
  if (!isAnimalSolid(a) || a.massKg < ANIMAL_BLOCK_MASS_KG) return;
  const hit = circleAnimalOverlap(a, px, py, PLAYER_RADIUS);
  if (!hit) return;
  a.x -= hit.nx * hit.depth;
  a.y -= hit.ny * hit.depth;
}

/** Hard separation between standing animals, any species or herd. */
export function separateAnimalsFromEachOther(animals: Animal[]): void {
  for (let i = 0; i < animals.length; i++) {
    const a = animals[i];
    if (!isAnimalSolid(a)) continue;
    for (let j = i + 1; j < animals.length; j++) {
      const b = animals[j];
      if (!isAnimalSolid(b)) continue;
      const reach = (a.bodyLength + b.bodyLength) * 0.5;
      if (Math.abs(a.x - b.x) > reach || Math.abs(a.y - b.y) > reach) continue;

      // Deepest of b's three body circles against a's capsule
      let best: { nx: number; ny: number; depth: number } | null = null;
      const radius = animalBodyRadius(b);
      for (const p of animalBodyPoints(b)) {
        const hit = circleAnimalOverlap(a, p.x, p.y, radius);
        if (hit && (!best || hit.depth > best.depth)) best = hit;
      }
      if (!best) continue;
      const shareA = b.massKg / (a.massKg + b.massKg);
      a.x -= best.nx * best.depth * shareA;
      a.y -= best.ny * best.depth * shareA;
      b.x += best.nx * best.depth * (1 - shareA);
      b.y += best.ny * best.depth * (1 - shareA);
    }
  }
}
