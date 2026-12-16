/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Procedural Web Audio API sound synthesizer for Top-Down City Simulator
 * Multi-layered realistic synthesis engine for vehicles, environment, and actions.
 */

class SoundEngine {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;
  
  // Engine audio nodes (Multi-layered engine)
  private engineSubOsc: OscillatorNode | null = null;
  private engineHarmonicOsc: OscillatorNode | null = null;
  private engineNoiseSource: AudioBufferSourceNode | null = null;
  private engineTurboOsc: OscillatorNode | null = null;

  private engineSubGain: GainNode | null = null;
  private engineHarmonicGain: GainNode | null = null;
  private engineNoiseGain: GainNode | null = null;
  private engineTurboGain: GainNode | null = null;

  private engineFilter: BiquadFilterNode | null = null;
  private engineMasterGain: GainNode | null = null;
  
  // Screech audio nodes
  private screechGain: GainNode | null = null;
  private screechSource: AudioBufferSourceNode | null = null;
  private screechWhistle: OscillatorNode | null = null;
  private screechLfo: OscillatorNode | null = null;
  
  // Horn nodes
  private hornGain: GainNode | null = null;
  private hornOsc1: OscillatorNode | null = null;
  private hornOsc2: OscillatorNode | null = null;
  private hornOsc3: OscillatorNode | null = null;

  private isEngineRunning: boolean = false;
  private isScreeching: boolean = false;
  private isHornPlaying: boolean = false;
  private hornAutoStopTimer: ReturnType<typeof setTimeout> | null = null;

  private distortionCurve: Float32Array | null = null;
  private masterVolume: number = typeof localStorage !== 'undefined' ? Number(localStorage.getItem('city_sim_master_volume') || '0.8') : 0.8;
  private engineVolume: number = typeof localStorage !== 'undefined' ? Number(localStorage.getItem('city_sim_engine_volume') || '0.8') : 0.8;
  private mainMasterGain: GainNode | null = null;

  public init() {
    if (this.ctx) return;
    try {
      const AudioCtxClass = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtxClass();
      this.ensureMasterGain();
    } catch (e) {
      console.warn('Web Audio API not supported', e);
    }
  }

  public ensureMasterGain(): GainNode | null {
    if (!this.ctx) return null;
    if (!this.mainMasterGain) {
      this.mainMasterGain = this.ctx.createGain();
      this.mainMasterGain.gain.setValueAtTime(this.isMuted ? 0 : this.masterVolume, this.ctx.currentTime);
      this.mainMasterGain.connect(this.ctx.destination);
    }
    return this.mainMasterGain;
  }

  public getOutNode(): AudioNode {
    return this.ensureMasterGain() || (this.ctx ? this.ctx.destination : null as any);
  }

  public setMasterVolume(val: number) {
    this.masterVolume = Math.max(0, Math.min(1, val));
    try {
      localStorage.setItem('city_sim_master_volume', this.masterVolume.toString());
    } catch {}
    if (this.mainMasterGain && this.ctx) {
      this.mainMasterGain.gain.setTargetAtTime(this.isMuted ? 0 : this.masterVolume, this.ctx.currentTime, 0.05);
    }
  }

  public getMasterVolume(): number {
    return this.masterVolume;
  }

  public setEngineVolume(val: number) {
    this.engineVolume = Math.max(0, Math.min(1, val));
    try {
      localStorage.setItem('city_sim_engine_volume', this.engineVolume.toString());
    } catch {}
  }

  public getEngineVolume(): number {
    return this.engineVolume;
  }

  public setMuted(muted: boolean) {
    this.isMuted = muted;
    if (this.mainMasterGain && this.ctx) {
      this.mainMasterGain.gain.setTargetAtTime(this.isMuted ? 0 : this.masterVolume, this.ctx.currentTime, 0.05);
    }
    if (this.isMuted) {
      this.stopEngine();
      this.stopTireScreech();
      this.stopHorn();
      this.updateOverheatingSteam(false, 0);
      this.updateWheelRubScrape(0, 0);
      this.clearFireSound();
      this.stopForestAmbiance();
    }
  }

  public resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
    this.ensureMasterGain();
  }

  public toggleMute(): boolean {
    this.setMuted(!this.isMuted);
    return this.isMuted;
  }

  public getMuted(): boolean {
    return this.isMuted;
  }

  public bindAutoCleanup(sourceNode: AudioNode, ...downstreamNodes: (AudioNode | null | undefined)[]) {
    if ('onended' in sourceNode) {
      (sourceNode as any).onended = () => {
        try { sourceNode.disconnect(); } catch {}
        downstreamNodes.forEach(n => {
          if (n) {
            try { n.disconnect(); } catch {}
          }
        });
      };
    }
  }

  public purgeAudioGraph() {
    this.stopEngine();
    this.stopTireScreech();
    this.stopHorn();
    this.updateOverheatingSteam(false, 0);
    this.updateWheelRubScrape(0, 0);
    this.clearFireSound();
    this.stopForestAmbiance();
  }

  private getDistortionCurve(): Float32Array {
    if (this.distortionCurve) return this.distortionCurve;
    const n_samples = 44100;
    const curve = new Float32Array(n_samples);
    const k = 45; // overdrive amount
    const deg = Math.PI / 180;
    for (let i = 0; i < n_samples; ++i) {
      const x = (i * 2) / n_samples - 1;
      curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
    }
    this.distortionCurve = curve;
    return curve;
  }

  // --- MULTI-LAYERED ENGINE SOUND ---
  public startEngine() {
    if (!this.ctx || this.isMuted || this.isEngineRunning) return;
    try {
      const now = this.ctx.currentTime;

      // Master engine bus
      this.engineMasterGain = this.ctx.createGain();
      this.engineMasterGain.gain.setValueAtTime(0.22, now);

      // Lowpass cabinet filter for deep body exhaust resonance
      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.setValueAtTime(320, now);
      this.engineFilter.Q.setValueAtTime(2.0, now);

      // Layer 1: Sub Piston Pulse (Low frequency square/saw pulse)
      this.engineSubOsc = this.ctx.createOscillator();
      this.engineSubOsc.type = 'sawtooth';
      this.engineSubOsc.frequency.setValueAtTime(28, now);

      this.engineSubGain = this.ctx.createGain();
      this.engineSubGain.gain.setValueAtTime(0.35, now);

      // Layer 2: Harmonic Combustion Growl (Sawtooth with waveshaper overdrive)
      this.engineHarmonicOsc = this.ctx.createOscillator();
      this.engineHarmonicOsc.type = 'triangle';
      this.engineHarmonicOsc.frequency.setValueAtTime(56, now);

      this.engineHarmonicGain = this.ctx.createGain();
      this.engineHarmonicGain.gain.setValueAtTime(0.25, now);

      // Layer 3: Mechanical Valve / Exhaust Noise (Looping noise buffer)
      const bufferSize = this.ctx.sampleRate * 2;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.3;
      }
      this.engineNoiseSource = this.ctx.createBufferSource();
      this.engineNoiseSource.buffer = buffer;
      this.engineNoiseSource.loop = true;

      this.engineNoiseGain = this.ctx.createGain();
      this.engineNoiseGain.gain.setValueAtTime(0.08, now);

      // Layer 4: Turbocharger / Intake Whine
      this.engineTurboOsc = this.ctx.createOscillator();
      this.engineTurboOsc.type = 'sine';
      this.engineTurboOsc.frequency.setValueAtTime(800, now);

      this.engineTurboGain = this.ctx.createGain();
      this.engineTurboGain.gain.setValueAtTime(0.001, now);

      // Connect sub & harmonic to main filter
      this.engineSubOsc.connect(this.engineSubGain);
      this.engineSubGain.connect(this.engineFilter);

      this.engineHarmonicOsc.connect(this.engineHarmonicGain);
      this.engineHarmonicGain.connect(this.engineFilter);

      this.engineNoiseSource.connect(this.engineNoiseGain);
      this.engineNoiseGain.connect(this.engineFilter);

      this.engineTurboOsc.connect(this.engineTurboGain);
      this.engineTurboGain.connect(this.engineMasterGain);

      this.engineFilter.connect(this.engineMasterGain);
      this.engineMasterGain.connect(this.getOutNode());

      this.engineSubOsc.start(now);
      this.engineHarmonicOsc.start(now);
      this.engineNoiseSource.start(now);
      this.engineTurboOsc.start(now);

      this.isEngineRunning = true;
    } catch (e) {
      console.warn('Error starting multi-layer engine audio', e);
    }
  }

  public updateEngine(speedRatio: number, isAccelerating: boolean) {
    if (!this.ctx || this.isMuted || !this.isEngineRunning) return;
    
    const now = this.ctx.currentTime;
    const normSpeed = Math.max(0, Math.min(speedRatio, 1.3));
    
    // Pitch scaling
    const subFreq = 26 + normSpeed * 120 + (isAccelerating ? 22 : 0);
    const harmFreq = subFreq * 2.1;
    const cutoff = 280 + normSpeed * 1100 + (isAccelerating ? 350 : 0);
    const turboFreq = 1200 + normSpeed * 2800 + (isAccelerating ? 600 : 0);

    // Dynamic gains
    const masterVol = 0.16 + normSpeed * 0.12 + (isAccelerating ? 0.05 : 0);
    const turboVol = isAccelerating && normSpeed > 0.15 ? Math.min(0.06, (normSpeed - 0.1) * 0.08) : 0.0001;

    if (this.engineSubOsc) this.engineSubOsc.frequency.setTargetAtTime(subFreq, now, 0.07);
    if (this.engineHarmonicOsc) this.engineHarmonicOsc.frequency.setTargetAtTime(harmFreq, now, 0.07);
    if (this.engineFilter) this.engineFilter.frequency.setTargetAtTime(cutoff, now, 0.08);
    if (this.engineTurboOsc) this.engineTurboOsc.frequency.setTargetAtTime(turboFreq, now, 0.09);
    if (this.engineTurboGain) this.engineTurboGain.gain.setTargetAtTime(turboVol, now, 0.1);
    if (this.engineMasterGain) this.engineMasterGain.gain.setTargetAtTime(masterVol, now, 0.08);
  }

  public stopEngine() {
    if (!this.isEngineRunning) return;
    try {
      const now = this.ctx ? this.ctx.currentTime : 0;
      if (this.engineMasterGain && this.ctx) {
        this.engineMasterGain.gain.setTargetAtTime(0, now, 0.08);
      }
      setTimeout(() => {
        if (this.engineSubOsc) { try { this.engineSubOsc.stop(); this.engineSubOsc.disconnect(); } catch {} this.engineSubOsc = null; }
        if (this.engineHarmonicOsc) { try { this.engineHarmonicOsc.stop(); this.engineHarmonicOsc.disconnect(); } catch {} this.engineHarmonicOsc = null; }
        if (this.engineNoiseSource) { try { this.engineNoiseSource.stop(); this.engineNoiseSource.disconnect(); } catch {} this.engineNoiseSource = null; }
        if (this.engineTurboOsc) { try { this.engineTurboOsc.stop(); this.engineTurboOsc.disconnect(); } catch {} this.engineTurboOsc = null; }
        if (this.engineMasterGain) { try { this.engineMasterGain.disconnect(); } catch {} this.engineMasterGain = null; }
        this.isEngineRunning = false;
      }, 90);
    } catch {
      this.isEngineRunning = false;
    }
  }

  // --- MULTI-LAYERED TIRE SCREECH SOUND (DRIFT / HARDBRAKE) ---
  public startTireScreech(intensity: number = 0.5) {
    if (!this.ctx || this.isMuted) return;
    
    const targetVol = Math.min(intensity * 0.18, 0.22);
    if (this.isScreeching && this.screechGain) {
      this.screechGain.gain.setTargetAtTime(targetVol, this.ctx.currentTime, 0.05);
      return;
    }

    try {
      const now = this.ctx.currentTime;
      // 1. Friction noise layer
      const bufferSize = this.ctx.sampleRate * 2;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = (Math.random() * 2 - 1) * 0.8;
      }

      this.screechSource = this.ctx.createBufferSource();
      this.screechSource.buffer = buffer;
      this.screechSource.loop = true;

      const bandpass = this.ctx.createBiquadFilter();
      bandpass.type = 'bandpass';
      bandpass.frequency.setValueAtTime(1450, now);
      bandpass.Q.setValueAtTime(4.5, now);

      // 2. High-pitched tread squeal oscillator with vibrato LFO
      this.screechWhistle = this.ctx.createOscillator();
      this.screechWhistle.type = 'sawtooth';
      this.screechWhistle.frequency.setValueAtTime(1850, now);

      this.screechLfo = this.ctx.createOscillator();
      this.screechLfo.frequency.setValueAtTime(22, now); // Fast squeal vibrato
      const lfoGain = this.ctx.createGain();
      lfoGain.gain.setValueAtTime(65, now);

      this.screechLfo.connect(lfoGain);
      lfoGain.connect(this.screechWhistle.frequency);

      const whistleFilter = this.ctx.createBiquadFilter();
      whistleFilter.type = 'bandpass';
      whistleFilter.frequency.setValueAtTime(1850, now);
      whistleFilter.Q.setValueAtTime(6.0, now);

      const whistleGain = this.ctx.createGain();
      whistleGain.gain.setValueAtTime(0.05, now);

      this.screechWhistle.connect(whistleFilter);
      whistleFilter.connect(whistleGain);

      // Master screech gain
      this.screechGain = this.ctx.createGain();
      this.screechGain.gain.setValueAtTime(targetVol, now);

      this.screechSource.connect(bandpass);
      bandpass.connect(this.screechGain);
      whistleGain.connect(this.screechGain);

      this.screechGain.connect(this.ctx.destination);

      this.screechSource.start(now);
      this.screechWhistle.start(now);
      this.screechLfo.start(now);

      this.isScreeching = true;
    } catch {
      // Ignore
    }
  }

  public stopTireScreech() {
    if (!this.isScreeching) return;
    try {
      if (this.screechGain && this.ctx) {
        this.screechGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
      setTimeout(() => {
        if (this.screechSource) { try { this.screechSource.stop(); this.screechSource.disconnect(); } catch {} this.screechSource = null; }
        if (this.screechWhistle) { try { this.screechWhistle.stop(); this.screechWhistle.disconnect(); } catch {} this.screechWhistle = null; }
        if (this.screechLfo) { try { this.screechLfo.stop(); this.screechLfo.disconnect(); } catch {} this.screechLfo = null; }
        this.isScreeching = false;
      }, 60);
    } catch {
      this.isScreeching = false;
    }
  }

  // --- MULTI-TONE REALISTIC BRASS HORN ---
  // autoStopMs: for one-shot beeps (GPS arrival, key fob, spawn) the horn stops itself;
  // without it the horn sounds until stopHorn() is called (player holding the button, siren).
  public playHorn(carType?: string, autoStopMs?: number) {
    if (!this.ctx || this.isMuted || this.isHornPlaying) return;
    try {
      const now = this.ctx.currentTime;

      const isTruckHorn = carType ? (carType === 'truck' || carType.startsWith('truck') || carType.startsWith('tractor') || ['bus', 'pickup_heavy'].includes(carType)) : false;

      // Pitch definitions (High-low dual pneumatic horn + upper harmonic)
      const f1 = isTruckHorn ? 220 : 435;
      const f2 = isTruckHorn ? 175 : 345;
      const f3 = isTruckHorn ? 290 : 520;

      this.hornOsc1 = this.ctx.createOscillator();
      this.hornOsc2 = this.ctx.createOscillator();
      this.hornOsc3 = this.ctx.createOscillator();

      this.hornOsc1.type = 'sawtooth';
      this.hornOsc2.type = 'triangle';
      this.hornOsc3.type = 'sawtooth';

      // Slight initial pitch bend attack
      this.hornOsc1.frequency.setValueAtTime(f1 - 15, now);
      this.hornOsc1.frequency.exponentialRampToValueAtTime(f1, now + 0.04);

      this.hornOsc2.frequency.setValueAtTime(f2 - 12, now);
      this.hornOsc2.frequency.exponentialRampToValueAtTime(f2, now + 0.04);

      this.hornOsc3.frequency.setValueAtTime(f3 - 18, now);
      this.hornOsc3.frequency.exponentialRampToValueAtTime(f3, now + 0.04);

      const hornFilter = this.ctx.createBiquadFilter();
      hornFilter.type = 'lowpass';
      hornFilter.frequency.setValueAtTime(carType === 'truck' ? 850 : 1600, now);

      this.hornGain = this.ctx.createGain();
      this.hornGain.gain.setValueAtTime(0.22, now);

      this.hornOsc1.connect(hornFilter);
      this.hornOsc2.connect(hornFilter);
      this.hornOsc3.connect(hornFilter);

      hornFilter.connect(this.hornGain);
      this.hornGain.connect(this.getOutNode());

      this.hornOsc1.start(now);
      this.hornOsc2.start(now);
      this.hornOsc3.start(now);
      this.isHornPlaying = true;
      if (autoStopMs && autoStopMs > 0) {
        this.hornAutoStopTimer = setTimeout(() => { this.hornAutoStopTimer = null; this.stopHorn(); }, autoStopMs);
      }
    } catch {
      // Ignore
    }
  }

  public stopHorn() {
    if (this.hornAutoStopTimer) { clearTimeout(this.hornAutoStopTimer); this.hornAutoStopTimer = null; }
    if (!this.isHornPlaying || !this.ctx) return;
    try {
      if (this.hornGain) {
        this.hornGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.04);
      }
      setTimeout(() => {
        if (this.hornOsc1) { try { this.hornOsc1.stop(); this.hornOsc1.disconnect(); } catch {} this.hornOsc1 = null; }
        if (this.hornOsc2) { try { this.hornOsc2.stop(); this.hornOsc2.disconnect(); } catch {} this.hornOsc2 = null; }
        if (this.hornOsc3) { try { this.hornOsc3.stop(); this.hornOsc3.disconnect(); } catch {} this.hornOsc3 = null; }
        this.isHornPlaying = false;
      }, 50);
    } catch {
      this.isHornPlaying = false;
    }
  }

  // --- MULTI-LAYERED CAR DOOR THUD ---
  public playCarDoor() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;

      // Layer 1: Metal handle latch click
      const latchOsc = this.ctx.createOscillator();
      const latchGain = this.ctx.createGain();
      latchOsc.type = 'sine';
      latchOsc.frequency.setValueAtTime(1400, now);
      latchOsc.frequency.exponentialRampToValueAtTime(400, now + 0.02);

      latchGain.gain.setValueAtTime(0.22, now);
      latchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.025);

      latchOsc.connect(latchGain);
      latchGain.connect(this.ctx.destination);
      latchOsc.start(now);
      latchOsc.stop(now + 0.03);

      // Layer 2: Hollow door panel resonance
      const panelOsc = this.ctx.createOscillator();
      const panelGain = this.ctx.createGain();
      const panelFilter = this.ctx.createBiquadFilter();

      panelOsc.type = 'triangle';
      panelOsc.frequency.setValueAtTime(160, now + 0.01);
      panelOsc.frequency.exponentialRampToValueAtTime(45, now + 0.12);

      panelFilter.type = 'lowpass';
      panelFilter.frequency.setValueAtTime(260, now);

      panelGain.gain.setValueAtTime(0.35, now + 0.01);
      panelGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

      panelOsc.connect(panelFilter);
      panelFilter.connect(panelGain);
      panelGain.connect(this.ctx.destination);
      panelOsc.start(now + 0.01);
      panelOsc.stop(now + 0.14);

      // Layer 3: Solid rubber seal sub-thud
      const subOsc = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(85, now + 0.015);
      subOsc.frequency.exponentialRampToValueAtTime(22, now + 0.14);

      subGain.gain.setValueAtTime(0.4, now + 0.015);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

      subOsc.connect(subGain);
      subGain.connect(this.ctx.destination);
      subOsc.start(now + 0.015);
      subOsc.stop(now + 0.16);
    } catch {}
  }

  // --- BUILDING DOOR (LATCH CLACK + HINGE CREAK + SOFT WOODEN THUD) ---
  // Deliberately distinct from playCarDoor(): no metallic panel ring, a short hinge creak
  // and a duller, wood-and-frame thud with a little air noise.
  public playBuildingDoor() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;

      // Layer 1: lock latch click (short, mid-pitched, square-ish)
      const latchOsc = this.ctx.createOscillator();
      const latchGain = this.ctx.createGain();
      latchOsc.type = 'square';
      latchOsc.frequency.setValueAtTime(900, now);
      latchOsc.frequency.exponentialRampToValueAtTime(520, now + 0.012);
      latchGain.gain.setValueAtTime(0.07, now);
      latchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.02);
      latchOsc.connect(latchGain);
      latchGain.connect(this.ctx.destination);
      latchOsc.start(now);
      latchOsc.stop(now + 0.025);

      // Layer 2: hinge creak (band-passed sawtooth sweeping up)
      const creakOsc = this.ctx.createOscillator();
      const creakFilter = this.ctx.createBiquadFilter();
      const creakGain = this.ctx.createGain();
      creakOsc.type = 'sawtooth';
      creakOsc.frequency.setValueAtTime(180, now + 0.02);
      creakOsc.frequency.linearRampToValueAtTime(260, now + 0.16);
      creakFilter.type = 'bandpass';
      creakFilter.frequency.setValueAtTime(700, now);
      creakFilter.Q.setValueAtTime(6, now);
      creakGain.gain.setValueAtTime(0.0001, now + 0.02);
      creakGain.gain.linearRampToValueAtTime(0.05, now + 0.07);
      creakGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      creakOsc.connect(creakFilter);
      creakFilter.connect(creakGain);
      creakGain.connect(this.ctx.destination);
      creakOsc.start(now + 0.02);
      creakOsc.stop(now + 0.19);

      // Layer 3: door meeting the frame (low wooden thud + filtered noise)
      const thudOsc = this.ctx.createOscillator();
      const thudGain = this.ctx.createGain();
      thudOsc.type = 'sine';
      thudOsc.frequency.setValueAtTime(110, now + 0.17);
      thudOsc.frequency.exponentialRampToValueAtTime(48, now + 0.3);
      thudGain.gain.setValueAtTime(0.0001, now + 0.17);
      thudGain.gain.linearRampToValueAtTime(0.3, now + 0.175);
      thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
      thudOsc.connect(thudGain);
      thudGain.connect(this.ctx.destination);
      thudOsc.start(now + 0.17);
      thudOsc.stop(now + 0.33);

      const noiseLen = Math.floor(this.ctx.sampleRate * 0.12);
      const noiseBuf = this.ctx.createBuffer(1, noiseLen, this.ctx.sampleRate);
      const nd = noiseBuf.getChannelData(0);
      for (let i = 0; i < noiseLen; i++) nd[i] = Math.random() * 2 - 1;
      const noiseSrc = this.ctx.createBufferSource();
      const noiseFilter = this.ctx.createBiquadFilter();
      const noiseGain = this.ctx.createGain();
      noiseSrc.buffer = noiseBuf;
      noiseFilter.type = 'lowpass';
      noiseFilter.frequency.setValueAtTime(500, now);
      noiseGain.gain.setValueAtTime(0.0001, now + 0.17);
      noiseGain.gain.linearRampToValueAtTime(0.14, now + 0.175);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.29);
      noiseSrc.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(this.ctx.destination);
      noiseSrc.start(now + 0.17);
      noiseSrc.stop(now + 0.29);
    } catch {}
  }

  // --- CAR HOOD OPEN (LATCH POP + HINGE LIFT + PROP ROD SEAT) ---
  public playHoodOpen() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;

      // 1. Metallic safety-latch release click
      const latchOsc = this.ctx.createOscillator();
      const latchGain = this.ctx.createGain();
      latchOsc.type = 'triangle';
      latchOsc.frequency.setValueAtTime(1650, now);
      latchOsc.frequency.exponentialRampToValueAtTime(480, now + 0.032);
      latchGain.gain.setValueAtTime(0.18, now);
      latchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      latchOsc.connect(latchGain);
      latchGain.connect(this.ctx.destination);
      latchOsc.start(now);
      latchOsc.stop(now + 0.045);

      // 2. Soft hollow sheet-metal unseat pop
      const popOsc = this.ctx.createOscillator();
      const popGain = this.ctx.createGain();
      popOsc.type = 'sine';
      popOsc.frequency.setValueAtTime(140, now + 0.015);
      popOsc.frequency.exponentialRampToValueAtTime(62, now + 0.11);
      popGain.gain.setValueAtTime(0.16, now + 0.015);
      popGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      popOsc.connect(popGain);
      popGain.connect(this.ctx.destination);
      popOsc.start(now + 0.015);
      popOsc.stop(now + 0.13);

      // 3. Subtle damped hinge lift creak
      const hingeOsc = this.ctx.createOscillator();
      const hingeFilter = this.ctx.createBiquadFilter();
      const hingeGain = this.ctx.createGain();
      hingeOsc.type = 'sawtooth';
      hingeOsc.frequency.setValueAtTime(210, now + 0.14);
      hingeOsc.frequency.linearRampToValueAtTime(315, now + 0.56);
      hingeFilter.type = 'bandpass';
      hingeFilter.frequency.setValueAtTime(520, now + 0.14);
      hingeFilter.Q.setValueAtTime(4.5, now + 0.14);
      hingeGain.gain.setValueAtTime(0.0001, now + 0.14);
      hingeGain.gain.linearRampToValueAtTime(0.028, now + 0.28);
      hingeGain.gain.exponentialRampToValueAtTime(0.0008, now + 0.62);
      hingeOsc.connect(hingeFilter);
      hingeFilter.connect(hingeGain);
      hingeGain.connect(this.ctx.destination);
      hingeOsc.start(now + 0.14);
      hingeOsc.stop(now + 0.64);

      // 4. Metallic hood prop-rod seat clink
      const rodOsc = this.ctx.createOscillator();
      const rodGain = this.ctx.createGain();
      rodOsc.type = 'sine';
      rodOsc.frequency.setValueAtTime(2150, now + 0.66);
      rodOsc.frequency.exponentialRampToValueAtTime(980, now + 0.72);
      rodGain.gain.setValueAtTime(0.11, now + 0.66);
      rodGain.gain.exponentialRampToValueAtTime(0.001, now + 0.74);
      rodOsc.connect(rodGain);
      rodGain.connect(this.ctx.destination);
      rodOsc.start(now + 0.66);
      rodOsc.stop(now + 0.75);
    } catch {}
  }

  // --- CAR HOOD CLOSE (PROP ROD UNHOOK + WEIGHTED SLAM + LATCH LOCK) ---
  public playHoodClose() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;

      // 1. Soft prop-rod unhook clink
      const rodOsc = this.ctx.createOscillator();
      const rodGain = this.ctx.createGain();
      rodOsc.type = 'sine';
      rodOsc.frequency.setValueAtTime(1750, now);
      rodOsc.frequency.exponentialRampToValueAtTime(860, now + 0.045);
      rodGain.gain.setValueAtTime(0.08, now);
      rodGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
      rodOsc.connect(rodGain);
      rodGain.connect(this.ctx.destination);
      rodOsc.start(now);
      rodOsc.stop(now + 0.06);

      // 2. Heavy sheet-metal hood slam (timed with closing curve impact at ~0.48s)
      const impactT = now + 0.48;

      const panelOsc = this.ctx.createOscillator();
      const panelFilter = this.ctx.createBiquadFilter();
      const panelGain = this.ctx.createGain();
      panelOsc.type = 'triangle';
      panelOsc.frequency.setValueAtTime(145, impactT);
      panelOsc.frequency.exponentialRampToValueAtTime(38, impactT + 0.14);
      panelFilter.type = 'lowpass';
      panelFilter.frequency.setValueAtTime(280, impactT);
      panelGain.gain.setValueAtTime(0.38, impactT);
      panelGain.gain.exponentialRampToValueAtTime(0.001, impactT + 0.16);
      panelOsc.connect(panelFilter);
      panelFilter.connect(panelGain);
      panelGain.connect(this.ctx.destination);
      panelOsc.start(impactT);
      panelOsc.stop(impactT + 0.17);

      const subOsc = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(82, impactT + 0.005);
      subOsc.frequency.exponentialRampToValueAtTime(24, impactT + 0.15);
      subGain.gain.setValueAtTime(0.42, impactT + 0.005);
      subGain.gain.exponentialRampToValueAtTime(0.001, impactT + 0.16);
      subOsc.connect(subGain);
      subGain.connect(this.ctx.destination);
      subOsc.start(impactT + 0.005);
      subOsc.stop(impactT + 0.17);

      // 3. Double striker latch lock snap
      const snapOsc = this.ctx.createOscillator();
      const snapGain = this.ctx.createGain();
      snapOsc.type = 'triangle';
      snapOsc.frequency.setValueAtTime(1320, impactT + 0.015);
      snapOsc.frequency.exponentialRampToValueAtTime(420, impactT + 0.045);
      snapGain.gain.setValueAtTime(0.2, impactT + 0.015);
      snapGain.gain.exponentialRampToValueAtTime(0.001, impactT + 0.055);
      snapOsc.connect(snapGain);
      snapGain.connect(this.ctx.destination);
      snapOsc.start(impactT + 0.015);
      snapOsc.stop(impactT + 0.06);
    } catch {}
  }

  // --- MULTI-LAYERED CRASH / IMPACT THUD ---
  public playCollision(intensity: number = 0.5) {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const normIntensity = Math.min(1.0, Math.max(0.1, intensity));

      // Layer 1: Sub-bass body impact
      const subOsc = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      subOsc.type = 'triangle';
      subOsc.frequency.setValueAtTime(180, now);
      subOsc.frequency.exponentialRampToValueAtTime(20, now + 0.22);

      const subVol = 0.12 + normIntensity * 0.35;
      subGain.gain.setValueAtTime(subVol, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

      subOsc.connect(subGain);
      subGain.connect(this.ctx.destination);
      subOsc.start(now);
      subOsc.stop(now + 0.26);

      // Layer 2: Sheet metal crunch (Distorted Noise Burst)
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.2);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.3));
      }
      const crunchSource = this.ctx.createBufferSource();
      crunchSource.buffer = buffer;

      const crunchFilter = this.ctx.createBiquadFilter();
      crunchFilter.type = 'bandpass';
      crunchFilter.frequency.setValueAtTime(750 + normIntensity * 400, now);
      crunchFilter.Q.setValueAtTime(2.0, now);

      const crunchGain = this.ctx.createGain();
      crunchGain.gain.setValueAtTime(0.1 + normIntensity * 0.3, now);
      crunchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

      crunchSource.connect(crunchFilter);
      crunchFilter.connect(crunchGain);
      crunchGain.connect(this.ctx.destination);
      crunchSource.start(now);

      // Layer 3: Glass / debris high crackle (for strong hits)
      if (normIntensity > 0.4) {
        const glassOsc = this.ctx.createOscillator();
        const glassGain = this.ctx.createGain();
        glassOsc.type = 'sawtooth';
        glassOsc.frequency.setValueAtTime(2200, now);
        glassOsc.frequency.exponentialRampToValueAtTime(600, now + 0.15);

        glassGain.gain.setValueAtTime(0.12 * normIntensity, now);
        glassGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

        glassOsc.connect(glassGain);
        glassGain.connect(this.ctx.destination);
        glassOsc.start(now);
        glassOsc.stop(now + 0.18);
      }
    } catch {}
  }

  // --- TURN SIGNAL RELAY TICKS & ACOUSTIC CHIMES ---
  public playTurnSignalTick(
    isTick: boolean,
    soundType: 'bimetal_relay' | 'bcm_relay' | 'electronic_click' | 'luxury_acoustic' = 'bcm_relay',
    isHyperflash: boolean = false
  ) {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const pitchMult = isHyperflash ? 1.25 : 1.0;

      if (soundType === 'bimetal_relay') {
        // Classic mechanical bi-metallic / thermal relay (VAZ, MTZ, vintage cars)
        // Deep click with subtle metallic housing resonance
        const osc = this.ctx.createOscillator();
        const osc2 = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const filter = this.ctx.createBiquadFilter();

        osc.type = 'triangle';
        osc2.type = 'sine';

        const baseFreq = (isTick ? 720 : 540) * pitchMult;
        osc.frequency.setValueAtTime(baseFreq, now);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.45, now + 0.035);

        osc2.frequency.setValueAtTime(baseFreq * 1.85, now);
        osc2.frequency.exponentialRampToValueAtTime(baseFreq * 0.9, now + 0.02);

        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(1100 * pitchMult, now);
        filter.Q.setValueAtTime(2.2, now);

        gain.gain.setValueAtTime(0.075, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.038);

        osc.connect(filter);
        osc2.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start(now);
        osc2.start(now);
        osc.stop(now + 0.04);
        osc2.stop(now + 0.04);

      } else if (soundType === 'luxury_acoustic') {
        // Modern premium luxury (Audi / Lexus / Mercedes / Range Rover)
        // Damped soft acoustic tap with warm, high-end tactile feel
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const filter = this.ctx.createBiquadFilter();

        osc.type = 'sine';
        const baseFreq = (isTick ? 1450 : 1180) * pitchMult;
        osc.frequency.setValueAtTime(baseFreq, now);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.6, now + 0.022);

        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1900 * pitchMult, now);

        gain.gain.setValueAtTime(0.048, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.026);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start(now);
        osc.stop(now + 0.028);

      } else if (soundType === 'electronic_click') {
        // Crisp digital / piezo pulse (Sports cars, modern crossovers)
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'square';
        const baseFreq = (isTick ? 2100 : 1650) * pitchMult;
        osc.frequency.setValueAtTime(baseFreq, now);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.4, now + 0.018);

        gain.gain.setValueAtTime(0.035, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.020);

        osc.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start(now);
        osc.stop(now + 0.022);

      } else {
        // Standard Modern BCM electromechanical relay
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'triangle';
        const baseFreq = (isTick ? 1320 : 960) * pitchMult;
        osc.frequency.setValueAtTime(baseFreq, now);
        osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.5, now + 0.026);

        gain.gain.setValueAtTime(0.065, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.029);

        osc.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start(now);
        osc.stop(now + 0.032);
      }
    } catch {}
  }

  // --- PER-VEHICLE ROOF SIRENS (own car, other players, AI) ---
  // One independent voice per vehicle id, so several sirens can overlap, each with distance gain and stereo pan.
  private vehicleSirens = new Map<string, {
    osc: OscillatorNode; osc2: OscillatorNode; gain: GainNode; pan: StereoPannerNode | null;
    t: number; kind: 'police' | 'wail' | 'hilo';
  }>();

  private sirenFrequency(kind: 'police' | 'wail' | 'hilo', t: number): number {
    const smooth = (x: number) => x * x * (3 - 2 * x);
    const wail = (tt: number) => {
      const p = (tt % 4.4) / 4.4;
      const tri = p < 0.58 ? p / 0.58 : 1 - (p - 0.58) / 0.42;
      return 640 + 820 * smooth(tri);
    };
    if (kind === 'wail') return wail(t);
    if (kind === 'hilo') return Math.floor(t / 0.62) % 2 === 0 ? 660 : 880;
    // police: long wail, then a fast yelp burst, repeating
    const cyc = t % 17;
    if (cyc < 13) return wail(cyc);
    const yp = ((cyc - 13) % 0.34) / 0.34;
    return 700 + 780 * smooth(yp < 0.8 ? yp / 0.8 : 1 - (yp - 0.8) / 0.2);
  }

  /** volume 0..1 (already distance-attenuated), pan -1..1. */
  public updateVehicleSiren(id: string, kind: 'police' | 'wail' | 'hilo', volume: number, pan: number, dt: number) {
    if (!this.ctx || this.isMuted) return;
    try {
      let v = this.vehicleSirens.get(id);
      if (!v) {
        const ctx = this.ctx;
        const now = ctx.currentTime;
        const osc = ctx.createOscillator();
        const osc2 = ctx.createOscillator();
        osc.type = 'sawtooth';
        osc2.type = 'square';
        const mix = ctx.createGain();
        mix.gain.value = 1;
        const g2 = ctx.createGain();
        g2.gain.value = 0.35;
        // Horn-speaker character: band-limited, slightly driven
        const band = ctx.createBiquadFilter();
        band.type = 'bandpass';
        band.frequency.value = 1150;
        band.Q.value = 0.55;
        const drive = ctx.createWaveShaper();
        const curve = new Float32Array(257);
        for (let i = 0; i < 257; i++) {
          const x = (i / 128) - 1;
          curve[i] = Math.tanh(x * 2.2);
        }
        drive.curve = curve;
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0, now);
        osc.connect(mix);
        osc2.connect(g2);
        g2.connect(mix);
        mix.connect(drive);
        drive.connect(band);
        band.connect(gain);
        let panNode: StereoPannerNode | null = null;
        if (typeof ctx.createStereoPanner === 'function') {
          panNode = ctx.createStereoPanner();
          gain.connect(panNode);
          panNode.connect(this.getOutNode());
        } else {
          gain.connect(this.getOutNode());
        }
        osc.start(now);
        osc2.start(now);
        v = { osc, osc2, gain, pan: panNode, t: Math.random() * 3, kind };
        this.vehicleSirens.set(id, v);
      }
      v.kind = kind;
      v.t += dt;
      const now = this.ctx.currentTime;
      const f = this.sirenFrequency(kind, v.t);
      v.osc.frequency.setTargetAtTime(f, now, kind === 'hilo' ? 0.012 : 0.03);
      v.osc2.frequency.setTargetAtTime(f * 1.004, now, kind === 'hilo' ? 0.012 : 0.03);
      v.gain.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)) * 0.2, now, 0.08);
      if (v.pan) v.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, pan)), now, 0.08);
    } catch {}
  }

  /** Fade out and free every siren voice whose vehicle is not in `active` any more. */
  public pruneVehicleSirens(active: Set<string>) {
    if (this.vehicleSirens.size === 0) return;
    const ctx = this.ctx;
    this.vehicleSirens.forEach((v, id) => {
      if (active.has(id)) return;
      this.vehicleSirens.delete(id);
      try {
        if (ctx) v.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      } catch {}
      setTimeout(() => {
        try { v.osc.stop(); v.osc2.stop(); v.osc.disconnect(); v.osc2.disconnect(); v.gain.disconnect(); v.pan?.disconnect(); } catch {}
      }, 300);
    });
  }

  // --- EMERGENCY POLICE / AMBULANCE SIREN ---
  private sirenOsc: OscillatorNode | null = null;
  private sirenOsc2: OscillatorNode | null = null;
  private sirenGain: GainNode | null = null;
  private isSirenActive: boolean = false;
  private sirenPhase: number = 0;

  public startSiren() {
    if (!this.ctx || this.isMuted || this.isSirenActive) return;
    try {
      const now = this.ctx.currentTime;
      this.sirenOsc = this.ctx.createOscillator();
      this.sirenOsc2 = this.ctx.createOscillator();
      this.sirenGain = this.ctx.createGain();

      this.sirenOsc.type = 'sawtooth';
      this.sirenOsc.frequency.setValueAtTime(650, now);

      this.sirenOsc2.type = 'triangle';
      this.sirenOsc2.frequency.setValueAtTime(1300, now);

      this.sirenGain.gain.setValueAtTime(0.14, now);

      this.sirenOsc.connect(this.sirenGain);
      this.sirenOsc2.connect(this.sirenGain);
      this.sirenGain.connect(this.ctx.destination);

      this.sirenOsc.start(now);
      this.sirenOsc2.start(now);
      this.isSirenActive = true;
    } catch {}
  }

  public updateSiren(dt: number) {
    if (!this.ctx || this.isMuted || !this.isSirenActive || !this.sirenOsc) return;
    this.sirenPhase += dt * 3.8;
    const freq = 620 + Math.sin(this.sirenPhase) * 380;
    this.sirenOsc.frequency.setTargetAtTime(freq, this.ctx.currentTime, 0.04);
    if (this.sirenOsc2) this.sirenOsc2.frequency.setTargetAtTime(freq * 2, this.ctx.currentTime, 0.04);
  }

  public stopSiren() {
    if (!this.isSirenActive || !this.ctx) return;
    try {
      if (this.sirenGain) {
        this.sirenGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      }
      setTimeout(() => {
        if (this.sirenOsc) { try { this.sirenOsc.stop(); this.sirenOsc.disconnect(); } catch {} this.sirenOsc = null; }
        if (this.sirenOsc2) { try { this.sirenOsc2.stop(); this.sirenOsc2.disconnect(); } catch {} this.sirenOsc2 = null; }
        this.isSirenActive = false;
      }, 70);
    } catch {
      this.isSirenActive = false;
    }
  }

  public playHeartMonitorBeep() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(940, now);
      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.095);
    } catch {}
  }

  public playCoinDrop() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(3200 + Math.random() * 400, now);
      osc.frequency.exponentialRampToValueAtTime(1800, now + 0.06);
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    } catch {}
  }

  public playCashRustle() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(800 + Math.random() * 200, now);
      osc.frequency.exponentialRampToValueAtTime(300, now + 0.1);
      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    } catch {}
  }

  // --- WEATHER RAIN & THUNDER AUDIO ---
  private rainNoiseSource: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;
  private isRainPlaying: boolean = false;

  public setRainAudio(active: boolean) {
    if (!this.ctx || this.isMuted) return;
    if (active && !this.isRainPlaying) {
      try {
        const bufferSize = this.ctx.sampleRate * 2;
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          data[i] = (Math.random() * 2 - 1) * 0.3;
        }

        this.rainNoiseSource = this.ctx.createBufferSource();
        this.rainNoiseSource.buffer = buffer;
        this.rainNoiseSource.loop = true;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1100, this.ctx.currentTime);

        this.rainGain = this.ctx.createGain();
        this.rainGain.gain.setValueAtTime(0.07, this.ctx.currentTime);

        this.rainNoiseSource.connect(filter);
        filter.connect(this.rainGain);
        this.rainGain.connect(this.ctx.destination);

        this.rainNoiseSource.start();
        this.isRainPlaying = true;
      } catch {}
    } else if (!active && this.isRainPlaying) {
      try {
        if (this.rainGain) {
          this.rainGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
        }
        setTimeout(() => {
          if (this.rainNoiseSource) {
            try { this.rainNoiseSource.stop(); this.rainNoiseSource.disconnect(); } catch {}
            this.rainNoiseSource = null;
          }
          this.isRainPlaying = false;
        }, 220);
      } catch {
        this.isRainPlaying = false;
      }
    }
  }

  /**
   * Smoothly adjusts rain volume during atmospheric weather transitions.
   * If volume is near zero, audio is faded out and stopped.
   * If volume increases, audio is started and gain is smoothly interpolated.
   */
  public setRainVolume(volume: number) {
    if (!this.ctx || this.isMuted) return;
    const clamped = Math.max(0, Math.min(1, volume));

    if (clamped > 0.02 && !this.isRainPlaying) {
      this.setRainAudio(true);
    }

    if (this.rainGain && this.isRainPlaying) {
      const targetGain = 0.07 * clamped;
      try {
        this.rainGain.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.25);
      } catch {}
    }

    if (clamped <= 0.02 && this.isRainPlaying) {
      this.setRainAudio(false);
    }
  }

  private snowNoiseSource: AudioBufferSourceNode | null = null;
  private snowGain: GainNode | null = null;
  private isSnowAudioPlaying: boolean = false;
  private lastFootstepSoundMs: number = 0;

  /**
   * Subtle acoustic hush / soft wintry breeze during snowfall & blizzard.
   */
  public setSnowAmbientVolume(snowWeight: number, blizzardWeight: number = 0) {
    if (!this.ctx || this.isMuted) return;
    const level = Math.max(0, Math.min(1, snowWeight * 0.45 + blizzardWeight * 0.55));
    if (level > 0.04 && !this.isSnowAudioPlaying) {
      try {
        const bufferSize = this.ctx.sampleRate * 2;
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        let last = 0;
        for (let i = 0; i < bufferSize; i++) {
          // Soft brown/pinkish wintry air hush
          last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04;
          data[i] = last * 1.4;
        }
        this.snowNoiseSource = this.ctx.createBufferSource();
        this.snowNoiseSource.buffer = buffer;
        this.snowNoiseSource.loop = true;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(340 + blizzardWeight * 280, this.ctx.currentTime);
        filter.Q.setValueAtTime(0.8, this.ctx.currentTime);

        this.snowGain = this.ctx.createGain();
        this.snowGain.gain.setValueAtTime(0.001, this.ctx.currentTime);

        this.snowNoiseSource.connect(filter);
        filter.connect(this.snowGain);
        this.snowGain.connect(this.ctx.destination);
        this.snowNoiseSource.start();
        this.isSnowAudioPlaying = true;
      } catch {}
    }

    if (this.snowGain && this.isSnowAudioPlaying) {
      const targetGain = 0.055 * level;
      try {
        this.snowGain.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.35);
      } catch {}
    }

    if (level <= 0.04 && this.isSnowAudioPlaying) {
      try {
        if (this.snowGain) {
          this.snowGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.25);
        }
        setTimeout(() => {
          if (this.snowNoiseSource) {
            try { this.snowNoiseSource.stop(); this.snowNoiseSource.disconnect(); } catch {}
            this.snowNoiseSource = null;
          }
          this.isSnowAudioPlaying = false;
        }, 280);
      } catch {
        this.isSnowAudioPlaying = false;
      }
    }
  }

  /**
   * Procedural snow crunch footstep: crisp crystalline squeak in cold frost (<-3°C),
   * softer damp slush squelch near 0..+2°C.
   */
  public playSnowFootstep(tempC: number = -2, isSprinting: boolean = false, isSlush: boolean = false) {
    if (!this.ctx || this.isMuted) return;
    const nowMs = performance.now();
    const minInterval = isSprinting ? 230 : 370;
    if (nowMs - this.lastFootstepSoundMs < minInterval) return;
    this.lastFootstepSoundMs = nowMs;

    try {
      const now = this.ctx.currentTime;
      const dur = isSlush ? 0.14 : (isSprinting ? 0.11 : 0.15);
      const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        // Granular double-compression envelope (heel strike + ball compression)
        const env = Math.sin(t * Math.PI) * (0.65 + 0.35 * Math.sin(t * Math.PI * 5.0));
        const grit = (Math.random() * 2 - 1);
        ch[i] = grit * env;
      }

      const src = this.ctx.createBufferSource();
      src.buffer = buf;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      // Cold dry snow crunches at higher crystalline frequencies; slush is lower & wetter
      const crispFreq = isSlush
        ? 950 + Math.random() * 250
        : Math.min(3400, Math.max(1400, 1750 - tempC * 120)) + (Math.random() * 320 - 160);
      bp.frequency.setValueAtTime(crispFreq, now);
      bp.Q.setValueAtTime(isSlush ? 1.1 : 1.9, now);

      const gain = this.ctx.createGain();
      const vol = (isSprinting ? 0.065 : 0.042) * (isSlush ? 0.9 : 1.0);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now);
    } catch {}
  }

  /**
   * Procedural wet pavement / shallow puddle footstep splash.
   */
  public playWetFootstep(isPuddle: boolean = false, isSprinting: boolean = false) {
    if (!this.ctx || this.isMuted) return;
    const nowMs = performance.now();
    const minInterval = isSprinting ? 230 : 370;
    if (nowMs - this.lastFootstepSoundMs < minInterval) return;
    this.lastFootstepSoundMs = nowMs;

    try {
      const now = this.ctx.currentTime;
      const dur = isPuddle ? 0.16 : 0.09;
      const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        const env = Math.pow(1 - t, 1.8);
        ch[i] = (Math.random() * 2 - 1) * env;
      }

      const src = this.ctx.createBufferSource();
      src.buffer = buf;

      const hp = this.ctx.createBiquadFilter();
      hp.type = 'bandpass';
      hp.frequency.setValueAtTime(isPuddle ? 1500 + Math.random() * 500 : 2100 + Math.random() * 400, now);
      hp.Q.setValueAtTime(isPuddle ? 0.85 : 1.4, now);

      const gain = this.ctx.createGain();
      const vol = (isPuddle ? 0.068 : 0.030) * (isSprinting ? 1.25 : 1.0);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      src.connect(hp);
      hp.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now);
    } catch {}
  }

  /**
   * Procedural footstep across asphalt, concrete, gravel, sand, dirt, grass, and mud.
   */
  public playDryFootstep(surfaceType: string = 'asphalt', isSprinting: boolean = false, speedRatio: number = 1.0) {
    if (!this.ctx || this.isMuted) return;
    const nowMs = performance.now();
    const minInterval = isSprinting ? 210 : 340;
    if (nowMs - this.lastFootstepSoundMs < minInterval) return;
    this.lastFootstepSoundMs = nowMs;

    try {
      const now = this.ctx.currentTime;
      const clampedRatio = Math.max(0.3, Math.min(1.6, speedRatio));
      const isSoftSurface = surfaceType === 'grass' || surfaceType === 'dirt_road' || surfaceType === 'mud' || surfaceType === 'sand';
      const isGravel = surfaceType === 'gravel_road' || surfaceType === 'gravel';
      const dur = isGravel ? 0.12 : (isSoftSurface ? 0.105 : 0.068);
      const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = buf.getChannelData(0);

      for (let i = 0; i < len; i++) {
        const t = i / len;
        if (isGravel) {
          const grit = Math.sin(t * Math.PI) * (0.55 + 0.45 * Math.sin(t * Math.PI * 9.0));
          ch[i] = (Math.random() * 2 - 1) * grit;
        } else if (surfaceType === 'sand') {
          const env = Math.sin(t * Math.PI) * Math.pow(1 - t, 0.9);
          ch[i] = (Math.random() * 2 - 1) * env;
        } else if (surfaceType === 'mud') {
          const env = Math.pow(1 - t, 1.4) * (0.7 + 0.3 * Math.sin(t * Math.PI * 4));
          ch[i] = (Math.random() * 2 - 1) * env;
        } else {
          // Heel-toe sole contact impulse
          const env = Math.pow(1 - t, 2.3);
          ch[i] = (Math.random() * 2 - 1) * env;
        }
      }

      const src = this.ctx.createBufferSource();
      src.buffer = buf;

      const filter = this.ctx.createBiquadFilter();
      filter.type = isSoftSurface ? 'lowpass' : 'bandpass';
      if (isGravel) {
        filter.frequency.setValueAtTime(1950 + Math.random() * 450, now);
        filter.Q.setValueAtTime(1.15, now);
      } else if (surfaceType === 'sand') {
        filter.frequency.setValueAtTime(1400 + Math.random() * 350, now);
      } else if (surfaceType === 'mud') {
        filter.frequency.setValueAtTime(520 + Math.random() * 140, now);
      } else if (surfaceType === 'grass' || surfaceType === 'dirt_road') {
        filter.frequency.setValueAtTime(780 + Math.random() * 220, now);
      } else if (surfaceType === 'indoor') {
        filter.frequency.setValueAtTime(640 + Math.random() * 180, now);
        filter.Q.setValueAtTime(1.3, now);
      } else {
        // Asphalt / concrete crisp sole tap
        filter.frequency.setValueAtTime(920 + Math.random() * 260, now);
        filter.Q.setValueAtTime(1.1, now);
      }

      const gain = this.ctx.createGain();
      const baseVol = isGravel ? 0.038 : (isSoftSurface ? 0.028 : 0.025);
      const vol = baseVol * (isSprinting ? 1.32 : 0.92) * Math.min(1.25, 0.6 + clampedRatio * 0.4);
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now);

      // Subtle low-end heel thud on hard surfaces (asphalt / concrete / indoor wood)
      if (!isSoftSurface && !isGravel) {
        const thudOsc = this.ctx.createOscillator();
        const thudGain = this.ctx.createGain();
        thudOsc.type = 'sine';
        thudOsc.frequency.setValueAtTime(surfaceType === 'indoor' ? 92 : 112, now);
        thudOsc.frequency.exponentialRampToValueAtTime(42, now + 0.055);
        thudGain.gain.setValueAtTime((isSprinting ? 0.032 : 0.018), now);
        thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.058);
        thudOsc.connect(thudGain);
        thudGain.connect(this.ctx.destination);
        thudOsc.start(now);
        thudOsc.stop(now + 0.06);
      }
    } catch {}
  }

  /**
   * Jump push-off audio: fabric rustle + sole push impulse.
   */
  public playJumpTakeoff(carriedWeightKg: number = 0) {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const massRatio = Math.min(1.5, 1.0 + carriedWeightKg / 60);

      // Brief cloth/push burst
      const dur = 0.095;
      const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        ch[i] = (Math.random() * 2 - 1) * Math.sin(t * Math.PI);
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;

      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(750 / massRatio, now);
      bp.frequency.exponentialRampToValueAtTime(1450, now + dur);
      bp.Q.setValueAtTime(0.9, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      src.connect(bp);
      bp.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(now);
    } catch {}
  }

  /**
   * Landing impact audio scaled by impact force and surface type.
   */
  public playJumpLand(impactNorm: number = 0.6, surfaceType: string = 'asphalt', waterDepth: number = 0) {
    if (!this.ctx || this.isMuted) return;
    try {
      const clamped = Math.max(0.2, Math.min(1.5, impactNorm));
      if (waterDepth > 0.03) {
        this.playWetFootstep(true, true);
        return;
      }

      const now = this.ctx.currentTime;
      // Double sole impact (forefoot + heel compression)
      const osc = this.ctx.createOscillator();
      const oscGain = this.ctx.createGain();
      osc.type = 'triangle';
      const baseHz = (surfaceType === 'asphalt' || surfaceType === 'concrete' || surfaceType === 'indoor') ? 105 : 78;
      osc.frequency.setValueAtTime(baseHz, now);
      osc.frequency.exponentialRampToValueAtTime(34, now + 0.11);
      oscGain.gain.setValueAtTime(0.065 * clamped, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      osc.connect(oscGain);
      oscGain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.125);

      const dur = 0.13;
      const len = Math.max(1, Math.floor(this.ctx.sampleRate * dur));
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        ch[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 1.9);
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;

      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(surfaceType === 'gravel_road' ? 2200 : 1200, now);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.055 * clamped, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

      src.connect(lp);
      lp.connect(nGain);
      nGain.connect(this.ctx.destination);
      src.start(now);
    } catch {}
  }

  public playThunder() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(65, now);
      osc.frequency.exponentialRampToValueAtTime(15, now + 1.3);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(160, now);

      gain.gain.setValueAtTime(0.38, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.6);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + 1.7);
    } catch {}
  }

  // --- HYDRANT WATER FOUNTAIN SPRAY ---
  public playWaterSpray() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.4);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.4;
      }

      const src = this.ctx.createBufferSource();
      src.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2200, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);

      src.start(now);
    } catch {}
  }

  // --- PROP BREAK / SHATTER SOUND ---
  public playPropBreak(type: string) {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      const isMetal = type === 'hydrant' || type === 'trash_can' || type === 'dumpster' || type === 'bollard' || type === 'lamp_highway' || type === 'street_lamp' || type === 'cctv_pole';
      const isGlass = type === 'bus_stop' || type === 'traffic_light' || type === 'lamp' || type === 'kiosk' || type === 'cctv_pole';
      const isWood = type === 'bench';

      osc.type = isMetal ? 'square' : (isWood ? 'sawtooth' : 'triangle');
      const startFreq = isMetal ? 290 : (isWood ? 170 : 440);
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(35, now + 0.18);

      gain.gain.setValueAtTime(0.28, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + 0.22);

      if (isGlass) {
        const noise = this.ctx.createOscillator();
        const noiseGain = this.ctx.createGain();
        noise.type = 'sawtooth';
        noise.frequency.setValueAtTime(1700, now);
        noise.frequency.exponentialRampToValueAtTime(450, now + 0.16);
        noiseGain.gain.setValueAtTime(0.18, now);
        noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        noise.connect(noiseGain);
        noiseGain.connect(this.ctx.destination);
        noise.start(now);
        noise.stop(now + 0.2);
      }
    } catch {}
  }

  // --- MANHOLE COVER RUMBLE / CLANK ---
  public playManholeClank() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(125, now);
      osc.frequency.exponentialRampToValueAtTime(48, now + 0.08);

      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.1);
    } catch {}
  }

  // --- BIRD FLAP ---
  public playBirdFlap() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(1400, now);
      osc.frequency.exponentialRampToValueAtTime(800, now + 0.05);

      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + 0.07);
    } catch {}
  }

  // --- PROCEDURAL BIOLOGICAL ANIMAL VOCALIZATIONS ---
  public playAnimalVocalization(
    species: string,
    mood: 'calm' | 'alert' | 'angry' | 'hurt' = 'calm',
    distanceAtten: number = 1.0
  ) {
    if (!this.ctx || this.isMuted) return;
    const vol = Math.max(0.01, Math.min(1.0, distanceAtten));
    if (vol < 0.03) return;
    try {
      const now = this.ctx.currentTime;

      if (species === 'dog') {
        const barks = mood === 'angry' ? 2 : 1;
        for (let i = 0; i < barks; i++) {
          const t0 = now + i * 0.16;
          const osc = this.ctx.createOscillator();
          const filt = this.ctx.createBiquadFilter();
          const g = this.ctx.createGain();
          osc.type = mood === 'hurt' ? 'sine' : 'sawtooth';
          const baseF = mood === 'hurt' ? 520 : mood === 'angry' ? 210 : 280;
          osc.frequency.setValueAtTime(baseF * (0.9 + Math.random() * 0.2), t0);
          osc.frequency.exponentialRampToValueAtTime(mood === 'hurt' ? 320 : baseF * 0.58, t0 + 0.11);
          filt.type = 'bandpass';
          filt.frequency.setValueAtTime(mood === 'hurt' ? 900 : 620, t0);
          filt.Q.setValueAtTime(2.4, t0);
          g.gain.setValueAtTime(0.001, t0);
          g.gain.linearRampToValueAtTime(0.085 * vol, t0 + 0.015);
          g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.12);
          osc.connect(filt);
          filt.connect(g);
          g.connect(this.ctx.destination);
          osc.start(t0);
          osc.stop(t0 + 0.13);
        }
      } else if (species === 'cat') {
        const osc = this.ctx.createOscillator();
        const filt = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        osc.type = mood === 'angry' ? 'sawtooth' : 'triangle';
        if (mood === 'angry') {
          osc.frequency.setValueAtTime(860, now);
          osc.frequency.exponentialRampToValueAtTime(420, now + 0.19);
        } else if (mood === 'hurt') {
          osc.frequency.setValueAtTime(1180, now);
          osc.frequency.exponentialRampToValueAtTime(580, now + 0.16);
        } else {
          osc.frequency.setValueAtTime(620, now);
          osc.frequency.linearRampToValueAtTime(790, now + 0.09);
          osc.frequency.exponentialRampToValueAtTime(500, now + 0.24);
        }
        filt.type = 'bandpass';
        filt.frequency.setValueAtTime(1150, now);
        filt.Q.setValueAtTime(2.6, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.055 * vol, now + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
        osc.connect(filt);
        filt.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.26);
      } else if (species === 'cow') {
        const osc = this.ctx.createOscillator();
        const filt = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        const f0 = mood === 'hurt' ? 145 : 108 + Math.random() * 18;
        osc.frequency.setValueAtTime(f0 * 0.92, now);
        osc.frequency.linearRampToValueAtTime(f0 * 1.06, now + 0.18);
        osc.frequency.exponentialRampToValueAtTime(f0 * 0.82, now + 0.58);
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(420, now);
        filt.Q.setValueAtTime(3.2, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.09 * vol, now + 0.08);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.62);
        osc.connect(filt);
        filt.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.65);
      } else if (species === 'sheep') {
        const osc = this.ctx.createOscillator();
        const lfo = this.ctx.createOscillator();
        const lfoGain = this.ctx.createGain();
        const filt = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(270 + Math.random() * 35, now);
        osc.frequency.exponentialRampToValueAtTime(220, now + 0.34);
        lfo.frequency.setValueAtTime(17, now);
        lfoGain.gain.setValueAtTime(24, now);
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);
        filt.type = 'bandpass';
        filt.frequency.setValueAtTime(760, now);
        filt.Q.setValueAtTime(2.5, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.065 * vol, now + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
        osc.connect(filt);
        filt.connect(g);
        g.connect(this.ctx.destination);
        lfo.start(now);
        osc.start(now);
        lfo.stop(now + 0.36);
        osc.stop(now + 0.36);
      } else if (species === 'wolf') {
        const osc = this.ctx.createOscillator();
        const filt = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        if (mood === 'angry') {
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(125, now);
          osc.frequency.linearRampToValueAtTime(98, now + 0.28);
          filt.type = 'lowpass';
          filt.frequency.setValueAtTime(380, now);
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(0.09 * vol, now + 0.04);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
          osc.connect(filt);
          filt.connect(g);
          g.connect(this.ctx.destination);
          osc.start(now);
          osc.stop(now + 0.34);
        } else {
          // Distant haunting timber wolf howl
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(260, now);
          osc.frequency.linearRampToValueAtTime(415, now + 0.28);
          osc.frequency.exponentialRampToValueAtTime(295, now + 0.92);
          filt.type = 'bandpass';
          filt.frequency.setValueAtTime(520, now);
          filt.Q.setValueAtTime(2.2, now);
          g.gain.setValueAtTime(0.001, now);
          g.gain.linearRampToValueAtTime(0.055 * vol, now + 0.16);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.96);
          osc.connect(filt);
          filt.connect(g);
          g.connect(this.ctx.destination);
          osc.start(now);
          osc.stop(now + 0.98);
        }
      } else if (species === 'bear' || species === 'wild_boar' || species === 'moose') {
        const osc = this.ctx.createOscillator();
        const filt = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        const f0 = species === 'bear' ? 82 : species === 'moose' ? 96 : 138;
        const dur = species === 'bear' ? 0.42 : 0.22;
        osc.frequency.setValueAtTime(f0 * (mood === 'angry' ? 1.15 : 0.95), now);
        osc.frequency.exponentialRampToValueAtTime(f0 * 0.62, now + dur);
        filt.type = 'lowpass';
        filt.frequency.setValueAtTime(species === 'bear' ? 310 : 460, now);
        filt.Q.setValueAtTime(2.8, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime((mood === 'angry' ? 0.11 : 0.075) * vol, now + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.04);
        osc.connect(filt);
        filt.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + dur + 0.06);
      } else if (species === 'horse') {
        const osc = this.ctx.createOscillator();
        const filt = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(240, now + 0.34);
        filt.type = 'bandpass';
        filt.frequency.setValueAtTime(840, now);
        filt.Q.setValueAtTime(2.0, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.07 * vol, now + 0.03);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.36);
        osc.connect(filt);
        filt.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.38);
      } else if (species === 'roe_deer' || species === 'fox') {
        const osc = this.ctx.createOscillator();
        const filt = this.ctx.createBiquadFilter();
        const g = this.ctx.createGain();
        osc.type = 'sawtooth';
        const f0 = species === 'fox' ? 680 : 340;
        osc.frequency.setValueAtTime(f0, now);
        osc.frequency.exponentialRampToValueAtTime(f0 * 0.55, now + 0.14);
        filt.type = 'bandpass';
        filt.frequency.setValueAtTime(f0 * 1.4, now);
        filt.Q.setValueAtTime(2.2, now);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.06 * vol, now + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
        osc.connect(filt);
        filt.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.18);
      }
    } catch {}
  }

  // --- ORGANIC VEHICLE-ANIMAL IMPACT THUD ---
  public playAnimalImpact(massKg: number, intensity: number = 0.5) {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const normI = Math.min(1.0, Math.max(0.12, intensity));
      const massFactor = Math.min(1.0, Math.max(0.15, Math.sqrt(massKg / 450)));

      // Deep damped organic thump (distinct from metallic ring)
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      const startFreq = 135 - massFactor * 55;
      osc.frequency.setValueAtTime(startFreq, now);
      osc.frequency.exponentialRampToValueAtTime(24, now + 0.16 + massFactor * 0.1);
      gain.gain.setValueAtTime((0.14 + normI * 0.28) * (0.45 + massFactor * 0.55), now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18 + massFactor * 0.12);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.32);

      // Muffled low-pass brush/impact burst
      const bufLen = Math.floor(this.ctx.sampleRate * 0.14);
      const buf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < bufLen; i++) {
        ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.28));
      }
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(420 + (1 - massFactor) * 380, now);
      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.12 + normI * 0.2, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      src.connect(lp);
      lp.connect(nGain);
      nGain.connect(this.ctx.destination);
      src.start(now);
    } catch {}
  }

  // --- PEDESTRIAN ALERT CHIRP ---
  public playAlert() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(580, now);
      osc.frequency.linearRampToValueAtTime(820, now + 0.08);

      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

      osc.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + 0.13);
    } catch {}
  }

  // --- EATING SOUND ---
  public playEat() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      for (let i = 0; i < 3; i++) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(290 + Math.random() * 100, now + i * 0.08);
        osc.frequency.exponentialRampToValueAtTime(120, now + i * 0.08 + 0.06);

        gain.gain.setValueAtTime(0.14, now + i * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.08 + 0.07);

        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now + i * 0.08);
        osc.stop(now + i * 0.08 + 0.08);
      }
    } catch {}
  }

  // --- DRINKING SOUND ---
  public playDrink() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      for (let i = 0; i < 2; i++) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(460 + i * 85, now + i * 0.14);
        osc.frequency.exponentialRampToValueAtTime(220, now + i * 0.14 + 0.1);

        gain.gain.setValueAtTime(0.16, now + i * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.14 + 0.12);

        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now + i * 0.14);
        osc.stop(now + i * 0.14 + 0.13);
      }
    } catch {}
  }

  // --- ITEM USE / MEDKIT SOUND ---
  public playUseItem() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.linearRampToValueAtTime(780, now + 0.15);

      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.26);
    } catch {}
  }

  // --- CASH REGISTER / PAYMENT SOUND ---
  public playBuySell() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      // High-pitched register bell + coin chime
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(987.77, now); // B5
      osc1.frequency.setValueAtTime(1318.51, now + 0.08); // E6

      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(1975.53, now); // B6

      gain.gain.setValueAtTime(0.2, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(this.ctx.destination);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.42);
      osc2.stop(now + 0.42);
    } catch {}
  }

  // --- TACTILE GEAR SHIFT SOUND ---
  public playGearShift() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      // Mechanical notch click
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(340, now);
      osc.frequency.exponentialRampToValueAtTime(85, now + 0.05);

      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.06);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.07);

      // Follow-up latch tap
      setTimeout(() => {
        if (!this.ctx || this.isMuted) return;
        try {
          const osc2 = this.ctx.createOscillator();
          const gain2 = this.ctx.createGain();
          osc2.type = 'sine';
          osc2.frequency.setValueAtTime(480, this.ctx.currentTime);
          osc2.frequency.exponentialRampToValueAtTime(170, this.ctx.currentTime + 0.04);
          gain2.gain.setValueAtTime(0.09, this.ctx.currentTime);
          gain2.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.05);
          osc2.connect(gain2);
          gain2.connect(this.ctx.destination);
          osc2.start();
          osc2.stop(this.ctx.currentTime + 0.055);
        } catch {}
      }, 35);
    } catch {}
  }

  // --- ENGINE STALL SOUND ---
  public playEngineStall() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(115, now);
      osc.frequency.exponentialRampToValueAtTime(30, now + 0.35);

      gain.gain.setValueAtTime(0.24, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.4);

      setTimeout(() => {
        if (!this.ctx || this.isMuted) return;
        try {
          const osc2 = this.ctx.createOscillator();
          const gain2 = this.ctx.createGain();
          osc2.type = 'triangle';
          osc2.frequency.setValueAtTime(70, this.ctx.currentTime);
          osc2.frequency.exponentialRampToValueAtTime(20, this.ctx.currentTime + 0.22);
          gain2.gain.setValueAtTime(0.18, this.ctx.currentTime);
          gain2.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.25);
          osc2.connect(gain2);
          gain2.connect(this.ctx.destination);
          osc2.start();
          osc2.stop(this.ctx.currentTime + 0.26);
        } catch {}
      }, 70);
    } catch {}
  }

  // --- PICKUP ITEM SOUND (3-note pleasant chime) ---
  public playPickup() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const freqs = [698.46, 880.00, 1046.50]; // F5 -> A5 -> C6
      freqs.forEach((f, i) => {
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + i * 0.04);

        gain.gain.setValueAtTime(0.12, now + i * 0.04);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.04 + 0.12);

        osc.connect(gain);
        gain.connect(this.ctx!.destination);
        osc.start(now + i * 0.04);
        osc.stop(now + i * 0.04 + 0.13);
      });
    } catch {}
  }

  // --- SLEEP / REST CHIME SOUND ---
  public playSleep() {
    if (!this.ctx || this.isMuted) return;
    try {
      const notes = [261.63, 329.63, 392.00, 523.25]; // C major chord
      notes.forEach((freq, idx) => {
        const osc = this.ctx!.createOscillator();
        const gain = this.ctx!.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, this.ctx!.currentTime + idx * 0.12);

        gain.gain.setValueAtTime(0.15, this.ctx!.currentTime + idx * 0.12);
        gain.gain.exponentialRampToValueAtTime(0.001, this.ctx!.currentTime + idx * 0.12 + 1.2);

        osc.connect(gain);
        gain.connect(this.ctx!.destination);
        osc.start(this.ctx!.currentTime + idx * 0.12);
        osc.stop(this.ctx!.currentTime + idx * 0.12 + 1.3);
      });
    } catch {}
  }

  // --- PLAYER HURT SOUND ---
  public playHurt() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(170, now);
      osc.frequency.exponentialRampToValueAtTime(55, now + 0.18);

      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.23);
    } catch {}
  }

  // --- TINNITUS (EAR RINGING) SOUND ---
  public playTinnitus(durationSec: number = 2.5) {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(3850, now);

      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + durationSec);
    } catch {}
  }

  // --- COUGH SOUND ---
  public playCough() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.25);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }
      const whiteNoise = this.ctx.createBufferSource();
      whiteNoise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(450, now);
      filter.Q.setValueAtTime(3.0, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.25, now);
      gain.gain.exponentialRampToValueAtTime(0.01, now + 0.22);

      whiteNoise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);

      whiteNoise.start(now);
    } catch {}
  }

  // --- TEETH CHATTER / SHIVER SOUND ---
  public playShiver() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      for (let i = 0; i < 4; i++) {
        const t = now + i * 0.08 + Math.random() * 0.015;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        const filter = this.ctx.createBiquadFilter();

        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1300 + Math.random() * 300, t);
        osc.frequency.exponentialRampToValueAtTime(700, t + 0.025);

        filter.type = 'highpass';
        filter.frequency.setValueAtTime(650, t);

        gain.gain.setValueAtTime(0.09, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.025);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start(t);
        osc.stop(t + 0.03);
      }
    } catch {}
  }

  // --- TACTILE BUTTON / HUD CLICK ---
  public playButtonPress() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(850, now);
      osc.frequency.exponentialRampToValueAtTime(400, now + 0.035);
      gain.gain.setValueAtTime(0.1, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.04);
    } catch {}
  }

  // --- HYDRAULIC VALVE & CYLINDER HISS (KS-3577 Crane & Outriggers) ---
  public playHydraulicHiss(duration = 0.22) {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const bufferSize = Math.floor(this.ctx.sampleRate * Math.min(0.6, duration));
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = Math.random() * 2 - 1;
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(950, now);
      filter.Q.setValueAtTime(2.2, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.01, now);
      gain.gain.linearRampToValueAtTime(0.08, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      noise.start(now);
      noise.stop(now + duration + 0.02);
    } catch {}
  }

  // --- OUTRIGGER MECHANICAL PAD / LOCK CLANK ---
  public playOutriggerLock() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(140, now);
      osc.frequency.exponentialRampToValueAtTime(45, now + 0.08);

      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.13);
    } catch {}
  }

  // --- CRANE CAB ELECTRIC HORN (Клаксон крановщика) ---
  public playCraneHorn() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc1.type = 'sawtooth';
      osc2.type = 'triangle';
      osc1.frequency.setValueAtTime(320, now);
      osc2.frequency.setValueAtTime(425, now);

      gain.gain.setValueAtTime(0.14, now);
      gain.gain.linearRampToValueAtTime(0.14, now + 0.28);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(this.ctx.destination);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.36);
      osc2.stop(now + 0.36);
    } catch {}
  }

  // --- PAIN GROAN SOUND ---
  public playGroan() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(210, now);
      osc.frequency.linearRampToValueAtTime(110, now + 0.35);

      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.4);
    } catch {}
  }

  // --- HEAVY BREATHING SOUND ---
  public playHeavyBreathing() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.45);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = Math.random() * 2 - 1;
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(300, now);
      filter.frequency.linearRampToValueAtTime(600, now + 0.2);
      filter.frequency.linearRampToValueAtTime(250, now + 0.45);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.01, now);
      gain.gain.linearRampToValueAtTime(0.12, now + 0.2);
      gain.gain.linearRampToValueAtTime(0.001, now + 0.45);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);

      noise.start(now);
    } catch {}
  }

  // --- BREAKDOWN & DAMAGE PROCEDURAL SOUND SYNTHESIS ---

  // 1. ENGINE KNOCKING
  private knockTimer: number = 0;

  public updateEngineKnocking(active: boolean, engineRPM: number = 1000, dt: number = 0.016) {
    if (!this.ctx || this.isMuted || !active || engineRPM <= 0) return;
    
    const knocksPerSec = Math.max(6, Math.min(45, (engineRPM / 60) * 0.8));
    const interval = 1 / knocksPerSec;
    
    this.knockTimer += dt;
    if (this.knockTimer >= interval) {
      this.knockTimer %= interval;
      this.playEngineKnock(engineRPM);
    }
  }

  public playEngineKnock(engineRPM: number = 1000) {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      const filter = this.ctx.createBiquadFilter();

      osc.type = 'triangle';
      const basePitch = 180 + Math.min(250, (engineRPM / 6000) * 200);
      osc.frequency.setValueAtTime(basePitch, now);
      osc.frequency.exponentialRampToValueAtTime(45, now + 0.03);

      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(750, now);
      filter.Q.setValueAtTime(2.5, now);

      gain.gain.setValueAtTime(0.18, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.035);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + 0.04);
    } catch {}
  }

  // 2. OVERHEATING STEAM
  private steamNoiseSource: AudioBufferSourceNode | null = null;
  private steamFilter: BiquadFilterNode | null = null;
  private steamGain: GainNode | null = null;
  private isSteamPlaying: boolean = false;

  public updateOverheatingSteam(active: boolean, intensity: number = 0.5) {
    if (!this.ctx || this.isMuted) return;

    if (active) {
      const targetGain = Math.min(0.25, Math.max(0.03, intensity * 0.22));
      const targetFreq = 1800 + Math.min(800, intensity * 1000);

      if (!this.isSteamPlaying) {
        try {
          const bufferSize = this.ctx.sampleRate * 2;
          const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
          const data = buffer.getChannelData(0);
          for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * 0.7;
          }

          this.steamNoiseSource = this.ctx.createBufferSource();
          this.steamNoiseSource.buffer = buffer;
          this.steamNoiseSource.loop = true;

          this.steamFilter = this.ctx.createBiquadFilter();
          this.steamFilter.type = 'bandpass';
          this.steamFilter.frequency.setValueAtTime(targetFreq, this.ctx.currentTime);
          this.steamFilter.Q.setValueAtTime(2.8, this.ctx.currentTime);

          this.steamGain = this.ctx.createGain();
          this.steamGain.gain.setValueAtTime(targetGain, this.ctx.currentTime);

          this.steamNoiseSource.connect(this.steamFilter);
          this.steamFilter.connect(this.steamGain);
          this.steamGain.connect(this.ctx.destination);

          this.steamNoiseSource.start();
          this.isSteamPlaying = true;
        } catch {}
      } else {
        const now = this.ctx.currentTime;
        if (this.steamGain) this.steamGain.gain.setTargetAtTime(targetGain, now, 0.1);
        if (this.steamFilter) this.steamFilter.frequency.setTargetAtTime(targetFreq, now, 0.1);
      }
    } else if (this.isSteamPlaying) {
      try {
        if (this.steamGain) {
          this.steamGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.12);
        }
        setTimeout(() => {
          if (this.steamNoiseSource) {
            try { this.steamNoiseSource.stop(); this.steamNoiseSource.disconnect(); } catch {}
            this.steamNoiseSource = null;
          }
          this.isSteamPlaying = false;
        }, 150);
      } catch {
        this.isSteamPlaying = false;
      }
    }
  }

  // 3. EXHAUST BACKFIRE / DETONATION
  public playDetonation() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;

      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(30, now + 0.06);

      const waveShaper = this.ctx.createWaveShaper();
      waveShaper.curve = this.getDistortionCurve() as Float32Array<ArrayBuffer>;
      waveShaper.oversample = '4x';

      const bufferSize = Math.floor(this.ctx.sampleRate * 0.08);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.2));
      }
      const noiseSource = this.ctx.createBufferSource();
      noiseSource.buffer = buffer;

      const noiseFilter = this.ctx.createBiquadFilter();
      noiseFilter.type = 'highpass';
      noiseFilter.frequency.setValueAtTime(800, now);

      const mainGain = this.ctx.createGain();
      mainGain.gain.setValueAtTime(0.35, now);
      mainGain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

      osc.connect(waveShaper);
      waveShaper.connect(mainGain);
      noiseSource.connect(noiseFilter);
      noiseFilter.connect(mainGain);

      mainGain.connect(this.ctx.destination);

      osc.start(now);
      osc.stop(now + 0.08);
      noiseSource.start(now);
    } catch {}
  }

  // 3.5 CATASTROPHIC DIESEL RUNAWAY ENGINE EXPLOSION ("КУЛАК ДРУЖБЫ")
  public playEngineExplosion() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;

      // Deep explosive sub-bass punch (low impact boom)
      const subOsc = this.ctx.createOscillator();
      subOsc.type = 'sawtooth';
      subOsc.frequency.setValueAtTime(140, now);
      subOsc.frequency.exponentialRampToValueAtTime(18, now + 0.7);

      const subFilter = this.ctx.createBiquadFilter();
      subFilter.type = 'lowpass';
      subFilter.frequency.setValueAtTime(450, now);
      subFilter.frequency.exponentialRampToValueAtTime(60, now + 0.7);

      const subGain = this.ctx.createGain();
      subGain.gain.setValueAtTime(1.0, now);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.7);

      subOsc.connect(subFilter);
      subFilter.connect(subGain);
      subGain.connect(this.ctx.destination);
      subOsc.start(now);
      subOsc.stop(now + 0.7);

      // High metallic explosion crackle & shrapnel blast
      const bufSize = Math.floor(this.ctx.sampleRate * 0.5);
      const buf = this.ctx.createBuffer(1, bufSize, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < bufSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufSize * 0.15));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buf;

      const noiseFilter = this.ctx.createBiquadFilter();
      noiseFilter.type = 'bandpass';
      noiseFilter.frequency.setValueAtTime(1800, now);
      noiseFilter.Q.setValueAtTime(1.2, now);

      const nGain = this.ctx.createGain();
      nGain.gain.setValueAtTime(0.9, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);

      noise.connect(noiseFilter);
      noiseFilter.connect(nGain);
      nGain.connect(this.ctx.destination);
      noise.start(now);
    } catch {}
  }

  // 4. SCRAPING OF FENDER AGAINST WHEEL
  private rubNoiseSource: AudioBufferSourceNode | null = null;
  private rubFilter: BiquadFilterNode | null = null;
  private rubGain: GainNode | null = null;
  private isRubPlaying: boolean = false;

  public updateWheelRubScrape(rubResistance: number, speed: number) {
    if (!this.ctx || this.isMuted) return;

    const absSpeed = Math.abs(speed);
    const active = rubResistance > 0 && absSpeed > 5;

    if (active) {
      const speedFactor = Math.min(1.0, absSpeed / 120);
      const resistanceFactor = Math.min(1.0, rubResistance / 40);
      const targetGain = Math.min(0.22, 0.04 + speedFactor * resistanceFactor * 0.18);
      const targetFreq = 2200 + speedFactor * 1800;

      if (!this.isRubPlaying) {
        try {
          const bufferSize = this.ctx.sampleRate * 2;
          const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
          const data = buffer.getChannelData(0);
          for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * 0.8;
          }

          this.rubNoiseSource = this.ctx.createBufferSource();
          this.rubNoiseSource.buffer = buffer;
          this.rubNoiseSource.loop = true;

          this.rubFilter = this.ctx.createBiquadFilter();
          this.rubFilter.type = 'bandpass';
          this.rubFilter.frequency.setValueAtTime(targetFreq, this.ctx.currentTime);
          this.rubFilter.Q.setValueAtTime(4.5, this.ctx.currentTime);

          this.rubGain = this.ctx.createGain();
          this.rubGain.gain.setValueAtTime(targetGain, this.ctx.currentTime);

          this.rubNoiseSource.connect(this.rubFilter);
          this.rubFilter.connect(this.rubGain);
          this.rubGain.connect(this.ctx.destination);

          this.rubNoiseSource.start();
          this.isRubPlaying = true;
        } catch {}
      } else {
        const now = this.ctx.currentTime;
        if (this.rubGain) this.rubGain.gain.setTargetAtTime(targetGain, now, 0.08);
        if (this.rubFilter) this.rubFilter.frequency.setTargetAtTime(targetFreq, now, 0.08);
      }
    } else if (this.isRubPlaying) {
      try {
        if (this.rubGain) {
          this.rubGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
        }
        setTimeout(() => {
          if (this.rubNoiseSource) {
            try { this.rubNoiseSource.stop(); this.rubNoiseSource.disconnect(); } catch {}
            this.rubNoiseSource = null;
          }
          this.isRubPlaying = false;
        }, 80);
      } catch {
        this.isRubPlaying = false;
      }
    }
  }

  // 5. ROARING ENGINE FIRE SOUND
  private fireNoiseSource: AudioBufferSourceNode | null = null;
  private fireFilter: BiquadFilterNode | null = null;
  private fireGain: GainNode | null = null;
  private isFirePlaying: boolean = false;
  private fireStopTimer: ReturnType<typeof setTimeout> | null = null;
  /** Fire requests per caller (vehicle physics, cabin heat); the loop runs while any caller wants it. */
  private fireRequests = new Map<string, number>();

  /**
   * Requests or releases the fire loop for one source. Several systems may ask at once:
   * the loudest request wins and the loop only stops when every source has released it.
   */
  public updateEngineFireSound(active: boolean, intensity: number = 1.0, source: string = 'vehicle') {
    if (active) this.fireRequests.set(source, Math.min(1.0, Math.max(0.1, intensity)));
    else this.fireRequests.delete(source);
    this.applyFireSound();
  }

  /** Drops every fire request and fades the loop out (mute, teardown). */
  public clearFireSound() {
    this.fireRequests.clear();
    this.applyFireSound();
  }

  private applyFireSound() {
    if (!this.ctx) return;

    // Muted: never start the loop, but still allow it to be stopped.
    if (this.fireRequests.size > 0 && !this.isMuted) {
      let normIntensity = 0.1;
      for (const v of this.fireRequests.values()) normIntensity = Math.max(normIntensity, v);
      const targetGain = 0.15 + normIntensity * 0.35;
      const targetFreq = 450 + normIntensity * 850;

      if (this.fireStopTimer) {
        clearTimeout(this.fireStopTimer);
        this.fireStopTimer = null;
      }

      if (!this.isFirePlaying) {
        try {
          const bufferSize = this.ctx.sampleRate * 2;
          const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
          const data = buffer.getChannelData(0);
          for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * 0.9;
          }

          this.fireNoiseSource = this.ctx.createBufferSource();
          this.fireNoiseSource.buffer = buffer;
          this.fireNoiseSource.loop = true;

          this.fireFilter = this.ctx.createBiquadFilter();
          this.fireFilter.type = 'lowpass';
          this.fireFilter.frequency.setValueAtTime(targetFreq, this.ctx.currentTime);
          this.fireFilter.Q.setValueAtTime(3.0, this.ctx.currentTime);

          this.fireGain = this.ctx.createGain();
          this.fireGain.gain.setValueAtTime(targetGain, this.ctx.currentTime);

          this.fireNoiseSource.connect(this.fireFilter);
          this.fireFilter.connect(this.fireGain);
          // Through the master bus so the volume slider and mute apply to fire like to the other sounds.
          this.fireGain.connect(this.getOutNode());

          this.fireNoiseSource.start();
          this.isFirePlaying = true;
        } catch {}
      } else if (this.fireFilter && this.fireGain) {
        this.fireFilter.frequency.setTargetAtTime(targetFreq, this.ctx.currentTime, 0.1);
        this.fireGain.gain.setTargetAtTime(targetGain, this.ctx.currentTime, 0.1);
      }
    } else if (this.isFirePlaying && !this.fireStopTimer) {
      try {
        if (this.fireGain) {
          this.fireGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.2);
        }
        this.fireStopTimer = setTimeout(() => {
          this.fireStopTimer = null;
          if (this.fireNoiseSource) {
            try { this.fireNoiseSource.stop(); this.fireNoiseSource.disconnect(); } catch {}
            this.fireNoiseSource = null;
          }
          this.isFirePlaying = false;
        }, 250);
      } catch {
        this.isFirePlaying = false;
      }
    }
  }

  public click() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1200, now);
      osc.frequency.exponentialRampToValueAtTime(600, now + 0.03);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.035);
    } catch {}
  }

  // --- SMARTPHONE SOUND EFFECTS ---
  public playPhoneChime() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      // Dual-tone harmonic glass chime (e.g. C6 -> G6)
      const freqs = [1046.5, 1567.98];
      freqs.forEach((freq, idx) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.08);
        gain.gain.setValueAtTime(0, now);
        gain.gain.setValueAtTime(0.08, now + idx * 0.08);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.08 + 0.25);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now + idx * 0.08);
        osc.stop(now + idx * 0.08 + 0.26);
      });
    } catch {}
  }

  public playPhoneKeypad(digitFreq?: number) {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const f1 = digitFreq || 697;
      const f2 = f1 * 1.63;
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc1.type = 'sine';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(f1, now);
      osc2.frequency.setValueAtTime(f2, now);

      gain.gain.setValueAtTime(0.05, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);

      osc1.connect(gain);
      osc2.connect(gain);
      gain.connect(this.ctx.destination);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.095);
      osc2.stop(now + 0.095);
    } catch {}
  }

  public playCameraShutter() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      // Double click optical shutter simulation
      [0, 0.045].forEach((offset) => {
        if (!this.ctx) return;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(2400, now + offset);
        osc.frequency.exponentialRampToValueAtTime(400, now + offset + 0.025);
        gain.gain.setValueAtTime(0.12, now + offset);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.03);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + 0.035);
      });
    } catch {}
  }

  public playNotificationPing() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(1760, now + 0.08);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.19);
    } catch {}
  }

  public playPaperRustle() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.15);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * 0.15;
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.setValueAtTime(2500, now);
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.08, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      noise.start(now);
    } catch {}
  }

  // --- TOW ROPE & STRAP SOUND EFFECTS ---
  public playRopeTension() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      // Straining nylon strap groaning pitch
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(95, now);
      osc.frequency.exponentialRampToValueAtTime(145, now + 0.15);
      
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(320, now);
      filter.Q.setValueAtTime(4.0, now);

      gain.gain.setValueAtTime(0.06, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.23);
    } catch {}
  }

  public playRopeJerk(intensity: number = 1.0) {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const safeIntensity = Math.min(2.0, Math.max(0.2, intensity));

      // 1. Heavy dynamic low-end thud
      const thudOsc = this.ctx.createOscillator();
      const thudGain = this.ctx.createGain();
      thudOsc.type = 'sine';
      thudOsc.frequency.setValueAtTime(120, now);
      thudOsc.frequency.exponentialRampToValueAtTime(45, now + 0.18);
      thudGain.gain.setValueAtTime(0.22 * safeIntensity, now);
      thudGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      thudOsc.connect(thudGain);
      thudGain.connect(this.ctx.destination);
      thudOsc.start(now);
      thudOsc.stop(now + 0.23);

      // 2. Metallic shackle & hook clank
      const clankOsc = this.ctx.createOscillator();
      const clankGain = this.ctx.createGain();
      clankOsc.type = 'triangle';
      clankOsc.frequency.setValueAtTime(1650, now);
      clankOsc.frequency.exponentialRampToValueAtTime(380, now + 0.09);
      clankGain.gain.setValueAtTime(0.14 * safeIntensity, now);
      clankGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      clankOsc.connect(clankGain);
      clankGain.connect(this.ctx.destination);
      clankOsc.start(now);
      clankOsc.stop(now + 0.13);
    } catch {}
  }

  public playRopeSnap() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      // High energy whip-like rupture crack
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.25);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.04));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1800, now);
      filter.frequency.exponentialRampToValueAtTime(400, now + 0.2);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.35, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      noise.start(now);

      // Metallic recoil ring
      const ringOsc = this.ctx.createOscillator();
      const ringGain = this.ctx.createGain();
      ringOsc.type = 'sine';
      ringOsc.frequency.setValueAtTime(2200, now);
      ringGain.gain.setValueAtTime(0.15, now);
      ringGain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
      ringOsc.connect(ringGain);
      ringGain.connect(this.ctx.destination);
      ringOsc.start(now);
      ringOsc.stop(now + 0.36);
    } catch {}
  }

  // =========================================================================
  // REALISTIC RAILWAY & TRAIN SOUND SYNTHESIZER
  // =========================================================================

  /**
   * Powerful Soviet/RZD Typhon T-9 Locomotive Horn (370 Hz + 440 Hz Major Third)
   */
  public playTrainHorn(duration: number = 1.6, distanceGain: number = 1.0) {
    if (!this.ctx || this.isMuted || distanceGain <= 0.01) return;
    try {
      const now = this.ctx.currentTime;
      const safeDist = Math.max(0, Math.min(1, distanceGain));

      // Main Chord: 370Hz + 440Hz + 660Hz Harmonic
      const freqs = [370, 440, 660];
      const masterGain = this.ctx.createGain();
      masterGain.gain.setValueAtTime(0.001, now);
      masterGain.gain.linearRampToValueAtTime(0.35 * safeDist, now + 0.08);
      masterGain.gain.setValueAtTime(0.35 * safeDist, now + duration - 0.15);
      masterGain.gain.exponentialRampToValueAtTime(0.001, now + duration);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2400, now);

      masterGain.connect(filter);
      filter.connect(this.ctx.destination);

      for (const f of freqs) {
        const osc = this.ctx.createOscillator();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(f, now);
        osc.frequency.linearRampToValueAtTime(f * 1.008, now + duration);
        osc.connect(masterGain);
        osc.start(now);
        osc.stop(now + duration + 0.05);
      }
    } catch {}
  }

  /**
   * Shunting ChME3/TGK2 Locomotive High-Pitch Whistle
   */
  public playTrainShuntWhistle(distanceGain: number = 1.0) {
    if (!this.ctx || this.isMuted || distanceGain <= 0.01) return;
    try {
      const now = this.ctx.currentTime;
      const safeDist = Math.max(0, Math.min(1, distanceGain));
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(880, now);
      osc.frequency.exponentialRampToValueAtTime(920, now + 0.5);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.25 * safeDist, now + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.6);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.65);
    } catch {}
  }

  /**
   * Steel Wheel-on-Rail Joint Click-Clack (Перестук колес на стыках рельсов)
   */
  public playTrainWheelClick(distanceGain: number = 1.0) {
    if (!this.ctx || this.isMuted || distanceGain <= 0.01) return;
    try {
      const now = this.ctx.currentTime;
      const safeDist = Math.max(0, Math.min(1, distanceGain));

      // Click 1 (Leading axle)
      const osc1 = this.ctx.createOscillator();
      const gain1 = this.ctx.createGain();
      osc1.type = 'triangle';
      osc1.frequency.setValueAtTime(120, now);
      osc1.frequency.exponentialRampToValueAtTime(45, now + 0.04);
      gain1.gain.setValueAtTime(0.18 * safeDist, now);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      osc1.connect(gain1);
      gain1.connect(this.ctx.destination);
      osc1.start(now);
      osc1.stop(now + 0.06);

      // Click 2 (Trailing axle 70ms later)
      const osc2 = this.ctx.createOscillator();
      const gain2 = this.ctx.createGain();
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(140, now + 0.065);
      osc2.frequency.exponentialRampToValueAtTime(50, now + 0.105);
      gain2.gain.setValueAtTime(0.001, now);
      gain2.gain.setValueAtTime(0.15 * safeDist, now + 0.065);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.115);
      osc2.connect(gain2);
      gain2.connect(this.ctx.destination);
      osc2.start(now + 0.065);
      osc2.stop(now + 0.125);
    } catch {}
  }

  private trainBrakeBuffer: AudioBuffer | null = null;

  /**
   * Brake Pipe Air Discharge (Пневматический сброс тормозов)
   */
  public playTrainBrakeAir(distanceGain: number = 1.0) {
    if (!this.ctx || this.isMuted || distanceGain <= 0.01) return;
    try {
      const now = this.ctx.currentTime;
      const safeDist = Math.max(0, Math.min(1, distanceGain));

      if (!this.trainBrakeBuffer) {
        const bufferSize = Math.floor(this.ctx.sampleRate * 0.35);
        this.trainBrakeBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = this.trainBrakeBuffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.12));
        }
      }

      const noise = this.ctx.createBufferSource();
      noise.buffer = this.trainBrakeBuffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(1200, now);
      filter.Q.value = 1.2;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.22 * safeDist, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      noise.start(now);
    } catch {}
  }

  /**
   * Railroad Level Crossing Electronic Bell (Звонок переездной сигнализации СП1/СП2)
   */
  public playCrossingBell(distanceGain: number = 1.0) {
    if (!this.ctx || this.isMuted || distanceGain <= 0.01) return;
    try {
      const now = this.ctx.currentTime;
      const safeDist = Math.max(0, Math.min(1, distanceGain));
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1050, now);
      osc.frequency.exponentialRampToValueAtTime(800, now + 0.12);

      gain.gain.setValueAtTime(0.18 * safeDist, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.16);
    } catch {}
  }

  /**
   * Differential Lock Engagement Sound (Механическое / пневматическое включение блокировки дифференциала)
   */
  public playDiffLockEngage(isPneumatic: boolean = false) {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      if (isPneumatic) {
        // 1. Pressurized pneumatic valve discharge hiss ("Пссшш-клац")
        const bufferSize = Math.floor(this.ctx.sampleRate * 0.14);
        const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const output = noiseBuffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          output[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.04));
        }
        const noise = this.ctx.createBufferSource();
        noise.buffer = noiseBuffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.setValueAtTime(2600, now);
        filter.Q.value = 1.4;

        const pGain = this.ctx.createGain();
        pGain.gain.setValueAtTime(0.28, now);
        pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

        noise.connect(filter);
        filter.connect(pGain);
        pGain.connect(this.ctx.destination);
        noise.start(now);
      }

      // 2. Heavy mechanical dog clutch snap into axle splines ("КЛАЦ-ТУК")
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(280, now + 0.02);
      osc.frequency.exponentialRampToValueAtTime(75, now + 0.10);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.setValueAtTime(0.25, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now + 0.02);
      osc.stop(now + 0.13);

      // Deep secondary metallic housing thud
      const subOsc = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(140, now + 0.04);
      subOsc.frequency.exponentialRampToValueAtTime(45, now + 0.12);
      subGain.gain.setValueAtTime(0.22, now + 0.04);
      subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      subOsc.connect(subGain);
      subGain.connect(this.ctx.destination);
      subOsc.start(now + 0.04);
      subOsc.stop(now + 0.15);
    } catch {}
  }

  /**
   * Differential Lock Disengagement Sound (Пружинный щелчок выключения кулачковой муфты)
   */
  public playDiffLockDisengage(isPneumatic: boolean = false) {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      if (isPneumatic) {
        // Quick short air puff
        const bufferSize = Math.floor(this.ctx.sampleRate * 0.08);
        const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const output = noiseBuffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
          output[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.02));
        }
        const noise = this.ctx.createBufferSource();
        noise.buffer = noiseBuffer;
        const filter = this.ctx.createBiquadFilter();
        filter.type = 'highpass';
        filter.frequency.setValueAtTime(1800, now);
        const pGain = this.ctx.createGain();
        pGain.gain.setValueAtTime(0.18, now);
        pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
        noise.connect(filter);
        filter.connect(pGain);
        pGain.connect(this.ctx.destination);
        noise.start(now);
      }

      // Crisp return spring release click
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(520, now);
      osc.frequency.exponentialRampToValueAtTime(190, now + 0.06);
      gain.gain.setValueAtTime(0.15, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.08);
    } catch {}
  }

  /**
   * Mechanical Teeth Grind / Lock Warning (Хруст шлицев при попытке включить на скорости)
   */
  public playDiffLockWarning() {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.linearRampToValueAtTime(280, now + 0.12);
      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    } catch {}
  }

  /**
   * Railway Electro-Mechanical Signaling Relay Click (Срабатывание сигнального реле НМШ / КМШ в релейном шкафу)
   * Authentic transient armature impact and metal relay cabinet enclosure resonance.
   */
  public playRailwayRelayClick(volume: number = 0.3) {
    if (!this.ctx || this.isMuted || volume <= 0.005) return;
    try {
      const now = this.ctx.currentTime;
      const masterVol = Math.min(1.0, Math.max(0.01, volume));

      // 1. Sharp transient armature impact (металлический переброс якоря)
      const noiseLen = 0.025;
      const bufferSize = Math.floor(this.ctx.sampleRate * noiseLen);
      const noiseBuffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = noiseBuffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        output[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.005));
      }
      const noiseSource = this.ctx.createBufferSource();
      noiseSource.buffer = noiseBuffer;

      const bandFilter = this.ctx.createBiquadFilter();
      bandFilter.type = 'bandpass';
      bandFilter.frequency.setValueAtTime(1400 + Math.random() * 300, now);
      bandFilter.Q.setValueAtTime(3.5, now);

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.25 * masterVol, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + noiseLen);

      noiseSource.connect(bandFilter);
      bandFilter.connect(noiseGain);
      noiseGain.connect(this.ctx.destination);
      noiseSource.start(now);

      // 2. Relay core & iron frame resonance clack (резонанс сердечника и ярма реле)
      const osc = this.ctx.createOscillator();
      const oscGain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(680, now);
      osc.frequency.exponentialRampToValueAtTime(260, now + 0.045);

      oscGain.gain.setValueAtTime(0.22 * masterVol, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

      osc.connect(oscGain);
      oscGain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.06);
    } catch {}
  }

  /**
   * Railway Level Crossing Acoustic Alarm Chime (Акустический звонок переездной сигнализации)
   * High-metallic impact with twin bell tone harmonic decay.
   */
  public playLevelCrossingChime(volume: number = 0.3) {
    if (!this.ctx || this.isMuted || volume <= 0.005) return;
    try {
      const now = this.ctx.currentTime;
      const masterVol = Math.min(1.0, Math.max(0.01, volume));

      // Dual harmonic bell strike (основной тон ~880 Hz и обертон ~1760 Hz)
      const osc1 = this.ctx.createOscillator();
      const osc2 = this.ctx.createOscillator();
      const gain1 = this.ctx.createGain();
      const gain2 = this.ctx.createGain();

      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(880, now);
      osc2.type = 'triangle';
      osc2.frequency.setValueAtTime(1760, now);

      gain1.gain.setValueAtTime(0.35 * masterVol, now);
      gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

      gain2.gain.setValueAtTime(0.18 * masterVol, now);
      gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

      osc1.connect(gain1);
      osc2.connect(gain2);
      gain1.connect(this.ctx.destination);
      gain2.connect(this.ctx.destination);

      osc1.start(now);
      osc2.start(now);
      osc1.stop(now + 0.3);
      osc2.stop(now + 0.18);
    } catch {}
  }

  /**
   * Procedural Hydraulic Water Splash Synthesis
   * Dual-band acoustic model: low-frequency mass water displacement thud +
   * high-frequency droplet splatter and cavitation fizz.
   */
  public playWaterSplash(intensity: number = 0.5) {
    if (!this.ctx || this.isMuted || intensity <= 0.02) return;
    try {
      const now = this.ctx.currentTime;
      const pIntensity = Math.min(1.0, Math.max(0.05, intensity));
      const masterVol = this.masterVolume * pIntensity;

      // 1. Low-frequency hydraulic displacement thump (sweep 130 Hz -> 38 Hz)
      const osc = this.ctx.createOscillator();
      const oscGain = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(130, now);
      osc.frequency.exponentialRampToValueAtTime(38, now + 0.18);

      oscGain.gain.setValueAtTime(0.35 * masterVol, now);
      oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

      osc.connect(oscGain);
      oscGain.connect(this.ctx.destination);
      osc.start(now);
      osc.stop(now + 0.24);

      // 2. High-frequency water droplet splatter and aeration roar (filtered noise burst)
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.32);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.08));
      }
      const noiseSource = this.ctx.createBufferSource();
      noiseSource.buffer = buffer;

      const bandFilter = this.ctx.createBiquadFilter();
      bandFilter.type = 'bandpass';
      bandFilter.frequency.setValueAtTime(1800, now);
      bandFilter.frequency.exponentialRampToValueAtTime(650, now + 0.26);
      bandFilter.Q.setValueAtTime(1.8, now);

      const noiseGain = this.ctx.createGain();
      noiseGain.gain.setValueAtTime(0.40 * masterVol, now);
      noiseGain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

      noiseSource.connect(bandFilter);
      bandFilter.connect(noiseGain);
      noiseGain.connect(this.ctx.destination);
      noiseSource.start(now);
    } catch {}
  }

  /**
   * Procedural Water Wading Footstep Synthesis
   * Soft rhythmic water slosh and fluid squelch for wading through shallow river water.
   */
  public playWadingStep(volume: number = 0.35) {
    if (!this.ctx || this.isMuted || volume <= 0.02) return;
    try {
      const now = this.ctx.currentTime;
      const masterVol = this.masterVolume * Math.min(1.0, Math.max(0.05, volume));

      const bufferSize = Math.floor(this.ctx.sampleRate * 0.16);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.045));
      }
      const noiseSource = this.ctx.createBufferSource();
      noiseSource.buffer = buffer;

      const lowFilter = this.ctx.createBiquadFilter();
      lowFilter.type = 'lowpass';
      lowFilter.frequency.setValueAtTime(850, now);
      lowFilter.frequency.exponentialRampToValueAtTime(320, now + 0.14);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.28 * masterVol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);

      noiseSource.connect(lowFilter);
      lowFilter.connect(gain);
      gain.connect(this.ctx.destination);
      noiseSource.start(now);
    } catch {}
  }

  /**
   * Procedural High-Velocity Water Spray Hiss (Tire roostertails cutting through river water)
   */
  public playWaterRoosterTail(intensity: number = 0.4) {
    if (!this.ctx || this.isMuted || intensity <= 0.05) return;
    try {
      const now = this.ctx.currentTime;
      const masterVol = this.masterVolume * Math.min(1.0, Math.max(0.05, intensity));

      const bufferSize = Math.floor(this.ctx.sampleRate * 0.22);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.09));
      }
      const noiseSource = this.ctx.createBufferSource();
      noiseSource.buffer = buffer;

      const highFilter = this.ctx.createBiquadFilter();
      highFilter.type = 'highpass';
      highFilter.frequency.setValueAtTime(1200, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.22 * masterVol, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

      noiseSource.connect(highFilter);
      highFilter.connect(gain);
      gain.connect(this.ctx.destination);
      noiseSource.start(now);
    } catch {}
  }

  // =========================================================================
  // PROCEDURAL 3D FOREST SOUNDSCAPE SYNTHESIZER
  // =========================================================================
  private forestWindSource: AudioBufferSourceNode | null = null;
  private forestWindFilter: BiquadFilterNode | null = null;
  private forestWindGain: GainNode | null = null;
  private forestLeafSource: AudioBufferSourceNode | null = null;
  private forestLeafFilter: BiquadFilterNode | null = null;
  private forestLeafGain: GainNode | null = null;
  private isForestAmbiancePlaying: boolean = false;
  private forestBirdTimer: number = 1.8;
  private forestCuckooTimer: number = 9.5;
  private forestWoodpeckerTimer: number = 6.2;
  private forestOwlTimer: number = 8.0;
  private forestCricketTimer: number = 0.45;
  private forestStepTwigTimer: number = 0.35;

  public stopForestAmbiance() {
    if (!this.isForestAmbiancePlaying) return;
    try {
      if (this.forestWindGain && this.ctx) {
        this.forestWindGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
      }
      if (this.forestLeafGain && this.ctx) {
        this.forestLeafGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.15);
      }
      if (this.forestWindSource) {
        try { this.forestWindSource.stop(); this.forestWindSource.disconnect(); } catch {}
        this.forestWindSource = null;
      }
      if (this.forestLeafSource) {
        try { this.forestLeafSource.stop(); this.forestLeafSource.disconnect(); } catch {}
        this.forestLeafSource = null;
      }
    } catch {}
    this.isForestAmbiancePlaying = false;
  }

  /**
   * Updates continuous 3D woodland acoustic ambiance based on local tree density,
   * atmospheric wind speed, time of day, season, and underfoot player movement.
   */
  public updateForestAmbiance(
    forestDensity: number,
    windSpeed: number,
    timeHour: number,
    season: string,
    isWet: boolean,
    isPlayerWalkingInForest: boolean,
    dt: number
  ) {
    if (!this.ctx || this.isMuted) {
      if (this.isForestAmbiancePlaying) this.stopForestAmbiance();
      return;
    }

    const clampedDensity = Math.max(0, Math.min(1, forestDensity));
    const safeDt = Math.min(0.1, Math.max(0.001, dt || 0.016));

    if (clampedDensity > 0.06) {
      const now = this.ctx.currentTime;
      const windNorm = Math.max(0.15, Math.min(2.2, windSpeed / 40));
      // Pine crown low-mid sighing (bandpass ~380-680 Hz)
      const pineTargetFreq = 340 + windNorm * 210 + Math.sin(now * 0.7) * 55;
      const pineTargetGain = Math.min(0.16, clampedDensity * (0.045 + windNorm * 0.045)) * this.masterVolume;

      // Birch/broadleaf high-frequency rustle (bandpass ~1800-3200 Hz, softer in winter)
      const leafSeasonMult = season === 'winter' ? 0.25 : 1.0;
      const leafTargetFreq = 1950 + windNorm * 650 + Math.cos(now * 1.1) * 180;
      const leafTargetGain = Math.min(0.11, clampedDensity * (0.028 + windNorm * 0.036) * leafSeasonMult) * this.masterVolume;

      if (!this.isForestAmbiancePlaying) {
        try {
          const bufferSize = this.ctx.sampleRate * 3;
          const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
          const data = buffer.getChannelData(0);
          let b0 = 0, b1 = 0, b2 = 0;
          for (let i = 0; i < bufferSize; i++) {
            const white = Math.random() * 2 - 1;
            b0 = 0.997 * b0 + white * 0.029;
            b1 = 0.985 * b1 + white * 0.032;
            b2 = 0.950 * b2 + white * 0.048;
            data[i] = (b0 + b1 + b2 + white * 0.08) * 0.35;
          }

          const outNode = this.getOutNode();

          this.forestWindSource = this.ctx.createBufferSource();
          this.forestWindSource.buffer = buffer;
          this.forestWindSource.loop = true;

          this.forestWindFilter = this.ctx.createBiquadFilter();
          this.forestWindFilter.type = 'bandpass';
          this.forestWindFilter.frequency.setValueAtTime(pineTargetFreq, now);
          this.forestWindFilter.Q.setValueAtTime(1.8, now);

          this.forestWindGain = this.ctx.createGain();
          this.forestWindGain.gain.setValueAtTime(0.001, now);
          this.forestWindGain.gain.setTargetAtTime(pineTargetGain, now, 0.35);

          this.forestWindSource.connect(this.forestWindFilter);
          this.forestWindFilter.connect(this.forestWindGain);
          this.forestWindGain.connect(outNode);
          this.forestWindSource.start(now);

          // Leaf rustle layer
          this.forestLeafSource = this.ctx.createBufferSource();
          this.forestLeafSource.buffer = buffer;
          this.forestLeafSource.loop = true;

          this.forestLeafFilter = this.ctx.createBiquadFilter();
          this.forestLeafFilter.type = 'bandpass';
          this.forestLeafFilter.frequency.setValueAtTime(leafTargetFreq, now);
          this.forestLeafFilter.Q.setValueAtTime(1.2, now);

          this.forestLeafGain = this.ctx.createGain();
          this.forestLeafGain.gain.setValueAtTime(0.001, now);
          this.forestLeafGain.gain.setTargetAtTime(leafTargetGain, now, 0.35);

          this.forestLeafSource.connect(this.forestLeafFilter);
          this.forestLeafFilter.connect(this.forestLeafGain);
          this.forestLeafGain.connect(outNode);
          this.forestLeafSource.start(now);

          this.isForestAmbiancePlaying = true;
        } catch {}
      } else {
        if (this.forestWindFilter && this.forestWindGain) {
          this.forestWindFilter.frequency.setTargetAtTime(pineTargetFreq, now, 0.2);
          this.forestWindGain.gain.setTargetAtTime(pineTargetGain, now, 0.25);
        }
        if (this.forestLeafFilter && this.forestLeafGain) {
          this.forestLeafFilter.frequency.setTargetAtTime(leafTargetFreq, now, 0.2);
          this.forestLeafGain.gain.setTargetAtTime(leafTargetGain, now, 0.25);
        }
      }

      // --- PROCEDURAL WOODLAND BIO-ACOUSTICS ---
      const isDaytime = timeHour >= 5.0 && timeHour <= 20.5;
      const isDawnChorus = timeHour >= 5.0 && timeHour <= 9.5;
      // A handful of street trees must not turn a city into a forest: wildlife calls need real woodland
      // (wind and leaf rustle above still follow the lower density threshold).
      const hasWoodland = clampedDensity >= 0.42;

      if (!hasWoodland) {
        // no animal calls
      } else if (isDaytime && !isWet) {
        // 1. Songbird melodic warbles (chaffinch, titmouse, thrush)
        this.forestBirdTimer -= safeDt * (isDawnChorus ? 1.5 : 1.0) * (0.6 + clampedDensity * 0.8);
        if (this.forestBirdTimer <= 0) {
          this.forestBirdTimer = (season === 'winter' ? 9.0 : 4.5) + Math.random() * 8.0;
          this.playForestBirdsongWarble(clampedDensity * (0.45 + Math.random() * 0.55));
        }

        // 2. Distant woodland cuckoo ("ку-ку") in spring & summer
        if (season === 'spring' || season === 'summer') {
          this.forestCuckooTimer -= safeDt * clampedDensity;
          if (this.forestCuckooTimer <= 0) {
            this.forestCuckooTimer = 14.0 + Math.random() * 18.0;
            this.playCuckooCall(clampedDensity * (0.35 + Math.random() * 0.45));
          }
        }

        // 3. Woodpecker hollow trunk drumming ("д-д-д-д-д")
        if (clampedDensity > 0.22) {
          this.forestWoodpeckerTimer -= safeDt * clampedDensity;
          if (this.forestWoodpeckerTimer <= 0) {
            this.forestWoodpeckerTimer = 11.0 + Math.random() * 16.0;
            this.playWoodpeckerDrumming(clampedDensity * (0.4 + Math.random() * 0.5));
          }
        }
      } else if (!isDaytime) {
        // 4. Nighttime Eurasian Eagle-Owl / Tawny Owl hollow hoot ("у-хуу")
        this.forestOwlTimer -= safeDt * clampedDensity;
        if (this.forestOwlTimer <= 0) {
          this.forestOwlTimer = 12.0 + Math.random() * 18.0;
          this.playOwlHoot(clampedDensity * (0.45 + Math.random() * 0.45));
        }

        // 5. Warm-season forest glade crickets
        if ((season === 'summer' || season === 'autumn') && !isWet) {
          this.forestCricketTimer -= safeDt;
          if (this.forestCricketTimer <= 0) {
            this.forestCricketTimer = 0.8 + Math.random() * 1.4;
            this.playCricketChirp(clampedDensity * 0.35);
          }
        }
      }

      // 6. Crisp dry twig snaps & fern rustle under player boots when walking in forest
      if (isPlayerWalkingInForest) {
        this.forestStepTwigTimer -= safeDt;
        if (this.forestStepTwigTimer <= 0) {
          this.forestStepTwigTimer = 0.42 + Math.random() * 0.55;
          this.playForestTwigSnap(Math.min(1.0, 0.45 + clampedDensity * 0.55));
        }
      }
    } else if (this.isForestAmbiancePlaying) {
      this.stopForestAmbiance();
    }
  }

  /**
   * One bird note: a gliding sine with a quiet 2nd harmonic (so it is not a pure beep), optional vibrato,
   * a soft attack and a high-cut, placed at a fixed stereo position so the singer has a direction.
   */
  private birdNote(
    t0: number, f0: number, f1: number, dur: number, vol: number, pan: number,
    vibHz: number = 0, vibDepth: number = 0, harmonic: number = 0.22
  ) {
    if (!this.ctx) return;
    const ctx = this.ctx;
    const out = this.getOutNode();
    const osc = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const env = ctx.createGain();
    const h = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    osc.type = 'sine';
    osc2.type = 'sine';
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(200, f1), t0 + dur);
    osc2.frequency.setValueAtTime(f0 * 2, t0);
    osc2.frequency.exponentialRampToValueAtTime(Math.max(400, f1 * 2), t0 + dur);
    h.gain.value = harmonic;
    lp.type = 'lowpass';
    lp.frequency.value = 7200;

    const attack = Math.min(0.012, dur * 0.3);
    env.gain.setValueAtTime(0.0001, t0);
    env.gain.linearRampToValueAtTime(vol, t0 + attack);
    env.gain.setValueAtTime(vol, t0 + Math.max(attack, dur * 0.45));
    env.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);

    let lfo: OscillatorNode | null = null;
    if (vibHz > 0 && vibDepth > 0) {
      lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      lfo.frequency.value = vibHz;
      lfoGain.gain.value = vibDepth;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);
      lfo.start(t0);
      lfo.stop(t0 + dur + 0.02);
    }

    osc.connect(env);
    osc2.connect(h);
    h.connect(env);
    env.connect(lp);
    if (typeof ctx.createStereoPanner === 'function') {
      const sp = ctx.createStereoPanner();
      sp.pan.value = pan;
      lp.connect(sp);
      sp.connect(out);
    } else {
      lp.connect(out);
    }
    osc.start(t0);
    osc2.start(t0);
    osc.stop(t0 + dur + 0.02);
    osc2.stop(t0 + dur + 0.02);
  }

  /** A distinct woodland bird phrase: great tit, chaffinch, thrush or sparrow, chosen at random. */
  private playForestBirdsongWarble(intensity: number = 0.6) {
    if (!this.ctx || this.isMuted || intensity <= 0.05) return;
    try {
      const now = this.ctx.currentTime + 0.02;
      const vol = Math.min(0.1, 0.075 * intensity * this.masterVolume);
      const pan = (Math.random() * 2 - 1) * 0.8;
      const r = Math.random();

      if (r < 0.3) {
        // Great tit: bright two-note "ци-ци-бе" repeated, the second note lower
        const reps = 3 + Math.floor(Math.random() * 3);
        const hi = 4300 + Math.random() * 500;
        for (let k = 0; k < reps; k++) {
          const t = now + k * (0.31 + Math.random() * 0.03);
          this.birdNote(t, hi * 1.06, hi * 0.97, 0.085, vol, pan, 0, 0, 0.18);
          this.birdNote(t + 0.115, hi * 0.78, hi * 0.74, 0.1, vol * 0.9, pan, 0, 0, 0.18);
        }
      } else if (r < 0.55) {
        // Chaffinch: a falling rattle that slows down, closed with a rising flourish
        const n = 9 + Math.floor(Math.random() * 4);
        let t = now;
        let f = 5200 + Math.random() * 400;
        let gap = 0.07;
        for (let k = 0; k < n; k++) {
          this.birdNote(t, f, f * 0.93, 0.05, vol * (0.8 + 0.2 * (1 - k / n)), pan, 0, 0, 0.15);
          t += gap;
          gap *= 1.07;
          f *= 0.965;
        }
        this.birdNote(t + 0.03, 3700, 5100, 0.13, vol, pan, 0, 0, 0.2);
      } else if (r < 0.8) {
        // Thrush: slow, fluty, legato phrases with vibrato
        const n = 3 + Math.floor(Math.random() * 3);
        let t = now;
        let f = 1700 + Math.random() * 700;
        for (let k = 0; k < n; k++) {
          const dur = 0.18 + Math.random() * 0.16;
          const nf = Math.max(1300, Math.min(3000, f * (0.78 + Math.random() * 0.5)));
          this.birdNote(t, f, nf, dur, vol * 1.15, pan, 5 + Math.random() * 3, 18 + Math.random() * 14, 0.12);
          t += dur + 0.05 + Math.random() * 0.1;
          f = nf;
        }
      } else {
        // Sparrow: a few quick uneven "чирик" bursts
        const bursts = 2 + Math.floor(Math.random() * 3);
        let t = now;
        for (let b = 0; b < bursts; b++) {
          const parts = 2 + Math.floor(Math.random() * 3);
          for (let k = 0; k < parts; k++) {
            const f = 2900 + Math.random() * 1500;
            this.birdNote(t, f, f * (0.85 + Math.random() * 0.4), 0.032 + Math.random() * 0.02, vol * 0.9, pan, 0, 0, 0.3);
            t += 0.045 + Math.random() * 0.02;
          }
          t += 0.14 + Math.random() * 0.25;
        }
      }
    } catch {}
  }

  private playCuckooCall(intensity: number = 0.5) {
    if (!this.ctx || this.isMuted || intensity <= 0.05) return;
    try {
      const now = this.ctx.currentTime;
      const vol = Math.min(0.09, 0.065 * intensity * this.masterVolume);
      const outNode = this.getOutNode();
      // Classic minor/major third descending two-note call: ~660 Hz ("ку-") -> ~528 Hz ("-ку")
      const notes = [
        { freq: 659.25, offset: 0, dur: 0.16 },
        { freq: 523.25, offset: 0.28, dur: 0.24 }
      ];
      for (const n of notes) {
        const t0 = now + n.offset;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.freq, t0);
        osc.frequency.exponentialRampToValueAtTime(n.freq * 0.985, t0 + n.dur);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(vol, t0 + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + n.dur);
        osc.connect(gain);
        gain.connect(outNode);
        osc.start(t0);
        osc.stop(t0 + n.dur + 0.01);
      }
    } catch {}
  }

  private playWoodpeckerDrumming(intensity: number = 0.5) {
    if (!this.ctx || this.isMuted || intensity <= 0.05) return;
    try {
      const now = this.ctx.currentTime;
      const vol = Math.min(0.11, 0.08 * intensity * this.masterVolume);
      const outNode = this.getOutNode();
      const taps = 7 + Math.floor(Math.random() * 5);
      const tapInterval = 0.052; // ~19 Hz rapid hollow trunk resonance
      const trunkPitch = 460 + Math.random() * 140;

      for (let i = 0; i < taps; i++) {
        const t0 = now + i * tapInterval;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(trunkPitch * (1.05 - i * 0.006), t0);
        osc.frequency.exponentialRampToValueAtTime(160, t0 + 0.028);

        const tapEnv = vol * (1 - (i / taps) * 0.35);
        gain.gain.setValueAtTime(tapEnv, t0);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.032);

        osc.connect(gain);
        gain.connect(outNode);
        osc.start(t0);
        osc.stop(t0 + 0.035);
      }
    } catch {}
  }

  private playOwlHoot(intensity: number = 0.5) {
    if (!this.ctx || this.isMuted || intensity <= 0.05) return;
    try {
      const now = this.ctx.currentTime;
      const vol = Math.min(0.10, 0.075 * intensity * this.masterVolume);
      const outNode = this.getOutNode();
      // Deep resonant hollow hoot: short "у-" followed by drawn-out vibrato "хууу"
      const phrases = [
        { f0: 360, f1: 340, offset: 0, dur: 0.22 },
        { f0: 345, f1: 295, offset: 0.42, dur: 0.65 }
      ];
      for (const p of phrases) {
        const t0 = now + p.offset;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(p.f0, t0);
        osc.frequency.exponentialRampToValueAtTime(p.f1, t0 + p.dur);

        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(vol, t0 + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + p.dur);

        osc.connect(gain);
        gain.connect(outNode);
        osc.start(t0);
        osc.stop(t0 + p.dur + 0.02);
      }
    } catch {}
  }

  private playCricketChirp(intensity: number = 0.35) {
    if (!this.ctx || this.isMuted || intensity <= 0.03) return;
    try {
      const now = this.ctx.currentTime;
      const vol = Math.min(0.05, 0.035 * intensity * this.masterVolume);
      const outNode = this.getOutNode();
      for (let pulse = 0; pulse < 3; pulse++) {
        const t0 = now + pulse * 0.045;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(4150 + (pulse % 2) * 120, t0);
        gain.gain.setValueAtTime(0.0001, t0);
        gain.gain.linearRampToValueAtTime(vol, t0 + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.032);
        osc.connect(gain);
        gain.connect(outNode);
        osc.start(t0);
        osc.stop(t0 + 0.036);
      }
    } catch {}
  }

  private playForestTwigSnap(intensity: number = 0.6) {
    if (!this.ctx || this.isMuted || intensity <= 0.05) return;
    try {
      const now = this.ctx.currentTime;
      const vol = Math.min(0.11, 0.075 * intensity * this.masterVolume);
      const outNode = this.getOutNode();

      // Short crisp dry pine needle / twig crackle under boot
      const bufferSize = Math.floor(this.ctx.sampleRate * 0.055);
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (this.ctx.sampleRate * 0.012));
      }
      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(2200 + Math.random() * 900, now);
      filter.Q.setValueAtTime(2.4, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(vol, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(outNode);
      noise.start(now);
    } catch {}
  }

  // ============================================================================
  // WEAPON GUNSHOT & MECHANICAL AUDIO SYNTHESIS (FIREARMS & PNEUMATICS)
  // ============================================================================

  public playGunshot(
    profile:
      | 'pistol_9x18'
      | 'pistol_tt'
      | 'pistol_9x19'
      | 'revolver_357'
      | 'smg'
      | 'rifle_545'
      | 'rifle_762'
      | 'sniper_54r'
      | 'shotgun_12g'
      | 'rimfire_22'
      | 'air_co2'
      | 'air_co2_blowback'
      | 'air_spring'
      | 'air_pump'
      | 'air_pcp_silent'
      | 'air_pcp_heavy',
    loudnessScale: number = 1.0,
    isIndoors: boolean = false
  ) {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const outNode = this.getOutNode();
      const scale = Math.max(0.12, Math.min(1.5, loudnessScale)) * this.masterVolume;

      const makeNoise = (durSec: number, decaySec: number): AudioBufferSourceNode => {
        const len = Math.max(64, Math.floor(this.ctx!.sampleRate * durSec));
        const buf = this.ctx!.createBuffer(1, len, this.ctx!.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          const t = i / this.ctx!.sampleRate;
          d[i] = (Math.random() * 2 - 1) * Math.exp(-t / Math.max(0.003, decaySec));
        }
        const src = this.ctx!.createBufferSource();
        src.buffer = buf;
        return src;
      };

      // --- PNEUMATIC PROFILES ---
      if (profile.startsWith('air_')) {
        if (profile === 'air_spring') {
          // Spring-piston: sharp piston slam + brief metallic spring resonance + air pop
          const osc = this.ctx.createOscillator();
          const oGain = this.ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(195 + Math.random() * 25, now);
          osc.frequency.exponentialRampToValueAtTime(62, now + 0.065);
          oGain.gain.setValueAtTime(0.22 * scale, now);
          oGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.075);
          osc.connect(oGain);
          oGain.connect(outNode);
          osc.start(now);
          osc.stop(now + 0.08);

          const twang = this.ctx.createOscillator();
          const tGain = this.ctx.createGain();
          twang.type = 'sine';
          twang.frequency.setValueAtTime(510 + Math.random() * 45, now + 0.008);
          twang.frequency.exponentialRampToValueAtTime(340, now + 0.085);
          tGain.gain.setValueAtTime(0.06 * scale, now + 0.008);
          tGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.09);
          twang.connect(tGain);
          tGain.connect(outNode);
          twang.start(now + 0.008);
          twang.stop(now + 0.095);

          const air = makeNoise(0.06, 0.014);
          const bp = this.ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.frequency.setValueAtTime(2200, now);
          bp.Q.setValueAtTime(1.1, now);
          const aGain = this.ctx.createGain();
          aGain.gain.setValueAtTime(0.24 * scale, now);
          aGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
          air.connect(bp);
          bp.connect(aGain);
          aGain.connect(outNode);
          air.start(now);
          return;
        }

        if (profile === 'air_pcp_silent') {
          const tap = this.ctx.createOscillator();
          const tGain = this.ctx.createGain();
          tap.type = 'sine';
          tap.frequency.setValueAtTime(420, now);
          tap.frequency.exponentialRampToValueAtTime(110, now + 0.028);
          tGain.gain.setValueAtTime(0.11 * scale, now);
          tGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
          tap.connect(tGain);
          tGain.connect(outNode);
          tap.start(now);
          tap.stop(now + 0.035);

          const puff = makeNoise(0.05, 0.012);
          const lp = this.ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(1150, now);
          const pGain = this.ctx.createGain();
          pGain.gain.setValueAtTime(0.14 * scale, now);
          pGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.048);
          puff.connect(lp);
          lp.connect(pGain);
          pGain.connect(outNode);
          puff.start(now);
          return;
        }

        const isHeavy = profile === 'air_pcp_heavy';
        const isBlowback = profile === 'air_co2_blowback';
        const dur = isHeavy ? 0.12 : 0.075;
        const crack = makeNoise(dur, isHeavy ? 0.024 : 0.015);
        const hp = this.ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.frequency.setValueAtTime(isHeavy ? 1550 : 2750, now);
        hp.Q.setValueAtTime(0.85, now);
        const cGain = this.ctx.createGain();
        cGain.gain.setValueAtTime((isHeavy ? 0.42 : 0.28) * scale, now);
        cGain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        crack.connect(hp);
        hp.connect(cGain);
        cGain.connect(outNode);
        crack.start(now);

        const pop = this.ctx.createOscillator();
        const popG = this.ctx.createGain();
        pop.type = 'triangle';
        pop.frequency.setValueAtTime(isHeavy ? 260 : 380, now);
        pop.frequency.exponentialRampToValueAtTime(75, now + 0.045);
        popG.gain.setValueAtTime((isHeavy ? 0.24 : 0.14) * scale, now);
        popG.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
        pop.connect(popG);
        popG.connect(outNode);
        pop.start(now);
        pop.stop(now + 0.055);

        if (isBlowback) {
          const clack = makeNoise(0.035, 0.009);
          const f = this.ctx.createBiquadFilter();
          f.type = 'highpass';
          f.frequency.setValueAtTime(3400, now + 0.018);
          const g = this.ctx.createGain();
          g.gain.setValueAtTime(0.16 * scale, now + 0.018);
          g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
          clack.connect(f);
          f.connect(g);
          g.connect(outNode);
          clack.start(now + 0.018);
        }
        return;
      }

      // --- FIREARM PROFILES ---
      let punchHz = 160;
      let punchVol = 0.45;
      let crackFreq = 1850;
      let crackDur = 0.22;
      let crackDecay = 0.042;
      let crackVol = 0.58;
      let tailDur = 0.48;
      let tailVol = 0.22;

      switch (profile) {
        case 'rimfire_22':
          punchHz = 280; punchVol = 0.18; crackFreq = 3200; crackDur = 0.11; crackDecay = 0.02; crackVol = 0.34; tailDur = 0.2; tailVol = 0.08;
          break;
        case 'pistol_9x18':
          punchHz = 195; punchVol = 0.36; crackFreq = 2150; crackDur = 0.18; crackDecay = 0.032; crackVol = 0.48; tailDur = 0.34; tailVol = 0.16;
          break;
        case 'pistol_tt':
          punchHz = 210; punchVol = 0.4; crackFreq = 2650; crackDur = 0.2; crackDecay = 0.036; crackVol = 0.58; tailDur = 0.42; tailVol = 0.2;
          break;
        case 'pistol_9x19':
          punchHz = 185; punchVol = 0.4; crackFreq = 2250; crackDur = 0.19; crackDecay = 0.034; crackVol = 0.52; tailDur = 0.38; tailVol = 0.18;
          break;
        case 'revolver_357':
          punchHz = 150; punchVol = 0.54; crackFreq = 1900; crackDur = 0.26; crackDecay = 0.048; crackVol = 0.66; tailDur = 0.54; tailVol = 0.26;
          break;
        case 'smg':
          punchHz = 205; punchVol = 0.34; crackFreq = 2300; crackDur = 0.15; crackDecay = 0.026; crackVol = 0.48; tailDur = 0.3; tailVol = 0.15;
          break;
        case 'rifle_545':
          punchHz = 175; punchVol = 0.52; crackFreq = 2400; crackDur = 0.25; crackDecay = 0.045; crackVol = 0.68; tailDur = 0.56; tailVol = 0.28;
          break;
        case 'rifle_762':
          punchHz = 140; punchVol = 0.62; crackFreq = 1700; crackDur = 0.28; crackDecay = 0.052; crackVol = 0.72; tailDur = 0.62; tailVol = 0.31;
          break;
        case 'sniper_54r':
          punchHz = 118; punchVol = 0.72; crackFreq = 1550; crackDur = 0.34; crackDecay = 0.064; crackVol = 0.78; tailDur = 0.78; tailVol = 0.36;
          break;
        case 'shotgun_12g':
          punchHz = 95; punchVol = 0.82; crackFreq = 1100; crackDur = 0.36; crackDecay = 0.072; crackVol = 0.82; tailDur = 0.72; tailVol = 0.34;
          break;
      }

      if (isIndoors) {
        tailDur *= 1.35;
        tailVol *= 1.3;
      }

      const crackSrc = makeNoise(crackDur, crackDecay);
      const crackFilter = this.ctx.createBiquadFilter();
      crackFilter.type = 'bandpass';
      crackFilter.frequency.setValueAtTime(crackFreq * (0.94 + Math.random() * 0.12), now);
      crackFilter.Q.setValueAtTime(0.65, now);
      const crackGain = this.ctx.createGain();
      crackGain.gain.setValueAtTime(Math.min(0.95, crackVol * scale), now);
      crackGain.gain.exponentialRampToValueAtTime(0.0001, now + crackDur);
      crackSrc.connect(crackFilter);
      crackFilter.connect(crackGain);
      crackGain.connect(outNode);
      crackSrc.start(now);

      const subOsc = this.ctx.createOscillator();
      const subGain = this.ctx.createGain();
      subOsc.type = 'sine';
      subOsc.frequency.setValueAtTime(punchHz, now);
      subOsc.frequency.exponentialRampToValueAtTime(34, now + 0.11);
      subGain.gain.setValueAtTime(Math.min(0.85, punchVol * scale), now);
      subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.125);
      subOsc.connect(subGain);
      subGain.connect(outNode);
      subOsc.start(now);
      subOsc.stop(now + 0.13);

      const tailSrc = makeNoise(tailDur, tailDur * 0.28);
      const tailLp = this.ctx.createBiquadFilter();
      tailLp.type = 'lowpass';
      tailLp.frequency.setValueAtTime(isIndoors ? 1400 : 880, now + 0.02);
      tailLp.frequency.exponentialRampToValueAtTime(220, now + tailDur);
      const tailGain = this.ctx.createGain();
      tailGain.gain.setValueAtTime(0.0001, now);
      tailGain.gain.linearRampToValueAtTime(Math.min(0.42, tailVol * scale), now + 0.018);
      tailGain.gain.exponentialRampToValueAtTime(0.0001, now + tailDur);
      tailSrc.connect(tailLp);
      tailLp.connect(tailGain);
      tailGain.connect(outNode);
      tailSrc.start(now + 0.012);
    } catch {}
  }

  public playWeaponMechanical(
    kind:
      | 'dry_fire'
      | 'mag_out'
      | 'mag_in'
      | 'bolt_rack'
      | 'shell_insert'
      | 'break_barrel'
      | 'pump_air'
      | 'co2_pierce'
      | 'safety_click'
      | 'casing_clink'
      | 'ricochet'
      | 'flesh_hit'
      | 'metal_hit'
      | 'wood_hit'
      | 'glass_hit',
    intensity: number = 1.0
  ) {
    if (!this.ctx || this.isMuted) return;
    try {
      const now = this.ctx.currentTime;
      const outNode = this.getOutNode();
      const vol = Math.max(0.05, Math.min(1.4, intensity)) * this.masterVolume;

      const tone = (
        type: OscillatorType,
        f0: number,
        f1: number,
        startOff: number,
        dur: number,
        gainPeak: number
      ) => {
        const osc = this.ctx!.createOscillator();
        const g = this.ctx!.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(f0, now + startOff);
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + startOff + dur);
        g.gain.setValueAtTime(Math.max(0.0001, gainPeak * vol), now + startOff);
        g.gain.exponentialRampToValueAtTime(0.0001, now + startOff + dur);
        osc.connect(g);
        g.connect(outNode);
        osc.start(now + startOff);
        osc.stop(now + startOff + dur + 0.005);
      };

      const burst = (startOff: number, dur: number, freq: number, q: number, gainPeak: number) => {
        const len = Math.max(48, Math.floor(this.ctx!.sampleRate * dur));
        const buf = this.ctx!.createBuffer(1, len, this.ctx!.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) {
          d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (len * 0.25));
        }
        const src = this.ctx!.createBufferSource();
        src.buffer = buf;
        const f = this.ctx!.createBiquadFilter();
        f.type = 'bandpass';
        f.frequency.setValueAtTime(freq, now + startOff);
        f.Q.setValueAtTime(q, now + startOff);
        const g = this.ctx!.createGain();
        g.gain.setValueAtTime(Math.max(0.0001, gainPeak * vol), now + startOff);
        g.gain.exponentialRampToValueAtTime(0.0001, now + startOff + dur);
        src.connect(f);
        f.connect(g);
        g.connect(outNode);
        src.start(now + startOff);
      };

      switch (kind) {
        case 'dry_fire':
          tone('square', 2200, 620, 0, 0.022, 0.14);
          burst(0, 0.02, 3400, 3.0, 0.16);
          break;
        case 'safety_click':
          tone('triangle', 1650, 920, 0, 0.018, 0.11);
          burst(0.005, 0.016, 4200, 4.0, 0.09);
          break;
        case 'mag_out':
          burst(0, 0.045, 1900, 2.2, 0.16);
          tone('triangle', 640, 310, 0.03, 0.06, 0.11);
          break;
        case 'mag_in':
          tone('triangle', 320, 560, 0, 0.045, 0.14);
          burst(0.035, 0.035, 2900, 2.8, 0.2);
          break;
        case 'bolt_rack':
          burst(0, 0.065, 2600, 2.0, 0.19);
          tone('sawtooth', 980, 420, 0.01, 0.055, 0.08);
          burst(0.09, 0.055, 3100, 2.4, 0.23);
          tone('triangle', 740, 260, 0.095, 0.05, 0.12);
          break;
        case 'shell_insert':
          tone('sine', 780, 460, 0, 0.032, 0.12);
          burst(0.012, 0.028, 2200, 2.5, 0.13);
          break;
        case 'break_barrel':
          tone('sawtooth', 420, 190, 0, 0.09, 0.11);
          burst(0.05, 0.06, 1750, 2.2, 0.18);
          break;
        case 'pump_air':
          burst(0, 0.08, 1200, 1.3, 0.15);
          tone('sine', 240, 410, 0.01, 0.07, 0.09);
          break;
        case 'co2_pierce':
          burst(0, 0.14, 4800, 1.2, 0.22);
          tone('triangle', 1200, 680, 0, 0.03, 0.11);
          break;
        case 'casing_clink': {
          const base = 4600 + Math.random() * 1400;
          tone('sine', base, base * 0.94, 0, 0.038, 0.06);
          tone('sine', base * 1.48, base * 1.42, 0.004, 0.028, 0.04);
          break;
        }
        case 'ricochet': {
          const f0 = 2400 + Math.random() * 1100;
          tone('sine', f0, 420 + Math.random() * 240, 0, 0.24, 0.18);
          burst(0, 0.03, 3800, 2.0, 0.16);
          break;
        }
        case 'flesh_hit':
          tone('sine', 165, 58, 0, 0.055, 0.22);
          burst(0, 0.045, 780, 1.1, 0.18);
          break;
        case 'metal_hit':
          tone('triangle', 1480 + Math.random() * 400, 520, 0, 0.085, 0.18);
          burst(0, 0.04, 3400, 2.4, 0.22);
          break;
        case 'wood_hit':
          tone('triangle', 340 + Math.random() * 90, 120, 0, 0.05, 0.16);
          burst(0, 0.045, 1300, 1.6, 0.18);
          break;
        case 'glass_hit':
          burst(0, 0.12, 5400, 1.6, 0.24);
          tone('sine', 3800, 2100, 0.01, 0.07, 0.1);
          tone('sine', 4900, 3100, 0.025, 0.06, 0.08);
          break;
      }
    } catch {}
  }
}

export const sound = new SoundEngine();
