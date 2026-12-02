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
