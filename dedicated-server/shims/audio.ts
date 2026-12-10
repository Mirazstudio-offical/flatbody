/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// Headless no-op sound shim for the dedicated Node.js game server
const noop = () => {};

export const sound: Record<string, any> = new Proxy(
  {
    toggleMute: () => false,
    getMasterVolume: () => 0,
    getEngineVolume: () => 0,
    getOutNode: () => null,
    ensureMasterGain: () => null,
  },
  {
    get(target, prop) {
      if (prop in target) return target[prop as string];
      return noop;
    },
  }
);
