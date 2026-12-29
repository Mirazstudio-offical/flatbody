/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */

/**
 * Deterministic visual animation clock override for offline replay rendering.
 * When active (`overrideMs !== null`), visual effects in GameRenderer, ForestSystem,
 * RiverSystem, and TerrainRenderer advance at the exact replay timeline speed
 * instead of wall-clock speed (so rendering 24 fps at 5 real fps animates at 1.0x).
 */
let activeReplayClockMs: number | null = null;

export function setReplayVisualClockMs(ms: number | null): void {
  activeReplayClockMs = ms;
}

export function getReplayVisualClockMs(): number | null {
  return activeReplayClockMs;
}

export function visualDateNow(): number {
  return activeReplayClockMs !== null ? activeReplayClockMs : Date.now();
}

export function visualPerfNow(): number {
  return activeReplayClockMs !== null ? activeReplayClockMs : performance.now();
}
