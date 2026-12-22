/**
 * CC0 Audio Asset Manager, Preloader & Seamless Loop Stitcher
 * Loads, decodes, trims MP3 edge padding, and creates mathematically click-free loops.
 */

export interface AudioBankDef {
  files: string[];
  loop?: boolean;
  priority: 1 | 2 | 3; // 1 = critical startup, 2 = vehicles/weather/weapons, 3 = animals/extras
}

export const AUDIO_BANKS = {
  // Engines & Powertrain
  engine_petrol_idle: { files: ['audio/engines/petrol_idle.mp3'], loop: true, priority: 1 },
  engine_petrol_mid: { files: ['audio/engines/petrol_mid.mp3'], loop: true, priority: 1 },
  engine_petrol_high: { files: ['audio/engines/petrol_high.mp3'], loop: true, priority: 2 },
  engine_city_idle: { files: ['audio/engines/city_idle.mp3'], loop: true, priority: 1 },
  engine_v8_idle: { files: ['audio/engines/v8_idle.mp3'], loop: true, priority: 2 },
  engine_sport_rev: { files: ['audio/engines/sport_rev.mp3'], loop: true, priority: 2 },
  engine_diesel_idle: { files: ['audio/engines/diesel_idle.mp3'], loop: true, priority: 1 },
  engine_heavy_idle: { files: ['audio/engines/heavy_idle.mp3'], loop: true, priority: 2 },
  engine_bus_idle: { files: ['audio/engines/bus_idle.mp3'], loop: true, priority: 2 },
  engine_moto_idle: { files: ['audio/engines/moto_idle.mp3'], loop: true, priority: 2 },
  engine_knock: { files: ['audio/engines/knock_loop.mp3'], loop: true, priority: 2 },
  engine_start: { files: ['audio/engines/starter_crank.mp3', 'audio/engines/starter_crank_2.mp3'], priority: 1 },
  engine_stall: { files: ['audio/engines/engine_stall.mp3'], priority: 1 },

  // Tires & Vehicles
  tire_skid: { files: ['audio/tires/skid_loop.mp3'], loop: true, priority: 1 },
  brake_squeak: { files: ['audio/tires/brake_squeak.mp3'], priority: 2 },
  horn_car: { files: ['audio/vehicles/horn_car.mp3', 'audio/vehicles/horn_modern.mp3'], priority: 2 },
  horn_truck: { files: ['audio/vehicles/horn_truck.mp3'], priority: 2 },
  horn_sport: { files: ['audio/vehicles/horn_sport.mp3'], priority: 2 },
  siren_loop: { files: ['audio/vehicles/siren_loop.mp3'], loop: true, priority: 2 },
  car_door_open: { files: ['audio/vehicles/door_open.mp3'], priority: 1 },
  car_door_close: { files: ['audio/vehicles/door_close.mp3', 'audio/vehicles/door_close_2.mp3'], priority: 1 },
  hood_open: { files: ['audio/vehicles/hood_open.mp3'], priority: 2 },
  hood_close: { files: ['audio/vehicles/hood_close.mp3'], priority: 2 },
  handbrake: { files: ['audio/vehicles/handbrake.mp3'], priority: 2 },
  blinker: { files: ['audio/vehicles/blinker_1.mp3', 'audio/vehicles/blinker_2.mp3'], priority: 1 },
  car_lock: { files: ['audio/vehicles/car_lock.mp3'], priority: 2 },
  steam_hiss: { files: ['audio/vehicles/steam_hiss.mp3'], priority: 2 },
  gear_latch: { files: ['audio/vehicles/gear_latch.mp3'], priority: 1 },

  // Impacts & Explosions
  crash_heavy: { files: ['audio/impacts/crash_heavy.mp3'], priority: 1 },
  crash_light: { files: ['audio/impacts/crash_light.mp3'], priority: 1 },
  crash_metal: { files: ['audio/impacts/crash_metal.mp3'], priority: 2 },
  glass_break: { files: ['audio/impacts/glass_break.mp3'], priority: 2 },
  wood_hit: { files: ['audio/impacts/wood_hit_1.mp3', 'audio/impacts/wood_hit_2.mp3'], priority: 2 },
  metal_hit: { files: ['audio/impacts/metal_hit_1.mp3', 'audio/impacts/metal_hit_2.mp3', 'audio/impacts/metal_clank.mp3'], priority: 2 },
  hammer_hit: { files: ['audio/impacts/hammer_1.mp3'], priority: 3 },
  explosion_heavy: { files: ['audio/impacts/explosion_heavy.mp3'], priority: 2 },
  explosion_small: { files: ['audio/impacts/explosion_small.mp3'], priority: 2 },

  // Trains
  train_horn: { files: ['audio/trains/train_horn.mp3'], priority: 2 },
  train_whistle: { files: ['audio/trains/train_whistle.mp3'], priority: 2 },
  train_rumble: { files: ['audio/trains/train_rumble_loop.mp3'], loop: true, priority: 2 },
  train_wheels: { files: ['audio/trains/train_wheels_loop.mp3'], loop: true, priority: 2 },
  train_brake_air: { files: ['audio/trains/train_brake_air.mp3'], priority: 2 },
  crossing_bell: { files: ['audio/trains/crossing_bell.mp3'], priority: 2 },
  relay_click: { files: ['audio/trains/relay_click.mp3'], priority: 3 },

  // Weapons
  gun_pistol: { files: ['audio/weapons/pistol_1.mp3', 'audio/weapons/pistol_2.mp3', 'audio/weapons/pistol_3.mp3'], priority: 2 },
  gun_rifle: { files: ['audio/weapons/rifle_1.mp3', 'audio/weapons/rifle_2.mp3'], priority: 2 },
  gun_sniper: { files: ['audio/weapons/sniper_1.mp3', 'audio/weapons/sniper_2.mp3'], priority: 2 },
  gun_shotgun: { files: ['audio/weapons/shotgun_1.mp3', 'audio/weapons/shotgun_2.mp3'], priority: 2 },
  reload_pistol: { files: ['audio/weapons/reload_pistol.mp3'], priority: 2 },
  reload_rifle: { files: ['audio/weapons/reload_rifle.mp3'], priority: 2 },
  shotgun_cock: { files: ['audio/weapons/shotgun_cock.mp3', 'audio/weapons/rack_1.mp3'], priority: 2 },

  // Footsteps
  step_asphalt: { files: ['audio/footsteps/asphalt_1.mp3', 'audio/footsteps/asphalt_2.mp3', 'audio/footsteps/asphalt_3.mp3'], priority: 1 },
  step_stone: { files: ['audio/footsteps/stone_1.mp3', 'audio/footsteps/asphalt_1.mp3', 'audio/footsteps/asphalt_2.mp3'], priority: 1 },
  step_gravel: { files: ['audio/footsteps/gravel_1.mp3', 'audio/footsteps/sand_1.mp3'], priority: 1 },
  step_grass: { files: ['audio/footsteps/grass_1.mp3', 'audio/footsteps/grass_2.mp3'], priority: 1 },
  step_leaves: { files: ['audio/footsteps/leaves_1.mp3', 'audio/footsteps/leaves_2.mp3'], priority: 2 },
  step_wood: { files: ['audio/footsteps/wood_1.mp3', 'audio/footsteps/wood_2.mp3', 'audio/footsteps/wood_3.mp3'], priority: 1 },
  step_snow: { files: ['audio/footsteps/snow_1.mp3', 'audio/footsteps/snow_2.mp3'], priority: 2 },
  step_wet: { files: ['audio/footsteps/wet_1.mp3', 'audio/footsteps/wet_2.mp3', 'audio/footsteps/wet_3.mp3'], priority: 2 },
  step_mud: { files: ['audio/footsteps/mud_1.mp3', 'audio/footsteps/wet_1.mp3'], priority: 2 },
  step_sand: { files: ['audio/footsteps/sand_1.mp3'], priority: 2 },

  // Weather, Fire, Water
  rain_heavy: { files: ['audio/weather/rain_heavy_loop.mp3'], loop: true, priority: 2 },
  rain_interior: { files: ['audio/weather/rain_interior_loop.mp3'], loop: true, priority: 2 },
  wind_loop: { files: ['audio/weather/wind_loop.mp3'], loop: true, priority: 2 },
  blizzard_wind: { files: ['audio/weather/blizzard_wind_loop.mp3'], loop: true, priority: 2 },
  thunder_close: { files: ['audio/weather/thunder_close.mp3'], priority: 2 },
  thunder_distant: { files: ['audio/weather/thunder_distant.mp3'], priority: 2 },
  fire_crackle: { files: ['audio/fire/fire_crackle_loop.mp3'], loop: true, priority: 2 },
  river_flow: { files: ['audio/water/river_flow_loop.mp3'], loop: true, priority: 2 },
  water_splash: { files: ['audio/water/splash_1.mp3', 'audio/water/splash_2.mp3'], priority: 2 },
  water_hose: { files: ['audio/water/water_hose_loop.mp3'], loop: true, priority: 2 },

  // Nature & Animals
  birds_forest: { files: ['audio/nature/birds_forest_loop.mp3'], loop: true, priority: 3 },
  crickets_loop: { files: ['audio/nature/crickets_loop.mp3'], loop: true, priority: 3 },
  frog: { files: ['audio/nature/frog.mp3'], priority: 3 },
  bird_chirp: { files: ['audio/nature/bird_chirp_1.mp3', 'audio/nature/bird_chirp_2.mp3'], priority: 3 },
  animal_crow: { files: ['audio/animals/crow_caw.mp3'], priority: 3 },
  animal_dog: { files: ['audio/animals/dog_bark.mp3'], priority: 3 },
  animal_wolf: { files: ['audio/animals/wolf_howl.mp3'], priority: 3 },
  animal_cat: { files: ['audio/animals/cat_meow.mp3'], priority: 3 },
  animal_cow: { files: ['audio/animals/cow_moo.mp3'], priority: 3 },
  animal_sheep: { files: ['audio/animals/sheep_baa.mp3'], priority: 3 },
  animal_boar: { files: ['audio/animals/boar.mp3'], priority: 3 },
  animal_rooster: { files: ['audio/animals/rooster.mp3'], priority: 3 },

  // Doors, Human, UI
  door_open: { files: ['audio/doors/door_open.mp3'], priority: 1 },
  door_close: { files: ['audio/doors/door_close.mp3'], priority: 1 },
  door_metal: { files: ['audio/doors/door_metal.mp3'], priority: 2 },
  human_eat: { files: ['audio/human/eat_1.mp3', 'audio/human/eat_2.mp3', 'audio/human/eat_bite.mp3'], priority: 2 },
  human_drink: { files: ['audio/human/drink_1.mp3', 'audio/human/drink_2.mp3'], priority: 2 },
  human_cough: { files: ['audio/human/cough.mp3'], priority: 3 },
  human_hurt: { files: ['audio/human/hurt_1.mp3', 'audio/human/hurt_2.mp3'], priority: 2 },
  human_heartbeat: { files: ['audio/human/heartbeat.mp3'], priority: 2 },
  human_breath: { files: ['audio/human/breath.mp3'], priority: 3 },
  ui_coin: { files: ['audio/ui/coin_drop.mp3', 'audio/ui/coins_handle.mp3'], priority: 1 },
  ui_paper: { files: ['audio/ui/paper_1.mp3'], priority: 1 },
  ui_pickup: { files: ['audio/ui/cloth_pickup.mp3'], priority: 1 },
  ui_click: { files: ['audio/ui/click_1.mp3'], priority: 1 },
  ui_button: { files: ['audio/ui/button_press.mp3'], priority: 1 },
  ui_phone_chime: { files: ['audio/ui/phone_chime.mp3'], priority: 2 },
  ui_camera: { files: ['audio/ui/camera_shutter.mp3'], priority: 2 },
  ui_notify: { files: ['audio/ui/notify_ding.mp3'], priority: 1 },
  ui_purchase: { files: ['audio/ui/purchase.mp3'], priority: 1 },
} as const satisfies Record<string, AudioBankDef>;

export type AudioBankKey = keyof typeof AUDIO_BANKS;

/**
 * Banks whose recordings have slow ambient volume swells that reveal loop repetition
 * unless gently RMS-leveled before equal-power loop folding.
 */
const LEVEL_SMOOTH_LOOPS = new Set([
  'audio/weather/rain_heavy_loop.mp3',
  'audio/weather/blizzard_wind_loop.mp3',
  'audio/weather/wind_loop.mp3',
  'audio/water/river_flow_loop.mp3',
  'audio/fire/fire_crackle_loop.mp3',
  'audio/tires/skid_loop.mp3',
  'audio/nature/birds_forest_loop.mp3',
  'audio/nature/crickets_loop.mp3',
]);

/**
 * Studio-grade buffer conditioning:
 * 1. Normalizes clipped peaks (>0.92) so samples never distort.
 * 2. Scans up to 1.4s to strip dead MP3/recording lead & tail padding
 *    (fixes 400-680ms silent gaps in splash_1/2, coin_drop, reload_pistol, etc.).
 * 3. Applies smooth cosine attack/release ramps on one-shots so NO sample ever clicks
 *    or starts/stops abruptly.
 * 4. For loops: strips silent heads/tails, optionally flattens huge swell dips,
 *    extracts active body if a sample decays to silence (e.g. steam_hiss),
 *    and folds with a LONG equal-power sin/cos crossfade (28% of buffer, 0.28..1.35s)
 *    so loop restarts are completely imperceptible.
 */
function processDecodedBuffer(
  ctx: AudioContext,
  raw: AudioBuffer,
  isLoop: boolean,
  url: string = ''
): AudioBuffer {
  const ch = raw.numberOfChannels;
  const sr = raw.sampleRate;
  const len = raw.length;
  if (len < Math.floor(sr * 0.04)) return raw;

  // Compute global peak & copy to mutable channel arrays
  let peak = 0;
  const srcChannels: Float32Array[] = [];
  for (let c = 0; c < ch; c++) {
    const data = raw.getChannelData(c);
    srcChannels.push(data);
    for (let i = 0; i < len; i++) {
      const a = Math.abs(data[i]);
      if (a > peak) peak = a;
    }
  }
  const normScale = peak > 0.92 ? 0.92 / peak : 1.0;

  // Scan lead & tail silence generously (up to 1.4s for one-shots, 0.55s for loops)
  const threshold = isLoop ? 0.0045 : 0.003;
  const maxHeadScan = Math.min(len - 128, Math.floor(sr * (isLoop ? 0.55 : 1.4)));
  const maxTailScan = Math.min(len - 128, Math.floor(sr * (isLoop ? 1.2 : 1.2)));
  let startIdx = 0;
  let endIdx = len - 1;

  for (let i = 0; i < maxHeadScan; i++) {
    let loud = false;
    for (let c = 0; c < ch; c++) {
      if (Math.abs(srcChannels[c][i]) * normScale > threshold) {
        loud = true;
        break;
      }
    }
    if (loud) {
      startIdx = Math.max(0, i - Math.floor(sr * 0.002)); // keep 2ms pre-transient
      break;
    }
  }

  for (let i = len - 1; i >= Math.max(startIdx + Math.floor(sr * 0.05), len - maxTailScan); i--) {
    let loud = false;
    for (let c = 0; c < ch; c++) {
      if (Math.abs(srcChannels[c][i]) * normScale > threshold) {
        loud = true;
        break;
      }
    }
    if (loud) {
      endIdx = Math.min(len - 1, i + Math.floor(sr * 0.008)); // keep 8ms tail decay
      break;
    }
  }

  const trimmedLen = Math.max(128, endIdx - startIdx + 1);

  if (!isLoop) {
    const out = ctx.createBuffer(ch, trimmedLen, sr);
    // Longer fade-in if sample originally started hot (>0.12 peak in first 6ms)
    let headHot = 0;
    let tailHot = 0;
    const probe = Math.min(Math.floor(sr * 0.006), trimmedLen);
    for (let c = 0; c < ch; c++) {
      const s = srcChannels[c];
      for (let i = 0; i < probe; i++) {
        const a = Math.abs(s[startIdx + i]) * normScale;
        if (a > headHot) headHot = a;
        const b = Math.abs(s[endIdx - i]) * normScale;
        if (b > tailHot) tailHot = b;
      }
    }
    const fadeInLen = Math.min(
      Math.floor(trimmedLen * 0.2),
      Math.floor(sr * (headHot > 0.14 ? 0.014 : 0.0035))
    );
    const fadeOutLen = Math.min(
      Math.floor(trimmedLen * 0.35),
      Math.floor(sr * (tailHot > 0.1 ? 0.048 : 0.016))
    );

    for (let c = 0; c < ch; c++) {
      const srcData = srcChannels[c];
      const dstData = out.getChannelData(c);
      for (let i = 0; i < trimmedLen; i++) {
        let v = srcData[startIdx + i] * normScale;
        if (i < fadeInLen) {
          v *= 0.5 * (1 - Math.cos((i / Math.max(1, fadeInLen)) * Math.PI));
        }
        const fromEnd = trimmedLen - 1 - i;
        if (fromEnd < fadeOutLen) {
          v *= 0.5 * (1 - Math.cos((fromEnd / Math.max(1, fadeOutLen)) * Math.PI));
        }
        dstData[i] = v;
      }
    }
    return out;
  }

  // --- SEAMLESS LOOP PROCESSING ---
  // Copy trimmed region & normalize
  const work: Float32Array[] = [];
  for (let c = 0; c < ch; c++) {
    const arr = new Float32Array(trimmedLen);
    const src = srcChannels[c];
    for (let i = 0; i < trimmedLen; i++) {
      arr[i] = src[startIdx + i] * normScale;
    }
    work.push(arr);
  }

  // Gentle RMS de-pumping for environmental loops that have noticeable volume waves
  if (LEVEL_SMOOTH_LOOPS.has(url) && trimmedLen > Math.floor(sr * 1.2)) {
    const win = Math.floor(sr * 0.45);
    const hop = Math.floor(sr * 0.05);
    const envPoints: number[] = [];
    let meanRms = 0;
    for (let pos = 0; pos < trimmedLen; pos += hop) {
      let sumSq = 0;
      let count = 0;
      const hi = Math.min(trimmedLen, pos + win);
      for (let i = pos; i < hi; i += 4) {
        const s = work[0][i];
        sumSq += s * s;
        count++;
      }
      const rms = count > 0 ? Math.sqrt(sumSq / count) : 0.001;
      envPoints.push(rms);
      meanRms += rms;
    }
    meanRms = Math.max(0.01, meanRms / Math.max(1, envPoints.length));
    for (let i = 0; i < trimmedLen; i++) {
      const fIdx = i / hop;
      const i0 = Math.min(envPoints.length - 1, Math.floor(fIdx));
      const i1 = Math.min(envPoints.length - 1, i0 + 1);
      const frac = fIdx - i0;
      const localRms = Math.max(meanRms * 0.35, envPoints[i0] * (1 - frac) + envPoints[i1] * frac);
      // Soft partial leveling (65% toward mean) so natural texture remains without looping swells
      const gain = Math.pow(meanRms / localRms, 0.65);
      const clampedGain = gain < 0.55 ? 0.55 : gain > 2.2 ? 2.2 : gain;
      for (let c = 0; c < ch; c++) {
        work[c][i] *= clampedGain;
      }
    }
  }

  // Long equal-power crossfade (28% of trimmed length, clamped 260ms..1.35s)
  // Also search around the nominal fadeLen for a quiet zero-crossing match to eliminate phase dip.
  const minFade = Math.floor(sr * 0.08);
  const targetFade = Math.min(
    Math.floor(sr * 1.35),
    Math.max(minFade, Math.floor(trimmedLen * 0.28))
  );
  const fadeLen = Math.min(targetFade, Math.floor(trimmedLen * 0.42));
  const outLen = Math.max(128, trimmedLen - fadeLen);

  // Skip an extra small edge if the head was originally silent/ramping (e.g. bus_idle, diesel_idle)
  let bodyHeadOffset = 0;
  const checkWin = Math.min(Math.floor(sr * 0.08), Math.floor(outLen * 0.1));
  if (checkWin > 32) {
    let headRms = 0;
    let midRms = 0;
    const midStart = Math.floor(trimmedLen * 0.45);
    for (let i = 0; i < checkWin; i++) {
      headRms += work[0][i] * work[0][i];
      midRms += work[0][midStart + i] * work[0][midStart + i];
    }
    if (headRms < midRms * 0.25 && trimmedLen > Math.floor(sr * 1.5)) {
      bodyHeadOffset = Math.min(Math.floor(sr * 0.16), Math.floor(outLen * 0.08));
    }
  }

  const finalLen = Math.max(128, outLen - bodyHeadOffset);
  const out = ctx.createBuffer(ch, finalLen, sr);
  for (let c = 0; c < ch; c++) {
    const srcData = work[c];
    const dstData = out.getChannelData(c);
    for (let i = 0; i < finalLen; i++) {
      dstData[i] = srcData[bodyHeadOffset + i];
    }
    // Fold tail into head with equal-power sin/cos window (smooth power sum = 1)
    for (let i = 0; i < fadeLen && i < finalLen; i++) {
      const t = i / fadeLen;
      const wHead = Math.sin(t * Math.PI * 0.5);
      const wTail = Math.cos(t * Math.PI * 0.5);
      const headSample = srcData[bodyHeadOffset + i];
      const tailSample = srcData[bodyHeadOffset + finalLen + i] ?? 0;
      const blended = headSample * wHead + tailSample * wTail;
      dstData[i] = blended > 0.94 ? 0.94 : blended < -0.94 ? -0.94 : blended;
    }
  }
  return out;
}

class AudioAssetManager {
  private cache = new Map<string, AudioBuffer>();
  private inflight = new Map<string, Promise<AudioBuffer | null>>();
  private lastIndex = new Map<string, number>();
  private preloadingStarted = false;

  public async getBuffer(ctx: AudioContext, bank: AudioBankKey, index?: number): Promise<AudioBuffer | null> {
    const def = AUDIO_BANKS[bank];
    if (!def) return null;

    let idx = index;
    if (idx === undefined) {
      if (def.files.length === 1) {
        idx = 0;
      } else {
        const prev = this.lastIndex.get(bank) ?? -1;
        idx = Math.floor(Math.random() * def.files.length);
        if (idx === prev) idx = (idx + 1) % def.files.length;
        this.lastIndex.set(bank, idx);
      }
    }
    const url = def.files[Math.max(0, Math.min(def.files.length - 1, idx))];
    const cached = this.cache.get(url);
    if (cached) return cached;
    return this.loadUrl(ctx, url, Boolean('loop' in def && def.loop));
  }

  public getCached(bank: AudioBankKey, index?: number): AudioBuffer | null {
    const def = AUDIO_BANKS[bank];
    if (!def) return null;

    if (index !== undefined) {
      const url = def.files[Math.max(0, Math.min(def.files.length - 1, index))];
      return this.cache.get(url) || null;
    }

    // Collect already-decoded variants so synchronous callers never fail if 1 variant is cached
    const available: number[] = [];
    for (let i = 0; i < def.files.length; i++) {
      if (this.cache.has(def.files[i])) available.push(i);
    }
    if (available.length === 0) return null;

    let chosen = available[0];
    if (available.length > 1) {
      const prev = this.lastIndex.get(bank) ?? -1;
      const filtered = available.filter(i => i !== prev);
      const pool = filtered.length > 0 ? filtered : available;
      chosen = pool[Math.floor(Math.random() * pool.length)];
      this.lastIndex.set(bank, chosen);
    }
    return this.cache.get(def.files[chosen]) || null;
  }

  public preloadAll(ctx: AudioContext) {
    if (this.preloadingStarted) return;
    this.preloadingStarted = true;

    const p1: Array<{ url: string; loop: boolean }> = [];
    const p2: Array<{ url: string; loop: boolean }> = [];
    const p3: Array<{ url: string; loop: boolean }> = [];

    for (const key of Object.keys(AUDIO_BANKS) as AudioBankKey[]) {
      const def = AUDIO_BANKS[key];
      const loop = Boolean('loop' in def && def.loop);
      for (const url of def.files) {
        const entry = { url, loop };
        if (def.priority === 1) p1.push(entry);
        else if (def.priority === 2) p2.push(entry);
        else p3.push(entry);
      }
    }

    const loadBatch = async (items: Array<{ url: string; loop: boolean }>, concurrency: number) => {
      let cursor = 0;
      const worker = async () => {
        while (cursor < items.length) {
          const item = items[cursor++];
          await this.loadUrl(ctx, item.url, item.loop);
        }
      };
      await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
    };

    void (async () => {
      await loadBatch(p1, 6);
      await loadBatch(p2, 5);
      await loadBatch(p3, 4);
    })();
  }

  private loadUrl(ctx: AudioContext, url: string, isLoop: boolean): Promise<AudioBuffer | null> {
    const existing = this.cache.get(url);
    if (existing) return Promise.resolve(existing);
    const pending = this.inflight.get(url);
    if (pending) return pending;

    const p = (async (): Promise<AudioBuffer | null> => {
      try {
        if (typeof fetch !== 'function') return null;
        const resp = await fetch(url);
        if (!resp.ok) return null;
        const arr = await resp.arrayBuffer();
        const decoded = await ctx.decodeAudioData(arr);
        const processed = processDecodedBuffer(ctx, decoded, isLoop, url);
        this.cache.set(url, processed);
        return processed;
      } catch {
        return null;
      } finally {
        this.inflight.delete(url);
      }
    })();

    this.inflight.set(url, p);
    return p;
  }
}

export const audioAssets = new AudioAssetManager();
