/**
 * Lifetime of mods inside one singleplayer session:
 *   prepare()  before the world is loaded: reads enabled mods, applies item/vehicle data
 *   start()    once the world is ready: boots a sandbox per mod
 *   frame()    every game frame
 *   stop()     leaving the session: kills sandboxes and restores the game catalogs
 */
import { ITEM_CATALOG } from '../items';
import { CAR_CONFIGS } from '../vehicleHelpers';
import { sound } from '../audio';
import type { MapOverlay } from '../loadMap';
import { applyOp, importValue, parsePath, WRITE_OPS, type Roots } from './bridge';
import { decodeText, readJson } from './modPackage';
import { listMods, loadModData, storeModData, type InstalledMod } from './modStorage';
import { buildMapOverlay } from './modMaps';
import { createSandbox, type Sandbox } from './sandbox';

export interface ModHost {
  roots: () => Roots;
  state: () => Record<string, unknown>;
  notify: (text: string) => void;
  teleport: (x: number, y: number) => void;
  setTime: (hour: number) => void;
  setWeather: (weather: string) => void;
  setTraffic: (on: boolean) => void;
  spawnVehicle: (type: string, opts: { x?: number; y?: number; angle?: number; color?: string }) => string | null;
  giveItem: (itemId: string, count: number) => boolean;
  /** Static world arrays a mod has written to, so spatial indexes can be rebuilt. */
  worldChanged: (keys: Set<string>) => void;
  /** False while any menu, window or text field is open: mods get no input and show nothing. */
  isPlaying: () => boolean;
}

export interface ModPanel { modId: string; modName: string; id: string; title: string; lines: string[]; buttons: { id: string; label: string }[]; corner: 'tl' | 'tr' | 'bl' | 'br'; }
export interface DrawOp { type: 'rect' | 'circle' | 'line' | 'text' | 'image'; space: 'world' | 'screen'; [k: string]: any; }

interface Running {
  mod: InstalledMod;
  sandbox: Sandbox;
  ready: boolean;
  bootTimer: number;
  awaitingSince: number;
  stalledFrames: number;
  pendingDt: number;
  messages: number;
  windowStart: number;
  layers: Map<string, DrawOp[]>;
  images: Map<string, ImageBitmap | null>;
  sounds: Map<string, Promise<AudioBuffer>>;
  data: Record<string, unknown> | null;
}

const BOOT_TIMEOUT = 8000;
const HANG_TIMEOUT = 5000;
const MESSAGES_PER_SECOND = 6000;
const WEATHERS = ['clear', 'overcast', 'rain', 'drizzle', 'storm', 'fog', 'snow', 'blizzard'];
const CATALOGS: Record<string, Record<string, any>> = { items: ITEM_CATALOG as any, vehicles: CAR_CONFIGS as any };
const STATIC_ARRAYS = new Set(['buildings', 'trees', 'props', 'sidewalks']);

const num = (v: unknown, fallback = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const text = (v: unknown, max: number) => String(v ?? '').slice(0, max);

/** Copy of a catalog entry that can be edited without touching the original (functions are shared). */
function cloneEntry<T>(v: T): T {
  if (Array.isArray(v)) return v.map(cloneEntry) as any;
  if (v && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype) {
    return Object.fromEntries(Object.entries(v as any).map(([k, c]) => [k, cloneEntry(c)])) as any;
  }
  return v;
}

/* ---------- state shown by the UI ---------- */

export const modLogs = new Map<string, { level: 'info' | 'warn' | 'error'; message: string }[]>();
const listeners = new Set<() => void>();
let version = 0;
export const subscribeModSession = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
export const getModSessionVersion = () => version;
const emit = () => { version++; listeners.forEach(fn => fn()); };

function log(modId: string, level: 'info' | 'warn' | 'error', message: string) {
  const list = modLogs.get(modId) || [];
  const last = list[list.length - 1];
  if (last && last.message === message) return;
  list.push({ level, message });
  if (list.length > 30) list.shift();
  modLogs.set(modId, list);
  if (level !== 'info') console.warn(`[Mod ${modId}] ${message}`);
  emit();
}

/* ---------- session ---------- */

let prepared: InstalledMod[] = [];
let running: Running[] = [];
let host: ModHost | null = null;
let panels: ModPanel[] = [];
const originals = new Map<string, { catalog: string; key: string; existed: boolean; value: unknown }>();
const dirtyStatic = new Set<string>();
let generation = 0;

export const getModPanels = () => panels;
export const getActiveModIds = () => prepared.map(m => m.id);
export const hasRunningMods = () => running.length > 0;

/** Makes a private copy of a catalog entry before its first change, so stop() can put the original back. */
function touchCatalog(catalog: string, key: string) {
  const table = CATALOGS[catalog];
  const mark = catalog + '/' + key;
  if (originals.has(mark)) return;
  const existed = Object.prototype.hasOwnProperty.call(table, key);
  originals.set(mark, { catalog, key, existed, value: existed ? table[key] : undefined });
  if (existed) table[key] = cloneEntry(table[key]);
}

function applyDataFile(mod: InstalledMod, file: string, catalog: 'items' | 'vehicles') {
  const data = readJson(mod.files, file);
  if (data === undefined) return;
  const table = CATALOGS[catalog];
  for (const [key, raw] of Object.entries(importValue(data) as Record<string, any>)) {
    try {
      parsePath([catalog, key]);
      const { base, ...patch } = raw || {};
      const source = Object.prototype.hasOwnProperty.call(table, key) ? table[key]
        : typeof base === 'string' && Object.prototype.hasOwnProperty.call(table, base) ? table[base] : null;
      if (!source) throw new Error(`для нового «${key}» укажите base — существующий образец`);
      const next = { ...cloneEntry(source), ...patch };
      if (catalog === 'items') next.itemId = key;
      touchCatalog(catalog, key);
      table[key] = next;
    } catch (e: any) {
      log(mod.id, 'error', `${file}: ${e?.message || e}`);
    }
  }
}

export async function prepareMods(): Promise<MapOverlay | undefined> {
  stopMods();
  const mine = generation;
  const mods = (await listMods().catch(() => [])).filter(m => m.enabled);
  if (mine !== generation || !mods.length) return undefined;
  prepared = mods;
  for (const mod of mods) {
    modLogs.delete(mod.id);
    try {
      applyDataFile(mod, 'data/items.json', 'items');
      applyDataFile(mod, 'data/vehicles.json', 'vehicles');
    } catch (e: any) {
      log(mod.id, 'error', String(e?.message || e));
    }
  }
  emit();
  return buildMapOverlay(mods);
}

export function stopMods(): void {
  generation++;
  running.forEach(dispose);
  running = [];
  prepared = [];
  host = null;
  panels = [];
  dirtyStatic.clear();
  for (const o of originals.values()) {
    if (o.existed) CATALOGS[o.catalog][o.key] = o.value;
    else delete CATALOGS[o.catalog][o.key];
  }
  originals.clear();
  removeInputListeners();
  emit();
}

function dispose(r: Running) {
  window.clearTimeout(r.bootTimer);
  r.sandbox.destroy();
  r.images.forEach(img => img?.close());
  panels = panels.filter(p => p.modId !== r.mod.id);
}

function kill(r: Running, reason: string) {
  if (!running.includes(r)) return;
  running = running.filter(x => x !== r);
  dispose(r);
  log(r.mod.id, 'error', reason);
  host?.notify(`Мод «${r.mod.manifest.name}» остановлен: ${reason.split('\n')[0].slice(0, 90)}`);
}

export function startMods(next: ModHost): void {
  host = next;
  for (const mod of prepared) {
    if (!mod.manifest.main) continue;
    try {
      boot(mod);
    } catch (e: any) {
      log(mod.id, 'error', String(e?.message || e));
    }
  }
  if (running.length) addInputListeners();
  emit();
}

function boot(mod: InstalledMod) {
  const sandbox = createSandbox();
  const r: Running = {
    mod, sandbox, ready: false, bootTimer: 0, awaitingSince: 0, stalledFrames: 0, pendingDt: 0,
    messages: 0, windowStart: performance.now(), layers: new Map(), images: new Map(), sounds: new Map(), data: null
  };
  running.push(r);
  r.bootTimer = window.setTimeout(() => kill(r, 'не запустился за 8 секунд'), BOOT_TIMEOUT);
  sandbox.port.onmessage = e => { void receive(r, e.data); };
}

async function receive(r: Running, m: any) {
  if (!running.includes(r) || !m || typeof m !== 'object') return;
  const now = performance.now();
  if (now - r.windowStart > 1000) { r.windowStart = now; r.messages = 0; }
  if (++r.messages > MESSAGES_PER_SECOND) return kill(r, 'слишком много обращений к игре');

  switch (m.t) {
    case 'booted': {
      const files: Record<string, string> = Object.create(null);
      for (const [path, data] of r.mod.files) {
        if (/\.(js|json|txt|md|csv)$/i.test(path)) files[path] = decodeText(data);
      }
      r.sandbox.port.postMessage({ t: 'init', manifest: r.mod.manifest, files: { ...files }, state: host!.state() });
      break;
    }
    case 'ready':
      window.clearTimeout(r.bootTimer);
      r.ready = true;
      log(r.mod.id, 'info', 'Запущен');
      break;
    case 'ack':
      r.awaitingSince = 0;
      r.stalledFrames = 0;
      break;
    case 'log':
      log(r.mod.id, m.level === 'error' || m.level === 'warn' ? m.level : 'info', text(m.message, 600));
      break;
    case 'error':
      log(r.mod.id, 'error', text(m.message, 600));
      break;
    case 'fatal':
      kill(r, text(m.message, 600));
      break;
    case 'call': {
      let reply: { value?: unknown; error?: string };
      try {
        reply = { value: await invoke(r, String(m.method), Array.isArray(m.args) ? m.args : [m.args]) };
      } catch (e: any) {
        reply = { error: String(e?.message || e) };
      }
      if (running.includes(r)) r.sandbox.port.postMessage({ t: 'reply', id: m.id, ...reply });
      break;
    }
  }
}

function modFile(r: Running, path: unknown): Uint8Array {
  const data = r.mod.files.get(String(path));
  if (!data) throw new Error('В архиве нет файла ' + path);
  return data;
}

async function invoke(r: Running, method: string, args: any[]): Promise<unknown> {
  const h = host!;
  const [a, b] = args;
  switch (method) {
    case 'op': {
      const parts = parsePath(a?.path);
      if (WRITE_OPS.has(a.op)) {
        if (CATALOGS[parts[0]]) {
          if (parts.length < 2) throw new Error('Укажите ключ каталога');
          touchCatalog(parts[0], parts[1]);
        }
        if (parts[0] === 'world' && STATIC_ARRAYS.has(parts[1])) dirtyStatic.add(parts[1]);
      }
      return applyOp(h.roots(), { ...a, path: parts });
    }
    case 'notify':
      h.notify(`${r.mod.manifest.name}: ${text(a, 200)}`);
      return true;
    case 'teleport':
      if (!Number.isFinite(a) || !Number.isFinite(b)) throw new Error('teleport(x, y) ожидает числа');
      h.teleport(a, b);
      return true;
    case 'setTime':
      h.setTime(((num(a) % 24) + 24) % 24);
      return true;
    case 'setWeather':
      if (!WEATHERS.includes(a)) throw new Error('Погода: ' + WEATHERS.join(', '));
      h.setWeather(a);
      return true;
    case 'setTraffic':
      h.setTraffic(Boolean(a));
      return true;
    case 'spawnVehicle': {
      if (!Object.prototype.hasOwnProperty.call(CAR_CONFIGS, String(a))) throw new Error('Неизвестная машина: ' + a);
      const o = b || {};
      return h.spawnVehicle(String(a), {
        x: Number.isFinite(o.x) ? o.x : undefined,
        y: Number.isFinite(o.y) ? o.y : undefined,
        angle: Number.isFinite(o.angle) ? o.angle : undefined,
        color: typeof o.color === 'string' ? o.color.slice(0, 32) : undefined
      });
    }
    case 'giveItem':
      if (!Object.prototype.hasOwnProperty.call(ITEM_CATALOG, String(a))) throw new Error('Неизвестный предмет: ' + a);
      return h.giveItem(String(a), Math.max(1, Math.min(999, Math.floor(num(b, 1)))));
    case 'beep': {
      const ctx = audio();
      if (!ctx) return false;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const length = Math.max(0.02, Math.min(3, num(b, 0.15)));
      osc.frequency.value = Math.max(30, Math.min(8000, num(a, 660)));
      gain.gain.setValueAtTime(0.18, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + length);
      osc.connect(gain).connect(sound.getOutNode());
      osc.start();
      osc.stop(ctx.currentTime + length);
      return true;
    }
    case 'playSound': {
      const ctx = audio();
      if (!ctx) return false;
      let buffer = r.sounds.get(String(a));
      if (!buffer) {
        buffer = ctx.decodeAudioData(modFile(r, a).slice().buffer as ArrayBuffer);
        r.sounds.set(String(a), buffer);
      }
      const src = ctx.createBufferSource();
      src.buffer = await buffer;
      const gain = ctx.createGain();
      gain.gain.value = Math.max(0, Math.min(1, num(b?.volume, 1)));
      src.loop = Boolean(b?.loop);
      if (!running.includes(r)) return false;
      src.connect(gain).connect(sound.getOutNode());
      src.start();
      // A looping sound must die together with the mod
      if (src.loop) loops.push({ r, src });
      return true;
    }
    case 'draw': {
      const layer = text(a, 40);
      if (b == null) { r.layers.delete(layer); return true; }
      if (!Array.isArray(b) || b.length > 2000) throw new Error('draw ожидает массив не длиннее 2000');
      if (!r.layers.has(layer) && r.layers.size >= 16) throw new Error('Не больше 16 слоёв');
      for (const o of b) {
        if (o?.type === 'image' && !r.images.has(String(o.src))) {
          const path = String(o.src);
          const data = modFile(r, path);
          r.images.set(path, null);
          createImageBitmap(new Blob([data as BlobPart]))
            .then(img => { if (running.includes(r)) r.images.set(path, img); else img.close(); })
            .catch(() => log(r.mod.id, 'error', 'Не удалось прочитать картинку ' + path));
        }
      }
      r.layers.set(layer, b);
      return true;
    }
    case 'panel': {
      const id = text(a, 40);
      const mine = panels.filter(p => p.modId === r.mod.id && p.id !== id);
      if (mine.length >= 4) throw new Error('Не больше 4 панелей');
      const spec = b || {};
      const panel: ModPanel = {
        modId: r.mod.id,
        modName: r.mod.manifest.name,
        id,
        title: text(spec.title, 40),
        lines: (Array.isArray(spec.lines) ? spec.lines : []).slice(0, 10).map((l: unknown) => text(l, 80)),
        buttons: (Array.isArray(spec.buttons) ? spec.buttons : []).slice(0, 6).map((x: any) => ({ id: text(x?.id, 40), label: text(x?.label, 24) })),
        corner: ['tl', 'tr', 'bl', 'br'].includes(spec.corner) ? spec.corner : 'tl'
      };
      const i = panels.findIndex(p => p.modId === r.mod.id && p.id === id);
      if (i >= 0 && JSON.stringify(panels[i]) === JSON.stringify(panel)) return true;
      panels = i >= 0 ? panels.map((p, n) => (n === i ? panel : p)) : [...panels, panel];
      emit();
      return true;
    }
    case 'removePanel':
      panels = panels.filter(p => !(p.modId === r.mod.id && p.id === String(a)));
      emit();
      return true;
    case 'storageGet':
      r.data = r.data || (await loadModData(r.mod.id)) || {};
      return Object.prototype.hasOwnProperty.call(r.data, String(a)) ? r.data[String(a)] : null;
    case 'storageSet': {
      r.data = r.data || (await loadModData(r.mod.id)) || {};
      const next = { ...r.data, [text(a, 80)]: importValue(b) };
      if (JSON.stringify(next).length > 256 * 1024) throw new Error('Хранилище мода ограничено 256 КБ');
      r.data = next;
      await storeModData(r.mod.id, next);
      return true;
    }
    default:
      throw new Error('Неизвестная команда: ' + method);
  }
}

let loops: { r: Running; src: AudioBufferSourceNode }[] = [];
function audio(): AudioContext | null {
  sound.init();
  return (sound.getOutNode()?.context as AudioContext) || null;
}
function stopOrphanLoops() {
  loops = loops.filter(l => {
    if (running.includes(l.r)) return true;
    l.src.stop();
    return false;
  });
}

export function pressModButton(modId: string, panelId: string, buttonId: string) {
  running.find(r => r.mod.id === modId)?.sandbox.port.postMessage({ t: 'event', name: 'button', a: buttonId, b: panelId });
}

/* ---------- input ---------- */

const held = new Set<string>();
const isTyping = (e: Event) => {
  const el = e.composedPath()[0] as HTMLElement | undefined;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
};
function sendKey(code: string, down: boolean) {
  running.forEach(r => r.ready && r.sandbox.port.postMessage({ t: 'event', name: 'key', a: code, b: down }));
}
function onKeyDown(e: KeyboardEvent) {
  // Typed text (passwords, chat, nicknames) must never reach a mod
  if (e.repeat || isTyping(e) || !host?.isPlaying()) return;
  held.add(e.code);
  sendKey(e.code, true);
}
function onKeyUp(e: KeyboardEvent) {
  if (held.delete(e.code)) sendKey(e.code, false);
}
function addInputListeners() {
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
}
function removeInputListeners() {
  window.removeEventListener('keydown', onKeyDown);
  window.removeEventListener('keyup', onKeyUp);
  held.clear();
  stopOrphanLoops();
}

/* ---------- per frame ---------- */

export function frameMods(dt: number): void {
  if (!host || !running.length) return;
  stopOrphanLoops();
  if (dirtyStatic.size) {
    host.worldChanged(new Set(dirtyStatic));
    dirtyStatic.clear();
  }
  const now = performance.now();
  let state: Record<string, unknown> | null = null;
  for (const r of [...running]) {
    if (!r.ready) continue;
    r.pendingDt += dt;
    if (r.awaitingSince) {
      // Counting frames too keeps a backgrounded tab or a paused game from looking like a hang
      if (++r.stalledFrames > 60 && now - r.awaitingSince > HANG_TIMEOUT) kill(r, 'завис и не отвечает');
      continue;
    }
    state = state || host.state();
    r.awaitingSince = now;
    r.stalledFrames = 0;
    r.sandbox.port.postMessage({ t: 'tick', dt: r.pendingDt, state });
    r.pendingDt = 0;
  }
}

export function drawMods(ctx: CanvasRenderingContext2D, camera: { x: number; y: number; zoom: number; angle: number }, w: number, h: number): void {
  for (const r of running) {
    for (const layer of r.layers.values()) {
      for (const o of layer) {
        if (!o || typeof o !== 'object') continue;
        ctx.save();
        try {
          if (o.space !== 'screen') {
            ctx.translate(w / 2, h / 2);
            ctx.scale(camera.zoom, camera.zoom);
            ctx.rotate(-camera.angle - Math.PI / 2);
            ctx.translate(-camera.x, -camera.y);
          }
          ctx.globalAlpha = Math.max(0, Math.min(1, num(o.alpha, 1)));
          ctx.fillStyle = ctx.strokeStyle = typeof o.color === 'string' ? o.color : '#e0ab45';
          ctx.lineWidth = num(o.width, 2);
          const x = num(o.x), y = num(o.y);
          if (o.type === 'rect') {
            ctx.translate(x, y);
            ctx.rotate(num(o.angle));
            if (o.stroke) ctx.strokeRect(-num(o.w) / 2, -num(o.h) / 2, num(o.w), num(o.h));
            else ctx.fillRect(-num(o.w) / 2, -num(o.h) / 2, num(o.w), num(o.h));
          } else if (o.type === 'circle') {
            ctx.beginPath();
            ctx.arc(x, y, Math.max(0, num(o.r, 4)), 0, Math.PI * 2);
            if (o.stroke) ctx.stroke(); else ctx.fill();
          } else if (o.type === 'line') {
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(num(o.x2), num(o.y2));
            ctx.stroke();
          } else if (o.type === 'text') {
            ctx.translate(x, y);
            if (o.space !== 'screen') ctx.rotate(camera.angle + Math.PI / 2);
            ctx.font = `600 ${Math.max(6, Math.min(96, num(o.size, 14)))}px Barlow, sans-serif`;
            ctx.textAlign = 'center';
            ctx.fillText(text(o.text, 120), 0, 0);
          } else if (o.type === 'image') {
            const img = r.images.get(String(o.src));
            if (img) {
              const iw = num(o.w, img.width), ih = num(o.h, img.height);
              ctx.translate(x, y);
              ctx.rotate(num(o.angle));
              ctx.drawImage(img, -iw / 2, -ih / 2, iw, ih);
            }
          }
        } catch {
          /* a bad draw command must not break the frame */
        }
        ctx.restore();
      }
    }
  }
}
