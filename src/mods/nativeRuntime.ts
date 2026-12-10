/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Native mod runtime. Mods execute in the game JavaScript realm and receive live
 * references to the game through `game.core`, `game.host` and browser globals.
 * This runtime deliberately has no sandbox boundary.
 */

import { applyOp, parsePath, type Roots } from './bridge';
import type { ModManifest } from './modPackage';

export interface NativeHost {
  roots: () => Roots;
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

const BANNED_MODULES = new Set(['__proto__', 'prototype', 'constructor']);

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
  private textFiles: Record<string, string>;

  constructor(modId: string, manifest: ModManifest, files: Map<string, Uint8Array>, host: NativeHost, callbacks: NativeRuntimeCallbacks) {
    this.modId = modId;
    this.manifest = manifest;
    this.files = files;
    this.textFiles = Object.create(null);
    for (const [path, data] of files) {
      if (/\.(js|json|txt|md|csv)$/i.test(path)) {
        this.textFiles[path] = new TextDecoder('utf-8').decode(data).replace(/^\uFEFF/, '');
      }
    }

    const emit = (name: string, a?: unknown, b?: unknown) => {
      const list = this.handlers.get(name) || [];
      return Promise.all(list.map(async fn => {
        try {
          await fn(a, b);
        } catch (e: any) {
          callbacks.log('error', String(e?.stack || e?.message || e).slice(0, 600));
        }
      }));
    };

    const call = (method: string, args: unknown[]) => callbacks.command(method, args);
    const op = (method: string, extra: Record<string, unknown>) => applyOp(host.roots(), { op: method, ...extra });
    const core = new Proxy({}, {
      get: (_target, key) => {
        if (typeof key !== 'string') return undefined;
        return host.native()[key];
      },
      set: (_target, key, value) => {
        if (typeof key !== 'string') return false;
        const live = host.native();
        (live as any)[key] = value;
        return true;
      },
      ownKeys: () => Reflect.ownKeys(host.native()),
      getOwnPropertyDescriptor: (_target, key) => {
        if (typeof key !== 'string' || !(key in host.native())) return undefined;
        return { configurable: true, enumerable: true, writable: true };
      }
    });

    const liveGame: Record<string, any> = {
      state: host.state(),
      mod: manifest,
      core,
      host,
      app: core,
      window,
      document,
      global: globalThis,
      globalThis,
      fetch: window.fetch.bind(window),
      XMLHttpRequest,
      WebSocket,
      localStorage: window.localStorage,
      sessionStorage: window.sessionStorage,
      indexedDB: window.indexedDB,
      on: (name: string, fn: (...args: any[]) => unknown) => {
        if (typeof fn !== 'function') throw new Error('event handler must be a function');
        const list = this.handlers.get(name) || [];
        list.push(fn);
        this.handlers.set(name, list);
      },
      off: (name: string, fn: (...args: any[]) => unknown) => {
        const list = this.handlers.get(name) || [];
        if (fn) this.handlers.set(name, list.filter(x => x !== fn));
        else this.handlers.delete(name);
      },
      emit,
      get: (path: string, depth?: number) => op('get', { path: parsePath(path), depth }),
      keys: (path: string) => op('keys', { path: parsePath(path) }),
      find: (path: string, query: unknown) => op('find', { path: parsePath(path), query }),
      set: (path: string, value: unknown) => op('set', { path: parsePath(path), value }),
      merge: (path: string, value: unknown) => op('merge', { path: parsePath(path), value }),
      remove: (path: string) => op('delete', { path: parsePath(path) }),
      push: (path: string, value: unknown) => op('push', { path: parsePath(path), value }),
      splice: (path: string, start: number, count: number) => op('splice', { path: parsePath(path), start, count }),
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
      file: (path: string) => this.textFiles[normalizePath(path)],
      files: this.textFiles,
      require: (path: string) => this.require('', path),
      eval: (code: string) => (0, eval)(code)
    };

    this.game = liveGame;
  }

  private require(parent: string, requested: string): any {
    const path = joinRelative(parent, requested);
    if (BANNED_MODULES.has(path)) throw new Error('Недопустимый модуль');
    const candidates = [path];
    if (!/\.[^/]+$/.test(path)) candidates.push(path + '.js', path + '/index.js');
    const resolved = candidates.find(candidate => candidate in this.textFiles);
    if (!resolved) throw new Error('Нет файла ' + requested);
    if (this.modules.has(resolved)) return this.modules.get(resolved)!.exports;

    const module: ModuleExports = { exports: {} };
    this.modules.set(resolved, module);
    if (/\.json$/i.test(resolved)) {
      module.exports = JSON.parse(this.textFiles[resolved]);
    } else {
      const factory = new Function('module', 'exports', 'require', 'game', 'console',
        this.textFiles[resolved] + '\n//# sourceURL=mod/' + resolved);
      const localRequire = (next: string) => this.require(resolved, next);
      const logger = console;
      factory(module, module.exports, localRequire, this.game, logger);
    }
    return module.exports;
  }

  start(): void {
    if (this.manifest.main) this.require('', this.manifest.main);
    void this.emit('start', this.game.state);
  }

  async emit(name: string, a?: unknown, b?: unknown): Promise<void> {
    const list = this.handlers.get(name) || [];
    for (const fn of list) {
      try {
        await fn(a, b);
      } catch (e: any) {
        throw e;
      }
    }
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

  dispose(): void {}
}
