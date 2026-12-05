let _ctx = null;
let _noiseBuf = null;
let _lastEngineHumAt = 0;

function getAudioCtx() {
  if (_ctx) {
    if (_ctx.state === 'suspended') {
      _ctx.resume().catch(() => {});
    }
    return _ctx;
  }
  const AC = game.window.AudioContext || game.window.webkitAudioContext;
  if (!AC) return null;
  try {
    _ctx = new AC();
  } catch {
    return null;
  }
  return _ctx;
}

function getNoiseBuffer(ctx) {
  if (_noiseBuf && _noiseBuf.sampleRate === ctx.sampleRate) return _noiseBuf;
  const len = Math.floor(ctx.sampleRate * 1.6);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  _noiseBuf = buf;
  return buf;
}

function playCannonFire() {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;

  // Sub-bass cannon thump
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(115, now);
  osc.frequency.exponentialRampToValueAtTime(24, now + 0.42);
  gain.gain.setValueAtTime(0.45, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
  osc.connect(gain).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.56);

  // Propellant blast noise
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.setValueAtTime(1600, now);
  filter.frequency.exponentialRampToValueAtTime(140, now + 0.75);
  const nGain = ctx.createGain();
  nGain.gain.setValueAtTime(0.5, now);
  nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
  src.connect(filter).connect(nGain).connect(ctx.destination);
  src.start(now);
  src.stop(now + 0.86);

  // Breech ring
  const ring = ctx.createOscillator();
  const rGain = ctx.createGain();
  ring.type = 'sine';
  ring.frequency.setValueAtTime(420, now + 0.04);
  ring.frequency.exponentialRampToValueAtTime(180, now + 0.25);
  rGain.gain.setValueAtTime(0.08, now + 0.04);
  rGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
  ring.connect(rGain).connect(ctx.destination);
  ring.start(now + 0.04);
  ring.stop(now + 0.3);
}

function playAutoloader() {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(190, now + 0.15);
  osc.frequency.linearRampToValueAtTime(290, now + 0.55);
  g.gain.setValueAtTime(0.001, now + 0.15);
  g.gain.linearRampToValueAtTime(0.035, now + 0.22);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
  osc.connect(g).connect(ctx.destination);
  osc.start(now + 0.15);
  osc.stop(now + 0.65);

  // Rammer clack
  const clack = ctx.createOscillator();
  const cg = ctx.createGain();
  clack.type = 'square';
  clack.frequency.setValueAtTime(320, now + 0.68);
  clack.frequency.exponentialRampToValueAtTime(85, now + 0.78);
  cg.gain.setValueAtTime(0.07, now + 0.68);
  cg.gain.exponentialRampToValueAtTime(0.001, now + 0.8);
  clack.connect(cg).connect(ctx.destination);
  clack.start(now + 0.68);
  clack.stop(now + 0.82);
}

function playCoaxShot() {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.frequency.setValueAtTime(1400, now);
  f.Q.value = 1.1;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.16, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
  src.connect(f).connect(g).connect(ctx.destination);
  src.start(now);
  src.stop(now + 0.09);
}

function playExplosion(intensity) {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const amp = Math.max(0.15, Math.min(0.65, intensity || 0.45));

  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(95, now);
  osc.frequency.exponentialRampToValueAtTime(22, now + 0.55);
  g.gain.setValueAtTime(amp, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.65);
  osc.connect(g).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.68);

  const src = ctx.createBufferSource();
  src.buffer = getNoiseBuffer(ctx);
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.frequency.setValueAtTime(1100, now);
  f.frequency.exponentialRampToValueAtTime(110, now + 1.0);
  const ng = ctx.createGain();
  ng.gain.setValueAtTime(amp * 0.9, now);
  ng.gain.exponentialRampToValueAtTime(0.001, now + 1.1);
  src.connect(f).connect(ng).connect(ctx.destination);
  src.start(now);
  src.stop(now + 1.12);
}

function playRicochet() {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'sine';
  const f0 = 1650 + Math.random() * 550;
  osc.frequency.setValueAtTime(f0, now);
  osc.frequency.exponentialRampToValueAtTime(420, now + 0.28);
  g.gain.setValueAtTime(0.14, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.30);
  osc.connect(g).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.32);
}

function playZoneClick() {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(210, now);
  osc.frequency.exponentialRampToValueAtTime(75, now + 0.08);
  g.gain.setValueAtTime(0.12, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
  osc.connect(g).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.1);
}

function playEngineTick(rpm, engineDef, isRunning) {
  if (!isRunning) return;
  const t = performance.now();
  if (t - _lastEngineHumAt < 95) return;
  _lastEngineHumAt = t;
  const ctx = getAudioCtx();
  if (!ctx) return;
  const now = ctx.currentTime;
  const baseHz = engineDef ? engineDef.soundBaseHz : 50;
  const norm = Math.max(0, Math.min(1.5, (rpm - 500) / 1800));
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = engineDef && engineDef.id === 'tank_gtd1250' ? 'sine' : 'sawtooth';
  osc.frequency.setValueAtTime(baseHz * (0.85 + norm * 1.35), now);
  g.gain.setValueAtTime(0.022, now);
  g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
  osc.connect(g).connect(ctx.destination);
  osc.start(now);
  osc.stop(now + 0.12);
}

module.exports = {
  playCannonFire,
  playAutoloader,
  playCoaxShot,
  playExplosion,
  playRicochet,
  playZoneClick,
  playEngineTick
};
