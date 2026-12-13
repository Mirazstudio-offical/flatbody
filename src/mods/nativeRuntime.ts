/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Native mod runtime. Mods execute in the game JavaScript realm and receive live
 * references to the game through `game.core` and `game.host`; browser globals
 * (`window`, `document`, `fetch`, ...) are in scope as usual.
 * This runtime deliberately has no sandbox boundary.
 */

import type { ModManifest } from './modPackage';

export interface NativeHost {
  /** Live game objects. Must return the same accessor object for the whole lifetime of a render. */
  native: () => Record<string, unknown>;
  state: () => Record<string, unknown>;
  isPlaying: () => boolean;
  [key: string]: unknown;
}

export interface NativeRuntimeCallbacks {
  log: (level: 'info' | 'warn' | 'error', message: string) => void;
  command: (method: string, args: unknown[]) => Promise<unknown>;
}

interface ModuleExports {
  exports: any;
}

const TEXT_FILE = /\.(js|json|txt|md|csv)$/i;

function normalizePath(path: string): string {
  const parts = path.replace(/\\/g, '/').replace(/^\.\/+/, '').split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
}

function joinRelative(parent: string, path: string): string {
  if (!path || path.startsWith('/')) return normalizePath(path);
  if (path.startsWith('./') || path.startsWith('../')) {
    const base = parent.includes('/') ? parent.slice(0, parent.lastIndexOf('/') + 1) : '';
    return normalizePath(base + path);
  }
  return normalizePath(path);
}

export class NativeRuntime {
  readonly modId: string;
  readonly manifest: ModManifest;
  readonly files: Map<string, Uint8Array>;
  readonly game: Record<string, any>;

  private handlers = new Map<string, Array<(...args: any[]) => unknown>>();
  private modules = new Map<string, ModuleExports>();
  private decoded = new Map<string, string>();
  private readonly callbacks: NativeRuntimeCallbacks;

  constructor(modId: string, manifest: ModManifest, files: Map<string, Uint8Array>, host: NativeHost, callbacks: NativeRuntimeCallbacks) {
    this.modId = modId;
    this.manifest = manifest;
    this.files = files;
    this.callbacks = callbacks;

    const call = (method: string, args: unknown[]) => callbacks.command(method, args);
    // Reads and writes go to the live game objects of the current render
    const core = new Proxy({}, {
      get: (_target, key) => (typeof key === 'string' ? host.native()[key] : undefined),
      set: (_target, key, value) => (typeof key === 'string' ? Reflect.set(host.native(), key, value) : false),
      has: (_target, key) => typeof key === 'string' && key in host.native(),
      ownKeys: () => Reflect.ownKeys(host.native()),
      getOwnPropertyDescriptor: (_target, key) => {
        if (typeof key !== 'string' || !(key in host.native())) return undefined;
        return { configurable: true, enumerable: true, writable: true };
      }
    });

    this.game = {
      state: host.state(),
      mod: manifest,
      core,
      host,
      on: (name: string, fn: (...args: any[]) => unknown) => {
        if (typeof fn !== 'function') throw new Error('event handler must be a function');
        const list = this.handlers.get(name) || [];
        list.push(fn);
        this.handlers.set(name, list);
      },
      off: (name: string, fn?: (...args: any[]) => unknown) => {
        const list = this.handlers.get(name) || [];
        if (fn) this.handlers.set(name, list.filter(x => x !== fn));
        else this.handlers.delete(name);
      },
      notify: (text: unknown) => call('notify', [text]),
      teleport: (x: number, y: number) => call('teleport', [x, y]),
      setTime: (hour: number) => call('setTime', [hour]),
      setWeather: (weather: string) => call('setWeather', [weather]),
      setTraffic: (on: boolean) => call('setTraffic', [on]),
      spawnVehicle: (type: string, opts: unknown) => call('spawnVehicle', [type, opts]),
      giveItem: (itemId: string, count: number) => call('giveItem', [itemId, count]),
      beep: (frequency: number, seconds: number) => call('beep', [frequency, seconds]),
      playSound: (path: string, opts: unknown) => call('playSound', [path, opts]),
      draw: (layer: string, ops: unknown) => call('draw', [layer, ops]),
      ui: {
        panel: (id: string, spec: unknown) => call('panel', [id, spec]),
        remove: (id: string) => call('removePanel', [id])
      },
      storage: {
        get: (key: string) => call('storageGet', [key]),
        set: (key: string, value: unknown) => call('storageSet', [key, value])
      },
      file: (path: string) => this.text(normalizePath(path)),
      require: (path: string) => this.require('', path)
    };
  }

  /** Text of an archive file, decoded on first use (map parts can be large). */
  private text(path: string): string | undefined {
    if (!TEXT_FILE.test(path)) return undefined;
    const cached = this.decoded.get(path);
    if (cached !== undefined) return cached;
    const data = this.files.get(path);
    if (!data) return undefined;
    const value = new TextDecoder('utf-8').decode(data).replace(/^﻿/, '');
    this.decoded.set(path, value);
    return value;
  }

  private require(parent: string, requested: string): any {
    const path = joinRelative(parent, requested);
    const candidates = [path];
    if (!/\.[^/]+$/.test(path)) candidates.push(path + '.js', path + '/index.js');
    const resolved = candidates.find(candidate => this.files.has(candidate));
    if (!resolved) throw new Error('Нет файла ' + requested);
    if (this.modules.has(resolved)) return this.modules.get(resolved)!.exports;

    const module: ModuleExports = { exports: {} };
    this.modules.set(resolved, module);
    const source = this.text(resolved) ?? '';
    if (/\.json$/i.test(resolved)) {
      module.exports = JSON.parse(source);
    } else {
      const factory = new Function('module', 'exports', 'require', 'game', source + '\n//# sourceURL=mod/' + resolved);
      factory(module, module.exports, (next: string) => this.require(resolved, next), this.game);
    }
    return module.exports;
  }

  start(): void {
    if (this.manifest.main) this.require('', this.manifest.main);
    this.emit('start', this.game.state).catch(e => this.callbacks.log('error', String(e?.stack || e?.message || e).slice(0, 600)));
  }

  async emit(name: string, a?: unknown, b?: unknown): Promise<void> {
    for (const fn of [...(this.handlers.get(name) || [])]) await fn(a, b);
  }

  async tick(dt: number, state: Record<string, unknown>): Promise<void> {
    this.game.state = state;
    await this.emit('tick', dt, state);
  }

  async key(code: string, down: boolean): Promise<void> {
    await this.emit('key', code, down);
  }

  async button(buttonId: string, panelId: string): Promise<void> {
    await this.emit('button', buttonId, panelId);
  }

  /** Runs 'stop' handlers synchronously so a mod can remove its own listeners, timers and sockets. */
  dispose(log?: (message: string) => void): void {
    for (const fn of [...(this.handlers.get('stop') || [])]) {
      try {
        void Promise.resolve(fn()).catch(e => log?.(String(e?.stack || e?.message || e)));
      } catch (e: any) {
        log?.(String(e?.stack || e?.message || e));
      }
    }
    this.handlers.clear();
  }
}
