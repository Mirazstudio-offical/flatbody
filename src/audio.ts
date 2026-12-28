/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Physically-Based Acoustic Audio Engine
 * Combines studio-conditioned CC0 recordings with deterministic per-vehicle
 * physical modeling, envelope-safe one-shots, dual-phase anti-repetition loops,
 * real-time acoustic propagation (speed of sound delay, air absorption, Doppler,
 * screen-aligned stereo panning, OBB building occlusion, cabin transmission,
 * and dynamic environment convolution reverb).
 */

import { audioAssets, type AudioBankKey } from './audioAssets';
import {
  AcousticPhysicsEngine,
  ACOUSTIC_PX_PER_M,
  clampVal,
  createAcousticIR,
  type AcousticEnvPreset,
  type AcousticListenerState,
  type SpatialAcousticsResult,
  type SpatialSolveOpts,
} from './audioPhysics';
import {
  getDoorAudioProfile,
  getEngineFingerprint,
  getGearShiftProfile,
  getVehicleHornProfile,
  type EngineFingerprint,
} from './audioProfiles';

export type EngineSoundFamily =
  | 'petrol'
  | 'sport'
  | 'diesel'
  | 'heavy'
  | 'bus'
  | 'moto'
  | 'electric';

export interface EngineProfileOpts {
  vehicleId?: string | number;
  engineId?: string;
  transmissionKind?: string;
  transmissionId?: string;
  carType?: string;
  fuelType?: string;
  isElectric?: boolean;
  isTurbo?: boolean;
  idleRpm?: number;
  redlineRpm?: number;
  exhaustHealth?: number; // 0..1
  cabinEnclosure?: number; // 0..1
}

export interface GearShiftOpts {
  transmissionKind?: string;
  transmissionId?: string;
  carType?: string;
  vehicleId?: string | number;
  fromGear?: number;
  toGear?: number;
  mode?: 'P' | 'R' | 'N' | 'D' | string;
  rpmRatio?: number;
  isRangeToggle?: boolean;
}

export interface SpatialCoords {
  x?: number;
  y?: number;
  vx?: number;
  vy?: number;
}

export interface TrafficEmitterSample {
  id: string | number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  speedPxS: number;
  carType?: string;
}

export interface TrainEmitterSample {
  x: number;
  y: number;
  vx: number;
  vy: number;
  speedPxS: number;
}

export interface RiverSample {
  nearDistPx: number;
  dirX: number; // unit vector toward river center/bank
  dirY: number;
  flowIntensity: number; // 0..1
}

interface TrafficSlot {
  vehicleId: string | number | null;
  family: 'petrol' | 'diesel' | 'moto';
  pitchScale: number;
  src: AudioBufferSourceNode | null;
  filter: BiquadFilterNode | null;
  panner: StereoPannerNode | null;
  gain: GainNode | null;
  lastActiveTime: number;
}

interface ActiveHornVoice {
  voiceId: string;
  nodes: AudioNode[];
  masterGain: GainNode;
  oscNodes: OscillatorNode[];
  endPitchRatio: number;
  releaseSec: number;
  airHiss: boolean;
  autoStopTimer: ReturnType<typeof setTimeout> | null;
  stopped: boolean;
  /** Last time a held horn was confirmed by its source (see holdHorn) */
  heldAt?: number;
}

const HORN_HOLD_TIMEOUT_MS = 2500;

function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

class SoundEngine {
  private ctx: AudioContext | null = null;
  private isMuted: boolean = false;

  private masterVolume: number =
    typeof localStorage !== 'undefined'
      ? clampVal(Number(localStorage.getItem('city_sim_master_volume') || '0.8'), 0, 1)
      : 0.8;
  private engineVolume: number =
    typeof localStorage !== 'undefined'
      ? clampVal(Number(localStorage.getItem('city_sim_engine_volume') || '0.8'), 0, 1)
      : 0.8;

  // Master & Sub-bus Routing
  private mainMasterGain: GainNode | null = null;
  private masterLimiter: DynamicsCompressorNode | null = null;
  private worldDryBus: GainNode | null = null;
  private worldReverbBus: GainNode | null = null;
  private earTraumaFilter: BiquadFilterNode | null = null;
  private cabinBus: GainNode | null = null;
  private foleyBus: GainNode | null = null;
  private uiBus: GainNode | null = null;

  // Dynamic Environmental Convolution Reverb
  private reverbInputGain: GainNode | null = null;
  private reverbConvolvers: Record<AcousticEnvPreset, ConvolverNode | null> = {
    open: null,
    forest: null,
    urban: null,
    indoor: null,
  };
  private reverbMixGains: Record<AcousticEnvPreset, GainNode | null> = {
    open: null,
    forest: null,
    urban: null,
    indoor: null,
  };

  // Physics Engine
  public readonly physics = new AcousticPhysicsEngine();

  // Shared Noise Buffers & Waveshaper Curves
  private sharedNoiseBuf: AudioBuffer | null = null;
  private whiteNoiseBuf: AudioBuffer | null = null;
  private satCurveCache = new Map<number, Float32Array<ArrayBuffer>>();

  // --- PLAYER VEHICLE ENGINE STATE ---
  private engineGen = 0;
  private isEngineRunning = false;
  private engineProfile: Required<EngineProfileOpts> = {
    vehicleId: 'player_veh',
    engineId: '',
    transmissionKind: 'MT',
    transmissionId: '',
    carType: 'sedan',
    fuelType: 'petrol',
    isElectric: false,
    isTurbo: false,
    idleRpm: 800,
    redlineRpm: 6200,
    exhaustHealth: 1.0,
    cabinEnclosure: 0.78,
  };
  private engineFingerprint: EngineFingerprint = getEngineFingerprint('sedan', '', 'player_veh');
  private engineFamily: EngineSoundFamily = 'petrol';
  private engineMasterGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineLowSrc: AudioBufferSourceNode | null = null;
  private engineLowSrcB: AudioBufferSourceNode | null = null; // phase-offset anti-loop twin
  private engineLowGain: GainNode | null = null;
  private engineHighSrc: AudioBufferSourceNode | null = null;
  private engineHighGain: GainNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineSubGain: GainNode | null = null;
  private engineIntakeSrc: AudioBufferSourceNode | null = null;
  private engineIntakeFilter: BiquadFilterNode | null = null;
  private engineIntakeGain: GainNode | null = null;
  private engineTurboOsc: OscillatorNode | null = null;
  private engineTurboGain: GainNode | null = null;
  private engineFlutterPhase = 0;
  private enginePrevRpmRatio = 0.14;
  private enginePrevAccel = false;
  private engineBackfireCooldown = 0;
  private lastKnockTime = 0;
  private lastStartCrankAt = -999;
  private lastBrakeSqueakAt = -999;

  // --- TIRE SCREECH ---
  private screechGen = 0;
  private isScreeching = false;
  private screechSrc: AudioBufferSourceNode | null = null;
  private screechSrcB: AudioBufferSourceNode | null = null;
  private screechFallbackOsc: OscillatorNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private screechSquealFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;
  private screechPhase = 0;

  // --- POLYPHONIC PER-VEHICLE HORN VOICES (zero conflict, zero loop seams) ---
  private hornVoices = new Map<string, ActiveHornVoice>();

  // --- SIREN (smooth continuous dual-harmonic Doppler emergency siren) ---
  private sirenGen = 0;
  private isSirenPlaying = false;
  private sirenOscA: OscillatorNode | null = null;
  private sirenOscB: OscillatorNode | null = null;
  private sirenFilter: BiquadFilterNode | null = null;
  private sirenPanner: StereoPannerNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenPhase = 0;

  // --- WEATHER & SNOW AMBIENCE (dual-phase breathing layers) ---
  private rainActive = false;
  private rainTargetVol = 0;
  private rainExtSrc: AudioBufferSourceNode | null = null;
  private rainExtSrcB: AudioBufferSourceNode | null = null;
  private rainIntSrc: AudioBufferSourceNode | null = null;
  private rainExtGain: GainNode | null = null;
  private rainExtGainB: GainNode | null = null;
  private rainIntGain: GainNode | null = null;
  private rainPhase = 0;

  private snowActive = false;
  private snowTargetVol = 0;
  private blizzardTargetVol = 0;
  private windExtSrc: AudioBufferSourceNode | null = null;
  private windExtSrcB: AudioBufferSourceNode | null = null;
  private blizzardExtSrc: AudioBufferSourceNode | null = null;
  private windGain: GainNode | null = null;
  private windGainB: GainNode | null = null;
  private blizzardGain: GainNode | null = null;
  private snowFilter: BiquadFilterNode | null = null;
  private windPhase = 0;

  // --- CONTINUOUS BREAKDOWN / FIRE ---
  private steamActive = false;
  private steamSrc: AudioBufferSourceNode | null = null;
  private steamFilter: BiquadFilterNode | null = null;
  private steamLfo: OscillatorNode | null = null;
  private steamLfoGain: GainNode | null = null;
  private steamGain: GainNode | null = null;

  private scrapeActive = false;
  private scrapeSrc: AudioBufferSourceNode | null = null;
  private scrapeFilter: BiquadFilterNode | null = null;
  private scrapeGain: GainNode | null = null;

  private fireActive = false;
  private fireSrc: AudioBufferSourceNode | null = null;
  private fireRoarSrc: AudioBufferSourceNode | null = null;
  private fireFilter: BiquadFilterNode | null = null;
  private fireGain: GainNode | null = null;

  // --- FOREST AMBIENCE ---
  private forestActive = false;
  private forestBirdSrc: AudioBufferSourceNode | null = null;
  private forestCricketSrc: AudioBufferSourceNode | null = null;
  private forestWindSrc: AudioBufferSourceNode | null = null;
  private forestBirdGain: GainNode | null = null;
  private forestCricketGain: GainNode | null = null;
  private forestWindGain: GainNode | null = null;
  private nextBirdTweetTimer = 1.5;
  private nextCrowTimer = 8.0;
  private nextFrogTimer = 3.0;
  private forestStepTimer = 0;

  // --- SPATIAL WORLD SOUNDSCAPE (Traffic, Train, River) ---
  private trafficSlots: TrafficSlot[] = [];
  private trainSrcRumble: AudioBufferSourceNode | null = null;
  private trainSrcWheels: AudioBufferSourceNode | null = null;
  private trainFilter: BiquadFilterNode | null = null;
  private trainPanner: StereoPannerNode | null = null;
  private trainGain: GainNode | null = null;

  private riverSrc: AudioBufferSourceNode | null = null;
  private riverSrcB: AudioBufferSourceNode | null = null;
  private riverFilter: BiquadFilterNode | null = null;
  private riverPanner: StereoPannerNode | null = null;
  private riverGain: GainNode | null = null;
  private ambientTickPhase = 0;

  // --- ANTI-REPETITION COOLDOWNS ---
  private lastGearShiftAt = -999;
  private lastGearGrindAt = -999;
  private lastDoorSoundAt = -999;

  // --- INIT & ROUTING ---
  public init() {
    if (this.ctx) return;
    try {
      const AudioCtxClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtxClass) return;
      this.ctx = new AudioCtxClass();
      this.ensureMasterGain();
      audioAssets.preloadAll(this.ctx);
    } catch (e) {
      console.warn('Web Audio API not supported', e);
    }
  }

  public ensureMasterGain(): GainNode | null {
    if (!this.ctx) return null;
    if (!this.mainMasterGain) {
      const now = this.ctx.currentTime;
      this.mainMasterGain = this.ctx.createGain();
      this.mainMasterGain.gain.setValueAtTime(this.isMuted ? 0 : this.masterVolume, now);

      // Mastering transparent safety limiter prevents clipping during crashes/explosions/gunshots
      this.masterLimiter = this.ctx.createDynamicsCompressor();
      this.masterLimiter.threshold.setValueAtTime(-4.5, now);
      this.masterLimiter.knee.setValueAtTime(9.0, now);
      this.masterLimiter.ratio.setValueAtTime(4.5, now);
      this.masterLimiter.attack.setValueAtTime(0.003, now);
      this.masterLimiter.release.setValueAtTime(0.14, now);

      this.mainMasterGain.connect(this.masterLimiter);
      this.masterLimiter.connect(this.ctx.destination);

      // Ear trauma lowpass filter (normally wide-open 20.5kHz; dips on blast/tinnitus)
      this.earTraumaFilter = this.ctx.createBiquadFilter();
      this.earTraumaFilter.type = 'lowpass';
      this.earTraumaFilter.frequency.setValueAtTime(20500, now);
      this.earTraumaFilter.Q.setValueAtTime(0.7, now);
      this.earTraumaFilter.connect(this.mainMasterGain);

      this.worldDryBus = this.ctx.createGain();
      this.worldDryBus.gain.setValueAtTime(1.0, now);
      this.worldDryBus.connect(this.earTraumaFilter);

      this.worldReverbBus = this.ctx.createGain();
      this.worldReverbBus.gain.setValueAtTime(1.0, now);

      this.reverbInputGain = this.ctx.createGain();
      this.reverbInputGain.gain.setValueAtTime(0.55, now);
      this.worldReverbBus.connect(this.reverbInputGain);

      const presets: AcousticEnvPreset[] = ['open', 'forest', 'urban', 'indoor'];
      for (const preset of presets) {
        const conv = this.ctx.createConvolver();
        conv.buffer = createAcousticIR(this.ctx, preset);
        const mixG = this.ctx.createGain();
        mixG.gain.setValueAtTime(preset === 'open' ? 0.45 : 0.0, now);
        this.reverbInputGain.connect(conv);
        conv.connect(mixG);
        mixG.connect(this.earTraumaFilter);
        this.reverbConvolvers[preset] = conv;
        this.reverbMixGains[preset] = mixG;
      }

      this.cabinBus = this.ctx.createGain();
      this.cabinBus.gain.setValueAtTime(1.0, now);
      this.cabinBus.connect(this.earTraumaFilter);

      this.foleyBus = this.ctx.createGain();
      this.foleyBus.gain.setValueAtTime(1.0, now);
      this.foleyBus.connect(this.earTraumaFilter);

      this.uiBus = this.ctx.createGain();
      this.uiBus.gain.setValueAtTime(1.0, now);
      this.uiBus.connect(this.mainMasterGain);
    }
    return this.mainMasterGain;
  }

  public getOutNode(): AudioNode {
    return this.ensureMasterGain() || (this.ctx ? this.ctx.destination : (null as unknown as AudioNode));
  }

  private getWorldDryNode(): AudioNode {
    this.ensureMasterGain();
    return this.worldDryBus || this.getOutNode();
  }

  private getWorldReverbNode(): AudioNode | null {
    this.ensureMasterGain();
    return this.worldReverbBus;
  }

  private getCabinNode(): AudioNode {
    this.ensureMasterGain();
    return this.cabinBus || this.getOutNode();
  }

  private getFoleyNode(): AudioNode {
    this.ensureMasterGain();
    return this.foleyBus || this.getOutNode();
  }

  private getUINode(): AudioNode {
    this.ensureMasterGain();
    return this.uiBus || this.getOutNode();
  }

  private getNoiseBuffer(): AudioBuffer | null {
    if (!this.ctx) return null;
    if (this.sharedNoiseBuf) return this.sharedNoiseBuf;
    const len = this.ctx.sampleRate * 3;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Warm pink noise with seamless circular tail blend
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = clampVal((b0 + b1 + b2 + white * 0.12) * 1.4, -1, 1);
    }
    const fade = Math.floor(this.ctx.sampleRate * 0.25);
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      data[i] = data[i] * Math.sin(t * Math.PI * 0.5) + data[len - fade + i] * Math.cos(t * Math.PI * 0.5);
    }
    this.sharedNoiseBuf = buf;
    return buf;
  }

  private getWhiteNoiseBuffer(): AudioBuffer | null {
    if (!this.ctx) return null;
    if (this.whiteNoiseBuf) return this.whiteNoiseBuf;
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const fade = Math.floor(this.ctx.sampleRate * 0.08);
    for (let i = 0; i < fade; i++) {
      const t = i / fade;
      data[i] = data[i] * Math.sin(t * Math.PI * 0.5) + data[len - fade + i] * Math.cos(t * Math.PI * 0.5);
    }
    this.whiteNoiseBuf = buf;
    return buf;
  }

  private getSaturationCurve(drive: number): Float32Array<ArrayBuffer> {
    const key = Math.round(drive * 10);
    const cached = this.satCurveCache.get(key);
    if (cached) return cached;
    const n = 256;
    const ab = new ArrayBuffer(n * 4);
    const curve = new Float32Array(ab);
    const k = Math.max(0.5, drive);
    const norm = Math.tanh(k);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      curve[i] = Math.tanh(x * k) / norm;
    }
    this.satCurveCache.set(key, curve);
    return curve;
  }

  /** Helper: routes a short noise burst through a bandpass filter with smooth attack & decay */
  private spawnNoiseBurst(
    startAt: number,
    dur: number,
    freqHz: number,
    q: number,
    peakGain: number,
    dest: AudioNode,
    opts?: {
      attack?: number;
      filterEndHz?: number;
      filterType?: BiquadFilterType;
      useWhite?: boolean;
      extraNodes?: AudioNode[];
    }
  ) {
    if (!this.ctx) return;
    const noise = opts?.useWhite ? this.getWhiteNoiseBuffer() : this.getNoiseBuffer();
    if (!noise) return;
    const safeDur = Math.max(0.015, dur);
    const atk = clampVal(opts?.attack ?? safeDur * 0.14, 0.002, safeDur * 0.5);
    const src = this.ctx.createBufferSource();
    src.buffer = noise;
    const flt = this.ctx.createBiquadFilter();
    flt.type = opts?.filterType ?? 'bandpass';
    flt.frequency.setValueAtTime(clampVal(freqHz, 35, 18000), startAt);
    if (opts?.filterEndHz !== undefined) {
      flt.frequency.exponentialRampToValueAtTime(clampVal(opts.filterEndHz, 35, 18000), startAt + safeDur);
    }
    flt.Q.setValueAtTime(q, startAt);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, startAt);
    g.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), startAt + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, startAt + safeDur);
    src.connect(flt);
    flt.connect(g);
    g.connect(dest);
    this.bindAutoCleanup(src, flt, g, ...(opts?.extraNodes || []));
    const maxOffset = Math.max(0.05, noise.duration - safeDur - 0.06);
    src.start(startAt, Math.random() * maxOffset, safeDur + 0.01);
  }

  /** Helper: routes a click-free pitched modal resonance (thud / metallic ring / spring click) */
  private spawnToneBurst(
    startAt: number,
    dur: number,
    startHz: number,
    endHz: number,
    peakGain: number,
    wave: OscillatorType,
    dest: AudioNode,
    attackSec?: number
  ) {
    if (!this.ctx) return;
    const safeDur = Math.max(0.016, dur);
    const atk = clampVal(attackSec ?? Math.min(0.006, safeDur * 0.18), 0.002, safeDur * 0.45);
    const osc = this.ctx.createOscillator();
    osc.type = wave;
    osc.frequency.setValueAtTime(clampVal(startHz, 22, 16000), startAt);
    if (Math.abs(endHz - startHz) > 0.5) {
      osc.frequency.exponentialRampToValueAtTime(clampVal(endHz, 22, 16000), startAt + safeDur);
    }
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, startAt);
    g.gain.linearRampToValueAtTime(Math.max(0.0005, peakGain), startAt + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, startAt + safeDur);
    osc.connect(g);
    g.connect(dest);
    this.bindAutoCleanup(osc, g);
    osc.start(startAt);
    osc.stop(startAt + safeDur + 0.015);
  }

  /** Optional spatial wrapper returning destination node + cleanup list or null if inaudible */
  private buildSpatialChain(
    coords: SpatialCoords | undefined,
    now: number,
    defaultBus: 'world' | 'cabin' | 'foley',
    solveOpts?: SpatialSolveOpts
  ): { dest: AudioNode; delaySec: number; gainMult: number; doppler: number; extraNodes: AudioNode[] } | null {
    if (!this.ctx) return null;
    const hasCoords = coords?.x !== undefined && coords?.y !== undefined;
    if (!hasCoords) {
      const bus =
        defaultBus === 'cabin'
          ? this.getCabinNode()
          : defaultBus === 'foley'
          ? this.getFoleyNode()
          : this.getWorldDryNode();
      return { dest: bus, delaySec: 0, gainMult: 1, doppler: 1, extraNodes: [] };
    }
    const ac = this.physics.solvePoint(coords!.x!, coords!.y!, {
      vx: coords?.vx,
      vy: coords?.vy,
      refDistM: 6,
      maxDistM: 120,
      ...solveOpts,
    });
    if (!ac.audible) return null;
    const extraNodes: AudioNode[] = [];
    const input = this.ctx.createGain();
    input.gain.setValueAtTime(ac.gain, now + ac.delaySec);
    extraNodes.push(input);
    let tail: AudioNode = input;
    if (ac.lowpassHz < 18500) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(ac.lowpassHz, now + ac.delaySec);
      tail.connect(lp);
      tail = lp;
      extraNodes.push(lp);
    }
    if (Math.abs(ac.pan) > 0.01) {
      const pan = this.ctx.createStereoPanner();
      pan.pan.setValueAtTime(ac.pan, now + ac.delaySec);
      tail.connect(pan);
      tail = pan;
      extraNodes.push(pan);
    }
    tail.connect(this.getWorldDryNode());
    const rev = this.getWorldReverbNode();
    if (rev && ac.reverbSend > 0.02) {
      const send = this.ctx.createGain();
      send.gain.setValueAtTime(clampVal(ac.reverbSend * 0.5, 0, 0.8), now + ac.delaySec);
      tail.connect(send);
      send.connect(rev);
      extraNodes.push(send);
    }
    return { dest: input, delaySec: ac.delaySec, gainMult: 1, doppler: ac.dopplerRate, extraNodes };
  }

  public setMasterVolume(val: number) {
    this.masterVolume = clampVal(val, 0, 1);
    try {
      localStorage.setItem('city_sim_master_volume', this.masterVolume.toString());
    } catch {}
    if (this.mainMasterGain && this.ctx) {
      this.mainMasterGain.gain.setTargetAtTime(this.isMuted ? 0 : this.masterVolume, this.ctx.currentTime, 0.04);
    }
  }

  public getMasterVolume(): number {
    return this.masterVolume;
  }

  public setEngineVolume(val: number) {
    this.engineVolume = clampVal(val, 0, 1);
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
      this.mainMasterGain.gain.setTargetAtTime(this.isMuted ? 0 : this.masterVolume, this.ctx.currentTime, 0.04);
    }
    if (this.isMuted) {
      this.purgeAudioGraph();
    }
  }

  public resume() {
    if (!this.ctx) {
      this.init();
      return;
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    this.ensureMasterGain();
    audioAssets.preloadAll(this.ctx);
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
      (sourceNode as AudioScheduledSourceNode).onended = () => {
        try { sourceNode.disconnect(); } catch {}
        for (const n of downstreamNodes) {
          if (n) {
            try { n.disconnect(); } catch {}
          }
        }
      };
    }
  }

  public purgeAudioGraph() {
    this.stopEngine();
    this.stopTireScreech();
    this.stopAllHorns(true);
    this.stopSiren();
    this.updateOverheatingSteam(false, 0);
    this.updateWheelRubScrape(0, 0);
    this.clearFireSound();
    this.stopForestAmbiance();
    this.stopTrafficPool();
    this.stopTrainLoop();
    this.stopRiverLoop();
    this.setRainAudio(false);
    this.stopSnowAmbient();
  }

  // --- ACOUSTIC ENVIRONMENT SYNCHRONIZATION ---
  public updateAcousticEnvironment(next: Partial<AcousticListenerState>) {
    this.physics.updateListener(next);
    if (!this.ctx || !this.reverbInputGain) return;

    const now = this.ctx.currentTime;
    const mix = this.physics.getEnvironmentMix();
    const presets: AcousticEnvPreset[] = ['open', 'forest', 'urban', 'indoor'];
    const snowDamp = clampVal(1 - this.physics.listener.snowWeight * 0.25, 0.65, 1);

    for (const p of presets) {
      const g = this.reverbMixGains[p];
      if (g) {
        g.gain.setTargetAtTime(mix[p] * snowDamp * 0.72, now, 0.22);
      }
    }

    if (this.rainActive) this.applyRainMix(now);
    if (this.snowActive) this.applySnowWindMix(now);
  }

  /**
   * Coordinates for a sound made by vehicles at (x, y), or undefined when the listener rides in one of them:
   * their own car must stay on the unmuffled cabin bus, every other car must fade with distance.
   */
  public vehicleSoundCoords(x: number, y: number, ...vehicles: { id: string }[]): SpatialCoords | undefined {
    const ownId = this.physics.listener.vehicleId;
    return ownId && vehicles.some((v) => v.id === ownId) ? undefined : { x, y };
  }

  public updateWorldSoundscape(
    dt: number,
    traffic: readonly TrafficEmitterSample[],
    nearestTrain: TrainEmitterSample | null,
    river: RiverSample | null
  ) {
    if (!this.ctx || this.isMuted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    this.ambientTickPhase += dt;

    this.updateTrafficPool(traffic, now);
    this.updateTrainLoop(nearestTrain, now);
    this.updateRiverLoop(river, now);

    // Subtle organic breathing on continuous rain & wind dual-phase layers so NO loop ever feels static
    if (this.rainActive && this.rainExtGain && this.rainExtGainB) {
      this.rainPhase += dt;
      this.applyRainMix(now);
    }
    if (this.snowActive && this.windGain && this.windGainB) {
      this.windPhase += dt;
      this.applySnowWindMix(now);
    }
  }

  // --- ENVELOPE-SAFE, ORGANICALLY VARIED SPATIAL ONE-SHOT HELPER ---
  private playSpatialSample(
    bank: AudioBankKey,
    volume: number,
    opts?: {
      x?: number;
      y?: number;
      vx?: number;
      vy?: number;
      refDistM?: number;
      maxDistM?: number;
      rolloff?: number;
      enableDelay?: boolean;
      enableDoppler?: boolean;
      enableOcclusion?: boolean;
      ignoreCabinFilter?: boolean;
      rate?: number;
      rateJitter?: number;
      gainJitter?: number;
      highpassHz?: number;
      lowpassHz?: number;
      reverbScale?: number;
      bus?: 'world' | 'foley' | 'cabin' | 'ui';
      maxDur?: number;
      offset?: number;
      attackSec?: number;
      releaseSec?: number;
      index?: number;
    }
  ): boolean {
    if (!this.ctx || this.isMuted) return false;
    const buf = audioAssets.getCached(bank, opts?.index);
    if (!buf) {
      void audioAssets.getBuffer(this.ctx, bank, opts?.index);
      return false;
    }

    const now = this.ctx.currentTime;
    const hasCoords = opts?.x !== undefined && opts?.y !== undefined;
    let ac: SpatialAcousticsResult | null = null;

    if (hasCoords) {
      const solveOpts: SpatialSolveOpts = {
        vx: opts?.vx,
        vy: opts?.vy,
        refDistM: opts?.refDistM ?? 6.5,
        maxDistM: opts?.maxDistM ?? 140,
        rolloff: opts?.rolloff ?? 1.3,
        enableDelay: opts?.enableDelay ?? true,
        enableDoppler: opts?.enableDoppler ?? true,
        enableOcclusion: opts?.enableOcclusion ?? true,
        ignoreCabinFilter: opts?.ignoreCabinFilter ?? false,
      };
      ac = this.physics.solvePoint(opts!.x!, opts!.y!, solveOpts);
      if (!ac.audible) return true;
    }

    // Subtle organic variation on EVERY playback so no two repeated events sound cloned
    const rateJit = opts?.rateJitter ?? 0.045;
    const jitter = rateJit > 0 ? 1 + (Math.random() * 2 - 1) * rateJit : 1;
    const gainJit = opts?.gainJitter ?? 0.06;
    const gJitter = gainJit > 0 ? 1 + (Math.random() * 2 - 1) * gainJit : 1;
    const brightJitter = 1 + (Math.random() * 2 - 1) * 0.08;

    const baseRate = (opts?.rate ?? 1) * jitter;
    const finalRate = clampVal(baseRate * (ac ? ac.dopplerRate : 1), 0.45, 2.2);
    const delay = ac ? ac.delaySec : 0;
    const startAt = now + delay;
    const finalGain = clampVal(volume * gJitter * (ac ? ac.gain : 1), 0, 1.35);
    if (finalGain < 0.002) return true;

    const offset = clampVal(opts?.offset ?? 0, 0, Math.max(0, buf.duration - 0.04));
    const availBufSec = Math.max(0.02, buf.duration - offset);
    const playRealSec =
      opts?.maxDur !== undefined ? Math.min(opts.maxDur, availBufSec / finalRate) : availBufSec / finalRate;

    // Guaranteed smooth attack & release envelope (eliminates ALL hard starts & chopped tails)
    const attackSec = clampVal(
      opts?.attackSec ?? (offset > 0.015 ? 0.016 : 0.006),
      0.003,
      Math.max(0.004, playRealSec * 0.35)
    );
    const releaseSec = clampVal(
      opts?.releaseSec ?? (opts?.maxDur !== undefined ? 0.048 : 0.028),
      0.008,
      Math.max(0.01, playRealSec * 0.55)
    );

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.setValueAtTime(finalRate, startAt);

    let tail: AudioNode = src;
    const extraNodes: AudioNode[] = [];

    if (opts?.highpassHz && opts.highpassHz > 25) {
      const hp = this.ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.setValueAtTime(opts.highpassHz, startAt);
      tail.connect(hp);
      tail = hp;
      extraNodes.push(hp);
    }

    const rawLp = (opts?.lowpassHz ?? 19500) * brightJitter;
    const targetLp = Math.min(rawLp, ac ? ac.lowpassHz : 20500);
    if (targetLp < 18500) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(clampVal(targetLp, 120, 20500), startAt);
      tail.connect(lp);
      tail = lp;
      extraNodes.push(lp);
    }

    const gainNode = this.ctx.createGain();
    gainNode.gain.setValueAtTime(0.0001, startAt);
    gainNode.gain.linearRampToValueAtTime(finalGain, startAt + attackSec);
    if (playRealSec > attackSec + releaseSec + 0.008) {
      const relStart = startAt + playRealSec - releaseSec;
      gainNode.gain.setValueAtTime(finalGain, relStart);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, startAt + playRealSec);
    } else {
      gainNode.gain.exponentialRampToValueAtTime(0.0001, startAt + Math.max(attackSec + 0.006, playRealSec));
    }

    tail.connect(gainNode);
    tail = gainNode;
    extraNodes.push(gainNode);

    if (ac && Math.abs(ac.pan) > 0.01) {
      const panner = this.ctx.createStereoPanner();
      panner.pan.setValueAtTime(ac.pan, startAt);
      tail.connect(panner);
      tail = panner;
      extraNodes.push(panner);
    }

    const bus = opts?.bus ?? (hasCoords ? 'world' : 'foley');
    if (bus === 'ui') {
      tail.connect(this.getUINode());
    } else if (bus === 'cabin') {
      tail.connect(this.getCabinNode());
    } else if (bus === 'foley') {
      tail.connect(this.getFoleyNode());
      const rev = this.getWorldReverbNode();
      const revScale = opts?.reverbScale ?? (this.physics.listener.isInsideBuilding ? 0.25 : 0.14);
      if (rev && revScale > 0.01) {
        const send = this.ctx.createGain();
        send.gain.setValueAtTime(revScale, startAt);
        tail.connect(send);
        send.connect(rev);
        extraNodes.push(send);
      }
    } else {
      tail.connect(this.getWorldDryNode());
      const rev = this.getWorldReverbNode();
      const revScale = (opts?.reverbScale ?? 1.0) * (ac ? ac.reverbSend : 0.28);
      if (rev && revScale > 0.01) {
        const send = this.ctx.createGain();
        send.gain.setValueAtTime(clampVal(revScale, 0, 0.9), startAt);
        tail.connect(send);
        send.connect(rev);
        extraNodes.push(send);
      }
    }

    this.bindAutoCleanup(src, ...extraNodes);
    if (opts?.maxDur !== undefined) {
      src.start(startAt, offset, Math.max(0.02, playRealSec * finalRate + 0.01));
    } else {
      src.start(startAt, offset);
    }
    return true;
  }

  // --- PLAYER VEHICLE ENGINE (Dual-Phase Anti-Loop Samples + Per-Vehicle Cylinder Fingerprint) ---
  public setEngineProfile(opts: EngineProfileOpts) {
    const prevKey = `${this.engineProfile.vehicleId}|${this.engineProfile.engineId}|${this.engineProfile.carType}`;
    this.engineProfile = { ...this.engineProfile, ...opts };
    const nextKey = `${this.engineProfile.vehicleId}|${this.engineProfile.engineId}|${this.engineProfile.carType}`;
    if (prevKey !== nextKey) {
      this.engineFingerprint = getEngineFingerprint(
        this.engineProfile.carType,
        this.engineProfile.engineId,
        this.engineProfile.vehicleId
      );
    }
    const prevFamily = this.engineFamily;
    this.engineFamily = this.resolveEngineFamily(this.engineProfile);
    if (this.isEngineRunning && (prevFamily !== this.engineFamily || prevKey !== nextKey)) {
      this.stopEngine(true);
      this.startEngine(false);
    }
  }

  private resolveEngineFamily(opts: EngineProfileOpts): EngineSoundFamily {
    const t = (opts.carType || '').toLowerCase();
    const fuel = (opts.fuelType || '').toLowerCase();
    if (opts.isElectric || t.includes('tram') || t.includes('electric') || fuel === 'electric') {
      return 'electric';
    }
    if (t.includes('moto') || t.includes('scooter') || t.includes('moped') || t.includes('atv') || t.includes('quad')) {
      return 'moto';
    }
    if (t.includes('tractor') || t.includes('excavator') || t.includes('bulldozer') || t.includes('crane')) {
      return 'heavy';
    }
    if (t.includes('bus') || t.includes('trolley')) {
      return 'bus';
    }
    if (fuel === 'diesel' || t.includes('truck') || t.includes('semi') || t.includes('firetruck') || t.includes('tanker')) {
      return 'diesel';
    }
    if (t.includes('sport') || t.includes('super') || t.includes('muscle') || t.includes('coupe') || t.includes('race')) {
      return 'sport';
    }
    return 'petrol';
  }

  private getEngineBanksForFamily(family: EngineSoundFamily): { low: AudioBankKey; high: AudioBankKey } {
    switch (family) {
      case 'sport':
        return { low: 'engine_v8_idle', high: 'engine_sport_rev' };
      case 'diesel':
        return { low: 'engine_diesel_idle', high: 'engine_heavy_idle' };
      case 'heavy':
        return { low: 'engine_heavy_idle', high: 'engine_diesel_idle' };
      case 'bus':
        return { low: 'engine_bus_idle', high: 'engine_diesel_idle' };
      case 'moto':
        return { low: 'engine_moto_idle', high: 'engine_petrol_mid' };
      case 'electric':
        return { low: 'engine_city_idle', high: 'engine_petrol_mid' };
      case 'petrol':
      default:
        return { low: 'engine_city_idle', high: 'engine_petrol_mid' };
    }
  }

  public startEngine(playStarter: boolean = false) {
    if (!this.ctx || this.isMuted || this.isEngineRunning) return;
    try {
      const now = this.ctx.currentTime;
      this.engineGen++;
      this.isEngineRunning = true;
      const fp = this.engineFingerprint;

      this.engineMasterGain = this.ctx.createGain();
      this.engineMasterGain.gain.setValueAtTime(0.0005, now);
      this.engineMasterGain.gain.linearRampToValueAtTime(0.26 * this.engineVolume, now + 0.24);

      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.setValueAtTime(1200 * fp.exhaustBright, now);
      this.engineFilter.Q.setValueAtTime(0.85 + fp.roughness * 0.4, now);

      this.engineFilter.connect(this.engineMasterGain);
      this.engineMasterGain.connect(this.getCabinNode());

      const banks = this.getEngineBanksForFamily(this.engineFamily);
      const lowBuf = audioAssets.getCached(banks.low);
      const highBuf = audioAssets.getCached(banks.high);

      if (this.engineFamily !== 'electric') {
        if (lowBuf) {
          this.attachLowEnginePair(lowBuf, now);
        } else {
          void audioAssets.getBuffer(this.ctx, banks.low);
        }

        if (highBuf) {
          this.engineHighSrc = this.ctx.createBufferSource();
          this.engineHighSrc.buffer = highBuf;
          this.engineHighSrc.loop = true;
          this.engineHighGain = this.ctx.createGain();
          this.engineHighGain.gain.setValueAtTime(0.05, now);
          this.engineHighSrc.connect(this.engineHighGain);
          this.engineHighGain.connect(this.engineFilter);
          this.engineHighSrc.start(now, Math.random() * Math.max(0.1, highBuf.duration - 0.1));
        } else {
          void audioAssets.getBuffer(this.ctx, banks.high);
        }

        // Physical sub-harmonic piston firing pulse scaled to cylinder count & displacement
        this.engineSubOsc = this.ctx.createOscillator();
        this.engineSubOsc.type = fp.roughness > 0.42 ? 'sawtooth' : 'triangle';
        this.engineSubOsc.frequency.setValueAtTime(28 * fp.bodyScale * fp.cylinderMult, now);
        this.engineSubGain = this.ctx.createGain();
        this.engineSubGain.gain.setValueAtTime(lowBuf ? 0.13 : 0.28, now);
        this.engineSubOsc.connect(this.engineSubGain);
        this.engineSubGain.connect(this.engineFilter);
        this.engineSubOsc.start(now);

        // Dynamic intake air rushing noise (scales with throttle load -> kills flat loop feel)
        const noise = this.getNoiseBuffer();
        if (noise) {
          this.engineIntakeSrc = this.ctx.createBufferSource();
          this.engineIntakeSrc.buffer = noise;
          this.engineIntakeSrc.loop = true;
          this.engineIntakeFilter = this.ctx.createBiquadFilter();
          this.engineIntakeFilter.type = 'bandpass';
          this.engineIntakeFilter.frequency.setValueAtTime(420, now);
          this.engineIntakeFilter.Q.setValueAtTime(0.7, now);
          this.engineIntakeGain = this.ctx.createGain();
          this.engineIntakeGain.gain.setValueAtTime(0.01, now);
          this.engineIntakeSrc.connect(this.engineIntakeFilter);
          this.engineIntakeFilter.connect(this.engineIntakeGain);
          this.engineIntakeGain.connect(this.engineFilter);
          this.engineIntakeSrc.start(now, Math.random() * Math.max(0.2, noise.duration - 0.2));
        }
      }

      // Turbocharger / electric inverter layer
      this.engineTurboOsc = this.ctx.createOscillator();
      this.engineTurboOsc.type = 'sine';
      this.engineTurboOsc.frequency.setValueAtTime(
        this.engineFamily === 'electric' ? 280 * fp.pitchScale : fp.turboBaseHz,
        now
      );
      this.engineTurboGain = this.ctx.createGain();
      this.engineTurboGain.gain.setValueAtTime(0.0002, now);
      this.engineTurboOsc.connect(this.engineTurboGain);
      this.engineTurboGain.connect(this.engineMasterGain);
      this.engineTurboOsc.start(now);

      if (playStarter && this.engineFamily !== 'electric' && now - this.lastStartCrankAt > 1.2) {
        this.lastStartCrankAt = now;
        // Subtle ignition key turn click right before cranking
        this.playIgnitionClick('acc');
        setTimeout(() => {
          if (!this.isEngineRunning) return;
          this.playSpatialSample('engine_start', 0.34 * this.engineVolume, {
            bus: 'cabin',
            rate:
              (this.engineFamily === 'diesel' || this.engineFamily === 'heavy' ? 0.84 : 1.0) *
              fp.pitchScale,
            rateJitter: 0.04,
            maxDur: 1.05,
            attackSec: 0.015,
            releaseSec: 0.14,
          });
        }, 70);
      }
    } catch (e) {
      console.warn('Error starting hybrid engine audio', e);
    }
  }

  /** Dual phase-offset & micro-detuned engine bed so the human ear never detects a repeating loop seam */
  private attachLowEnginePair(lowBuf: AudioBuffer, now: number) {
    if (!this.ctx || !this.engineFilter) return;
    this.engineLowGain = this.ctx.createGain();
    this.engineLowGain.gain.setValueAtTime(0.85, now);
    this.engineLowGain.connect(this.engineFilter);

    const gA = this.ctx.createGain();
    const gB = this.ctx.createGain();
    gA.gain.setValueAtTime(0.62, now);
    gB.gain.setValueAtTime(0.42, now);
    gA.connect(this.engineLowGain);
    gB.connect(this.engineLowGain);

    this.engineLowSrc = this.ctx.createBufferSource();
    this.engineLowSrc.buffer = lowBuf;
    this.engineLowSrc.loop = true;
    this.engineLowSrc.connect(gA);
    const startA = Math.random() * Math.max(0.1, lowBuf.duration - 0.1);
    this.engineLowSrc.start(now, startA);

    this.engineLowSrcB = this.ctx.createBufferSource();
    this.engineLowSrcB.buffer = lowBuf;
    this.engineLowSrcB.loop = true;
    this.engineLowSrcB.connect(gB);
    const startB = (startA + lowBuf.duration * 0.47) % Math.max(0.15, lowBuf.duration);
    this.engineLowSrcB.start(now, startB);
  }

  public updateEngine(speedRatio: number, isAccelerating: boolean) {
    if (!this.ctx || this.isMuted || !this.isEngineRunning) return;
    const now = this.ctx.currentTime;
    const r = clampVal(speedRatio, 0.06, 1.35);
    const fp = this.engineFingerprint;

    this.engineFlutterPhase += 0.016 * fp.idleFlutterHz * Math.PI * 2;
    const flutter =
      (Math.sin(this.engineFlutterPhase) * 0.65 + Math.sin(this.engineFlutterPhase * 2.31 + 1.4) * 0.35) *
      fp.idleFlutter *
      clampVal(1.2 - r, 0.25, 1.0);

    const banks = this.getEngineBanksForFamily(this.engineFamily);
    if (this.engineFamily !== 'electric' && !this.engineLowSrc && this.engineFilter) {
      const lowBuf = audioAssets.getCached(banks.low);
      if (lowBuf) {
        this.attachLowEnginePair(lowBuf, now);
        if (this.engineSubGain) this.engineSubGain.gain.setTargetAtTime(0.13, now, 0.12);
      }
    }
    if (this.engineFamily !== 'electric' && !this.engineHighSrc && this.engineFilter) {
      const highBuf = audioAssets.getCached(banks.high);
      if (highBuf) {
        this.engineHighSrc = this.ctx.createBufferSource();
        this.engineHighSrc.buffer = highBuf;
        this.engineHighSrc.loop = true;
        this.engineHighGain = this.ctx.createGain();
        this.engineHighGain.gain.setValueAtTime(0.06, now);
        this.engineHighSrc.connect(this.engineHighGain);
        this.engineHighGain.connect(this.engineFilter);
        this.engineHighSrc.start(now, Math.random() * Math.max(0.1, highBuf.duration - 0.1));
      }
    }

    const loadBoost = isAccelerating ? 1 : 0;
    const exhDamage = clampVal(1 - (this.engineProfile.exhaustHealth ?? 1), 0, 1);

    const lowBlend = clampVal(1 - (r - 0.18) / 0.56, 0.14, 1.0);
    const highBlend = clampVal((r - 0.14) / 0.58, 0.04, 1.0);

    const lowRate = clampVal((0.82 + r * 0.62 + loadBoost * 0.05 + flutter) * fp.pitchScale, 0.62, 1.72);
    const highRate = clampVal((0.68 + r * 0.78 + loadBoost * 0.06 + flutter * 0.7) * fp.pitchScale, 0.58, 1.85);

    if (this.engineLowSrc) this.engineLowSrc.playbackRate.setTargetAtTime(lowRate, now, 0.06);
    // Micro-detuned second engine voice destroys phase-locked loop perception completely
    if (this.engineLowSrcB) this.engineLowSrcB.playbackRate.setTargetAtTime(lowRate * 0.968, now, 0.08);
    if (this.engineHighSrc) this.engineHighSrc.playbackRate.setTargetAtTime(highRate, now, 0.06);
    if (this.engineLowGain) this.engineLowGain.gain.setTargetAtTime(lowBlend * 0.9, now, 0.09);
    if (this.engineHighGain) {
      this.engineHighGain.gain.setTargetAtTime(highBlend * (0.82 + loadBoost * 0.28), now, 0.09);
    }

    // Sub firing frequency matched to cylinder count & displacement
    const baseFireHz =
      this.engineFamily === 'diesel' || this.engineFamily === 'heavy'
        ? 20
        : this.engineFamily === 'moto'
        ? 34
        : 26;
    const subHz = clampVal((baseFireHz + r * 86 + loadBoost * 10) * fp.bodyScale * (0.82 + fp.cylinderMult * 0.18) * (1 + flutter * 0.5), 18, 220);
    if (this.engineSubOsc) this.engineSubOsc.frequency.setTargetAtTime(subHz, now, 0.06);

    // Intake rush opens cleanly under acceleration
    if (this.engineIntakeFilter && this.engineIntakeGain) {
      this.engineIntakeFilter.frequency.setTargetAtTime(340 + r * 1150 + loadBoost * 420, now, 0.08);
      this.engineIntakeGain.gain.setTargetAtTime(
        (0.015 + r * 0.055 + loadBoost * 0.085) * (1 + exhDamage * 0.45),
        now,
        0.09
      );
    }

    // Cabin enclosure + throttle load + damaged exhaust spectral opening
    const enc = clampVal(this.physics.listener.vehicleCabinEnclosure, 0, 1);
    const cabinMaxHz = enc > 0.1 ? 2600 - enc * 1120 : 7600;
    const targetCutoff = clampVal(
      cabinMaxHz * fp.exhaustBright * (0.45 + r * 0.55 + loadBoost * 0.34 + exhDamage * 0.9),
      380,
      9800
    );
    if (this.engineFilter) this.engineFilter.frequency.setTargetAtTime(targetCutoff, now, 0.08);

    // Turbo / EV inverter whine
    if (this.engineTurboOsc && this.engineTurboGain) {
      if (this.engineFamily === 'electric') {
        this.engineTurboOsc.frequency.setTargetAtTime((200 + r * 1450) * fp.pitchScale, now, 0.06);
        this.engineTurboGain.gain.setTargetAtTime((0.02 + r * 0.06) * this.engineVolume, now, 0.08);
      } else if (this.engineProfile.isTurbo || this.engineFamily === 'sport' || this.engineFamily === 'diesel') {
        const turboHz = fp.turboBaseHz + r * 3100 + loadBoost * 460;
        const turboVol = isAccelerating && r > 0.22 ? clampVal((r - 0.2) * 0.055, 0, 0.048) : 0.0002;
        this.engineTurboOsc.frequency.setTargetAtTime(turboHz, now, 0.09);
        this.engineTurboGain.gain.setTargetAtTime(turboVol * this.engineVolume, now, 0.1);
      } else {
        this.engineTurboGain.gain.setTargetAtTime(0.0002, now, 0.1);
      }
    }

    // Subtle exhaust overrun burble when lifting off throttle at high RPM
    if (
      this.enginePrevAccel &&
      !isAccelerating &&
      this.enginePrevRpmRatio > 0.56 &&
      (this.engineFamily === 'sport' || exhDamage > 0.35) &&
      now > this.engineBackfireCooldown
    ) {
      this.engineBackfireCooldown = now + 0.75 + Math.random() * 0.35;
      this.playExhaustPop(0.24 + exhDamage * 0.45);
    }

    const masterLvl =
      this.engineVolume *
      (this.engineFamily === 'electric'
        ? 0.24
        : (0.2 + r * 0.16 + loadBoost * 0.07) * (1 + exhDamage * 0.38));
    if (this.engineMasterGain) {
      this.engineMasterGain.gain.setTargetAtTime(clampVal(masterLvl, 0.02, 0.62), now, 0.08);
    }

    this.enginePrevRpmRatio = r;
    this.enginePrevAccel = isAccelerating;
  }

  private playExhaustPop(intensity: number) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const pops = 1 + (Math.random() > 0.45 ? 1 : 0) + (Math.random() > 0.8 ? 1 : 0);
    for (let i = 0; i < pops; i++) {
      const t = now + i * (0.07 + Math.random() * 0.085);
      this.spawnNoiseBurst(
        t,
        0.095 + Math.random() * 0.04,
        (190 + Math.random() * 170) * this.engineFingerprint.exhaustBright,
        2.3,
        0.16 * intensity * this.engineVolume,
        this.getCabinNode(),
        { attack: 0.008 }
      );
    }
  }

  public stopEngine(immediate: boolean = false) {
    if (!this.isEngineRunning) return;
    this.isEngineRunning = false;
    const gen = ++this.engineGen;
    const nodes = {
      master: this.engineMasterGain,
      filter: this.engineFilter,
      low: this.engineLowSrc,
      lowB: this.engineLowSrcB,
      lowG: this.engineLowGain,
      high: this.engineHighSrc,
      highG: this.engineHighGain,
      sub: this.engineSubOsc,
      subG: this.engineSubGain,
      intake: this.engineIntakeSrc,
      intakeF: this.engineIntakeFilter,
      intakeG: this.engineIntakeGain,
      turbo: this.engineTurboOsc,
      turboG: this.engineTurboGain,
    };
    this.engineMasterGain = null;
    this.engineFilter = null;
    this.engineLowSrc = null;
    this.engineLowSrcB = null;
    this.engineLowGain = null;
    this.engineHighSrc = null;
    this.engineHighGain = null;
    this.engineSubOsc = null;
    this.engineSubGain = null;
    this.engineIntakeSrc = null;
    this.engineIntakeFilter = null;
    this.engineIntakeGain = null;
    this.engineTurboOsc = null;
    this.engineTurboGain = null;

    const cleanup = () => {
      try { nodes.low?.stop(); nodes.low?.disconnect(); } catch {}
      try { nodes.lowB?.stop(); nodes.lowB?.disconnect(); } catch {}
      try { nodes.high?.stop(); nodes.high?.disconnect(); } catch {}
      try { nodes.sub?.stop(); nodes.sub?.disconnect(); } catch {}
      try { nodes.intake?.stop(); nodes.intake?.disconnect(); } catch {}
      try { nodes.turbo?.stop(); nodes.turbo?.disconnect(); } catch {}
      try {
        nodes.lowG?.disconnect();
        nodes.highG?.disconnect();
        nodes.subG?.disconnect();
        nodes.intakeF?.disconnect();
        nodes.intakeG?.disconnect();
        nodes.turboG?.disconnect();
        nodes.filter?.disconnect();
        nodes.master?.disconnect();
      } catch {}
    };

    if (immediate || !this.ctx || !nodes.master) {
      cleanup();
      return;
    }
    const now = this.ctx.currentTime;
    // Gentle pitch spin-down + fade so turning off never sounds cut
    if (nodes.low) nodes.low.playbackRate.setTargetAtTime(0.48, now, 0.12);
    if (nodes.lowB) nodes.lowB.playbackRate.setTargetAtTime(0.46, now, 0.12);
    if (nodes.sub) nodes.sub.frequency.setTargetAtTime(16, now, 0.11);
    nodes.master.gain.setTargetAtTime(0, now, 0.085);
    setTimeout(() => {
      void gen;
      cleanup();
    }, 280);
  }

  /** Realistic vehicle ignition turn-off: key click + winding shudder + cooling metal tick */
  public playVehicleEngineOff(carType?: string, vehicleId?: string | number) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const fp = getEngineFingerprint(carType, undefined, vehicleId);
    const dest = this.getCabinNode();
    this.playIgnitionClick('off');
    this.spawnToneBurst(now + 0.04, 0.24, 72 * fp.bodyScale, 26, 0.18 * this.engineVolume, 'triangle', dest, 0.015);
    this.spawnNoiseBurst(now + 0.03, 0.22, 160 * fp.exhaustBright, 1.5, 0.12 * this.engineVolume, dest, {
      attack: 0.02,
      filterEndHz: 75,
    });
    // Subtle hot exhaust heat-ping ~0.45-0.9s later
    setTimeout(() => {
      if (!this.ctx || this.isMuted) return;
      const t = this.ctx.currentTime;
      this.spawnToneBurst(t, 0.075, 2400 + Math.random() * 900, 1950 + Math.random() * 500, 0.022, 'sine', this.getCabinNode(), 0.003);
    }, 420 + Math.random() * 480);
  }

  // --- TIRE SCREECH (Dual-phase seamless skid + dynamic stick-slip resonance) ---
  public startTireScreech(intensity: number = 0.5) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const clamped = clampVal(intensity, 0.05, 1.0);
    this.screechPhase += 0.016 * 5.2;
    const wobble = Math.sin(this.screechPhase) * 140 + Math.sin(this.screechPhase * 2.13) * 85;

    if (this.isScreeching && this.screechGain && this.screechFilter) {
      this.screechGain.gain.setTargetAtTime(clamped * 0.28, now, 0.07);
      this.screechFilter.frequency.setTargetAtTime(clampVal(1850 + clamped * 2300 + wobble, 900, 5200), now, 0.06);
      if (this.screechSquealFilter) {
        this.screechSquealFilter.frequency.setTargetAtTime(clampVal(2450 + clamped * 1650 - wobble * 0.6, 1200, 5400), now, 0.06);
      }
      if (this.screechSrc) {
        this.screechSrc.playbackRate.setTargetAtTime(0.86 + clamped * 0.26, now, 0.07);
      }
      if (this.screechSrcB) {
        this.screechSrcB.playbackRate.setTargetAtTime(0.95 + clamped * 0.22, now, 0.08);
      }
      return;
    }

    try {
      this.screechGen++;
      this.isScreeching = true;

      this.screechGain = this.ctx.createGain();
      this.screechGain.gain.setValueAtTime(0.0005, now);
      this.screechGain.gain.linearRampToValueAtTime(clamped * 0.28, now + 0.08);

      this.screechFilter = this.ctx.createBiquadFilter();
      this.screechFilter.type = 'bandpass';
      this.screechFilter.frequency.setValueAtTime(1850 + clamped * 2300, now);
      this.screechFilter.Q.setValueAtTime(1.15, now);

      this.screechSquealFilter = this.ctx.createBiquadFilter();
      this.screechSquealFilter.type = 'peaking';
      this.screechSquealFilter.frequency.setValueAtTime(2600, now);
      this.screechSquealFilter.Q.setValueAtTime(4.2, now);
      this.screechSquealFilter.gain.setValueAtTime(6.0, now);

      this.screechFilter.connect(this.screechSquealFilter);
      this.screechSquealFilter.connect(this.screechGain);
      this.screechGain.connect(this.getCabinNode());

      const buf = audioAssets.getCached('tire_skid') || this.getNoiseBuffer();
      if (buf) {
        const dur = Math.max(0.2, buf.duration);
        const startA = Math.random() * dur * 0.8;
        this.screechSrc = this.ctx.createBufferSource();
        this.screechSrc.buffer = buf;
        this.screechSrc.loop = true;
        this.screechSrc.playbackRate.setValueAtTime(0.86 + clamped * 0.26, now);
        const gA = this.ctx.createGain();
        gA.gain.setValueAtTime(0.65, now);
        this.screechSrc.connect(gA);
        gA.connect(this.screechFilter);
        this.screechSrc.start(now, startA);

        // Phase-shifted secondary layer eliminates any audible skid loop restart
        this.screechSrcB = this.ctx.createBufferSource();
        this.screechSrcB.buffer = buf;
        this.screechSrcB.loop = true;
        this.screechSrcB.playbackRate.setValueAtTime(0.95 + clamped * 0.22, now);
        const gB = this.ctx.createGain();
        gB.gain.setValueAtTime(0.45, now);
        this.screechSrcB.connect(gB);
        gB.connect(this.screechFilter);
        this.screechSrcB.start(now, (startA + dur * 0.51) % dur);
      } else {
        void audioAssets.getBuffer(this.ctx, 'tire_skid');
      }
    } catch {}
  }

  public stopTireScreech() {
    if (!this.isScreeching) return;
    this.isScreeching = false;
    this.screechGen++;
    const src = this.screechSrc;
    const srcB = this.screechSrcB;
    const osc = this.screechFallbackOsc;
    const filter = this.screechFilter;
    const squeal = this.screechSquealFilter;
    const gain = this.screechGain;
    this.screechSrc = null;
    this.screechSrcB = null;
    this.screechFallbackOsc = null;
    this.screechFilter = null;
    this.screechSquealFilter = null;
    this.screechGain = null;

    if (gain && this.ctx) {
      gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.065);
    }
    setTimeout(() => {
      try { src?.stop(); src?.disconnect(); } catch {}
      try { srcB?.stop(); srcB?.disconnect(); } catch {}
      try { osc?.stop(); osc?.disconnect(); } catch {}
      try { filter?.disconnect(); squeal?.disconnect(); gain?.disconnect(); } catch {}
    }, 150);
  }

  /** Metallic brake pad squeal when lightly braking at low urban speeds */
  public playBrakeSqueak(intensity: number = 0.5, coords?: SpatialCoords) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastBrakeSqueakAt < 1.35) return;
    this.lastBrakeSqueakAt = now;
    const imp = clampVal(intensity, 0.15, 1.0);
    if (
      !this.playSpatialSample('brake_squeak', 0.14 * imp, {
        ...coords,
        bus: coords?.x !== undefined ? 'world' : 'cabin',
        rate: 0.92 + Math.random() * 0.22,
        maxDur: 0.65 + Math.random() * 0.45,
        attackSec: 0.055,
        releaseSec: 0.12,
        refDistM: 6,
        maxDistM: 55,
      })
    ) {
      const dest = coords?.x !== undefined ? this.getWorldDryNode() : this.getCabinNode();
      this.spawnToneBurst(now, 0.35, 3150 + Math.random() * 650, 2980 + Math.random() * 550, 0.04 * imp, 'sine', dest, 0.06);
    }
  }

  // --- POLYPHONIC PHYSICALLY MODELED HORN ENGINE ---
  /**
   * Every single vehicle gets its own unique harmonic diaphragm/air-horn voice
   * (zero loop seams, zero conflicting duplicate triggers, unique pitch/timbre per vehicleId!).
   */
  public playHorn(
    carType?: string,
    autoStopMs?: number,
    coords?: SpatialCoords,
    voiceId?: string | number
  ) {
    if (!this.ctx || this.isMuted) return;
    const key = voiceId !== undefined && voiceId !== null ? String(voiceId) : 'local';
    // Stop any previous instance of THIS exact vehicle voice only (never kills another player's horn)
    this.stopHorn(true, key);

    const now = this.ctx.currentTime;
    const profile = getVehicleHornProfile(carType, voiceId ?? carType ?? 'local');
    const hasCoords = coords?.x !== undefined && coords?.y !== undefined;
    const ac = hasCoords
      ? this.physics.solvePoint(coords!.x!, coords!.y!, {
          vx: coords?.vx,
          vy: coords?.vy,
          refDistM: 12,
          maxDistM: 185,
          enableDelay: false,
        })
      : null;
    if (ac && !ac.audible) return;

    const cleanupList: AudioNode[] = [];
    const oscNodes: OscillatorNode[] = [];

    const masterGain = this.ctx.createGain();
    const vol = profile.volume * (ac ? ac.gain : 1.0) * (this.physics.listener.vehicleCabinEnclosure > 0.3 && !hasCoords ? 0.72 : 1.0);
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.linearRampToValueAtTime(vol, now + profile.attackSec);
    cleanupList.push(masterGain);

    // Horn bell / disc housing resonator
    const bodyFilter = this.ctx.createBiquadFilter();
    bodyFilter.type = 'bandpass';
    bodyFilter.frequency.setValueAtTime(profile.bodyHz, now);
    bodyFilter.Q.setValueAtTime(profile.bodyQ, now);
    cleanupList.push(bodyFilter);

    // Brass / electromagnetic diaphragm saturation
    const shaper = this.ctx.createWaveShaper();
    shaper.curve = this.getSaturationCurve(profile.drive);
    cleanupList.push(shaper);

    // Warm lowpass ceiling (also blends air absorption / cabin enclosure)
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    const encCut = !hasCoords && this.physics.listener.vehicleCabinEnclosure > 0.25 ? 2100 : 12000;
    const lpHz = Math.min(profile.lowpassHz, encCut, ac ? ac.lowpassHz : 20000);
    lp.frequency.setValueAtTime(clampVal(lpHz, 520, 12000), now);
    lp.Q.setValueAtTime(0.8, now);
    cleanupList.push(lp);

    // Dry + resonator parallel blend so fundamentals keep chest punch while bell adds realism
    const dryMix = this.ctx.createGain();
    dryMix.gain.setValueAtTime(0.58, now);
    const bellMix = this.ctx.createGain();
    bellMix.gain.setValueAtTime(0.68, now);
    cleanupList.push(dryMix, bellMix);

    const mixBus = this.ctx.createGain();
    mixBus.gain.setValueAtTime(1.0, now);
    cleanupList.push(mixBus);

    mixBus.connect(shaper);
    shaper.connect(dryMix);
    shaper.connect(bodyFilter);
    bodyFilter.connect(bellMix);
    dryMix.connect(lp);
    bellMix.connect(lp);
    lp.connect(masterGain);

    let outTail: AudioNode = masterGain;
    if (ac) {
      const pan = this.ctx.createStereoPanner();
      pan.pan.setValueAtTime(ac.pan, now);
      outTail.connect(pan);
      outTail = pan;
      cleanupList.push(pan);

      const rev = this.getWorldReverbNode();
      if (rev) {
        const send = this.ctx.createGain();
        send.gain.setValueAtTime(clampVal(ac.reverbSend * 0.5, 0, 0.7), now);
        outTail.connect(send);
        send.connect(rev);
        cleanupList.push(send);
      }
      outTail.connect(this.getWorldDryNode());
    } else {
      outTail.connect(this.getCabinNode());
      const rev = this.getWorldReverbNode();
      if (rev) {
        const send = this.ctx.createGain();
        send.gain.setValueAtTime(0.16, now);
        outTail.connect(send);
        send.connect(rev);
        cleanupList.push(send);
      }
    }

    // Subtle organic diaphragm wobble LFO
    const lfo = this.ctx.createOscillator();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(6.8 + Math.random() * 2.5, now);
    const lfoG = this.ctx.createGain();
    lfoG.gain.setValueAtTime(profile.jitterHz, now);
    lfo.connect(lfoG);
    lfo.start(now);
    cleanupList.push(lfo, lfoG);

    const doppler = ac ? ac.dopplerRate : 1.0;
    for (let i = 0; i < profile.freqsHz.length; i++) {
      const targetHz = profile.freqsHz[i] * doppler;
      const osc = this.ctx.createOscillator();
      osc.type = profile.wave;
      osc.frequency.setValueAtTime(targetHz * profile.startPitchRatio, now);
      osc.frequency.exponentialRampToValueAtTime(targetHz, now + profile.attackSec * 1.35);
      lfoG.connect(osc.frequency);

      const og = this.ctx.createGain();
      og.gain.setValueAtTime(profile.weights[i] ?? 0.45, now);
      osc.connect(og);
      og.connect(mixBus);
      osc.start(now);
      oscNodes.push(osc);
      cleanupList.push(osc, og);
    }

    // Subtle relay click on steering horn pad activation
    if (profile.relayClick) {
      this.spawnNoiseBurst(now, 0.018, 2200, 2.2, vol * 0.16, hasCoords ? this.getWorldDryNode() : this.getCabinNode(), {
        attack: 0.002,
      });
    }

    // Pneumatic air valve rush on truck/bus/emergency air horns
    if (profile.airHiss) {
      this.spawnNoiseBurst(now, profile.attackSec * 1.8, 1850, 1.1, vol * 0.22, masterGain, {
        attack: 0.008,
        filterEndHz: 1100,
      });
    }

    const voice: ActiveHornVoice = {
      voiceId: key,
      nodes: cleanupList,
      masterGain,
      oscNodes,
      endPitchRatio: profile.endPitchRatio,
      releaseSec: profile.releaseSec,
      airHiss: profile.airHiss,
      autoStopTimer: null,
      stopped: false,
    };

    if (autoStopMs && autoStopMs > 0) {
      voice.autoStopTimer = setTimeout(() => this.stopHorn(false, key), autoStopMs);
    } else {
      this.armHornWatchdog(key, voice);
    }
    this.hornVoices.set(key, voice);
  }

  /**
   * A held horn lives only while its source keeps calling holdHorn. Without this it sounded
   * forever whenever the release never arrived (room left, vehicle no longer simulated).
   */
  private armHornWatchdog(key: string, voice: ActiveHornVoice, delayMs: number = HORN_HOLD_TIMEOUT_MS) {
    voice.heldAt ??= Date.now();
    voice.autoStopTimer = setTimeout(() => {
      const idleMs = Date.now() - (voice.heldAt ?? 0);
      if (idleMs >= HORN_HOLD_TIMEOUT_MS) this.stopHorn(false, key);
      else this.armHornWatchdog(key, voice, HORN_HOLD_TIMEOUT_MS - idleMs);
    }, delayMs);
  }

  public holdHorn(voiceId?: string | number) {
    const key = voiceId !== undefined && voiceId !== null ? String(voiceId) : 'local';
    const voice = this.hornVoices.get(key);
    if (voice) voice.heldAt = Date.now();
  }

  public stopHorn(immediate: boolean = false, voiceId?: string | number) {
    const key = voiceId !== undefined && voiceId !== null ? String(voiceId) : 'local';
    const voice = this.hornVoices.get(key);
    if (!voice || voice.stopped) return;
    voice.stopped = true;
    this.hornVoices.delete(key);

    if (voice.autoStopTimer) {
      clearTimeout(voice.autoStopTimer);
      voice.autoStopTimer = null;
    }

    const cleanup = () => {
      for (const n of voice.nodes) {
        try {
          if ('stop' in n && typeof (n as AudioScheduledSourceNode).stop === 'function') {
            (n as AudioScheduledSourceNode).stop();
          }
          n.disconnect();
        } catch {}
      }
    };

    if (immediate || !this.ctx) {
      cleanup();
      return;
    }

    const now = this.ctx.currentTime;
    const rel = Math.max(0.032, voice.releaseSec);
    // Natural diaphragm / air-pressure bleed down on release
    for (const osc of voice.oscNodes) {
      try {
        osc.frequency.cancelScheduledValues(now);
        const cur = Math.max(40, osc.frequency.value || 300);
        osc.frequency.setValueAtTime(cur, now);
        osc.frequency.exponentialRampToValueAtTime(cur * voice.endPitchRatio, now + rel);
      } catch {}
    }
    if (voice.airHiss) {
      this.spawnNoiseBurst(now, rel * 1.15, 1600, 1.0, 0.04, this.getCabinNode(), {
        attack: 0.006,
        filterEndHz: 700,
      });
    }
    try {
      voice.masterGain.gain.cancelScheduledValues(now);
      voice.masterGain.gain.setValueAtTime(Math.max(0.0002, voice.masterGain.gain.value || 0.2), now);
      voice.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + rel);
    } catch {}
    setTimeout(cleanup, Math.ceil(rel * 1000) + 45);
  }

  public stopAllHorns(immediate: boolean = false) {
    for (const key of Array.from(this.hornVoices.keys())) {
      this.stopHorn(immediate, key);
    }
  }

  // --- DOORS, TRUNK, HOOD, LOCKS & TURN SIGNALS ---
  public playCarDoor(isOpen: boolean = false, coords?: SpatialCoords, carType?: string, vehicleId?: string | number) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastDoorSoundAt < 0.08) return;
    this.lastDoorSoundAt = now;

    const dp = getDoorAudioProfile(carType, vehicleId);
    const bank: AudioBankKey = isOpen ? 'car_door_open' : 'car_door_close';

    // Layer recorded sample with physical per-vehicle door resonance & sheet metal ring
    this.playSpatialSample(bank, 0.34 * clampVal(dp.mass, 0.8, 1.25), {
      ...coords,
      bus: coords?.x !== undefined ? 'world' : 'cabin',
      rate: dp.rate,
      rateJitter: 0.045,
      attackSec: 0.005,
      releaseSec: 0.04,
      refDistM: 4,
      maxDistM: 48,
    });

    const sp = this.buildSpatialChain(coords, now, 'cabin', { refDistM: 4, maxDistM: 48 });
    if (!sp) return;
    const t = now + sp.delaySec;
    if (!isOpen) {
      // Cabin air-pressure compression thump
      this.spawnToneBurst(t + 0.01, 0.14, dp.thumpHz, dp.thumpHz * 0.48, 0.24 * dp.mass, 'sine', sp.dest, 0.006);
      // Door skin metal ring (much more audible on older thin cars like Lada)
      if (dp.tinFactor > 0.15) {
        this.spawnToneBurst(t + 0.008, dp.metalDecay, dp.metalHz, dp.metalHz * 0.86, 0.09 * dp.tinFactor, 'triangle', sp.dest, 0.004);
      }
      // Striker latch bite
      this.spawnNoiseBurst(t, 0.032, dp.latchHz, 2.8, 0.14, sp.dest, { attack: 0.002 });
    } else {
      // Handle release snap + hinge micro-creak on older cars
      this.spawnNoiseBurst(t, 0.028, dp.latchHz * 1.15, 2.5, 0.12, sp.dest, { attack: 0.002 });
      if (dp.tinFactor > 0.5) {
        this.spawnToneBurst(t + 0.06, 0.16, 480 + Math.random() * 140, 390 + Math.random() * 80, 0.035, 'sawtooth', sp.dest, 0.025);
      }
    }
  }

  public playBuildingDoor(coords?: SpatialCoords) {
    const bank: AudioBankKey = Math.random() > 0.45 ? 'door_open' : 'door_close';
    if (
      this.playSpatialSample(bank, 0.42, {
        ...coords,
        bus: coords?.x !== undefined ? 'world' : 'foley',
        rateJitter: 0.06,
        attackSec: 0.008,
        releaseSec: 0.045,
        refDistM: 4,
        maxDistM: 40,
      })
    ) {
      return;
    }
    this.playThumpFallback(0.22, 130, 0.14);
  }

  public playTrunkToggle(isOpen: boolean, carType?: string, vehicleId?: string | number) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const dp = getDoorAudioProfile(carType, vehicleId);
    const dest = this.getCabinNode();
    if (isOpen) {
      // Electric/mechanical latch pop + gas strut hiss
      this.spawnNoiseBurst(now, 0.03, dp.latchHz * 1.1, 3.0, 0.16, dest, { attack: 0.002 });
      this.spawnToneBurst(now, 0.05, 190, 95, 0.12, 'triangle', dest, 0.003);
      this.spawnNoiseBurst(now + 0.07, 0.36, 2600, 1.4, 0.045, dest, { attack: 0.06, filterEndHz: 1800 });
    } else {
      // Heavy hollow boot slam
      this.spawnToneBurst(now + 0.01, 0.16, dp.thumpHz * 0.92, dp.thumpHz * 0.42, 0.28 * dp.mass, 'sine', dest, 0.005);
      this.spawnNoiseBurst(now, 0.05, dp.latchHz * 0.9, 2.6, 0.16, dest, { attack: 0.002 });
      this.spawnToneBurst(now + 0.012, 0.12, dp.metalHz * 0.85, dp.metalHz * 0.72, 0.08 * Math.max(0.3, dp.tinFactor), 'triangle', dest, 0.004);
    }
  }

  public playHoodOpen(coords?: SpatialCoords) {
    this.playSpatialSample('hood_open', 0.42, {
      ...coords,
      bus: coords?.x !== undefined ? 'world' : 'cabin',
      rateJitter: 0.05,
      attackSec: 0.008,
      releaseSec: 0.05,
      refDistM: 4,
      maxDistM: 35,
    });
  }

  public playHoodClose(coords?: SpatialCoords) {
    this.playSpatialSample('hood_close', 0.48, {
      ...coords,
      bus: coords?.x !== undefined ? 'world' : 'cabin',
      rateJitter: 0.045,
      attackSec: 0.005,
      releaseSec: 0.06,
      refDistM: 4,
      maxDistM: 45,
    });
  }

  public playLockToggle(
    isLocked: boolean = true,
    isRemote: boolean = false,
    coords?: SpatialCoords,
    carType?: string,
    vehicleId?: string | number
  ) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const sp = this.buildSpatialChain(coords, now, 'world', { refDistM: 5, maxDistM: 55 });
    if (!sp) return;
    const t = now + sp.delaySec;
    const dp = getDoorAudioProfile(carType, vehicleId);

    this.playSpatialSample('car_lock', 0.34, {
      ...coords,
      rate: (isLocked ? 0.96 : 1.06) * dp.rate,
      rateJitter: 0.04,
      attackSec: 0.006,
      releaseSec: 0.04,
    });

    // Solenoid clunk
    this.spawnToneBurst(t, 0.055, isLocked ? 210 : 250, 95, 0.14, 'triangle', sp.dest, 0.003);
    if (isRemote) {
      // Classic short double/single alarm fob chirp
      const chirpHz = 2350 + (dp.metalHz % 500);
      this.spawnToneBurst(t + 0.03, 0.048, chirpHz, chirpHz * 0.97, 0.06, 'sine', sp.dest, 0.004);
      if (!isLocked) {
        this.spawnToneBurst(t + 0.11, 0.048, chirpHz * 1.08, chirpHz * 1.05, 0.06, 'sine', sp.dest, 0.004);
      }
    }
  }

  public playKeyInsert(keyType?: 'gold' | 'iron' | string) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const dest = this.getCabinNode();
    const bright = keyType === 'gold' ? 1.08 : 0.96;
    // Key blade sliding past brass pins
    this.spawnNoiseBurst(now, 0.055, 3400 * bright, 3.2, 0.09, dest, { attack: 0.008, filterEndHz: 2400 * bright });
    this.spawnNoiseBurst(now + 0.055, 0.024, 4200 * bright, 4.5, 0.12, dest, { attack: 0.002 });
    this.spawnToneBurst(now + 0.058, 0.032, 1650 * bright, 1180 * bright, 0.045, 'triangle', dest, 0.002);
  }

  public playKeyRemove() {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const dest = this.getCabinNode();
    this.spawnNoiseBurst(now, 0.045, 2900, 3.5, 0.08, dest, { attack: 0.004, filterEndHz: 3800 });
  }

  public playIgnitionClick(
    stage: 'acc' | 'off' | 'no_key' | 'dead_battery' | 'hydrolock' | 'seized' | 'starter_click' | 'starter_burn'
  ) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const dest = this.getCabinNode();

    switch (stage) {
      case 'acc':
        // Crisp ignition barrel detent turn
        this.spawnNoiseBurst(now, 0.025, 2400, 2.8, 0.12, dest, { attack: 0.002 });
        this.spawnToneBurst(now + 0.004, 0.032, 920, 420, 0.08, 'triangle', dest, 0.002);
        return;
      case 'off':
        this.spawnNoiseBurst(now, 0.028, 1950, 2.4, 0.12, dest, { attack: 0.002 });
        this.spawnToneBurst(now + 0.005, 0.038, 680, 290, 0.09, 'triangle', dest, 0.002);
        return;
      case 'no_key':
        // Dry lock cylinder rattle (no click-clack UI button!)
        this.spawnNoiseBurst(now, 0.022, 3100, 4.0, 0.09, dest, { attack: 0.002 });
        this.spawnNoiseBurst(now + 0.045, 0.02, 2850, 3.8, 0.07, dest, { attack: 0.002 });
        return;
      case 'dead_battery':
      case 'starter_click':
        // Rapid weak solenoid click-click-click on dead battery
        for (let i = 0; i < 4; i++) {
          const t = now + i * (0.068 + i * 0.012);
          this.spawnNoiseBurst(t, 0.022, 1650 - i * 80, 3.0, 0.16 - i * 0.02, dest, { attack: 0.002 });
          this.spawnToneBurst(t, 0.026, 420 - i * 25, 160, 0.09, 'triangle', dest, 0.002);
        }
        return;
      case 'hydrolock':
        // Heavy violent hydraulic dead-stop thump when piston hits water
        this.spawnToneBurst(now, 0.16, 130, 38, 0.34, 'sine', dest, 0.005);
        this.spawnToneBurst(now, 0.08, 220, 75, 0.18, 'sawtooth', dest, 0.003);
        this.spawnNoiseBurst(now, 0.07, 480, 1.8, 0.2, dest, { attack: 0.004 });
        return;
      case 'seized':
        // Hard locked metallic groan / solenoid slam
        this.spawnToneBurst(now, 0.14, 185, 92, 0.22, 'sawtooth', dest, 0.008);
        this.spawnNoiseBurst(now, 0.055, 1100, 2.5, 0.16, dest, { attack: 0.003 });
        return;
      case 'starter_burn':
        // High-current electric whine + sizzle pop + acrid smoke hiss
        this.spawnToneBurst(now, 0.42, 460, 95, 0.18, 'sawtooth', dest, 0.02);
        this.spawnNoiseBurst(now + 0.08, 0.45, 3200, 0.9, 0.22, dest, { attack: 0.02, filterEndHz: 1100 });
        this.spawnNoiseBurst(now + 0.18, 0.65, 2200, 1.4, 0.1, dest, { attack: 0.06, filterEndHz: 900 });
        return;
    }
  }

  public playTurnSignalTick(
    isTick: boolean,
    soundType: 'bimetal_relay' | 'bcm_relay' | 'electronic_click' | 'luxury_acoustic' = 'bcm_relay',
    isHyperflash: boolean = false
  ) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const dest = this.getCabinNode();
    const rateJit = 0.97 + Math.random() * 0.06;
    const hf = isHyperflash ? 1.12 : 1.0;

    if (soundType === 'luxury_acoustic') {
      // Soft modern warm wood/marimba acoustic chime
      const hz = (isTick ? 690 : 535) * rateJit * hf;
      this.spawnToneBurst(now, 0.068, hz, hz * 0.96, 0.075, 'sine', dest, 0.004);
      this.spawnNoiseBurst(now, 0.014, 2100, 2.0, 0.035, dest, { attack: 0.002 });
      return;
    }
    if (soundType === 'electronic_click') {
      const hz = (isTick ? 1480 : 1120) * rateJit * hf;
      this.spawnToneBurst(now, 0.022, hz, hz * 0.45, 0.07, 'triangle', dest, 0.002);
      this.spawnNoiseBurst(now, 0.012, 3400 * hf, 3.0, 0.055, dest, { attack: 0.002 });
      return;
    }
    if (soundType === 'bimetal_relay') {
      // Authentic old Soviet/retro thermal bimetal relay clack (heavier, metallic double-ping)
      this.spawnNoiseBurst(now, 0.026, (isTick ? 1680 : 1320) * rateJit, 2.8, 0.14, dest, { attack: 0.002 });
      this.spawnToneBurst(now, 0.032, (isTick ? 540 : 420) * rateJit, 180, 0.09, 'square', dest, 0.002);
      return;
    }
    // Modern BCM electromagnetic relay
    const volBase = 0.17;
    const rate = (isTick ? 1.04 : 0.88) * hf;
    if (
      this.playSpatialSample('blinker', volBase, {
        bus: 'cabin',
        rate,
        rateJitter: 0.03,
        maxDur: 0.09,
        attackSec: 0.004,
        releaseSec: 0.02,
        index: isTick ? 0 : 1,
      })
    ) {
      return;
    }
    this.spawnToneBurst(now, 0.026, (isTick ? 1150 : 880) * rateJit, 310, 0.09, 'triangle', dest, 0.002);
  }

  // --- VEHICLE CONTROLS & CABIN FOLEY (replacing generic UI clicks!) ---
  public playHandbrakePull(carType?: string, vehicleId?: string | number) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const dest = this.getCabinNode();
    const dp = getDoorAudioProfile(carType, vehicleId);
    // Try recorded base texture + crisp multi-tooth ratchet overlay
    this.playSpatialSample('handbrake', 0.28, {
      bus: 'cabin',
      rate: dp.rate,
      rateJitter: 0.05,
      attackSec: 0.006,
      releaseSec: 0.05,
    });
    const teeth = 4 + (Math.random() > 0.5 ? 1 : 0);
    for (let i = 0; i < teeth; i++) {
      const t = now + i * (0.042 + Math.random() * 0.012);
      this.spawnNoiseBurst(t, 0.018, (2200 + i * 160) * dp.rate, 4.2, 0.1 + i * 0.01, dest, { attack: 0.0015 });
      this.spawnToneBurst(t, 0.022, (720 + i * 55) * dp.rate, 280, 0.045, 'triangle', dest, 0.0015);
    }
    this.spawnToneBurst(now + teeth * 0.045, 0.08, 120 * dp.rate, 58, 0.13, 'sine', dest, 0.006);
  }

  public playHandbrakeRelease(carType?: string, vehicleId?: string | number) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const dest = this.getCabinNode();
    const dp = getDoorAudioProfile(carType, vehicleId);
    // Thumb button press + spring cable drop thud
    this.spawnNoiseBurst(now, 0.02, 2600 * dp.rate, 3.2, 0.12, dest, { attack: 0.002 });
    this.spawnNoiseBurst(now + 0.035, 0.09, 640 * dp.rate, 1.5, 0.1, dest, { attack: 0.01, filterEndHz: 260 });
    this.spawnToneBurst(now + 0.06, 0.095, 138 * dp.rate, 62, 0.14, 'sine', dest, 0.006);
  }

  public playHeadlightSwitch(mode: 'off' | 'position' | 'low' | 'high', carType?: string) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const dest = this.getCabinNode();
    const t = (carType || '').toLowerCase();
    const isOld = t.includes('classic') || t.includes('retro') || t.includes('lada') || t.includes('tractor') || t.includes('truck');
    const baseHz = mode === 'high' ? 1950 : mode === 'low' ? 1620 : mode === 'position' ? 1450 : 1280;
    // Stalk rotary detent
    this.spawnNoiseBurst(now, 0.022, baseHz * (isOld ? 0.85 : 1.05), 3.4, 0.13, dest, { attack: 0.002 });
    this.spawnToneBurst(now + 0.004, 0.026, baseHz * 0.42, 240, 0.065, 'triangle', dest, 0.002);
    // Under-dash relay click 22ms later
    this.spawnNoiseBurst(now + 0.024, 0.016, isOld ? 1150 : 2800, 4.0, isOld ? 0.09 : 0.045, dest, { attack: 0.0015 });
  }

  public playDashSwitch(
    kind: 'fog' | 'hazard' | 'ac' | 'recirc' | 'gbo' | 'pto' | 'latch' | 'water_nozzle' | 'generic' = 'generic',
    on: boolean = true
  ) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const dest = this.getCabinNode();
    const dir = on ? 1.09 : 0.9;

    if (kind === 'pto' || kind === 'latch') {
      // Heavy mechanical steel engagement lever
      this.spawnToneBurst(now, 0.09, 210 * dir, 75, 0.18, 'triangle', dest, 0.004);
      this.spawnNoiseBurst(now, 0.055, 860 * dir, 2.2, 0.16, dest, { attack: 0.004 });
      return;
    }
    if (kind === 'gbo') {
      // Electromagnetic LPG valve solenoid click
      this.spawnNoiseBurst(now, 0.018, 2200 * dir, 3.0, 0.1, dest, { attack: 0.002 });
      this.spawnToneBurst(now + 0.055, 0.04, 340 * dir, 140, 0.12, 'triangle', dest, 0.002);
      if (on) this.spawnNoiseBurst(now + 0.06, 0.11, 2900, 1.5, 0.045, dest, { attack: 0.015 });
      return;
    }
    if (kind === 'ac') {
      this.spawnNoiseBurst(now, 0.02, 2150 * dir, 3.2, 0.1, dest, { attack: 0.002 });
      if (on) {
        // Subtle AC compressor clutch engagement under hood
        this.spawnToneBurst(now + 0.08, 0.055, 310, 145, 0.09, 'triangle', dest, 0.003);
      }
      return;
    }
    if (kind === 'recirc') {
      this.spawnNoiseBurst(now, 0.018, 2000 * dir, 3.0, 0.09, dest, { attack: 0.002 });
      // Tiny cabin flap actuator servo whirr
      this.spawnToneBurst(now + 0.03, 0.24, on ? 280 : 340, on ? 340 : 270, 0.025, 'sine', dest, 0.04);
      return;
    }
    if (kind === 'water_nozzle') {
      this.spawnNoiseBurst(now, 0.024, 1750 * dir, 2.8, 0.12, dest, { attack: 0.002 });
      this.spawnNoiseBurst(now + 0.04, on ? 0.25 : 0.12, 1600, 0.9, 0.075, dest, { attack: 0.03, filterEndHz: on ? 2400 : 700 });
      return;
    }
    // Tactile automotive rocker/push switch
    this.spawnNoiseBurst(now, 0.02, (kind === 'hazard' ? 1450 : 1950) * dir, 3.2, 0.11, dest, { attack: 0.002 });
    this.spawnToneBurst(now + 0.003, 0.022, (kind === 'hazard' ? 520 : 680) * dir, 240, 0.055, 'triangle', dest, 0.002);
  }

  public playWiperSwitch(on: boolean) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const dest = this.getCabinNode();
    this.spawnNoiseBurst(now, 0.022, on ? 1750 : 1420, 3.0, 0.11, dest, { attack: 0.002 });
    this.spawnToneBurst(now + 0.004, 0.025, on ? 620 : 480, 220, 0.05, 'triangle', dest, 0.002);
    if (on) {
      setTimeout(() => this.playWiperSweep(this.physics.listener.rainWeight), 90);
    }
  }

  public playWiperSweep(wetness: number = 0.5) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const dest = this.getCabinNode();
    const wet = clampVal(wetness, 0, 1);
    // Wet glass = smooth soft swish; dry glass = subtle rubber chatter
    const centerHz = wet > 0.3 ? 650 : 1180;
    this.spawnNoiseBurst(now, 0.36, centerHz, wet > 0.3 ? 1.1 : 2.8, 0.055 + (1 - wet) * 0.035, dest, {
      attack: 0.08,
      filterEndHz: centerHz * 1.45,
    });
    if (wet < 0.25) {
      this.spawnToneBurst(now + 0.09, 0.12, 920, 740, 0.02, 'triangle', dest, 0.03);
    }
  }

  public playWindowMove(isOpen: boolean, isElectric: boolean = true) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const dest = this.getCabinNode();
    if (isElectric) {
      // Soft window regulator DC motor hum + glass rubber seal bump
      this.spawnToneBurst(now, 0.36, isOpen ? 215 : 192, isOpen ? 196 : 212, 0.048, 'sawtooth', dest, 0.04);
      this.spawnNoiseBurst(now, 0.34, 480, 1.4, 0.055, dest, { attack: 0.05, filterEndHz: isOpen ? 360 : 540 });
      if (!isOpen) {
        this.spawnToneBurst(now + 0.32, 0.06, 130, 58, 0.11, 'sine', dest, 0.005);
      }
    } else {
      // Manual window crank clicks
      for (let i = 0; i < 3; i++) {
        this.spawnNoiseBurst(now + i * 0.09, 0.04, 980 + i * 60, 2.2, 0.07, dest, { attack: 0.01 });
      }
    }
  }

  public playHeaterFanClick(mode: 'off' | 'low' | 'med' | 'high') {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const dest = this.getCabinNode();
    const map = { off: 0, low: 1, med: 2, high: 3 };
    const lvl = map[mode];
    this.spawnNoiseBurst(now, 0.022, 1380 + lvl * 220, 3.2, 0.11, dest, { attack: 0.002 });
    this.spawnToneBurst(now + 0.003, 0.024, 440 + lvl * 80, 210, 0.05, 'triangle', dest, 0.002);
    if (lvl > 0) {
      // Brief puff of vent air as fan steps up
      this.spawnNoiseBurst(now + 0.04, 0.28, 380 + lvl * 180, 0.85, 0.03 + lvl * 0.022, dest, {
        attack: 0.08,
        filterEndHz: 460 + lvl * 220,
      });
    }
  }

  public playSeatbelt(buckled: boolean) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const dest = this.getCabinNode();
    if (buckled) {
      this.spawnNoiseBurst(now, 0.018, 2900, 4.2, 0.14, dest, { attack: 0.0015 });
      this.spawnToneBurst(now + 0.002, 0.03, 1350, 720, 0.08, 'triangle', dest, 0.002);
    } else {
      this.spawnNoiseBurst(now, 0.02, 2400, 3.5, 0.12, dest, { attack: 0.002 });
      this.spawnNoiseBurst(now + 0.045, 0.26, 1500, 1.4, 0.06, dest, { attack: 0.04, filterEndHz: 2100 });
    }
  }

  public playFuelCap(isOpen: boolean) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const dest = this.getFoleyNode();
    // Threaded plastic fuel cap clicks + vapor hiss on open
    for (let i = 0; i < (isOpen ? 2 : 3); i++) {
      this.spawnNoiseBurst(now + i * 0.055, 0.024, 1520 + i * 110, 3.4, 0.11, dest, { attack: 0.003 });
    }
    if (isOpen) {
      this.spawnNoiseBurst(now + 0.08, 0.16, 3600, 1.2, 0.04, dest, { attack: 0.015, filterEndHz: 1800 });
    }
  }

  public playFuelNozzle(kind: 'pickup' | 'insert' | 'click_off' | 'hang_up') {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const dest = this.getFoleyNode();
    if (kind === 'pickup' || kind === 'hang_up') {
      this.spawnNoiseBurst(now, 0.04, 1450, 3.0, 0.16, dest, { attack: 0.003 });
      this.spawnToneBurst(now, 0.065, kind === 'hang_up' ? 320 : 410, 180, 0.11, 'triangle', dest, 0.003);
    } else if (kind === 'insert') {
      this.spawnToneBurst(now, 0.075, 480, 220, 0.12, 'triangle', dest, 0.003);
      this.spawnNoiseBurst(now + 0.02, 0.055, 1950, 3.2, 0.14, dest, { attack: 0.004 });
    } else {
      // Classic gas-pump auto-shutoff pop-clack
      this.spawnNoiseBurst(now, 0.026, 2100, 3.8, 0.18, dest, { attack: 0.002 });
      this.spawnToneBurst(now, 0.045, 290, 95, 0.15, 'sine', dest, 0.002);
    }
  }

  public playGateToggle(isOpen: boolean, coords?: SpatialCoords) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const sp = this.buildSpatialChain(coords, now, 'world', { refDistM: 6, maxDistM: 75 });
    if (!sp) return;
    const t = now + sp.delaySec;
    this.spawnNoiseBurst(t, 0.42, isOpen ? 360 : 280, 1.3, 0.16, sp.dest, { attack: 0.04, filterEndHz: isOpen ? 520 : 190 });
    this.spawnToneBurst(t + (isOpen ? 0.02 : 0.36), 0.11, 140, 58, 0.2, 'triangle', sp.dest, 0.005);
  }

  public playApplianceAction(
    kind:
      | 'stove_knob'
      | 'stove_ignite'
      | 'microwave_btn'
      | 'microwave_door'
      | 'fridge_door'
      | 'sink_faucet'
      | 'bed_rustle'
      | 'wrench_ratchet'
      | 'cap_twist'
  ) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const dest = this.getFoleyNode();
    switch (kind) {
      case 'stove_knob':
        this.spawnNoiseBurst(now, 0.025, 1650, 3.5, 0.11, dest, { attack: 0.002 });
        return;
      case 'stove_ignite':
        for (let i = 0; i < 3; i++) {
          this.spawnNoiseBurst(now + i * 0.08, 0.015, 4200, 4.5, 0.12, dest, { attack: 0.001, useWhite: true });
        }
        this.spawnNoiseBurst(now + 0.24, 0.28, 380, 0.9, 0.16, dest, { attack: 0.03, filterEndHz: 220 });
        return;
      case 'microwave_btn':
        this.spawnToneBurst(now, 0.06, 2048, 2048, 0.055, 'sine', dest, 0.004);
        this.spawnNoiseBurst(now, 0.015, 1900, 3.0, 0.05, dest, { attack: 0.002 });
        return;
      case 'microwave_door':
        this.spawnNoiseBurst(now, 0.038, 1280, 2.5, 0.14, dest, { attack: 0.003 });
        this.spawnToneBurst(now, 0.065, 165, 78, 0.14, 'sine', dest, 0.004);
        return;
      case 'fridge_door':
        this.spawnNoiseBurst(now, 0.09, 640, 1.4, 0.1, dest, { attack: 0.012, filterEndHz: 320 });
        this.spawnToneBurst(now + 0.02, 0.085, 95, 48, 0.12, 'sine', dest, 0.006);
        return;
      case 'sink_faucet':
        this.spawnNoiseBurst(now, 0.03, 1850, 3.0, 0.09, dest, { attack: 0.003 });
        this.spawnNoiseBurst(now + 0.03, 0.26, 2400, 1.1, 0.075, dest, { attack: 0.04, filterEndHz: 1800 });
        return;
      case 'bed_rustle':
        this.spawnNoiseBurst(now, 0.28, 680, 0.9, 0.11, dest, { attack: 0.06, filterEndHz: 420 });
        return;
      case 'wrench_ratchet':
        for (let i = 0; i < 3; i++) {
          this.spawnNoiseBurst(now + i * 0.055, 0.022, 2650 + i * 180, 4.5, 0.12, dest, { attack: 0.002 });
        }
        return;
      case 'cap_twist':
        this.spawnNoiseBurst(now, 0.045, 1480, 2.8, 0.1, dest, { attack: 0.005 });
        return;
    }
  }

  public playItemSwap() {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    // Soft cloth/fabric rustle instead of jarring UI button click when swapping hands
    this.spawnNoiseBurst(now, 0.085, 1150 + Math.random() * 350, 1.1, 0.065, this.getFoleyNode(), {
      attack: 0.015,
      filterEndHz: 750,
    });
  }

  // --- COLLISIONS & IMPACTS ---
  public playCollision(intensity: number = 0.5, coords?: SpatialCoords) {
    if (!this.ctx || this.isMuted) return;
    const clamped = clampVal(intensity, 0.05, 1.5);
    const bank: AudioBankKey =
      clamped > 0.72 ? 'crash_heavy' : clamped > 0.34 ? 'crash_metal' : 'crash_light';

    const ok = this.playSpatialSample(bank, clampVal(0.24 + clamped * 0.52, 0.12, 0.85), {
      ...coords,
      refDistM: 12,
      maxDistM: 210,
      rolloff: 1.2,
      rate: 0.92 + Math.random() * 0.16,
      attackSec: 0.004,
      releaseSec: 0.08,
      bus: coords?.x !== undefined ? 'world' : 'cabin',
    });

    if (clamped > 0.65) {
      this.playSpatialSample('glass_break', clampVal((clamped - 0.55) * 0.48, 0.08, 0.4), {
        ...coords,
        refDistM: 10,
        maxDistM: 140,
        rate: 0.94 + Math.random() * 0.14,
        offset: 0.03,
        attackSec: 0.01,
        releaseSec: 0.08,
      });
    }

    if (!ok) {
      this.playThumpFallback(0.45 * clamped, 75, 0.25, coords, 210);
    }
  }

  // --- SPATIAL DOPPLER SIREN (zero loop seam!) ---
  public startSiren(coords?: SpatialCoords) {
    if (!this.ctx || this.isMuted || this.isSirenPlaying) return;
    try {
      this.sirenGen++;
      this.isSirenPlaying = true;
      const now = this.ctx.currentTime;

      this.sirenGain = this.ctx.createGain();
      this.sirenGain.gain.setValueAtTime(0.0002, now);

      this.sirenFilter = this.ctx.createBiquadFilter();
      this.sirenFilter.type = 'lowpass';
      this.sirenFilter.frequency.setValueAtTime(2800, now);
      this.sirenFilter.Q.setValueAtTime(1.1, now);

      const shaper = this.ctx.createWaveShaper();
      shaper.curve = this.getSaturationCurve(1.45);

      this.sirenPanner = this.ctx.createStereoPanner();
      this.sirenPanner.pan.setValueAtTime(0, now);

      this.sirenOscA = this.ctx.createOscillator();
      this.sirenOscB = this.ctx.createOscillator();
      this.sirenOscA.type = 'sawtooth';
      this.sirenOscB.type = 'triangle';
      this.sirenOscA.frequency.setValueAtTime(680, now);
      this.sirenOscB.frequency.setValueAtTime(1360, now);
      const ogB = this.ctx.createGain();
      ogB.gain.setValueAtTime(0.28, now);

      this.sirenOscA.connect(shaper);
      this.sirenOscB.connect(ogB);
      ogB.connect(shaper);
      shaper.connect(this.sirenFilter);
      this.sirenFilter.connect(this.sirenPanner);
      this.sirenPanner.connect(this.sirenGain);
      this.sirenGain.connect(this.getWorldDryNode());
      const rev = this.getWorldReverbNode();
      if (rev) {
        const send = this.ctx.createGain();
        send.gain.setValueAtTime(0.32, now);
        this.sirenGain.connect(send); // post-gain, otherwise the echo ignores distance
        send.connect(rev);
      }

      this.sirenOscA.start(now);
      this.sirenOscB.start(now);
      this.updateSiren(0.016, coords?.x, coords?.y, coords?.vx, coords?.vy);
    } catch {}
  }

  public updateSiren(dt: number, x?: number, y?: number, vx: number = 0, vy: number = 0) {
    if (!this.ctx || this.isMuted || !this.isSirenPlaying) return;
    const now = this.ctx.currentTime;
    this.sirenPhase = (this.sirenPhase + dt * 2.1) % (Math.PI * 2);
    // Authentic Russian/European hi-lo + wail smooth blend
    const wail = 640 + 260 * Math.sin(this.sirenPhase) + 28 * Math.sin(this.sirenPhase * 3);

    if (x !== undefined && y !== undefined) {
      const ac = this.physics.solvePoint(x, y, {
        vx,
        vy,
        refDistM: 14,
        maxDistM: 220,
        rolloff: 1.25,
        enableDelay: false,
        enableDoppler: true,
        enableOcclusion: true,
      });
      if (this.sirenGain) this.sirenGain.gain.setTargetAtTime(ac.audible ? ac.gain * 0.2 : 0, now, 0.06);
      if (this.sirenFilter) this.sirenFilter.frequency.setTargetAtTime(Math.min(ac.lowpassHz, 2800), now, 0.06);
      if (this.sirenPanner) this.sirenPanner.pan.setTargetAtTime(ac.pan, now, 0.04);
      if (this.sirenOscA) this.sirenOscA.frequency.setTargetAtTime(wail * ac.dopplerRate, now, 0.03);
      if (this.sirenOscB) this.sirenOscB.frequency.setTargetAtTime(wail * 2.0 * ac.dopplerRate, now, 0.03);
    } else {
      if (this.sirenGain) this.sirenGain.gain.setTargetAtTime(0.16, now, 0.07);
      if (this.sirenOscA) this.sirenOscA.frequency.setTargetAtTime(wail, now, 0.03);
      if (this.sirenOscB) this.sirenOscB.frequency.setTargetAtTime(wail * 2.0, now, 0.03);
    }
  }

  public stopSiren() {
    if (!this.isSirenPlaying) return;
    this.isSirenPlaying = false;
    this.sirenGen++;
    const oscA = this.sirenOscA;
    const oscB = this.sirenOscB;
    const filter = this.sirenFilter;
    const pan = this.sirenPanner;
    const gain = this.sirenGain;
    this.sirenOscA = null;
    this.sirenOscB = null;
    this.sirenFilter = null;
    this.sirenPanner = null;
    this.sirenGain = null;

    if (gain && this.ctx) {
      gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.065);
    }
    setTimeout(() => {
      try { oscA?.stop(); oscA?.disconnect(); } catch {}
      try { oscB?.stop(); oscB?.disconnect(); } catch {}
      try { filter?.disconnect(); pan?.disconnect(); gain?.disconnect(); } catch {}
    }, 150);
  }

  // --- CONTINUOUS SPATIAL TRAFFIC, TRAIN, RIVER ---
  private updateTrafficPool(traffic: readonly TrafficEmitterSample[], now: number) {
    if (!this.ctx) return;
    const maxSlots = 4;

    const lx = this.physics.listener.x;
    const ly = this.physics.listener.y;
    const candidates: Array<{ v: TrafficEmitterSample; d2: number }> = [];
    for (let i = 0; i < traffic.length; i++) {
      const v = traffic[i];
      if (!v || v.speedPxS < 6) continue;
      const dx = v.x - lx;
      const dy = v.y - ly;
      const d2 = dx * dx + dy * dy;
      if (d2 < 1800 * 1800) candidates.push({ v, d2 });
    }
    candidates.sort((a, b) => a.d2 - b.d2);
    const chosen = candidates.slice(0, maxSlots);

    while (this.trafficSlots.length < maxSlots) {
      this.trafficSlots.push({
        vehicleId: null,
        family: 'petrol',
        pitchScale: 1,
        src: null,
        filter: null,
        panner: null,
        gain: null,
        lastActiveTime: 0,
      });
    }

    const activeIds = new Set(chosen.map(c => c.v.id));
    for (const slot of this.trafficSlots) {
      if (slot.vehicleId !== null && !activeIds.has(slot.vehicleId)) {
        if (slot.gain) slot.gain.gain.setTargetAtTime(0, now, 0.12);
        if (now - slot.lastActiveTime > 0.45) this.disposeTrafficSlot(slot);
      }
    }

    for (const { v } of chosen) {
      let slot = this.trafficSlots.find(s => s.vehicleId === v.id);
      const t = (v.carType || '').toLowerCase();
      const fam: 'petrol' | 'diesel' | 'moto' =
        t.includes('moto') || t.includes('scooter') || t.includes('moped')
          ? 'moto'
          : t.includes('truck') || t.includes('bus') || t.includes('semi') || t.includes('tractor')
          ? 'diesel'
          : 'petrol';

      if (!slot) {
        slot = this.trafficSlots.find(s => s.vehicleId === null) || this.trafficSlots[0];
        if (slot.vehicleId !== null) this.disposeTrafficSlot(slot);
        slot.vehicleId = v.id;
        slot.family = fam;
        slot.pitchScale = getEngineFingerprint(v.carType, undefined, v.id).pitchScale;
      }

      if (!slot.src) {
        const bank: AudioBankKey =
          fam === 'diesel' ? 'engine_diesel_idle' : fam === 'moto' ? 'engine_moto_idle' : 'engine_city_idle';
        const buf = audioAssets.getCached(bank);
        if (!buf) continue;
        slot.filter = this.ctx.createBiquadFilter();
        slot.filter.type = 'lowpass';
        slot.panner = this.ctx.createStereoPanner();
        slot.gain = this.ctx.createGain();
        slot.gain.gain.setValueAtTime(0.0001, now);
        slot.src = this.ctx.createBufferSource();
        slot.src.buffer = buf;
        slot.src.loop = true;
        slot.src.connect(slot.filter);
        slot.filter.connect(slot.panner);
        slot.panner.connect(slot.gain);
        slot.gain.connect(this.getWorldDryNode());
        slot.src.start(now, Math.random() * Math.max(0.1, buf.duration - 0.1));
      }

      const ac = this.physics.solvePoint(v.x, v.y, {
        vx: v.vx,
        vy: v.vy,
        refDistM: 8,
        maxDistM: 105,
        rolloff: 1.45,
        enableDelay: false,
        enableDoppler: true,
        enableOcclusion: true,
      });

      const speedFactor = clampVal(v.speedPxS / 260, 0.25, 1.35);
      const targetGain = ac.audible ? ac.gain * (0.055 + speedFactor * 0.105) * this.engineVolume : 0;
      const targetRate = clampVal((0.84 + speedFactor * 0.52) * slot.pitchScale * ac.dopplerRate, 0.52, 1.9);

      slot.gain?.gain.setTargetAtTime(targetGain, now, 0.1);
      slot.filter?.frequency.setTargetAtTime(Math.min(ac.lowpassHz, 2600), now, 0.09);
      slot.panner?.pan.setTargetAtTime(ac.pan, now, 0.06);
      slot.src?.playbackRate.setTargetAtTime(targetRate, now, 0.08);
      slot.lastActiveTime = now;
    }
  }

  private disposeTrafficSlot(slot: TrafficSlot) {
    try { slot.src?.stop(); slot.src?.disconnect(); } catch {}
    try { slot.filter?.disconnect(); slot.panner?.disconnect(); slot.gain?.disconnect(); } catch {}
    slot.vehicleId = null;
    slot.src = null;
    slot.filter = null;
    slot.panner = null;
    slot.gain = null;
  }

  private stopTrafficPool() {
    for (const s of this.trafficSlots) this.disposeTrafficSlot(s);
  }

  private updateTrainLoop(train: TrainEmitterSample | null, now: number) {
    if (!this.ctx) return;
    if (!train || train.speedPxS < 3) {
      if (this.trainGain) this.trainGain.gain.setTargetAtTime(0, now, 0.18);
      return;
    }

    if (!this.trainSrcRumble) {
      const rumbleBuf = audioAssets.getCached('train_rumble');
      const wheelBuf = audioAssets.getCached('train_wheels');
      if (!rumbleBuf && !wheelBuf) {
        void audioAssets.getBuffer(this.ctx, 'train_rumble');
        void audioAssets.getBuffer(this.ctx, 'train_wheels');
        return;
      }
      this.trainFilter = this.ctx.createBiquadFilter();
      this.trainFilter.type = 'lowpass';
      this.trainPanner = this.ctx.createStereoPanner();
      this.trainGain = this.ctx.createGain();
      this.trainGain.gain.setValueAtTime(0.0001, now);
      this.trainFilter.connect(this.trainPanner);
      this.trainPanner.connect(this.trainGain);
      this.trainGain.connect(this.getWorldDryNode());

      if (rumbleBuf) {
        this.trainSrcRumble = this.ctx.createBufferSource();
        this.trainSrcRumble.buffer = rumbleBuf;
        this.trainSrcRumble.loop = true;
        this.trainSrcRumble.connect(this.trainFilter);
        this.trainSrcRumble.start(now, Math.random() * Math.max(0.1, rumbleBuf.duration - 0.1));
      }
      if (wheelBuf) {
        this.trainSrcWheels = this.ctx.createBufferSource();
        this.trainSrcWheels.buffer = wheelBuf;
        this.trainSrcWheels.loop = true;
        this.trainSrcWheels.connect(this.trainFilter);
        this.trainSrcWheels.start(now, Math.random() * Math.max(0.1, wheelBuf.duration - 0.1));
      }
    }

    const ac = this.physics.solvePoint(train.x, train.y, {
      vx: train.vx,
      vy: train.vy,
      refDistM: 18,
      maxDistM: 220,
      rolloff: 1.25,
      enableDelay: false,
      enableDoppler: true,
      enableOcclusion: true,
    });
    const speedNorm = clampVal(train.speedPxS / 220, 0.15, 1.3);
    const vol = ac.audible ? ac.gain * (0.14 + speedNorm * 0.24) : 0;
    this.trainGain?.gain.setTargetAtTime(vol, now, 0.12);
    this.trainFilter?.frequency.setTargetAtTime(ac.lowpassHz, now, 0.09);
    this.trainPanner?.pan.setTargetAtTime(ac.pan, now, 0.06);
    const rate = clampVal((0.82 + speedNorm * 0.36) * ac.dopplerRate, 0.6, 1.6);
    this.trainSrcRumble?.playbackRate.setTargetAtTime(rate, now, 0.08);
    this.trainSrcWheels?.playbackRate.setTargetAtTime(rate * 0.985, now, 0.08);
  }

  private stopTrainLoop() {
    try { this.trainSrcRumble?.stop(); this.trainSrcRumble?.disconnect(); } catch {}
    try { this.trainSrcWheels?.stop(); this.trainSrcWheels?.disconnect(); } catch {}
    try { this.trainFilter?.disconnect(); this.trainPanner?.disconnect(); this.trainGain?.disconnect(); } catch {}
    this.trainSrcRumble = null;
    this.trainSrcWheels = null;
    this.trainFilter = null;
    this.trainPanner = null;
    this.trainGain = null;
  }

  private updateRiverLoop(river: RiverSample | null, now: number) {
    if (!this.ctx) return;
    if (!river || river.nearDistPx > 1400) {
      if (this.riverGain) this.riverGain.gain.setTargetAtTime(0, now, 0.24);
      return;
    }

    if (!this.riverSrc) {
      const buf = audioAssets.getCached('river_flow');
      if (!buf) {
        void audioAssets.getBuffer(this.ctx, 'river_flow');
        return;
      }
      this.riverFilter = this.ctx.createBiquadFilter();
      this.riverFilter.type = 'lowpass';
      this.riverPanner = this.ctx.createStereoPanner();
      this.riverGain = this.ctx.createGain();
      this.riverGain.gain.setValueAtTime(0.0001, now);
      this.riverFilter.connect(this.riverPanner);
      this.riverPanner.connect(this.riverGain);
      this.riverGain.connect(this.getWorldDryNode());

      const startA = Math.random() * Math.max(0.2, buf.duration - 0.2);
      this.riverSrc = this.ctx.createBufferSource();
      this.riverSrc.buffer = buf;
      this.riverSrc.loop = true;
      this.riverSrc.connect(this.riverFilter);
      this.riverSrc.start(now, startA);

      // Phase-offset second river stream at 0.91x speed -> completely kills repeating loop sound
      this.riverSrcB = this.ctx.createBufferSource();
      this.riverSrcB.buffer = buf;
      this.riverSrcB.loop = true;
      this.riverSrcB.playbackRate.setValueAtTime(0.91, now);
      const gB = this.ctx.createGain();
      gB.gain.setValueAtTime(0.65, now);
      this.riverSrcB.connect(gB);
      gB.connect(this.riverFilter);
      this.riverSrcB.start(now, (startA + buf.duration * 0.48) % Math.max(0.2, buf.duration));
    }

    const ptX = this.physics.listener.x + river.dirX * river.nearDistPx;
    const ptY = this.physics.listener.y + river.dirY * river.nearDistPx;
    const ac = this.physics.solvePoint(ptX, ptY, {
      refDistM: 12,
      maxDistM: 88,
      rolloff: 1.35,
      stereoSpreadM: 8,
      enableDelay: false,
      enableDoppler: false,
      enableOcclusion: true,
    });
    const vol = ac.audible ? ac.gain * clampVal(river.flowIntensity, 0.35, 1.0) * 0.16 : 0;
    this.riverGain?.gain.setTargetAtTime(vol, now, 0.2);
    this.riverFilter?.frequency.setTargetAtTime(Math.min(ac.lowpassHz, 6200), now, 0.16);
    this.riverPanner?.pan.setTargetAtTime(ac.pan * 0.75, now, 0.1);
  }

  private stopRiverLoop() {
    try { this.riverSrc?.stop(); this.riverSrc?.disconnect(); } catch {}
    try { this.riverSrcB?.stop(); this.riverSrcB?.disconnect(); } catch {}
    try { this.riverFilter?.disconnect(); this.riverPanner?.disconnect(); this.riverGain?.disconnect(); } catch {}
    this.riverSrc = null;
    this.riverSrcB = null;
    this.riverFilter = null;
    this.riverPanner = null;
    this.riverGain = null;
  }

  // --- WEATHER: RAIN, SNOW/BLIZZARD WIND, THUNDER (dual-phase breathing beds) ---
  public setRainAudio(active: boolean) {
    this.setRainVolume(active ? 1.0 : 0.0);
  }

  public setRainVolume(volume: number) {
    this.rainTargetVol = clampVal(volume, 0, 1);
    if (!this.ctx || this.isMuted) {
      if (this.rainTargetVol <= 0.005) this.teardownRain();
      return;
    }
    const now = this.ctx.currentTime;
    if (this.rainTargetVol <= 0.005) {
      if (this.rainActive) {
        this.rainExtGain?.gain.setTargetAtTime(0, now, 0.24);
        this.rainExtGainB?.gain.setTargetAtTime(0, now, 0.24);
        this.rainIntGain?.gain.setTargetAtTime(0, now, 0.24);
        setTimeout(() => {
          if (this.rainTargetVol <= 0.005) this.teardownRain();
        }, 520);
      }
      return;
    }

    if (!this.rainActive) {
      const extBuf = audioAssets.getCached('rain_heavy');
      const intBuf = audioAssets.getCached('rain_interior');
      if (!extBuf && !intBuf) {
        void audioAssets.getBuffer(this.ctx, 'rain_heavy');
        void audioAssets.getBuffer(this.ctx, 'rain_interior');
        return;
      }
      this.rainActive = true;
      this.rainExtGain = this.ctx.createGain();
      this.rainExtGainB = this.ctx.createGain();
      this.rainIntGain = this.ctx.createGain();
      this.rainExtGain.gain.setValueAtTime(0.0001, now);
      this.rainExtGainB.gain.setValueAtTime(0.0001, now);
      this.rainIntGain.gain.setValueAtTime(0.0001, now);
      this.rainExtGain.connect(this.getWorldDryNode());
      this.rainExtGainB.connect(this.getWorldDryNode());
      this.rainIntGain.connect(this.getWorldDryNode());

      if (extBuf) {
        const dur = Math.max(0.4, extBuf.duration);
        const startA = Math.random() * dur;
        this.rainExtSrc = this.ctx.createBufferSource();
        this.rainExtSrc.buffer = extBuf;
        this.rainExtSrc.loop = true;
        this.rainExtSrc.connect(this.rainExtGain);
        this.rainExtSrc.start(now, startA);

        // Second offset & detuned rain bed destroys audible loop period completely
        this.rainExtSrcB = this.ctx.createBufferSource();
        this.rainExtSrcB.buffer = extBuf;
        this.rainExtSrcB.loop = true;
        this.rainExtSrcB.playbackRate.setValueAtTime(0.93, now);
        this.rainExtSrcB.connect(this.rainExtGainB);
        this.rainExtSrcB.start(now, (startA + dur * 0.43) % dur);
      }
      if (intBuf) {
        this.rainIntSrc = this.ctx.createBufferSource();
        this.rainIntSrc.buffer = intBuf;
        this.rainIntSrc.loop = true;
        this.rainIntSrc.connect(this.rainIntGain);
        this.rainIntSrc.start(now, Math.random() * Math.max(0.2, intBuf.duration - 0.2));
      }
    }
    this.applyRainMix(now);
  }

  private applyRainMix(now: number) {
    const v = this.rainTargetVol;
    const inside = this.physics.listener.isInsideBuilding
      ? 1.0
      : clampVal(this.physics.listener.vehicleCabinEnclosure, 0, 0.9);
    const breath = 0.5 + 0.5 * Math.sin(this.rainPhase * 0.37);
    const extTotal = v * (1 - inside * 0.88) * 0.28;
    const intLevel = v * inside * 0.25;
    this.rainExtGain?.gain.setTargetAtTime(extTotal * (0.45 + breath * 0.35), now, 0.22);
    this.rainExtGainB?.gain.setTargetAtTime(extTotal * (0.55 - breath * 0.32), now, 0.22);
    this.rainIntGain?.gain.setTargetAtTime(intLevel, now, 0.18);
  }

  private teardownRain() {
    this.rainActive = false;
    try { this.rainExtSrc?.stop(); this.rainExtSrc?.disconnect(); } catch {}
    try { this.rainExtSrcB?.stop(); this.rainExtSrcB?.disconnect(); } catch {}
    try { this.rainIntSrc?.stop(); this.rainIntSrc?.disconnect(); } catch {}
    try { this.rainExtGain?.disconnect(); this.rainExtGainB?.disconnect(); this.rainIntGain?.disconnect(); } catch {}
    this.rainExtSrc = null;
    this.rainExtSrcB = null;
    this.rainIntSrc = null;
    this.rainExtGain = null;
    this.rainExtGainB = null;
    this.rainIntGain = null;
  }

  public setSnowAmbientVolume(snowWeight: number, blizzardWeight: number = 0) {
    this.snowTargetVol = clampVal(snowWeight, 0, 1);
    this.blizzardTargetVol = clampVal(blizzardWeight, 0, 1);
    const total = Math.max(this.snowTargetVol, this.blizzardTargetVol);
    if (!this.ctx || this.isMuted) {
      if (total <= 0.01) this.stopSnowAmbient();
      return;
    }
    const now = this.ctx.currentTime;
    if (total <= 0.01) {
      if (this.snowActive) {
        this.windGain?.gain.setTargetAtTime(0, now, 0.28);
        this.windGainB?.gain.setTargetAtTime(0, now, 0.28);
        this.blizzardGain?.gain.setTargetAtTime(0, now, 0.28);
        setTimeout(() => {
          if (Math.max(this.snowTargetVol, this.blizzardTargetVol) <= 0.01) this.stopSnowAmbient();
        }, 520);
      }
      return;
    }

    if (!this.snowActive) {
      const wBuf = audioAssets.getCached('wind_loop');
      const bBuf = audioAssets.getCached('blizzard_wind');
      if (!wBuf && !bBuf) {
        void audioAssets.getBuffer(this.ctx, 'wind_loop');
        void audioAssets.getBuffer(this.ctx, 'blizzard_wind');
        return;
      }
      this.snowActive = true;
      this.snowFilter = this.ctx.createBiquadFilter();
      this.snowFilter.type = 'lowpass';
      this.snowFilter.frequency.setValueAtTime(3200, now);
      this.snowFilter.connect(this.getWorldDryNode());

      this.windGain = this.ctx.createGain();
      this.windGainB = this.ctx.createGain();
      this.blizzardGain = this.ctx.createGain();
      this.windGain.gain.setValueAtTime(0.0001, now);
      this.windGainB.gain.setValueAtTime(0.0001, now);
      this.blizzardGain.gain.setValueAtTime(0.0001, now);
      this.windGain.connect(this.snowFilter);
      this.windGainB.connect(this.snowFilter);
      this.blizzardGain.connect(this.snowFilter);

      if (wBuf) {
        const dur = Math.max(0.4, wBuf.duration);
        const startA = Math.random() * dur;
        this.windExtSrc = this.ctx.createBufferSource();
        this.windExtSrc.buffer = wBuf;
        this.windExtSrc.loop = true;
        this.windExtSrc.connect(this.windGain);
        this.windExtSrc.start(now, startA);

        this.windExtSrcB = this.ctx.createBufferSource();
        this.windExtSrcB.buffer = wBuf;
        this.windExtSrcB.loop = true;
        this.windExtSrcB.playbackRate.setValueAtTime(0.87, now);
        this.windExtSrcB.connect(this.windGainB);
        this.windExtSrcB.start(now, (startA + dur * 0.53) % dur);
      }
      if (bBuf) {
        this.blizzardExtSrc = this.ctx.createBufferSource();
        this.blizzardExtSrc.buffer = bBuf;
        this.blizzardExtSrc.loop = true;
        this.blizzardExtSrc.connect(this.blizzardGain);
        this.blizzardExtSrc.start(now, Math.random() * Math.max(0.2, bBuf.duration - 0.2));
      }
    }
    this.applySnowWindMix(now);
  }

  private applySnowWindMix(now: number) {
    const inside = this.physics.listener.isInsideBuilding
      ? 0.85
      : this.physics.listener.vehicleCabinEnclosure * 0.72;
    const damp = 1 - clampVal(inside, 0, 0.88);
    const gust = 0.5 + 0.5 * Math.sin(this.windPhase * 0.29 + Math.sin(this.windPhase * 0.13) * 1.4);
    const wTotal = this.snowTargetVol * 0.14 * damp;
    this.windGain?.gain.setTargetAtTime(wTotal * (0.4 + gust * 0.45), now, 0.3);
    this.windGainB?.gain.setTargetAtTime(wTotal * (0.6 - gust * 0.35), now, 0.3);
    this.blizzardGain?.gain.setTargetAtTime(this.blizzardTargetVol * 0.32 * damp * (0.78 + gust * 0.3), now, 0.25);
    this.snowFilter?.frequency.setTargetAtTime(
      inside > 0.3 ? 650 : 1650 + this.blizzardTargetVol * 2200 + gust * 650,
      now,
      0.28
    );
  }

  private stopSnowAmbient() {
    this.snowActive = false;
    try { this.windExtSrc?.stop(); this.windExtSrc?.disconnect(); } catch {}
    try { this.windExtSrcB?.stop(); this.windExtSrcB?.disconnect(); } catch {}
    try { this.blizzardExtSrc?.stop(); this.blizzardExtSrc?.disconnect(); } catch {}
    try { this.windGain?.disconnect(); this.windGainB?.disconnect(); this.blizzardGain?.disconnect(); this.snowFilter?.disconnect(); } catch {}
    this.windExtSrc = null;
    this.windExtSrcB = null;
    this.blizzardExtSrc = null;
    this.windGain = null;
    this.windGainB = null;
    this.blizzardGain = null;
    this.snowFilter = null;
  }

  public playThunder(coords?: SpatialCoords & { distM?: number }) {
    if (!this.ctx || this.isMuted) return;
    const distM = coords?.distM ?? (coords?.x !== undefined ? undefined : 220 + Math.random() * 480);
    const isClose = distM !== undefined ? distM < 320 : Math.random() > 0.55;
    const bank: AudioBankKey = isClose ? 'thunder_close' : 'thunder_distant';

    if (coords?.x !== undefined && coords?.y !== undefined) {
      if (
        this.playSpatialSample(bank, 0.72, {
          x: coords.x,
          y: coords.y,
          refDistM: 120,
          maxDistM: 1200,
          rolloff: 0.9,
          enableDelay: true,
          enableOcclusion: false,
          reverbScale: 1.2,
          rate: 0.88 + Math.random() * 0.2,
          attackSec: 0.025,
          releaseSec: 0.25,
        })
      ) {
        return;
      }
    }

    const buf = audioAssets.getCached(bank);
    if (buf) {
      const now = this.ctx.currentTime;
      const delay = clampVal((distM ?? 260) / 340, 0.18, 1.45);
      const startAt = now + delay;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const rate = 0.86 + Math.random() * 0.22;
      src.playbackRate.setValueAtTime(rate, startAt);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      const insideCutoff = this.physics.listener.isInsideBuilding
        ? 420
        : this.physics.listener.vehicleCabinEnclosure > 0.3
        ? 950
        : isClose
        ? 12000
        : 3200;
      lp.frequency.setValueAtTime(insideCutoff, startAt);
      const pan = this.ctx.createStereoPanner();
      pan.pan.setValueAtTime((Math.random() * 2 - 1) * 0.55, startAt);
      const g = this.ctx.createGain();
      const insideAtten = this.physics.listener.isInsideBuilding ? 0.52 : 1.0;
      const peak = (isClose ? 0.62 : 0.46) * insideAtten;
      g.gain.setValueAtTime(0.0001, startAt);
      g.gain.linearRampToValueAtTime(peak, startAt + 0.035);

      src.connect(lp);
      lp.connect(pan);
      pan.connect(g);
      g.connect(this.getWorldDryNode());
      const rev = this.getWorldReverbNode();
      if (rev) {
        const send = this.ctx.createGain();
        send.gain.setValueAtTime(0.55, startAt);
        g.connect(send);
        send.connect(rev);
        this.bindAutoCleanup(src, lp, pan, g, send);
      } else {
        this.bindAutoCleanup(src, lp, pan, g);
      }
      src.start(startAt);
      return;
    }
    this.playThumpFallback(0.45, 42, 0.9);
  }

  // --- FOOTSTEPS & JUMPING ---
  public playSnowFootstep(tempC: number = -2, isSprinting: boolean = false, isSlush: boolean = false) {
    if (isSlush) {
      this.playSpatialSample('step_wet', isSprinting ? 0.34 : 0.22, {
        bus: 'foley',
        rate: (isSprinting ? 1.08 : 0.96) + (Math.random() - 0.5) * 0.1,
        lowpassHz: 3200,
      });
      this.playSpatialSample('step_snow', isSprinting ? 0.2 : 0.13, {
        bus: 'foley',
        rate: 0.88,
        rateJitter: 0.08,
        lowpassHz: 2600,
      });
      return;
    }
    const coldRate = tempC < -8 ? 1.12 : tempC < -2 ? 1.02 : 0.94;
    if (
      this.playSpatialSample('step_snow', isSprinting ? 0.32 : 0.21, {
        bus: 'foley',
        rate: coldRate * (isSprinting ? 1.05 : 1.0),
        rateJitter: 0.08,
      })
    ) {
      return;
    }
    this.playThumpFallback(0.12, 160, 0.07);
  }

  public playWetFootstep(isPuddle: boolean = false, isSprinting: boolean = false) {
    const vol = (isPuddle ? 0.4 : 0.25) * (isSprinting ? 1.25 : 1.0);
    if (
      this.playSpatialSample('step_wet', vol, {
        bus: 'foley',
        rate: isSprinting ? 1.12 : 0.98,
        rateJitter: 0.09,
      })
    ) {
      return;
    }
    this.playThumpFallback(0.14, 190, 0.08);
  }

  public playDryFootstep(surfaceType: string = 'asphalt', isSprinting: boolean = false, speedRatio: number = 1.0) {
    const st = surfaceType.toLowerCase();
    let bank: AudioBankKey = 'step_asphalt';
    if (st === 'indoor' || st === 'wood') bank = 'step_wood';
    else if (st === 'grass') bank = 'step_grass';
    else if (st === 'forest') bank = 'step_leaves';
    else if (st === 'gravel' || st === 'gravel_road') bank = 'step_gravel';
    else if (st === 'sand' || st === 'dirt') bank = 'step_sand';
    else if (st === 'mud') bank = 'step_mud';
    else if (st === 'sidewalk' || st === 'concrete' || st === 'stone') bank = 'step_stone';

    const vol = clampVal((isSprinting ? 0.3 : 0.19) * (0.75 + 0.25 * speedRatio), 0.1, 0.4);
    if (
      this.playSpatialSample(bank, vol, {
        bus: 'foley',
        rate: (isSprinting ? 1.08 : 0.97) * clampVal(0.92 + speedRatio * 0.1, 0.85, 1.18),
        rateJitter: 0.09,
        gainJitter: 0.1,
      })
    ) {
      return;
    }
    this.playThumpFallback(0.1, 140, 0.06);
  }

  public playJumpTakeoff(carriedWeightKg: number = 0) {
    const heavy = clampVal(carriedWeightKg / 45, 0, 1);
    this.playSpatialSample('ui_pickup', 0.2 + heavy * 0.14, {
      bus: 'foley',
      rate: 0.88 - heavy * 0.14,
      rateJitter: 0.06,
      lowpassHz: 1800,
    });
  }

  public playJumpLand(impactNorm: number = 0.6, surfaceType: string = 'asphalt', waterDepth: number = 0) {
    const imp = clampVal(impactNorm, 0.15, 1.2);
    if (waterDepth > 0.06) {
      this.playWaterSplash(imp);
      return;
    }
    const st = surfaceType.toLowerCase();
    const bank: AudioBankKey =
      st === 'snow'
        ? 'step_snow'
        : st === 'grass'
        ? 'step_grass'
        : st === 'wood' || st === 'indoor'
        ? 'step_wood'
        : st === 'gravel' || st === 'gravel_road'
        ? 'step_gravel'
        : 'step_asphalt';
    this.playSpatialSample(bank, 0.34 * imp, { bus: 'foley', rate: 0.82, rateJitter: 0.06 });
    setTimeout(() => {
      this.playSpatialSample(bank, 0.24 * imp, { bus: 'foley', rate: 0.76, rateJitter: 0.06 });
    }, 24 + Math.random() * 14);
  }

  // --- WATER & PROPS ---
  public playWaterSpray(coords?: SpatialCoords) {
    this.playSpatialSample('water_hose', 0.22, {
      ...coords,
      bus: coords?.x !== undefined ? 'world' : 'foley',
      maxDur: 0.42,
      offset: Math.random() * 1.4,
      rateJitter: 0.09,
      attackSec: 0.045,
      releaseSec: 0.09,
      refDistM: 6,
      maxDistM: 55,
    });
  }

  public playWaterSplash(intensity: number = 0.5, coords?: SpatialCoords) {
    const imp = clampVal(intensity, 0.15, 1.2);
    if (
      this.playSpatialSample('water_splash', 0.34 * imp, {
        ...coords,
        rate: 1.08 - imp * 0.18,
        rateJitter: 0.08,
        attackSec: 0.008,
        releaseSec: 0.06,
        refDistM: 8,
        maxDistM: 75,
      })
    ) {
      return;
    }
    this.playThumpFallback(0.18 * imp, 220, 0.15, coords, 75);
  }

  public playWadingStep(volume: number = 0.35) {
    this.playSpatialSample('step_wet', clampVal(volume * 0.88, 0.1, 0.48), {
      bus: 'foley',
      rate: 0.85,
      rateJitter: 0.1,
    });
  }

  public playWaterRoosterTail(intensity: number = 0.4, coords?: SpatialCoords) {
    this.playSpatialSample('water_hose', clampVal(intensity * 0.28, 0.06, 0.3), {
      ...coords,
      maxDur: 0.28,
      offset: Math.random() * 1.8,
      attackSec: 0.04,
      releaseSec: 0.075,
      lowpassHz: 3200,
      refDistM: 9,
      maxDistM: 70,
    });
  }

  public playPropBreak(type: string, coords?: SpatialCoords) {
    const t = type.toLowerCase();
    let bank: AudioBankKey = 'wood_hit';
    if (t.includes('glass') || t.includes('window') || t.includes('lamp')) bank = 'glass_break';
    else if (t.includes('metal') || t.includes('hydrant') || t.includes('sign') || t.includes('fence') || t.includes('pole'))
      bank = 'crash_metal';
    else if (t.includes('fire')) bank = 'explosion_small';

    if (
      this.playSpatialSample(bank, bank === 'explosion_small' ? 0.42 : 0.44, {
        ...coords,
        rateJitter: 0.09,
        attackSec: 0.005,
        releaseSec: 0.07,
        refDistM: 8,
        maxDistM: 110,
      })
    ) {
      return;
    }
    this.playThumpFallback(0.28, 130, 0.14, coords, 110);
  }

  public playManholeClank(coords?: SpatialCoords) {
    this.playSpatialSample('metal_hit', 0.32, {
      ...coords,
      bus: coords?.x !== undefined ? 'world' : 'cabin',
      rate: 0.84,
      rateJitter: 0.08,
      refDistM: 6,
      maxDistM: 55,
    });
  }

  // --- BIRDS & ANIMALS ---
  /** Returns false when nothing was played (muted or out of earshot). */
  public playBirdFlap(coords: SpatialCoords): boolean {
    if (!this.ctx || this.isMuted) return false;
    const sp = this.buildSpatialChain(coords, this.ctx.currentTime, 'world', {
      refDistM: 6,
      maxDistM: 45,
      enableDelay: false,
    });
    if (!sp) return false;
    const now = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) {
      const t = now + i * (0.08 + Math.random() * 0.015);
      this.spawnNoiseBurst(t, 0.085, 520 - i * 45 + Math.random() * 60, 1.4, 0.13 - i * 0.025, sp.dest, {
        attack: 0.025,
      });
    }
    return true;
  }

  public playAnimalVocalization(
    species: string,
    mood: 'calm' | 'alert' | 'angry' | 'hurt' = 'calm',
    distanceAtten: number = 1.0,
    coords?: SpatialCoords
  ) {
    if (!this.ctx || this.isMuted) return;
    const sp = species.toLowerCase();
    let bank: AudioBankKey = 'animal_dog';
    let baseRate = 1.0;

    if (sp.includes('wolf')) bank = 'animal_wolf';
    else if (sp.includes('fox')) {
      bank = 'animal_dog';
      baseRate = 1.48;
    } else if (sp.includes('cat')) bank = 'animal_cat';
    else if (sp.includes('cow') || sp.includes('bull') || sp.includes('moose') || sp.includes('deer')) {
      bank = 'animal_cow';
      baseRate = sp.includes('deer') ? 1.38 : sp.includes('moose') ? 0.82 : 1.0;
    } else if (sp.includes('sheep') || sp.includes('goat')) bank = 'animal_sheep';
    else if (sp.includes('boar') || sp.includes('pig')) bank = 'animal_boar';
    else if (sp.includes('bear')) {
      bank = 'animal_boar';
      baseRate = 0.58;
    } else if (sp.includes('rooster') || sp.includes('chicken')) bank = 'animal_rooster';
    else if (sp.includes('crow') || sp.includes('raven') || sp.includes('magpie')) bank = 'animal_crow';
    else if (sp.includes('bird') || sp.includes('sparrow') || sp.includes('tit')) bank = 'bird_chirp';
    else if (sp.includes('frog')) bank = 'frog';

    const moodRate = mood === 'hurt' ? 1.24 : mood === 'angry' ? 0.91 : mood === 'alert' ? 1.08 : 1.0;
    const vol = clampVal(0.4 * distanceAtten, 0.04, 0.7);

    this.playSpatialSample(bank, vol, {
      ...coords,
      rate: baseRate * moodRate,
      rateJitter: 0.09,
      attackSec: 0.015,
      releaseSec: 0.08,
      refDistM: 8,
      maxDistM: 135,
    });
  }

  public playAnimalImpact(massKg: number, intensity: number = 0.5, coords?: SpatialCoords) {
    const heavy = clampVal(massKg / 120, 0.2, 1.4);
    const imp = clampVal(intensity, 0.15, 1.2);
    this.playSpatialSample(imp > 0.6 ? 'crash_light' : 'wood_hit', clampVal(0.28 * imp * heavy, 0.12, 0.65), {
      ...coords,
      rate: clampVal(1.05 - heavy * 0.25, 0.65, 1.2),
      lowpassHz: 950,
    });
  }

  // --- FOREST AMBIENCE ---
  public stopForestAmbiance() {
    this.forestActive = false;
    try { this.forestBirdSrc?.stop(); this.forestBirdSrc?.disconnect(); } catch {}
    try { this.forestCricketSrc?.stop(); this.forestCricketSrc?.disconnect(); } catch {}
    try { this.forestWindSrc?.stop(); this.forestWindSrc?.disconnect(); } catch {}
    try { this.forestBirdGain?.disconnect(); this.forestCricketGain?.disconnect(); this.forestWindGain?.disconnect(); } catch {}
    this.forestBirdSrc = null;
    this.forestCricketSrc = null;
    this.forestWindSrc = null;
    this.forestBirdGain = null;
    this.forestCricketGain = null;
    this.forestWindGain = null;
  }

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
      if (this.forestActive) this.stopForestAmbiance();
      return;
    }
    const dens = clampVal(forestDensity, 0, 1);
    if (dens < 0.05) {
      if (this.forestActive) this.stopForestAmbiance();
      return;
    }

    const now = this.ctx.currentTime;
    const isWinter = season === 'winter';
    const isNight = timeHour < 5.5 || timeHour > 20.5;
    const isDay = timeHour >= 6.0 && timeHour <= 19.5;
    const insideFactor = this.physics.listener.isInsideBuilding
      ? 0.12
      : 1 - clampVal(this.physics.listener.vehicleCabinEnclosure, 0, 0.85);

    if (!this.forestActive) {
      const birdBuf = audioAssets.getCached('birds_forest');
      const cricketBuf = audioAssets.getCached('crickets_loop');
      const windBuf = audioAssets.getCached('wind_loop');
      if (!birdBuf && !cricketBuf && !windBuf) {
        void audioAssets.getBuffer(this.ctx, 'birds_forest');
        void audioAssets.getBuffer(this.ctx, 'crickets_loop');
        void audioAssets.getBuffer(this.ctx, 'wind_loop');
        return;
      }
      this.forestActive = true;
      this.forestBirdGain = this.ctx.createGain();
      this.forestCricketGain = this.ctx.createGain();
      this.forestWindGain = this.ctx.createGain();
      this.forestBirdGain.gain.setValueAtTime(0.0001, now);
      this.forestCricketGain.gain.setValueAtTime(0.0001, now);
      this.forestWindGain.gain.setValueAtTime(0.0001, now);

      this.forestBirdGain.connect(this.getWorldDryNode());
      this.forestCricketGain.connect(this.getWorldDryNode());
      this.forestWindGain.connect(this.getWorldDryNode());

      if (birdBuf) {
        this.forestBirdSrc = this.ctx.createBufferSource();
        this.forestBirdSrc.buffer = birdBuf;
        this.forestBirdSrc.loop = true;
        this.forestBirdSrc.connect(this.forestBirdGain);
        this.forestBirdSrc.start(now, Math.random() * Math.max(0.2, birdBuf.duration - 0.2));
      }
      if (cricketBuf) {
        this.forestCricketSrc = this.ctx.createBufferSource();
        this.forestCricketSrc.buffer = cricketBuf;
        this.forestCricketSrc.loop = true;
        this.forestCricketSrc.connect(this.forestCricketGain);
        this.forestCricketSrc.start(now, Math.random() * Math.max(0.2, cricketBuf.duration - 0.2));
      }
      if (windBuf) {
        this.forestWindSrc = this.ctx.createBufferSource();
        this.forestWindSrc.buffer = windBuf;
        this.forestWindSrc.loop = true;
        this.forestWindSrc.connect(this.forestWindGain);
        this.forestWindSrc.start(now, Math.random() * Math.max(0.2, windBuf.duration - 0.2));
      }
    }

    const birdLvl = isDay && !isWinter && !isWet ? dens * 0.14 * insideFactor : dens * 0.015 * insideFactor;
    const cricketLvl = isNight && !isWinter && !isWet ? dens * 0.11 * insideFactor : 0;
    const windLvl = dens * clampVal(windSpeed / 12, 0.15, 1.0) * 0.11 * insideFactor;

    this.forestBirdGain?.gain.setTargetAtTime(birdLvl, now, 0.45);
    this.forestCricketGain?.gain.setTargetAtTime(cricketLvl, now, 0.45);
    this.forestWindGain?.gain.setTargetAtTime(windLvl, now, 0.4);

    const lx = this.physics.listener.x;
    const ly = this.physics.listener.y;
    if (isDay && !isWinter && !isWet) {
      this.nextBirdTweetTimer -= dt;
      if (this.nextBirdTweetTimer <= 0) {
        this.nextBirdTweetTimer = 2.5 + Math.random() * 5.0;
        const ang = Math.random() * Math.PI * 2;
        const r = 180 + Math.random() * 480;
        this.playSpatialSample('bird_chirp', 0.24 * dens, {
          x: lx + Math.cos(ang) * r,
          y: ly + Math.sin(ang) * r,
          rateJitter: 0.14,
          refDistM: 10,
          maxDistM: 75,
        });
      }
    }
    this.nextCrowTimer -= dt;
    if (this.nextCrowTimer <= 0) {
      this.nextCrowTimer = 10 + Math.random() * 16;
      const ang = Math.random() * Math.PI * 2;
      const r = 260 + Math.random() * 620;
      this.playSpatialSample('animal_crow', 0.21 * dens, {
        x: lx + Math.cos(ang) * r,
        y: ly + Math.sin(ang) * r,
        rateJitter: 0.1,
        refDistM: 14,
        maxDistM: 95,
      });
    }
    if (isNight && !isWinter) {
      this.nextFrogTimer -= dt;
      if (this.nextFrogTimer <= 0) {
        this.nextFrogTimer = 3.2 + Math.random() * 6.5;
        const ang = Math.random() * Math.PI * 2;
        const r = 160 + Math.random() * 420;
        this.playSpatialSample('frog', 0.2 * dens, {
          x: lx + Math.cos(ang) * r,
          y: ly + Math.sin(ang) * r,
          rateJitter: 0.12,
          refDistM: 10,
          maxDistM: 70,
        });
      }
    }
    if (isPlayerWalkingInForest) {
      this.forestStepTimer -= dt;
      if (this.forestStepTimer <= 0) {
        this.forestStepTimer = 0.55 + Math.random() * 0.45;
        this.playSpatialSample('step_leaves', 0.11, { bus: 'foley', rateJitter: 0.12 });
      }
    }
  }

  // --- WEAPONS & BALLISTICS ---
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
    isIndoors: boolean = false,
    coords?: SpatialCoords
  ) {
    if (!this.ctx || this.isMuted) return;
    const scale = clampVal(loudnessScale, 0.1, 1.5);

    if (profile.startsWith('air_')) {
      this.playAirgunShot(profile, scale, coords);
      return;
    }

    let bank: AudioBankKey = 'gun_pistol';
    let rate = 1.0;
    let baseVol = 0.62;
    let maxDistM = 280;

    switch (profile) {
      case 'pistol_9x18': bank = 'gun_pistol'; rate = 1.04; baseVol = 0.58; maxDistM = 210; break;
      case 'pistol_tt': bank = 'gun_pistol'; rate = 0.96; baseVol = 0.66; maxDistM = 240; break;
      case 'pistol_9x19': bank = 'gun_pistol'; rate = 1.0; baseVol = 0.62; maxDistM = 230; break;
      case 'revolver_357': bank = 'gun_pistol'; rate = 0.85; baseVol = 0.72; maxDistM = 270; break;
      case 'smg': bank = 'gun_pistol'; rate = 1.1; baseVol = 0.56; maxDistM = 220; break;
      case 'rimfire_22': bank = 'gun_pistol'; rate = 1.24; baseVol = 0.4; maxDistM = 140; break;
      case 'rifle_545': bank = 'gun_rifle'; rate = 1.05; baseVol = 0.72; maxDistM = 340; break;
      case 'rifle_762': bank = 'gun_rifle'; rate = 0.94; baseVol = 0.78; maxDistM = 380; break;
      case 'sniper_54r': bank = 'gun_sniper'; rate = 0.96; baseVol = 0.84; maxDistM = 460; break;
      case 'shotgun_12g': bank = 'gun_shotgun'; rate = 0.98; baseVol = 0.82; maxDistM = 340; break;
    }

    const ok = this.playSpatialSample(bank, clampVal(baseVol * scale, 0.08, 0.95), {
      ...coords,
      refDistM: 18,
      maxDistM,
      rolloff: 1.15,
      rate,
      rateJitter: 0.055,
      attackSec: 0.003,
      releaseSec: 0.09,
      reverbScale: isIndoors ? 1.55 : 1.0,
      bus: coords?.x !== undefined ? 'world' : 'foley',
    });

    const hasCoords = coords?.x !== undefined && coords?.y !== undefined;
    const ac = hasCoords
      ? this.physics.solvePoint(coords!.x!, coords!.y!, { refDistM: 18, maxDistM, enableDelay: true })
      : null;
    if (!ac || ac.audible) {
      const now = this.ctx.currentTime + (ac ? ac.delaySec : 0);
      const f0 = profile === 'shotgun_12g' || profile === 'sniper_54r' ? 145 : 190;
      this.spawnToneBurst(now, 0.12, f0, 34, clampVal(0.28 * scale * (ac ? ac.gain : 1), 0.01, 0.45), 'sine', this.getWorldDryNode(), 0.003);
    }

    if (!ok) this.playThumpFallback(0.5 * scale, 140, 0.22, coords, maxDistM);
  }

  private playAirgunShot(profile: string, scale: number, coords?: SpatialCoords) {
    if (!this.ctx) return;
    const sp = this.buildSpatialChain(coords, this.ctx.currentTime, 'world', { refDistM: 7, maxDistM: 60 });
    if (!sp) return;
    const now = this.ctx.currentTime + sp.delaySec;
    const isSilent = profile === 'air_pcp_silent';
    const isSpring = profile === 'air_spring';
    const vol = (isSilent ? 0.16 : 0.34) * scale;

    this.spawnNoiseBurst(now, isSilent ? 0.05 : 0.085, isSilent ? 1400 : 2800 + Math.random() * 250, 1.5, vol, sp.dest, {
      attack: 0.003,
    });
    if (isSpring) {
      this.spawnToneBurst(now, 0.075, 320, 95, vol * 0.45, 'triangle', sp.dest, 0.003);
    }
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
    intensity: number = 1.0,
    coords?: SpatialCoords
  ) {
    if (!this.ctx || this.isMuted) return;
    const imp = clampVal(intensity, 0.1, 1.3);

    switch (kind) {
      case 'mag_out':
        this.playSpatialSample('reload_pistol', 0.28 * imp, { ...coords, bus: 'foley', maxDur: 0.36, rate: 1.05, releaseSec: 0.045 });
        return;
      case 'mag_in':
        this.playSpatialSample('reload_pistol', 0.32 * imp, { ...coords, bus: 'foley', offset: 0.32, maxDur: 0.44, attackSec: 0.014, releaseSec: 0.045 });
        return;
      case 'bolt_rack':
        this.playSpatialSample('shotgun_cock', 0.36 * imp, { ...coords, bus: 'foley', rateJitter: 0.06 });
        return;
      case 'shell_insert':
        this.playSpatialSample('reload_rifle', 0.26 * imp, { ...coords, bus: 'foley', maxDur: 0.3, offset: 0.15, rate: 1.15, attackSec: 0.014, releaseSec: 0.045 });
        return;
      case 'break_barrel':
        this.playSpatialSample('gear_latch', 0.32 * imp, { ...coords, bus: 'foley', rate: 0.86 });
        return;
      case 'dry_fire':
      case 'safety_click': {
        const now = this.ctx.currentTime;
        this.spawnNoiseBurst(now, 0.018, kind === 'dry_fire' ? 3200 : 2500, 4.0, 0.14 * imp, this.getFoleyNode(), { attack: 0.0015 });
        this.spawnToneBurst(now, 0.025, kind === 'dry_fire' ? 1400 : 980, 420, 0.07 * imp, 'triangle', this.getFoleyNode(), 0.002);
        return;
      }
      case 'co2_pierce':
        this.playSpatialSample('steam_hiss', 0.26 * imp, { ...coords, bus: 'foley', maxDur: 0.18, rate: 1.4, releaseSec: 0.045 });
        return;
      case 'pump_air':
        this.playSpatialSample('gear_latch', 0.26 * imp, { ...coords, bus: 'foley', rate: 1.08 });
        return;
      case 'casing_clink':
        this.playSpatialSample('ui_coin', 0.16 * imp, { ...coords, maxDur: 0.2, rate: 1.55, rateJitter: 0.14, releaseSec: 0.04 });
        return;
      case 'metal_hit':
        this.playSpatialSample('metal_hit', 0.34 * imp, { ...coords, rateJitter: 0.12, refDistM: 7, maxDistM: 75 });
        return;
      case 'wood_hit':
        this.playSpatialSample('wood_hit', 0.32 * imp, { ...coords, rateJitter: 0.12, refDistM: 7, maxDistM: 65 });
        return;
      case 'glass_hit':
        this.playSpatialSample('glass_break', 0.38 * imp, { ...coords, rateJitter: 0.09, refDistM: 8, maxDistM: 90 });
        return;
      case 'flesh_hit':
        this.playSpatialSample('human_hurt', 0.28 * imp, { ...coords, rate: 0.72, lowpassHz: 950, refDistM: 6, maxDistM: 50 });
        return;
      case 'ricochet': {
        this.playSpatialSample('metal_hit', 0.28 * imp, { ...coords, rate: 1.45, refDistM: 9, maxDistM: 85 });
        const sp = this.buildSpatialChain(coords, this.ctx.currentTime, 'world', { refDistM: 9, maxDistM: 85 });
        if (sp) {
          const now = this.ctx.currentTime + sp.delaySec;
          const startHz = 2100 + Math.random() * 950;
          this.spawnToneBurst(now, 0.18, startHz, 680 + Math.random() * 200, 0.11 * imp, 'sine', sp.dest, 0.004);
        }
        return;
      }
    }
  }

  // --- EXPLOSIONS & DETONATIONS ---
  public playDetonation(coords?: SpatialCoords) {
    if (!this.ctx || this.isMuted) return;
    if (
      !this.playSpatialSample('explosion_small', 0.62, {
        ...coords,
        refDistM: 18,
        maxDistM: 340,
        rolloff: 1.1,
        rateJitter: 0.07,
        attackSec: 0.004,
        releaseSec: 0.14,
      })
    ) {
      this.playThumpFallback(0.55, 55, 0.45, coords, 340);
    }
  }

  public playEngineExplosion(coords?: SpatialCoords) {
    if (!this.ctx || this.isMuted) return;
    if (
      !this.playSpatialSample('explosion_heavy', 0.78, {
        ...coords,
        refDistM: 22,
        maxDistM: 420,
        rolloff: 1.05,
        rateJitter: 0.06,
        attackSec: 0.004,
        releaseSec: 0.2,
      })
    ) {
      this.playThumpFallback(0.7, 45, 0.6, coords, 420);
    }
  }

  // --- PHYSICALLY MODELED TRANSMISSIONS & DRIVETRAIN ---
  /**
   * Authentic multi-stage mechanical gear shift synthesis unique to every
   * gearbox architecture (MT, AT, AMT, DSG, CVT, HYDRO, RANGE, MOTO, MOPED),
   * every vehicle class, and every gear transition (P, R, N, D, upshift, downshift, range).
   */
  public playGearShift(opts?: GearShiftOpts) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastGearShiftAt < 0.065) return;
    this.lastGearShiftAt = now;

    const p = getGearShiftProfile(
      opts?.transmissionKind ?? this.engineProfile.transmissionKind,
      opts?.carType ?? this.engineProfile.carType,
      opts?.vehicleId ?? this.engineProfile.vehicleId
    );
    const dest = this.getCabinNode();
    const jitter = 0.94 + Math.random() * 0.12;
    const rpm = clampVal(opts?.rpmRatio ?? this.enginePrevRpmRatio, 0.1, 1.2);
    const mode = opts?.mode ? String(opts.mode).toUpperCase() : undefined;
    const toGear = opts?.toGear;
    const isNeutral = mode === 'N' || toGear === 0;
    const isPark = mode === 'P';
    const isReverse = mode === 'R' || toGear === -1;
    const isRange = Boolean(opts?.isRangeToggle);

    // STAGE 1: Releasing out of previous gate / button interlock detent
    this.spawnNoiseBurst(now, 0.028, p.releaseHz * jitter, p.isLooseMetal ? 3.8 : 2.6, p.volume * 0.42, dest, {
      attack: 0.003,
    });
    if (p.heavyDetent || isPark) {
      this.spawnToneBurst(now, 0.036, p.releaseHz * 0.95 * jitter, p.releaseHz * 0.42, p.volume * 0.28, 'triangle', dest, 0.002);
    }

    // Special case: AMT robotized electric servo shift actuator whine
    if (p.servoActuator) {
      this.spawnToneBurst(now + 0.015, p.travelSec * 0.9, 520 * jitter, 390 * jitter, p.volume * 0.14, 'sawtooth', dest, 0.015);
    }

    // Special case: heavy truck pneumatic range/splitter hiss or hydro bypass valve
    if (p.airSplitter && (isRange || p.kind === 'HYDRO' || (opts?.fromGear !== undefined && opts?.toGear !== undefined && Math.abs(opts.toGear - opts.fromGear) >= 1))) {
      this.spawnNoiseBurst(now + 0.01, p.kind === 'HYDRO' ? 0.18 : 0.14, p.kind === 'HYDRO' ? 1400 : 2800, 1.1, p.volume * 0.34, dest, {
        attack: 0.015,
        filterEndHz: p.kind === 'HYDRO' ? 750 : 1200,
      });
    }

    // Neutral is release-only: subtle slide into center spring, NO heavy engagement clunk
    if (isNeutral) {
      this.spawnNoiseBurst(now + 0.022, p.travelSec * 0.75, p.linkageHz * 0.85 * jitter, 1.5, p.linkageGain * 0.65, dest, {
        attack: 0.012,
      });
      return;
    }

    // STAGE 2: Rod / cable linkage sliding across the gate
    if (p.travelSec > 0.03) {
      this.spawnNoiseBurst(now + 0.018, p.travelSec, p.linkageHz * jitter, 1.8, p.linkageGain * p.volume * 2.2, dest, {
        attack: 0.012,
        filterEndHz: p.linkageHz * (isReverse ? 1.25 : 0.82) * jitter,
      });
    }

    const tEngage = now + p.travelSec;

    // STAGE 3: Engagement mechanics tailored per transition
    if (isPark) {
      // Heavy steel parking pawl dropping into toothed drum
      this.spawnToneBurst(tEngage, 0.085, 195 * jitter, 72, p.volume * 0.58, 'triangle', dest, 0.004);
      this.spawnNoiseBurst(tEngage, 0.04, 1450 * jitter, 4.2, p.volume * 0.52, dest, { attack: 0.002 });
      this.spawnToneBurst(tEngage + 0.026, 0.045, 760 * jitter, 380, p.volume * 0.2, 'sine', dest, 0.003);
      return;
    }

    if (p.kind === 'CVT') {
      // Soft hydraulic selector bump & muted belt pitch transition
      this.spawnToneBurst(tEngage, 0.09, p.thudHz * 1.15 * jitter, p.thudHz * 0.65, p.volume * 0.42, 'sine', dest, 0.008);
      this.spawnNoiseBurst(tEngage, 0.055, p.engageHz * jitter, 1.6, p.volume * 0.22, dest, { attack: 0.012 });
      return;
    }

    // Gate seat / synchromesh ring catch / dog-clutch bite
    this.spawnNoiseBurst(
      tEngage,
      p.kind === 'MOTO' || p.kind === 'MOPED' ? 0.032 : p.isLooseMetal ? 0.068 : 0.048,
      (isReverse ? p.engageHz * 1.38 : p.engageHz) * jitter,
      p.engageQ,
      p.volume * (isReverse ? 0.62 : 0.52),
      dest,
      { attack: 0.0025 }
    );

    // Transmission mount / chassis low-end thud (much heavier on trucks/tractors/retro MT)
    this.spawnToneBurst(
      tEngage + 0.004,
      p.kind === 'RANGE' ? 0.14 : 0.095,
      p.thudHz * jitter,
      Math.max(32, p.thudHz * 0.44),
      p.volume * p.thudGain * 1.45,
      'sine',
      dest,
      0.004
    );

    // Reverse straight-cut spur gear distinctive metallic ring
    if (isReverse) {
      this.spawnToneBurst(tEngage + 0.006, 0.078, (p.engageHz * 2.15) * jitter, p.engageHz * 1.55, p.volume * 0.22, 'triangle', dest, 0.003);
    }

    // Metallic double-notch gate ring on sport gated shifters, retro rods, and dog-boxes
    if (p.isLooseMetal) {
      this.spawnToneBurst(tEngage + 0.01, 0.055, p.engageHz * 1.65 * jitter, p.engageHz * 1.15, p.volume * 0.18, 'triangle', dest, 0.003);
    }

    // DSG crisp dual-clutch upshift exhaust pop under load
    if (p.dsgBurp && rpm > 0.55 && opts?.fromGear !== undefined && opts?.toGear !== undefined && opts.toGear > opts.fromGear) {
      this.spawnNoiseBurst(tEngage + 0.02, 0.09, 260 + Math.random() * 80, 2.2, 0.18 * this.engineVolume, dest, {
        attack: 0.006,
      });
    }
  }

  /** Realistic metallic spinning-tooth synchromesh grind (replaces wrong crash sound!) */
  public playGearGrind(intensity: number = 0.7, durationSec: number = 0.36) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    if (now - this.lastGearGrindAt < 0.18) return;
    this.lastGearGrindAt = now;

    const imp = clampVal(intensity, 0.2, 1.3);
    const dur = clampVal(durationSec, 0.16, 0.7);
    const dest = this.getCabinNode();

    // Pulsed metallic dog-tooth chatter (~32 Hz AM modulation of resonant metallic noise)
    const bursts = Math.max(4, Math.floor(dur / 0.036));
    for (let i = 0; i < bursts; i++) {
      const t = now + i * 0.034 + Math.random() * 0.008;
      const env = 1 - (i / bursts) * 0.55;
      const toothHz = 1150 + Math.random() * 980;
      this.spawnNoiseBurst(t, 0.034, toothHz, 5.2, 0.24 * imp * env, dest, { attack: 0.003, useWhite: true });
      this.spawnToneBurst(t, 0.028, 340 + Math.random() * 140, 210, 0.12 * imp * env, 'sawtooth', dest, 0.003);
    }
    // Deep drivetrain shock thump
    this.spawnToneBurst(now, 0.12, 96, 40, 0.2 * imp, 'sine', dest, 0.005);
  }

  /** Authentic rapid metallic parking-pawl ratchet clatter when shifting into P while rolling */
  public playParkingPawlRatchet(speedNorm: number = 0.6) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const dest = this.getCabinNode();
    const clicks = 6 + Math.floor(clampVal(speedNorm, 0.1, 1.0) * 6);
    let t = now;
    for (let i = 0; i < clicks; i++) {
      const step = 0.034 + (i / clicks) * 0.055; // slows down as pawl catches
      this.spawnNoiseBurst(t, 0.022, 1850 + Math.random() * 480, 5.0, 0.22 - (i / clicks) * 0.06, dest, { attack: 0.0015 });
      this.spawnToneBurst(t, 0.024, 620 - i * 18, 220, 0.12, 'square', dest, 0.0015);
      t += step;
    }
    // Final violent pawl snap lock
    this.spawnToneBurst(t, 0.16, 130, 36, 0.34, 'sine', dest, 0.004);
    this.spawnNoiseBurst(t, 0.075, 1180, 3.0, 0.26, dest, { attack: 0.002 });
  }

  /** Dead locked mechanical stop when trying to shift a jammed gearbox */
  public playGearJammed() {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const dest = this.getCabinNode();
    this.spawnToneBurst(now, 0.06, 190, 92, 0.16, 'triangle', dest, 0.003);
    this.spawnNoiseBurst(now, 0.035, 780, 3.2, 0.16, dest, { attack: 0.002 });
  }

  public playEngineStall(coords?: SpatialCoords) {
    if (!this.playSpatialSample('engine_stall', 0.32, { ...coords, maxDistM: 70, bus: coords ? 'world' : 'cabin', rateJitter: 0.05, attackSec: 0.01, releaseSec: 0.09 })) {
      this.playThumpFallback(0.22, 65, 0.25, coords, 70);
    }
  }

  public updateEngineKnocking(active: boolean, engineRPM: number = 1000, dt: number = 0.016) {
    if (!this.ctx || this.isMuted || !active) return;
    const now = this.ctx.currentTime;
    const interval = clampVal((60 / Math.max(450, engineRPM)) * 2, 0.06, 0.28);
    if (now - this.lastKnockTime >= interval) {
      this.lastKnockTime = now;
      this.playEngineKnock(engineRPM);
    }
    void dt;
  }

  public playEngineKnock(engineRPM: number = 1000, coords?: SpatialCoords) {
    if (!this.ctx || this.isMuted) return;
    const rate = clampVal(0.85 + (engineRPM / 4500) * 0.45, 0.75, 1.45);
    if (
      !this.playSpatialSample('engine_knock', 0.2 * this.engineVolume, {
        ...coords,
        maxDistM: 70,
        bus: coords ? 'world' : 'cabin',
        maxDur: 0.14,
        offset: Math.random() * 1.2,
        attackSec: 0.006,
        releaseSec: 0.04,
        rate,
      })
    ) {
      this.playThumpFallback(0.14, 180, 0.05, coords, 70);
    }
  }

  /** Continuous physically synthesized pressurized steam hiss (NO dead-silence MP3 loop!) */
  public updateOverheatingSteam(active: boolean, intensity: number = 0.5) {
    if (!this.ctx || this.isMuted || !active) {
      if (this.steamActive) {
        this.steamActive = false;
        const src = this.steamSrc;
        const f = this.steamFilter;
        const lfo = this.steamLfo;
        const lfoG = this.steamLfoGain;
        const g = this.steamGain;
        this.steamSrc = null;
        this.steamFilter = null;
        this.steamLfo = null;
        this.steamLfoGain = null;
        this.steamGain = null;
        if (g && this.ctx) g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
        setTimeout(() => {
          try { src?.stop(); src?.disconnect(); } catch {}
          try { lfo?.stop(); lfo?.disconnect(); } catch {}
          try { f?.disconnect(); lfoG?.disconnect(); g?.disconnect(); } catch {}
        }, 200);
      }
      return;
    }

    const now = this.ctx.currentTime;
    const imp = clampVal(intensity, 0.1, 1.0);
    if (!this.steamActive) {
      const noise = this.getNoiseBuffer();
      if (!noise) return;
      this.steamActive = true;
      this.steamFilter = this.ctx.createBiquadFilter();
      this.steamFilter.type = 'bandpass';
      this.steamFilter.frequency.setValueAtTime(2600, now);
      this.steamFilter.Q.setValueAtTime(0.75, now);

      // Slow boiling pressure modulation
      this.steamLfo = this.ctx.createOscillator();
      this.steamLfo.type = 'sine';
      this.steamLfo.frequency.setValueAtTime(2.6, now);
      this.steamLfoGain = this.ctx.createGain();
      this.steamLfoGain.gain.setValueAtTime(520, now);
      this.steamLfo.connect(this.steamLfoGain);
      this.steamLfoGain.connect(this.steamFilter.frequency);
      this.steamLfo.start(now);

      this.steamGain = this.ctx.createGain();
      this.steamGain.gain.setValueAtTime(0.0005, now);
      this.steamSrc = this.ctx.createBufferSource();
      this.steamSrc.buffer = noise;
      this.steamSrc.loop = true;
      this.steamSrc.connect(this.steamFilter);
      this.steamFilter.connect(this.steamGain);
      this.steamGain.connect(this.getCabinNode());
      this.steamSrc.start(now, Math.random() * Math.max(0.2, noise.duration - 0.2));
    }
    this.steamGain?.gain.setTargetAtTime(0.18 * imp, now, 0.12);
    this.steamFilter?.frequency.setTargetAtTime(2100 + imp * 1300, now, 0.15);
  }

  public updateWheelRubScrape(rubResistance: number, speed: number) {
    const active = rubResistance > 0.08 && Math.abs(speed) > 12;
    if (!this.ctx || this.isMuted || !active) {
      if (this.scrapeActive) {
        this.scrapeActive = false;
        const src = this.scrapeSrc;
        const f = this.scrapeFilter;
        const g = this.scrapeGain;
        this.scrapeSrc = null;
        this.scrapeFilter = null;
        this.scrapeGain = null;
        if (g && this.ctx) g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.07);
        setTimeout(() => {
          try { src?.stop(); src?.disconnect(); } catch {}
          try { f?.disconnect(); g?.disconnect(); } catch {}
        }, 120);
      }
      return;
    }

    const now = this.ctx.currentTime;
    if (!this.scrapeActive) {
      const buf = audioAssets.getCached('tire_skid') || this.getNoiseBuffer();
      if (!buf) return;
      this.scrapeActive = true;
      this.scrapeFilter = this.ctx.createBiquadFilter();
      this.scrapeFilter.type = 'bandpass';
      this.scrapeFilter.frequency.setValueAtTime(520, now);
      this.scrapeFilter.Q.setValueAtTime(1.4, now);
      this.scrapeGain = this.ctx.createGain();
      this.scrapeGain.gain.setValueAtTime(0.0005, now);
      this.scrapeSrc = this.ctx.createBufferSource();
      this.scrapeSrc.buffer = buf;
      this.scrapeSrc.loop = true;
      this.scrapeSrc.connect(this.scrapeFilter);
      this.scrapeFilter.connect(this.scrapeGain);
      this.scrapeGain.connect(this.getCabinNode());
      this.scrapeSrc.start(now, Math.random() * Math.max(0.1, buf.duration - 0.1));
    }
    const speedFactor = clampVal(Math.abs(speed) / 220, 0.1, 1.0);
    this.scrapeGain?.gain.setTargetAtTime(clampVal(rubResistance, 0, 1) * speedFactor * 0.2, now, 0.08);
    this.scrapeSrc?.playbackRate.setTargetAtTime(0.65 + speedFactor * 0.55, now, 0.08);
  }

  public updateEngineFireSound(active: boolean, intensity: number = 1.0, source: string = 'vehicle') {
    if (!this.ctx || this.isMuted || !active) {
      this.clearFireSound();
      return;
    }
    const now = this.ctx.currentTime;
    const imp = clampVal(intensity, 0.1, 1.2);
    if (!this.fireActive) {
      const crackleBuf = audioAssets.getCached('fire_crackle');
      const roarBuf = this.getNoiseBuffer();
      if (!crackleBuf && !roarBuf) {
        void audioAssets.getBuffer(this.ctx, 'fire_crackle');
        return;
      }
      this.fireActive = true;
      this.fireFilter = this.ctx.createBiquadFilter();
      this.fireFilter.type = 'lowpass';
      this.fireFilter.frequency.setValueAtTime(source === 'cabin' ? 1800 : 3400, now);
      this.fireGain = this.ctx.createGain();
      this.fireGain.gain.setValueAtTime(0.0005, now);
      this.fireFilter.connect(this.fireGain);
      this.fireGain.connect(this.getCabinNode());

      if (crackleBuf) {
        this.fireSrc = this.ctx.createBufferSource();
        this.fireSrc.buffer = crackleBuf;
        this.fireSrc.loop = true;
        this.fireSrc.connect(this.fireFilter);
        this.fireSrc.start(now, Math.random() * Math.max(0.2, crackleBuf.duration - 0.2));
      }
      if (roarBuf) {
        this.fireRoarSrc = this.ctx.createBufferSource();
        this.fireRoarSrc.buffer = roarBuf;
        this.fireRoarSrc.loop = true;
        const roarLp = this.ctx.createBiquadFilter();
        roarLp.type = 'lowpass';
        roarLp.frequency.setValueAtTime(360, now);
        const roarG = this.ctx.createGain();
        roarG.gain.setValueAtTime(0.36, now);
        this.fireRoarSrc.connect(roarLp);
        roarLp.connect(roarG);
        roarG.connect(this.fireFilter);
        this.fireRoarSrc.start(now, Math.random() * Math.max(0.2, roarBuf.duration - 0.2));
      }
    }
    this.fireGain?.gain.setTargetAtTime(0.26 * imp, now, 0.14);
  }

  public clearFireSound() {
    if (!this.fireActive) return;
    this.fireActive = false;
    const f1 = this.fireSrc;
    const f2 = this.fireRoarSrc;
    const flt = this.fireFilter;
    const g = this.fireGain;
    this.fireSrc = null;
    this.fireRoarSrc = null;
    this.fireFilter = null;
    this.fireGain = null;
    if (g && this.ctx) g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
    setTimeout(() => {
      try { f1?.stop(); f1?.disconnect(); } catch {}
      try { f2?.stop(); f2?.disconnect(); } catch {}
      try { flt?.disconnect(); g?.disconnect(); } catch {}
    }, 150);
  }

  public playDiffLockEngage(isPneumatic: boolean = false) {
    if (isPneumatic) {
      this.playSpatialSample('train_brake_air', 0.24, { bus: 'cabin', maxDur: 0.35, rate: 1.35, attackSec: 0.015, releaseSec: 0.08 });
    }
    this.playGearShift({ transmissionKind: 'RANGE', isRangeToggle: true, toGear: 1 });
  }

  public playDiffLockDisengage(isPneumatic: boolean = false) {
    if (isPneumatic) {
      this.playSpatialSample('steam_hiss', 0.2, { bus: 'cabin', maxDur: 0.22, rate: 1.25, attackSec: 0.01, releaseSec: 0.06 });
    }
    this.playGearShift({ transmissionKind: 'RANGE', isRangeToggle: true, toGear: 0 });
  }

  public playDiffLockWarning() {
    this.playAlert();
  }

  public playHydraulicHiss(duration: number = 0.22) {
    if (!this.ctx || this.isMuted) return;
    const dur = clampVal(duration, 0.12, 1.0);
    this.spawnNoiseBurst(this.ctx.currentTime, dur, 1650 + Math.random() * 450, 1.05, 0.14, this.getCabinNode(), {
      attack: 0.025,
      filterEndHz: 1100,
    });
  }

  public playOutriggerLock() {
    this.playSpatialSample('metal_hit', 0.34, { bus: 'cabin', rate: 0.78, rateJitter: 0.06 });
  }

  public playCraneHorn() {
    this.playHorn('truck', 450, undefined, 'crane_local');
  }

  public playRopeTension(coords?: SpatialCoords) {
    this.playSpatialSample('wood_hit', 0.16, { ...coords, maxDistM: 45, bus: coords ? 'world' : 'foley', rate: 0.65, lowpassHz: 1100 });
  }

  public playRopeJerk(intensity: number = 1.0, coords?: SpatialCoords) {
    this.playSpatialSample('crash_light', clampVal(0.28 * intensity, 0.1, 0.5), {
      ...coords,
      maxDistM: 90,
      bus: 'world',
      maxDur: 0.35,
      releaseSec: 0.07,
      rate: 1.1,
      lowpassHz: 1400,
    });
  }

  public playRopeSnap(coords?: SpatialCoords) {
    this.playSpatialSample('crash_metal', 0.45, { ...coords, maxDistM: 120, bus: 'world', maxDur: 0.45, releaseSec: 0.08, rate: 1.35 });
  }

  // --- TRAINS & RAILWAY ---
  public playTrainHorn(duration: number = 1.6, distanceGain: number = 1.0, coords?: SpatialCoords) {
    const g = clampVal(distanceGain, 0, 1.2);
    if (g < 0.01 && !coords?.x) return;
    this.playSpatialSample('train_horn', 0.46 * g, {
      ...coords,
      maxDur: clampVal(duration, 0.4, 2.4),
      attackSec: 0.045,
      releaseSec: 0.18,
      refDistM: 28,
      maxDistM: 360,
      rolloff: 1.1,
      enableDelay: Boolean(coords?.x),
      enableDoppler: Boolean(coords?.x),
    });
  }

  public playTrainShuntWhistle(distanceGain: number = 1.0, coords?: SpatialCoords) {
    const g = clampVal(distanceGain, 0, 1.2);
    if (g < 0.01 && !coords?.x) return;
    this.playSpatialSample('train_whistle', 0.32 * g, {
      ...coords,
      maxDur: 0.9,
      attackSec: 0.03,
      releaseSec: 0.12,
      refDistM: 22,
      maxDistM: 280,
      enableDelay: Boolean(coords?.x),
      enableDoppler: Boolean(coords?.x),
    });
  }

  public playTrainWheelClick(distanceGain: number = 1.0, coords?: SpatialCoords) {
    const g = clampVal(distanceGain, 0, 1.2);
    if (g < 0.01 && !coords?.x) return;
    this.playSpatialSample('metal_hit', 0.24 * g, {
      ...coords,
      rate: 0.72,
      rateJitter: 0.1,
      lowpassHz: 1800,
      refDistM: 16,
      maxDistM: 180,
    });
  }

  public playTrainBrakeAir(distanceGain: number = 1.0, coords?: SpatialCoords) {
    const g = clampVal(distanceGain, 0, 1.2);
    if (g < 0.01 && !coords?.x) return;
    this.playSpatialSample('train_brake_air', 0.3 * g, {
      ...coords,
      maxDur: 1.4,
      attackSec: 0.025,
      releaseSec: 0.16,
      refDistM: 18,
      maxDistM: 200,
    });
  }

  public playCrossingBell(distanceGain: number = 1.0, coords?: SpatialCoords) {
    const g = clampVal(distanceGain, 0, 1.2);
    if (g < 0.01 && !coords?.x) return;
    this.playSpatialSample('crossing_bell', 0.26 * g, {
      ...coords,
      maxDur: 0.48,
      releaseSec: 0.08,
      refDistM: 14,
      maxDistM: 150,
    });
  }

  public playRailwayRelayClick(volume: number = 0.3) {
    this.playSpatialSample('relay_click', clampVal(volume * 0.65, 0.02, 0.4), {
      bus: 'world',
      maxDur: 0.14,
      releaseSec: 0.03,
      rateJitter: 0.06,
    });
  }

  public playLevelCrossingChime(volume: number = 0.3) {
    this.playCrossingBell(volume * 1.4);
  }

  // --- HUMAN, BODY & HEALTH ---
  public playEat() {
    this.playSpatialSample('human_eat', 0.32, { bus: 'foley', rateJitter: 0.09, attackSec: 0.008, releaseSec: 0.05 });
  }

  public playDrink() {
    this.playSpatialSample('human_drink', 0.32, { bus: 'foley', rateJitter: 0.08, attackSec: 0.01, releaseSec: 0.055 });
  }

  public playCough() {
    this.playSpatialSample('human_cough', 0.34, { bus: 'foley', rateJitter: 0.07, attackSec: 0.01, releaseSec: 0.07 });
  }

  public playHurt() {
    this.playSpatialSample('human_hurt', 0.36, { bus: 'foley', rateJitter: 0.09, attackSec: 0.008, releaseSec: 0.045 });
  }

  public playGroan() {
    this.playSpatialSample('human_hurt', 0.24, { bus: 'foley', rate: 0.72, lowpassHz: 1100, attackSec: 0.012, releaseSec: 0.06 });
  }

  public playHeavyBreathing() {
    this.playSpatialSample('human_breath', 0.26, { bus: 'foley', rateJitter: 0.06, attackSec: 0.03, releaseSec: 0.08 });
  }

  public playShiver() {
    this.playSpatialSample('human_breath', 0.18, { bus: 'foley', maxDur: 0.45, rate: 1.25, highpassHz: 400, attackSec: 0.025, releaseSec: 0.08 });
  }

  public playSleep() {
    this.playSpatialSample('human_breath', 0.18, { bus: 'foley', rate: 0.78, lowpassHz: 1200, attackSec: 0.04, releaseSec: 0.1 });
  }

  public playTinnitus(durationSec: number = 2.5) {
    if (!this.ctx || this.isMuted) return;
    this.ensureMasterGain();
    const now = this.ctx.currentTime;
    const dur = clampVal(durationSec, 0.8, 6.0);

    if (this.earTraumaFilter) {
      this.earTraumaFilter.frequency.cancelScheduledValues(now);
      this.earTraumaFilter.frequency.setValueAtTime(420, now);
      this.earTraumaFilter.frequency.exponentialRampToValueAtTime(20500, now + dur);
    }

    const o1 = this.ctx.createOscillator();
    const o2 = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o1.type = 'sine';
    o2.type = 'sine';
    o1.frequency.setValueAtTime(4120, now);
    o2.frequency.setValueAtTime(5380, now);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.052, now + 0.06);
    g.gain.exponentialRampToValueAtTime(0.0002, now + dur);

    o1.connect(g);
    o2.connect(g);
    g.connect(this.getOutNode());
    this.bindAutoCleanup(o1, o2, g);
    o1.start(now);
    o2.start(now);
    o1.stop(now + dur + 0.05);
    o2.stop(now + dur + 0.05);
  }

  public playHeartMonitorBeep() {
    if (!this.ctx || this.isMuted) return;
    this.spawnToneBurst(this.ctx.currentTime, 0.13, 880, 880, 0.12, 'sine', this.getUINode(), 0.008);
  }

  // --- ITEMS, ECONOMY & UI ---
  public playCoinDrop() {
    this.playSpatialSample('ui_coin', 0.32, { bus: 'ui', rateJitter: 0.08, attackSec: 0.005, releaseSec: 0.045 });
  }

  public playCashRustle() {
    this.playSpatialSample('ui_paper', 0.3, { bus: 'ui', rateJitter: 0.09, attackSec: 0.01, releaseSec: 0.04 });
  }

  public playPaperRustle() {
    this.playSpatialSample('ui_paper', 0.28, { bus: 'ui', rateJitter: 0.07, attackSec: 0.01, releaseSec: 0.04 });
  }

  public playPickup() {
    this.playSpatialSample('ui_pickup', 0.3, { bus: 'foley', rateJitter: 0.08, attackSec: 0.008, releaseSec: 0.04 });
  }

  public playUseItem() {
    this.playSpatialSample('ui_button', 0.24, { bus: 'ui', rate: 1.02, rateJitter: 0.06, attackSec: 0.006, releaseSec: 0.03 });
  }

  public playBuySell() {
    if (!this.playSpatialSample('ui_purchase', 0.3, { bus: 'ui', attackSec: 0.008, releaseSec: 0.05 })) {
      this.playCoinDrop();
    }
  }

  public click() {
    if (!this.playSpatialSample('ui_click', 0.2, { bus: 'ui', rateJitter: 0.06, attackSec: 0.004, releaseSec: 0.025 })) {
      this.playMicroClick(0.11, 1100);
    }
  }

  public playButtonPress() {
    if (!this.playSpatialSample('ui_button', 0.22, { bus: 'ui', rateJitter: 0.06, attackSec: 0.005, releaseSec: 0.028 })) {
      this.playMicroClick(0.12, 820);
    }
  }

  public playPhoneChime() {
    this.playSpatialSample('ui_phone_chime', 0.28, { bus: 'ui', attackSec: 0.008, releaseSec: 0.08 });
  }

  public playPhoneKeypad(digitFreq?: number) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const f1 = digitFreq || 697;
    const f2 = digitFreq ? digitFreq * 1.62 : 1209;
    this.spawnToneBurst(now, 0.075, f1, f1, 0.065, 'sine', this.getUINode(), 0.006);
    this.spawnToneBurst(now, 0.075, f2, f2, 0.065, 'sine', this.getUINode(), 0.006);
  }

  public playCameraShutter() {
    this.playSpatialSample('ui_camera', 0.34, { bus: 'ui', attackSec: 0.004, releaseSec: 0.04 });
  }

  public playNotificationPing() {
    this.playSpatialSample('ui_notify', 0.26, { bus: 'ui', maxDur: 0.5, attackSec: 0.008, releaseSec: 0.09 });
  }

  public playAlert() {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    this.spawnToneBurst(now, 0.09, 620, 620, 0.11, 'triangle', this.getUINode(), 0.008);
    this.spawnToneBurst(now + 0.085, 0.12, 520, 505, 0.11, 'triangle', this.getUINode(), 0.008);
  }

  public playDeny() {
    if (!this.ctx || this.isMuted) return;
    this.spawnToneBurst(this.ctx.currentTime, 0.16, 240, 155, 0.13, 'triangle', this.getUINode(), 0.008);
  }

  // --- CLEAN CLICK-FREE SYNTHESIS FALLBACK HELPERS ---
  private playThumpFallback(vol: number, startHz: number, dur: number, coords?: SpatialCoords, maxDistM: number = 120) {
    if (!this.ctx || this.isMuted) return;
    const sp = this.buildSpatialChain(coords, this.ctx.currentTime, 'world', { maxDistM });
    if (!sp) return;
    this.spawnToneBurst(
      this.ctx.currentTime + sp.delaySec,
      Math.max(0.04, dur),
      startHz,
      Math.max(24, startHz * 0.35),
      clampVal(vol, 0.01, 0.55),
      'sine',
      sp.dest,
      0.006
    );
  }

  private playMicroClick(vol: number, freq: number) {
    if (!this.ctx || this.isMuted) return;
    this.spawnToneBurst(this.ctx.currentTime, 0.032, freq, 320, vol, 'sine', this.getUINode(), 0.004);
  }
}

export const sound = new SoundEngine();
void dbToGain;
void ACOUSTIC_PX_PER_M;
