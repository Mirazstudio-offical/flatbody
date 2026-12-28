// SPDX-License-Identifier: PolyForm-Strict-1.0.0
// Pure Node.js 48 kHz SFX mixer (zero Python/NumPy dependency). Reads edl.json + real public/audio files.
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const WORK = process.env.WORK;
const REPO = process.env.REPO;
const AUDIO_DIR = path.join(REPO, 'public', 'audio');
const SR = 48000;
const FPS = 60;

const edl = JSON.parse(fs.readFileSync(path.join(WORK, 'edl.json'), 'utf8'));
const totalFrames = edl.reduce((s, e) => s + e.len, 0);
const durSec = totalFrames / FPS;
const N = Math.ceil(durSec * SR);
const mix = new Float32Array(N);

const cache = new Map();
function loadAudio(rel, loopDur = null) {
  const key = rel;
  let base = cache.get(key);
  if (!base) {
    const full = path.join(AUDIO_DIR, rel);
    const raw = execFileSync('ffmpeg', [
      '-v', 'error', '-i', full, '-f', 'f32le', '-ac', '1', '-ar', String(SR), '-',
    ], { maxBuffer: 64 * 1024 * 1024 });
    base = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4);
    let max = 1e-9;
    for (let i = 0; i < base.length; i++) {
      const a = Math.abs(base[i]);
      if (a > max) max = a;
    }
    const norm = new Float32Array(base.length);
    for (let i = 0; i < base.length; i++) norm[i] = base[i] / max;
    base = norm;
    cache.set(key, base);
  }
  const len = loopDur ? Math.floor(loopDur * SR) : base.length;
  const out = new Float32Array(len);
  for (let i = 0; i < len; i++) out[i] = base[i % base.length];
  const fade = Math.min(Math.floor(0.03 * SR), Math.floor(len / 2));
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    out[i] *= k;
    out[len - 1 - i] *= k;
  }
  return out;
}

function add(rel, tSec, gain = 1.0, dur = null) {
  if (tSec < 0 || tSec >= durSec) return;
  const sig = loadAudio(rel, dur);
  const start = Math.floor(tSec * SR);
  const n = Math.min(sig.length, N - start);
  for (let i = 0; i < n; i++) mix[start + i] += sig[i] * gain;
}

// Map each EDL segment to exact start time in seconds
let cursor = 0;
for (let idx = 0; idx < edl.length; idx++) {
  const seg = edl[idx];
  const t0 = cursor / FPS;
  const segDur = seg.len / FPS;
  const tHit = t0 + (typeof seg.shakeAt === 'number' ? seg.shakeAt / FPS : 0.3);

  if (seg.title) {
    add('engines/sport_rev.mp3', t0, 0.3, segDur);
    add('impacts/metal_clank.mp3', t0 + 0.1, 0.3);
  } else if (seg.end) {
    add('fire/fire_crackle_loop.mp3', t0, 0.45, segDur);
    add('engines/v8_idle.mp3', t0 + 0.2, 0.2, segDur - 0.2);
  } else if (seg.clip === 'bus' && seg.len >= 80) {
    add('engines/bus_idle.mp3', t0, 0.55, segDur);
    add('engines/petrol_high.mp3', t0, 0.4, Math.max(0.3, tHit - t0 + 0.1));
    add('impacts/crash_heavy.mp3', tHit, 0.95);
    add('impacts/glass_break.mp3', tHit + 0.08, 0.7);
    add('tires/skid_loop.mp3', tHit + 0.12, 0.55, Math.max(0.3, segDur - (tHit - t0) - 0.12));
  } else if (seg.len >= 100) {
    if (seg.clip === 'barrier') {
      add('engines/sport_rev.mp3', t0, 0.55, Math.max(0.3, tHit - t0 + 0.15));
      add('impacts/crash_heavy.mp3', tHit, 1.0);
      add('impacts/glass_break.mp3', tHit + 0.06, 0.75);
      add('impacts/crash_metal.mp3', tHit + 0.18, 0.65);
      add('vehicles/steam_hiss.mp3', tHit + 0.7, 0.45, 2.0);
      add('impacts/metal_clank.mp3', tHit + 1.1, 0.35);
    } else if (seg.clip === 'barrier_mesh') {
      add('impacts/metal_clank.mp3', t0 + 0.02, 0.4);
      add('impacts/crash_metal.mp3', tHit, 0.9);
      add('impacts/metal_hit_2.mp3', tHit + 0.22, 0.65);
      add('impacts/glass_break.mp3', tHit + 0.1, 0.5);
      add('impacts/metal_hit_1.mp3', tHit + 0.85, 0.5);
      add('impacts/metal_clank.mp3', tHit + 1.45, 0.35);
    } else if (seg.clip === 'tbone') {
      add('engines/diesel_idle.mp3', t0, 0.45, segDur);
      add('vehicles/horn_truck.mp3', t0 + 0.02, 0.5, 0.55);
      add('tires/skid_loop.mp3', t0 + 0.1, 0.4, 0.55);
      add('impacts/crash_heavy.mp3', tHit, 1.0);
      add('impacts/crash_metal.mp3', tHit + 0.12, 0.8);
      add('impacts/glass_break.mp3', tHit + 0.1, 0.65);
      add('impacts/metal_hit_2.mp3', tHit + 0.85, 0.4);
    } else if (seg.clip === 'guardrail') {
      add('weather/rain_heavy_loop.mp3', t0, 0.45, segDur);
      add('engines/petrol_high.mp3', t0, 0.45, 0.6);
      add('tires/skid_loop.mp3', t0 + 0.04, 0.65, 1.5);
      add('impacts/crash_metal.mp3', t0 + 16 / FPS, 0.85);
      add('impacts/metal_hit_1.mp3', t0 + 28 / FPS, 0.6);
      add('impacts/crash_heavy.mp3', tHit, 0.95);
      add('impacts/glass_break.mp3', tHit + 0.08, 0.65);
      add('fire/fire_crackle_loop.mp3', tHit + 0.25, 0.55, Math.max(0.4, segDur - (tHit - t0) - 0.25));
    } else if (seg.clip === 'pileup') {
      add('engines/heavy_idle.mp3', t0, 0.45, segDur);
      add('tires/brake_squeak.mp3', t0, 0.3, 0.4);
      add('impacts/crash_heavy.mp3', tHit, 1.0);
      add('impacts/crash_metal.mp3', tHit + 0.15, 0.85);
      add('impacts/crash_light.mp3', tHit + 0.35, 0.7);
      add('impacts/glass_break.mp3', tHit + 0.1, 0.7);
      add('impacts/explosion_small.mp3', tHit + 0.85, 0.85);
      add('fire/fire_crackle_loop.mp3', tHit + 0.8, 0.65, Math.max(0.5, segDur - (tHit - t0) - 0.8));
    } else if (seg.clip === 'bus_mesh') {
      add('impacts/metal_clank.mp3', t0 + 0.02, 0.45);
      add('impacts/crash_metal.mp3', t0 + 0.25, 0.7);
      add('impacts/metal_hit_1.mp3', t0 + 0.65, 0.6);
      add('tires/skid_loop.mp3', t0 + 0.1, 0.4, 1.1);
      add('impacts/metal_clank.mp3', t0 + 1.45, 0.45);
    } else if (seg.clip === 'train') {
      add('trains/crossing_bell.mp3', t0, 0.55, segDur);
      add('trains/train_rumble_loop.mp3', t0, 0.55, segDur);
      add('trains/train_horn.mp3', t0 + 0.02, 0.8, 0.95);
      add('impacts/crash_heavy.mp3', tHit, 1.0);
      add('impacts/explosion_heavy.mp3', tHit + 0.04, 0.7);
      add('impacts/crash_metal.mp3', tHit + 0.22, 0.9);
      add('impacts/glass_break.mp3', tHit + 0.08, 0.8);
      add('trains/train_brake_air.mp3', tHit + 0.9, 0.55);
    }
  } else {
    // Rapid-fire montage cuts
    if (seg.clip === 'pileup') {
      add('impacts/explosion_small.mp3', t0, 0.7);
      add('fire/fire_crackle_loop.mp3', t0, 0.5, segDur);
    } else if (seg.clip === 'train') {
      add('trains/train_horn.mp3', t0, 0.5, segDur);
      add('impacts/crash_heavy.mp3', tHit, 0.9);
    } else if (seg.clip === 'barrier_mesh' || seg.clip === 'bus_mesh') {
      add('impacts/crash_metal.mp3', tHit, 0.85);
      add('impacts/metal_clank.mp3', tHit + 0.06, 0.65);
    } else {
      add('impacts/crash_heavy.mp3', tHit, 0.85);
      add('impacts/metal_hit_2.mp3', tHit + 0.08, 0.55);
    }
  }

  cursor += seg.len;
}

// Peak normalize and fade last 0.6s
let peak = 1e-9;
for (let i = 0; i < N; i++) {
  const a = Math.abs(mix[i]);
  if (a > peak) peak = a;
}
const gain = peak > 0.92 ? 0.92 / peak : 1.0;
const endFade = Math.min(Math.floor(0.6 * SR), N);
for (let i = 0; i < endFade; i++) {
  mix[N - 1 - i] *= i / endFade;
}

// Write 16-bit PCM WAV
const pcm = Buffer.alloc(N * 2);
for (let i = 0; i < N; i++) {
  const s = Math.max(-1, Math.min(1, mix[i] * gain));
  pcm.writeInt16LE(Math.round(s * 32767), i * 2);
}
const hdr = Buffer.alloc(44);
hdr.write('RIFF', 0);
hdr.writeUInt32LE(36 + pcm.length, 4);
hdr.write('WAVE', 8);
hdr.write('fmt ', 12);
hdr.writeUInt32LE(16, 16);
hdr.writeUInt16LE(1, 20);
hdr.writeUInt16LE(1, 22);
hdr.writeUInt32LE(SR, 24);
hdr.writeUInt32LE(SR * 2, 28);
hdr.writeUInt16LE(2, 32);
hdr.writeUInt16LE(16, 34);
hdr.write('data', 36);
hdr.writeUInt32LE(pcm.length, 40);

const outPath = path.join(WORK, 'mix.wav');
fs.writeFileSync(outPath, Buffer.concat([hdr, pcm]));
console.log(`Audio mix written: ${outPath} (${durSec.toFixed(2)}s, peak=${peak.toFixed(2)})`);
