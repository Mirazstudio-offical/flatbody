/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// Headless Gemini traffic decisions shim for Node.js dedicated server (built-in deterministic AI runs directly)
export type GeminiTrafficManeuver =
  | 'accelerate'
  | 'cruise'
  | 'slow_down'
  | 'hard_brake'
  | 'stop_hold'
  | 'yield_shoulder'
  | 'lane_left'
  | 'lane_right'
  | 'reverse_recover';

export interface GeminiVehiclePerception {
  vehId: string;
  [key: string]: unknown;
}

export const geminiTrafficController = {
  isEnabled: () => false,
  getDecision: () => null,
  pruneVehicles: () => {},
  maybeDispatchBatch: () => {},
  consumeNewErrorNotification: () => null,
  hasError: () => false,
};
