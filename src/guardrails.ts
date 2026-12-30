/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import { GameWorld, GuardrailSegment } from './types';

/**
 * Fallback initialization for world guardrails when map JSON has none.
 * Keeps only genuine bridge barriers (hazard rails live in public/map/flatbody/props.json).
 */
export function ensureWorldGuardrails(world: GameWorld): GuardrailSegment[] {
  if (world.guardrails && world.guardrails.length > 0) {
    return world.guardrails;
  }

  const guardrails: GuardrailSegment[] = [
    // Real bridge side barriers at logging river crossing (y = -3360..-3240)
    {
      id: 'bridge_logging_west',
      x1: 9370,
      y1: -3360,
      x2: 9370,
      y2: -3240,
      width: 5,
      type: 'w_beam',
      hasStartAttenuator: true,
      hasEndAttenuator: true,
      startAttenuatorCompression: 0,
      endAttenuatorCompression: 0,
      startAttenuatorLength: 20,
      endAttenuatorLength: 20,
      deformations: [],
      isSideBarrier: true,
    },
    {
      id: 'bridge_logging_east',
      x1: 9430,
      y1: -3360,
      x2: 9430,
      y2: -3240,
      width: 5,
      type: 'w_beam',
      hasStartAttenuator: true,
      hasEndAttenuator: true,
      startAttenuatorCompression: 0,
      endAttenuatorCompression: 0,
      startAttenuatorLength: 20,
      endAttenuatorLength: 20,
      deformations: [],
      isSideBarrier: true,
    },
  ];

  world.guardrails = guardrails;
  return guardrails;
}
