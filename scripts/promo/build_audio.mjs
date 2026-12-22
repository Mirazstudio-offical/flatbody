/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 */
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';

const SAMPLE_RATE = 48000;
const DURATION = 56.0;
const TOTAL_SAMPLES = Math.floor(SAMPLE_RATE * DURATION);
const OUT_MUSIC = '/tmp/promo_music_raw.wav';
const OUT_FINAL = '/tmp/promo_audio.wav';

// Smooth modern automotive electronic / dark synthwave score at 120 BPM (0.5s per beat)
const BPM = 120;
const BEAT = 60 / BPM; // 0.5s

// D minor -> Bb major -> C major -> A minor chord progression (MIDI notes)
const PROGRESSION = [
  [38, 50, 57, 62, 65], // Dm
  [34, 46, 53, 58, 62], // Bb
  [36, 48, 55, 60, 64], // C
  [33, 45, 52, 57, 60], // Am
];

function midiToHz(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

// Deterministic pseudo-random for hi-hat & snare noise
let rng = 0x13579bdf;
function whiteNoise() {
  rng = (rng * 1664525 + 1013904223) >>> 0;
  return (rng / 0xffffffff) * 2 - 1;
}

function generateMusicWav(outPath) {
  const left = new Float32Array(TOTAL_SAMPLES);
  const right = new Float32Array(TOTAL_SAMPLES);

  // Simple 1-pole lowpass state for warm analog synth filter
  let lpBass = 0;
  let lpPadL = 0;
  let lpPadR = 0;
  let lpNoise = 0;

  for (let i = 0; i < TOTAL_SAMPLES; i++) {
    const t = i / SAMPLE_RATE;
    const beatPos = t / BEAT;
    const beatIdx = Math.floor(beatPos);
    const beatFrac = beatPos - beatIdx;
    const barIdx = Math.floor(beatIdx / 4);
    const chord = PROGRESSION[barIdx % PROGRESSION.length];

    // Chapter energy curve (0..1) with dramatic slow-mo drop at 16.5..23.0s and outro fade
    let energy = 0.72;
    if (t < 4.5) {
      energy = 0.35 + 0.45 * (t / 4.5);
    } else if (t >= 16.5 && t < 18.2) {
      // Impact dip for SFX punch
      energy = 0.25;
    } else if (t >= 18.2 && t < 23.0) {
      // Slow-mo atmospheric half-time feel
      energy = 0.55;
    } else if (t >= 35.0 && t < 41.5) {
      // Moody night drive
      energy = 0.80;
    } else if (t >= 49.0) {
      // Final energetic climax + smooth outro tail
      energy = t < 54.0 ? 0.92 : 0.92 * Math.max(0, 1 - (t - 54.0) / 2.0);
    }

    const step16 = Math.floor(t / (BEAT / 4));
    const step16Frac = (t / (BEAT / 4)) - step16;
    const isSlowMo = t >= 16.5 && t < 22.8;
    const isIntroQuiet = t < 2.0;
    const isOutroTail = t >= 54.2;

    // 1. Sub & analog bass pulse (16th notes)
    const bassFreq = midiToHz(chord[0] + (step16 % 4 === 2 ? 12 : 0));
    const bassGate = Math.exp(-step16Frac * (isSlowMo ? 5.5 : 3.4));
    const sawBass = 2 * ((t * bassFreq) % 1) - 1;
    const sinSub = Math.sin(2 * Math.PI * bassFreq * t);
    lpBass += 0.14 * ((sawBass * 0.45 + sinSub * 0.75) - lpBass);
    const bassSample = lpBass * bassGate * (isIntroQuiet ? 0.25 : 0.42) * energy;

    // 2. Warm wide detuned pad chord
    let padL = 0;
    let padR = 0;
    for (let n = 1; n < 4; n++) {
      const f = midiToHz(chord[n]);
      padL += Math.sin(2 * Math.PI * (f * 0.997) * t) + 0.22 * Math.sin(4 * Math.PI * (f * 0.998) * t);
      padR += Math.sin(2 * Math.PI * (f * 1.003) * t) + 0.22 * Math.sin(4 * Math.PI * (f * 1.002) * t);
    }
    lpPadL += 0.05 * (padL * 0.14 - lpPadL);
    lpPadR += 0.05 * (padR * 0.14 - lpPadR);

    // 3. Driving arpeggio lead (subtle, energetic)
    const arpIdx = step16 % 4;
    const arpNote = chord[1 + (arpIdx % 4)] + (barIdx % 2 === 1 ? 12 : 0);
    const arpFreq = midiToHz(arpNote);
    const arpEnv = Math.exp(-step16Frac * 6.5);
    const arpTri = 2 * Math.abs(2 * ((t * arpFreq) % 1) - 1) - 1;
    const arpLevel = (t >= 4.5 && !isSlowMo && !isOutroTail) ? 0.11 * energy : 0.03 * energy;
    const arpPan = ((step16 % 2) === 0 ? 0.7 : 0.3);
    const arpSample = arpTri * arpEnv * arpLevel;

    // 4. Punchy Kick (on beats 0,1,2,3; suppressed on slow-mo impact)
    let kick = 0;
    if (!isIntroQuiet && !isOutroTail && (!isSlowMo || beatIdx % 4 === 0)) {
      const bt = beatFrac * BEAT;
      if (bt < 0.22) {
        const pitchEnv = 48 + 115 * Math.exp(-bt * 38);
        const ampEnv = Math.exp(-bt * 16);
        kick = Math.sin(2 * Math.PI * pitchEnv * bt) * ampEnv * 0.58 * energy;
      }
    }

    // 5. Crisp Snare / Clap on beats 1 and 3
    let snare = 0;
    const noise = whiteNoise();
    lpNoise += 0.35 * (noise - lpNoise);
    if (t >= 4.5 && !isOutroTail && !isSlowMo && (beatIdx % 2 === 1)) {
      const bt = beatFrac * BEAT;
      if (bt < 0.18) {
        const body = Math.sin(2 * Math.PI * 195 * bt) * Math.exp(-bt * 28);
        const snap = (noise - lpNoise * 0.5) * Math.exp(-bt * 22);
        snare = (body * 0.35 + snap * 0.45) * 0.42 * energy;
      }
    }

    // 6. Tight closed hi-hat on 8th offbeats
    let hat = 0;
    if (t >= 4.5 && !isOutroTail && !isSlowMo && (step16 % 2 === 1)) {
      const ht = step16Frac * (BEAT / 4);
      if (ht < 0.06) {
        hat = (noise - lpNoise) * Math.exp(-ht * 85) * 0.16 * energy;
      }
    }

    // 7. Soft-mo sub-drop boom at t = 16.5s and intro swell at t = 4.2s
    let subDrop = 0;
    if (t >= 16.5 && t < 18.0) {
      const dt = t - 16.5;
      const f = 92 * Math.exp(-dt * 1.9) + 28;
      subDrop = Math.sin(2 * Math.PI * f * dt) * Math.exp(-dt * 2.2) * 0.45;
    }

    // Gentle sidechain duck from kick
    const duck = 1 - 0.38 * Math.exp(-beatFrac * 9) * (isIntroQuiet || isSlowMo ? 0 : 1);

    let outL = (bassSample + lpPadL * 0.85) * duck + arpSample * (1 - arpPan) + kick + snare + hat + subDrop;
    let outR = (bassSample + lpPadR * 0.85) * duck + arpSample * arpPan + kick + snare + hat + subDrop;

    // Master fade-in (0.2s) and fade-out (54.3..56.0s)
    const masterFadeIn = clamp(t / 0.25, 0, 1);
    const masterFadeOut = t > 54.0 ? clamp((56.0 - t) / 2.0, 0, 1) : 1;
    const master = masterFadeIn * masterFadeOut;

    // Soft-clip limiter
    left[i] = Math.tanh(outL * master * 0.95);
    right[i] = Math.tanh(outR * master * 0.95);
  }

  // Write 16-bit PCM WAV header + interleaved samples
  const dataBytes = TOTAL_SAMPLES * 4;
  const buf = Buffer.alloc(44 + dataBytes);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataBytes, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(2, 22); // stereo
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 4, 28);
  buf.writeUInt16LE(4, 32);
  buf.writeUInt16LE(16, 34);
  buf.write('data', 36);
  buf.writeUInt32LE(dataBytes, 40);

  let off = 44;
  for (let i = 0; i < TOTAL_SAMPLES; i++) {
    const l = clamp(Math.round(left[i] * 32767), -32768, 32767);
    const r = clamp(Math.round(right[i] * 32767), -32768, 32767);
    buf.writeInt16LE(l, off);
    buf.writeInt16LE(r, off + 2);
    off += 4;
  }
  fs.writeFileSync(outPath, buf);
}

generateMusicWav(OUT_MUSIC);
console.log('Generated base score:', OUT_MUSIC);

// Authentic game SFX cues synced to exact chapter beats
const sfxEvents = [
  { file: 'public/audio/ui/notify_ding.mp3', delayMs: 250, trim: 1.5, vol: 0.45 },
  { file: 'public/audio/ui/button_press.mp3', delayMs: 4500, trim: 0.5, vol: 0.55 },
  { file: 'public/audio/engines/starter_crank.mp3', delayMs: 10200, trim: 1.3, vol: 0.50 },
  { file: 'public/audio/engines/sport_rev.mp3', delayMs: 11200, trim: 2.2, vol: 0.52 },
  { file: 'public/audio/tires/skid_loop.mp3', delayMs: 15800, trim: 0.9, vol: 0.38 },
  { file: 'public/audio/impacts/crash_heavy.mp3', delayMs: 16650, trim: 2.0, vol: 0.72 },
  { file: 'public/audio/impacts/glass_break.mp3', delayMs: 16750, trim: 1.4, vol: 0.48 },
  { file: 'public/audio/vehicles/gear_latch.mp3', delayMs: 23100, trim: 0.8, vol: 0.55 },
  { file: 'public/audio/vehicles/blinker_1.mp3', delayMs: 24500, trim: 0.6, vol: 0.45 },
  { file: 'public/audio/engines/heavy_idle.mp3', delayMs: 28600, trim: 3.0, vol: 0.42 },
  { file: 'public/audio/vehicles/horn_truck.mp3', delayMs: 29400, trim: 1.1, vol: 0.48 },
  { file: 'public/audio/weather/thunder_distant.mp3', delayMs: 35000, trim: 3.2, vol: 0.45 },
  { file: 'public/audio/weather/rain_heavy_loop.mp3', delayMs: 35300, trim: 4.5, vol: 0.24 },
  { file: 'public/audio/doors/door_open.mp3', delayMs: 41600, trim: 0.9, vol: 0.55 },
  { file: 'public/audio/footsteps/asphalt_1.mp3', delayMs: 42300, trim: 0.5, vol: 0.45 },
  { file: 'public/audio/footsteps/asphalt_2.mp3', delayMs: 42800, trim: 0.5, vol: 0.45 },
  { file: 'public/audio/ui/cloth_pickup.mp3', delayMs: 44800, trim: 0.9, vol: 0.50 },
  { file: 'public/audio/human/heartbeat.mp3', delayMs: 46800, trim: 1.6, vol: 0.48 },
  { file: 'public/audio/ui/notify_ding.mp3', delayMs: 49200, trim: 1.5, vol: 0.45 },
  { file: 'public/audio/vehicles/horn_sport.mp3', delayMs: 51600, trim: 0.7, vol: 0.40 },
];

const validSfx = sfxEvents.filter((e) => fs.existsSync(path.resolve(e.file)));
const args = ['-y', '-i', OUT_MUSIC];
const filterParts = ['[0:a]volume=0.88[m0]'];
const mixInputs = ['[m0]'];

validSfx.forEach((ev, idx) => {
  const inp = idx + 1;
  args.push('-i', ev.file);
  filterParts.push(
    `[${inp}:a]atrim=0:${ev.trim},afade=t=out:st=${Math.max(0.05, ev.trim - 0.18)}:d=0.18,volume=${ev.vol},adelay=${ev.delayMs}|${ev.delayMs}[s${inp}]`
  );
  mixInputs.push(`[s${inp}]`);
});

filterParts.push(
  `${mixInputs.join('')}amix=inputs=${mixInputs.length}:duration=first:dropout_transition=0:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=7,atrim=0:${DURATION},afade=t=out:st=54.3:d=1.7[aout]`
);

args.push(
  '-filter_complex', filterParts.join(';'),
  '-map', '[aout]',
  '-ar', String(SAMPLE_RATE),
  '-ac', '2',
  '-c:a', 'pcm_s16le',
  OUT_FINAL
);

execFileSync('ffmpeg', args, { stdio: 'inherit' });
console.log('Mixed final promo audio:', OUT_FINAL);
