/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/**
 * Physically-Based Acoustic Audio Engine
 * Combines verified CC0 field/studio recordings with physical DSP,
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

export type EngineSoundFamily =
  | 'petrol'
  | 'sport'
  | 'diesel'
  | 'heavy'
  | 'bus'
  | 'moto'
  | 'electric';

export interface EngineProfileOpts {
  carType?: string;
  fuelType?: string;
  isElectric?: boolean;
  isTurbo?: boolean;
  idleRpm?: number;
  redlineRpm?: number;
  exhaustHealth?: number; // 0..1
  cabinEnclosure?: number; // 0..1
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
  src: AudioBufferSourceNode | null;
  filter: BiquadFilterNode | null;
  panner: StereoPannerNode | null;
  gain: GainNode | null;
  lastActiveTime: number;
}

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

  // Shared Noise Buffer (for physical turbulence / valve / pneumatic tails)
  private sharedNoiseBuf: AudioBuffer | null = null;

  // --- PLAYER VEHICLE ENGINE STATE ---
  private engineGen = 0;
  private isEngineRunning = false;
  private engineProfile: Required<EngineProfileOpts> = {
    carType: 'sedan',
    fuelType: 'petrol',
    isElectric: false,
    isTurbo: false,
    idleRpm: 800,
    redlineRpm: 6200,
    exhaustHealth: 1.0,
    cabinEnclosure: 0.78,
  };
  private engineFamily: EngineSoundFamily = 'petrol';
  private engineMasterGain: GainNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineLowSrc: AudioBufferSourceNode | null = null;
  private engineLowGain: GainNode | null = null;
  private engineHighSrc: AudioBufferSourceNode | null = null;
  private engineHighGain: GainNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineSubGain: GainNode | null = null;
  private engineTurboOsc: OscillatorNode | null = null;
  private engineTurboGain: GainNode | null = null;
  private enginePrevRpmRatio = 0.14;
  private enginePrevAccel = false;
  private engineBackfireCooldown = 0;
  private lastKnockTime = 0;
  private lastStartCrankAt = -999;

  // --- TIRE SCREECH ---
  private screechGen = 0;
  private isScreeching = false;
  private screechSrc: AudioBufferSourceNode | null = null;
  private screechFallbackOsc: OscillatorNode | null = null;
  private screechFilter: BiquadFilterNode | null = null;
  private screechGain: GainNode | null = null;

  // --- HORN ---
  private hornGen = 0;
  private isHornPlaying = false;
  private hornAutoStopTimer: ReturnType<typeof setTimeout> | null = null;
  private hornNodes: AudioNode[] = [];
  private hornGain: GainNode | null = null;

  // --- SIREN ---
  private sirenGen = 0;
  private isSirenPlaying = false;
  private sirenSrc: AudioBufferSourceNode | null = null;
  private sirenOsc: OscillatorNode | null = null;
  private sirenFilter: BiquadFilterNode | null = null;
  private sirenPanner: StereoPannerNode | null = null;
  private sirenGain: GainNode | null = null;
  private sirenPhase = 0;

  // --- WEATHER & SNOW AMBIENCE ---
  private rainActive = false;
  private rainTargetVol = 0;
  private rainExtSrc: AudioBufferSourceNode | null = null;
  private rainIntSrc: AudioBufferSourceNode | null = null;
  private rainExtGain: GainNode | null = null;
  private rainIntGain: GainNode | null = null;

  private snowActive = false;
  private snowTargetVol = 0;
  private blizzardTargetVol = 0;
  private windExtSrc: AudioBufferSourceNode | null = null;
  private blizzardExtSrc: AudioBufferSourceNode | null = null;
  private windGain: GainNode | null = null;
  private blizzardGain: GainNode | null = null;
  private snowFilter: BiquadFilterNode | null = null;

  // --- CONTINUOUS BREAKDOWN / FIRE ---
  private steamActive = false;
  private steamSrc: AudioBufferSourceNode | null = null;
  private steamFilter: BiquadFilterNode | null = null;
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
  private riverFilter: BiquadFilterNode | null = null;
  private riverPanner: StereoPannerNode | null = null;
  private riverGain: GainNode | null = null;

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
      this.masterLimiter.threshold.setValueAtTime(-4.0, now);
      this.masterLimiter.knee.setValueAtTime(8.0, now);
      this.masterLimiter.ratio.setValueAtTime(4.0, now);
      this.masterLimiter.attack.setValueAtTime(0.003, now);
      this.masterLimiter.release.setValueAtTime(0.14, now);

      this.mainMasterGain.connect(this.masterLimiter);
      this.masterLimiter.connect(this.ctx.destination);

      // Ear trauma lowpass filter (normally wide-open 20kHz; dips on blast/tinnitus)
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
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    // Pinkish-weighted noise for warmer natural audio fallback
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = clampVal((b0 + b1 + b2 + white * 0.12) * 1.4, -1, 1);
    }
    this.sharedNoiseBuf = buf;
    return buf;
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
    this.stopHorn();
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

    // Also keep weather indoor/outdoor crossfade reactive immediately when stepping inside/outside
    if (this.rainActive) {
      this.applyRainMix(now);
    }
    if (this.snowActive) {
      this.applySnowWindMix(now);
    }
  }

  public updateWorldSoundscape(
    dt: number,
    traffic: readonly TrafficEmitterSample[],
    nearestTrain: TrainEmitterSample | null,
    river: RiverSample | null
  ) {
    if (!this.ctx || this.isMuted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;

    // 1. Spatial AI Traffic Emitters (up to 4 closest moving vehicles)
    this.updateTrafficPool(traffic, now);

    // 2. Spatial Passing Train Emitter
    this.updateTrainLoop(nearestTrain, now);

    // 3. Spatial River Flowing Water
    this.updateRiverLoop(river, now);
    void dt;
  }

  // --- SPATIAL ONE-SHOT HELPER ---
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
      highpassHz?: number;
      lowpassHz?: number;
      reverbScale?: number;
      bus?: 'world' | 'foley' | 'cabin' | 'ui';
      maxDur?: number;
      offset?: number;
      index?: number;
    }
  ): boolean {
    if (!this.ctx || this.isMuted) return false;
    const buf = audioAssets.getCached(bank, opts?.index);
    if (!buf) {
      // Trigger lazy background decode if not yet cached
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
      if (!ac.audible) return true; // Physically too far / occluded -> cleanly inaudible
    }

    const jitter = opts?.rateJitter ? 1 + (Math.random() * 2 - 1) * opts.rateJitter : 1;
    const baseRate = (opts?.rate ?? 1) * jitter;
    const finalRate = clampVal(baseRate * (ac ? ac.dopplerRate : 1), 0.45, 2.2);
    const delay = ac ? ac.delaySec : 0;
    const startAt = now + delay;
    const finalGain = clampVal(volume * (ac ? ac.gain : 1), 0, 1.4);
    if (finalGain < 0.002) return true;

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

    const targetLp = Math.min(opts?.lowpassHz ?? 20500, ac ? ac.lowpassHz : 20500);
    if (targetLp < 18500) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(targetLp, startAt);
      tail.connect(lp);
      tail = lp;
      extraNodes.push(lp);
    }

    const gainNode = this.ctx.createGain();
    gainNode.gain.setValueAtTime(finalGain, startAt);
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
    const offset = opts?.offset ?? 0;
    if (opts?.maxDur !== undefined) {
      src.start(startAt, offset, opts.maxDur);
    } else {
      src.start(startAt, offset);
    }
    return true;
  }

  // --- PLAYER VEHICLE ENGINE (Multi-Layer CC0 Samples + Sub-Harmonic Physical Model) ---
  public setEngineProfile(opts: EngineProfileOpts) {
    this.engineProfile = { ...this.engineProfile, ...opts };
    const prevFamily = this.engineFamily;
    this.engineFamily = this.resolveEngineFamily(opts);
    if (this.isEngineRunning && prevFamily !== this.engineFamily) {
      // Seamlessly restart with new vehicle powertrain recordings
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

      this.engineMasterGain = this.ctx.createGain();
      this.engineMasterGain.gain.setValueAtTime(0.001, now);
      this.engineMasterGain.gain.linearRampToValueAtTime(0.28 * this.engineVolume, now + 0.14);

      this.engineFilter = this.ctx.createBiquadFilter();
      this.engineFilter.type = 'lowpass';
      this.engineFilter.frequency.setValueAtTime(1400, now);
      this.engineFilter.Q.setValueAtTime(0.9, now);

      this.engineFilter.connect(this.engineMasterGain);
      this.engineMasterGain.connect(this.getCabinNode());

      const banks = this.getEngineBanksForFamily(this.engineFamily);
      const lowBuf = audioAssets.getCached(banks.low);
      const highBuf = audioAssets.getCached(banks.high);

      if (this.engineFamily !== 'electric') {
        if (lowBuf) {
          this.engineLowSrc = this.ctx.createBufferSource();
          this.engineLowSrc.buffer = lowBuf;
          this.engineLowSrc.loop = true;
          this.engineLowGain = this.ctx.createGain();
          this.engineLowGain.gain.setValueAtTime(0.9, now);
          this.engineLowSrc.connect(this.engineLowGain);
          this.engineLowGain.connect(this.engineFilter);
          this.engineLowSrc.start(now, Math.random() * Math.max(0.1, lowBuf.duration - 0.1));
        } else {
          void audioAssets.getBuffer(this.ctx, banks.low);
        }

        if (highBuf) {
          this.engineHighSrc = this.ctx.createBufferSource();
          this.engineHighSrc.buffer = highBuf;
          this.engineHighSrc.loop = true;
          this.engineHighGain = this.ctx.createGain();
          this.engineHighGain.gain.setValueAtTime(0.08, now);
          this.engineHighSrc.connect(this.engineHighGain);
          this.engineHighGain.connect(this.engineFilter);
          this.engineHighSrc.start(now, Math.random() * Math.max(0.1, highBuf.duration - 0.1));
        } else {
          void audioAssets.getBuffer(this.ctx, banks.high);
        }

        // Physical sub-harmonic piston firing pulse (gives tactile low-end chassis vibration)
        this.engineSubOsc = this.ctx.createOscillator();
        this.engineSubOsc.type = 'triangle';
        this.engineSubOsc.frequency.setValueAtTime(32, now);
        this.engineSubGain = this.ctx.createGain();
        this.engineSubGain.gain.setValueAtTime(lowBuf ? 0.16 : 0.34, now);
        this.engineSubOsc.connect(this.engineSubGain);
        this.engineSubGain.connect(this.engineFilter);
        this.engineSubOsc.start(now);
      }

      // Turbocharger / electric inverter layer
      this.engineTurboOsc = this.ctx.createOscillator();
      this.engineTurboOsc.type = 'sine';
      this.engineTurboOsc.frequency.setValueAtTime(this.engineFamily === 'electric' ? 320 : 1200, now);
      this.engineTurboGain = this.ctx.createGain();
      this.engineTurboGain.gain.setValueAtTime(0.0005, now);
      this.engineTurboOsc.connect(this.engineTurboGain);
      this.engineTurboGain.connect(this.engineMasterGain);
      this.engineTurboOsc.start(now);

      if (playStarter && this.engineFamily !== 'electric' && now - this.lastStartCrankAt > 1.2) {
        this.lastStartCrankAt = now;
        this.playSpatialSample('engine_start', 0.34 * this.engineVolume, {
          bus: 'cabin',
          rate: this.engineFamily === 'diesel' || this.engineFamily === 'heavy' ? 0.86 : 1.0,
          maxDur: 1.15,
        });
      }
    } catch (e) {
      console.warn('Error starting hybrid engine audio', e);
    }
  }

  public updateEngine(speedRatio: number, isAccelerating: boolean) {
    if (!this.ctx || this.isMuted || !this.isEngineRunning) return;
    const now = this.ctx.currentTime;
    const r = clampVal(speedRatio, 0.06, 1.35);

    // If buffers weren't ready on first frame, attach them once decoded
    const banks = this.getEngineBanksForFamily(this.engineFamily);
    if (this.engineFamily !== 'electric' && !this.engineLowSrc && this.engineFilter) {
      const lowBuf = audioAssets.getCached(banks.low);
      if (lowBuf) {
        this.engineLowSrc = this.ctx.createBufferSource();
        this.engineLowSrc.buffer = lowBuf;
        this.engineLowSrc.loop = true;
        this.engineLowGain = this.ctx.createGain();
        this.engineLowGain.gain.setValueAtTime(0.85, now);
        this.engineLowSrc.connect(this.engineLowGain);
        this.engineLowGain.connect(this.engineFilter);
        this.engineLowSrc.start(now);
        if (this.engineSubGain) this.engineSubGain.gain.setTargetAtTime(0.16, now, 0.1);
      }
    }
    if (this.engineFamily !== 'electric' && !this.engineHighSrc && this.engineFilter) {
      const highBuf = audioAssets.getCached(banks.high);
      if (highBuf) {
        this.engineHighSrc = this.ctx.createBufferSource();
        this.engineHighSrc.buffer = highBuf;
        this.engineHighSrc.loop = true;
        this.engineHighGain = this.ctx.createGain();
        this.engineHighGain.gain.setValueAtTime(0.08, now);
        this.engineHighSrc.connect(this.engineHighGain);
        this.engineHighGain.connect(this.engineFilter);
        this.engineHighSrc.start(now);
      }
    }

    const loadBoost = isAccelerating ? 1 : 0;
    const exhDamage = clampVal(1 - (this.engineProfile.exhaustHealth ?? 1), 0, 1);

    // RPM -> playback rates + equal-power crossfade between Idle and High-RPM recordings
    const lowBlend = clampVal(1 - (r - 0.18) / 0.55, 0.12, 1.0);
    const highBlend = clampVal((r - 0.15) / 0.58, 0.04, 1.0);

    const lowRate = clampVal(0.84 + r * 0.62 + loadBoost * 0.05, 0.7, 1.65);
    const highRate = clampVal(0.68 + r * 0.78 + loadBoost * 0.06, 0.6, 1.75);

    if (this.engineLowSrc) this.engineLowSrc.playbackRate.setTargetAtTime(lowRate, now, 0.06);
    if (this.engineHighSrc) this.engineHighSrc.playbackRate.setTargetAtTime(highRate, now, 0.06);
    if (this.engineLowGain) this.engineLowGain.gain.setTargetAtTime(lowBlend * 0.95, now, 0.08);
    if (this.engineHighGain) this.engineHighGain.gain.setTargetAtTime(highBlend * (0.85 + loadBoost * 0.25), now, 0.08);

    // Sub firing frequency matched to cylinder cadence
    const baseFireHz =
      this.engineFamily === 'diesel' || this.engineFamily === 'heavy'
        ? 22
        : this.engineFamily === 'moto'
        ? 34
        : 28;
    const subHz = baseFireHz + r * 88 + loadBoost * 10;
    if (this.engineSubOsc) this.engineSubOsc.frequency.setTargetAtTime(subHz, now, 0.06);

    // Cabin enclosure + throttle load + damaged exhaust spectral opening
    const enc = clampVal(this.physics.listener.vehicleCabinEnclosure, 0, 1);
    const cabinMaxHz = enc > 0.1 ? 2600 - enc * 1150 : 7200;
    const targetCutoff = clampVal(
      cabinMaxHz * (0.45 + r * 0.55 + loadBoost * 0.32 + exhDamage * 0.9),
      420,
      9500
    );
    if (this.engineFilter) this.engineFilter.frequency.setTargetAtTime(targetCutoff, now, 0.07);

    // Turbo / EV inverter whine
    if (this.engineTurboOsc && this.engineTurboGain) {
      if (this.engineFamily === 'electric') {
        this.engineTurboOsc.frequency.setTargetAtTime(220 + r * 1450, now, 0.06);
        this.engineTurboGain.gain.setTargetAtTime((0.02 + r * 0.06) * this.engineVolume, now, 0.08);
      } else if (this.engineProfile.isTurbo || this.engineFamily === 'sport' || this.engineFamily === 'diesel') {
        const turboHz = 1100 + r * 3200 + loadBoost * 480;
        const turboVol = isAccelerating && r > 0.22 ? clampVal((r - 0.2) * 0.055, 0, 0.05) : 0.0005;
        this.engineTurboOsc.frequency.setTargetAtTime(turboHz, now, 0.09);
        this.engineTurboGain.gain.setTargetAtTime(turboVol * this.engineVolume, now, 0.1);
      } else {
        this.engineTurboGain.gain.setTargetAtTime(0.0002, now, 0.1);
      }
    }

    // Subtle exhaust overrun burble when lifting off throttle at high RPM (sport or damaged exhaust)
    if (
      this.enginePrevAccel &&
      !isAccelerating &&
      this.enginePrevRpmRatio > 0.58 &&
      (this.engineFamily === 'sport' || exhDamage > 0.35) &&
      now > this.engineBackfireCooldown
    ) {
      this.engineBackfireCooldown = now + 0.85;
      this.playExhaustPop(0.25 + exhDamage * 0.45);
    }

    const masterLvl =
      this.engineVolume *
      (this.engineFamily === 'electric'
        ? 0.26
        : (0.22 + r * 0.16 + loadBoost * 0.07) * (1 + exhDamage * 0.38));
    if (this.engineMasterGain) {
      this.engineMasterGain.gain.setTargetAtTime(clampVal(masterLvl, 0.02, 0.65), now, 0.07);
    }

    this.enginePrevRpmRatio = r;
    this.enginePrevAccel = isAccelerating;
  }

  private playExhaustPop(intensity: number) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const noise = this.getNoiseBuffer();
    if (!noise) return;
    const pops = 1 + (Math.random() > 0.55 ? 1 : 0);
    for (let i = 0; i < pops; i++) {
      const t = now + i * (0.08 + Math.random() * 0.07);
      const src = this.ctx.createBufferSource();
      src.buffer = noise;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(220 + Math.random() * 140, t);
      bp.Q.setValueAtTime(2.5, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.exponentialRampToValueAtTime(0.18 * intensity * this.engineVolume, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.getCabinNode());
      this.bindAutoCleanup(src, bp, g);
      src.start(t, Math.random() * 0.5, 0.11);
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
      lowG: this.engineLowGain,
      high: this.engineHighSrc,
      highG: this.engineHighGain,
      sub: this.engineSubOsc,
      subG: this.engineSubGain,
      turbo: this.engineTurboOsc,
      turboG: this.engineTurboGain,
    };
    this.engineMasterGain = null;
    this.engineFilter = null;
    this.engineLowSrc = null;
    this.engineLowGain = null;
    this.engineHighSrc = null;
    this.engineHighGain = null;
    this.engineSubOsc = null;
    this.engineSubGain = null;
    this.engineTurboOsc = null;
    this.engineTurboGain = null;

    const cleanup = () => {
      try { nodes.low?.stop(); nodes.low?.disconnect(); } catch {}
      try { nodes.high?.stop(); nodes.high?.disconnect(); } catch {}
      try { nodes.sub?.stop(); nodes.sub?.disconnect(); } catch {}
      try { nodes.turbo?.stop(); nodes.turbo?.disconnect(); } catch {}
      try { nodes.lowG?.disconnect(); nodes.highG?.disconnect(); nodes.subG?.disconnect(); nodes.turboG?.disconnect(); } catch {}
      try { nodes.filter?.disconnect(); nodes.master?.disconnect(); } catch {}
    };

    if (immediate || !this.ctx || !nodes.master) {
      cleanup();
      return;
    }
    const now = this.ctx.currentTime;
    nodes.master.gain.setTargetAtTime(0, now, 0.045);
    setTimeout(() => {
      void gen;
      cleanup();
    }, 110);
  }

  // --- TIRE SCREECH (Real CC0 Tire Skid Loop + Road Friction Texture) ---
  public startTireScreech(intensity: number = 0.5) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const clamped = clampVal(intensity, 0.05, 1.0);

    if (this.isScreeching && this.screechGain && this.screechFilter) {
      this.screechGain.gain.setTargetAtTime(clamped * 0.34, now, 0.05);
      this.screechFilter.frequency.setTargetAtTime(2200 + clamped * 2800, now, 0.05);
      if (this.screechSrc) {
        this.screechSrc.playbackRate.setTargetAtTime(0.88 + clamped * 0.28, now, 0.06);
      }
      return;
    }

    try {
      this.screechGen++;
      this.isScreeching = true;

      this.screechGain = this.ctx.createGain();
      this.screechGain.gain.setValueAtTime(0.001, now);
      this.screechGain.gain.linearRampToValueAtTime(clamped * 0.34, now + 0.04);

      this.screechFilter = this.ctx.createBiquadFilter();
      this.screechFilter.type = 'bandpass';
      this.screechFilter.frequency.setValueAtTime(2200 + clamped * 2800, now);
      this.screechFilter.Q.setValueAtTime(0.95, now);

      this.screechFilter.connect(this.screechGain);
      this.screechGain.connect(this.getCabinNode());

      const buf = audioAssets.getCached('tire_skid');
      if (buf) {
        this.screechSrc = this.ctx.createBufferSource();
        this.screechSrc.buffer = buf;
        this.screechSrc.loop = true;
        this.screechSrc.playbackRate.setValueAtTime(0.88 + clamped * 0.28, now);
        this.screechSrc.connect(this.screechFilter);
        this.screechSrc.start(now, Math.random() * 0.3);
      } else {
        void audioAssets.getBuffer(this.ctx, 'tire_skid');
        const noise = this.getNoiseBuffer();
        if (noise) {
          this.screechSrc = this.ctx.createBufferSource();
          this.screechSrc.buffer = noise;
          this.screechSrc.loop = true;
          this.screechSrc.connect(this.screechFilter);
          this.screechSrc.start(now);
        }
      }
    } catch {}
  }

  public stopTireScreech() {
    if (!this.isScreeching) return;
    this.isScreeching = false;
    this.screechGen++;
    const src = this.screechSrc;
    const osc = this.screechFallbackOsc;
    const filter = this.screechFilter;
    const gain = this.screechGain;
    this.screechSrc = null;
    this.screechFallbackOsc = null;
    this.screechFilter = null;
    this.screechGain = null;

    if (gain && this.ctx) {
      gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.045);
    }
    setTimeout(() => {
      try { src?.stop(); src?.disconnect(); } catch {}
      try { osc?.stop(); osc?.disconnect(); } catch {}
      try { filter?.disconnect(); gain?.disconnect(); } catch {}
    }, 95);
  }

  // --- HORNS ---
  public playHorn(carType?: string, autoStopMs?: number, coords?: SpatialCoords) {
    if (!this.ctx || this.isMuted) return;
    this.stopHorn(true);
    this.hornGen++;
    this.isHornPlaying = true;
    const now = this.ctx.currentTime;
    const type = (carType || '').toLowerCase();

    const hasCoords = coords?.x !== undefined && coords?.y !== undefined;
    const ac = hasCoords
      ? this.physics.solvePoint(coords!.x!, coords!.y!, {
          vx: coords?.vx,
          vy: coords?.vy,
          refDistM: 12,
          maxDistM: 165,
          enableDelay: false,
        })
      : null;
    if (ac && !ac.audible) {
      this.isHornPlaying = false;
      return;
    }

    const bus = hasCoords ? this.getWorldDryNode() : this.getCabinNode();
    this.hornGain = this.ctx.createGain();
    const vol = (type.includes('truck') || type.includes('semi') || type.includes('bus') ? 0.42 : 0.34) * (ac ? ac.gain : 1);
    this.hornGain.gain.setValueAtTime(0.001, now);
    this.hornGain.gain.linearRampToValueAtTime(vol, now + 0.025);

    let outTail: AudioNode = this.hornGain;
    const cleanupList: AudioNode[] = [this.hornGain];

    if (ac) {
      if (ac.lowpassHz < 18000) {
        const lp = this.ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(ac.lowpassHz, now);
        outTail.connect(lp);
        outTail = lp;
        cleanupList.push(lp);
      }
      const pan = this.ctx.createStereoPanner();
      pan.pan.setValueAtTime(ac.pan, now);
      outTail.connect(pan);
      outTail = pan;
      cleanupList.push(pan);
      const rev = this.getWorldReverbNode();
      if (rev) {
        const send = this.ctx.createGain();
        send.gain.setValueAtTime(ac.reverbSend * 0.45, now);
        outTail.connect(send);
        send.connect(rev);
        cleanupList.push(send);
      }
    }
    outTail.connect(bus);

    // Choose real horn sample bank or authentic multi-horn harmonic chord for continuous hold
    let bank: AudioBankKey = 'horn_car';
    let rate = 1.0;
    if (type.includes('truck') || type.includes('semi') || type.includes('fire') || type.includes('tanker')) {
      bank = 'horn_truck';
    } else if (type.includes('sport') || type.includes('super')) {
      bank = 'horn_sport';
      rate = 1.06;
    } else if (type.includes('bus') || type.includes('tractor')) {
      bank = 'horn_truck';
      rate = 1.15;
    } else if (type.includes('moto') || type.includes('scooter') || type.includes('moped')) {
      bank = 'horn_car';
      rate = 1.28;
    }

    const buf = audioAssets.getCached(bank);
    if (buf) {
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.setValueAtTime(rate * (ac ? ac.dopplerRate : 1), now);
      src.loop = !autoStopMs || autoStopMs > buf.duration * 1000;
      if (src.loop) {
        src.loopStart = Math.min(0.12, buf.duration * 0.15);
        src.loopEnd = Math.max(src.loopStart + 0.1, buf.duration - 0.12);
      }
      src.connect(this.hornGain);
      src.start(now);
      this.hornNodes = [src, ...cleanupList];
    } else {
      void audioAssets.getBuffer(this.ctx, bank);
      // Warm dual-tone electromagnetic Fiamm horn chord fallback
      const f1 = type.includes('truck') ? 215 : type.includes('moto') ? 510 : 410;
      const f2 = f1 * 1.25;
      const lpf = this.ctx.createBiquadFilter();
      lpf.type = 'lowpass';
      lpf.frequency.setValueAtTime(2200, now);
      lpf.connect(this.hornGain);
      const o1 = this.ctx.createOscillator();
      const o2 = this.ctx.createOscillator();
      o1.type = 'sawtooth';
      o2.type = 'sawtooth';
      o1.frequency.setValueAtTime(f1 * (ac ? ac.dopplerRate : 1), now);
      o2.frequency.setValueAtTime(f2 * (ac ? ac.dopplerRate : 1), now);
      o1.connect(lpf);
      o2.connect(lpf);
      o1.start(now);
      o2.start(now);
      this.hornNodes = [o1, o2, lpf, ...cleanupList];
    }

    if (autoStopMs && autoStopMs > 0) {
      this.hornAutoStopTimer = setTimeout(() => this.stopHorn(), autoStopMs);
    }
  }

  public stopHorn(immediate: boolean = false) {
    if (this.hornAutoStopTimer) {
      clearTimeout(this.hornAutoStopTimer);
      this.hornAutoStopTimer = null;
    }
    if (!this.isHornPlaying) return;
    this.isHornPlaying = false;
    this.hornGen++;
    const nodes = this.hornNodes;
    const gain = this.hornGain;
    this.hornNodes = [];
    this.hornGain = null;

    const cleanup = () => {
      for (const n of nodes) {
        try {
          if ('stop' in n && typeof (n as AudioScheduledSourceNode).stop === 'function') {
            (n as AudioScheduledSourceNode).stop();
          }
          n.disconnect();
        } catch {}
      }
    };

    if (immediate || !this.ctx || !gain) {
      cleanup();
      return;
    }
    gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.035);
    setTimeout(cleanup, 75);
  }

  // --- DOORS, HOOD, TURN SIGNALS ---
  public playCarDoor(isOpen: boolean = false, coords?: SpatialCoords) {
    const bank: AudioBankKey = isOpen ? 'car_door_open' : 'car_door_close';
    if (
      this.playSpatialSample(bank, 0.42, {
        ...coords,
        bus: coords?.x !== undefined ? 'world' : 'cabin',
        rateJitter: 0.05,
        refDistM: 4,
        maxDistM: 45,
      })
    ) {
      return;
    }
    this.playThumpFallback(0.28, 95, 0.14);
  }

  public playBuildingDoor(coords?: SpatialCoords) {
    const bank: AudioBankKey = Math.random() > 0.45 ? 'door_open' : 'door_close';
    if (
      this.playSpatialSample(bank, 0.44, {
        ...coords,
        bus: coords?.x !== undefined ? 'world' : 'foley',
        rateJitter: 0.06,
        refDistM: 4,
        maxDistM: 40,
      })
    ) {
      return;
    }
    this.playThumpFallback(0.22, 130, 0.12);
  }

  public playHoodOpen(coords?: SpatialCoords) {
    if (
      this.playSpatialSample('hood_open', 0.45, {
        ...coords,
        bus: coords?.x !== undefined ? 'world' : 'cabin',
        rateJitter: 0.04,
        refDistM: 4,
        maxDistM: 35,
      })
    ) {
      return;
    }
    this.playThumpFallback(0.24, 160, 0.16);
  }

  public playHoodClose(coords?: SpatialCoords) {
    if (
      this.playSpatialSample('hood_close', 0.5, {
        ...coords,
        bus: coords?.x !== undefined ? 'world' : 'cabin',
        rateJitter: 0.04,
        refDistM: 4,
        maxDistM: 45,
      })
    ) {
      return;
    }
    this.playThumpFallback(0.35, 85, 0.22);
  }

  public playTurnSignalTick(
    isTick: boolean,
    soundType: 'bimetal_relay' | 'bcm_relay' | 'electronic_click' | 'luxury_acoustic' = 'bcm_relay',
    isHyperflash: boolean = false
  ) {
    if (!this.ctx || this.isMuted) return;
    const volBase = soundType === 'luxury_acoustic' ? 0.12 : soundType === 'electronic_click' ? 0.14 : 0.19;
    const rate =
      (isTick ? 1.04 : 0.88) *
      (soundType === 'bimetal_relay' ? 0.92 : soundType === 'luxury_acoustic' ? 1.15 : 1.0) *
      (isHyperflash ? 1.12 : 1.0);
    if (
      this.playSpatialSample('blinker', volBase, {
        bus: 'cabin',
        rate,
        maxDur: 0.09,
        index: isTick ? 0 : 1,
      })
    ) {
      return;
    }
    // Tactile relay fallback
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(isTick ? 1150 : 880, now);
    o.frequency.exponentialRampToValueAtTime(320, now + 0.02);
    g.gain.setValueAtTime(volBase * 0.5, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.025);
    o.connect(g);
    g.connect(this.getCabinNode());
    this.bindAutoCleanup(o, g);
    o.start(now);
    o.stop(now + 0.028);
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
      rate: 0.94 + Math.random() * 0.12,
      bus: coords?.x !== undefined ? 'world' : 'cabin',
    });

    // Shattering safety glass secondary layer on hard impacts
    if (clamped > 0.65) {
      this.playSpatialSample('glass_break', clampVal((clamped - 0.55) * 0.48, 0.08, 0.4), {
        ...coords,
        refDistM: 10,
        maxDistM: 140,
        rate: 0.95 + Math.random() * 0.12,
        offset: 0.04,
      });
    }

    if (!ok) {
      this.playThumpFallback(0.45 * clamped, 75, 0.25);
    }
  }

  // --- SPATIAL DOPPLER SIREN ---
  public startSiren(coords?: SpatialCoords) {
    if (!this.ctx || this.isMuted || this.isSirenPlaying) return;
    try {
      this.sirenGen++;
      this.isSirenPlaying = true;
      const now = this.ctx.currentTime;

      this.sirenGain = this.ctx.createGain();
      this.sirenGain.gain.setValueAtTime(0.001, now);

      this.sirenFilter = this.ctx.createBiquadFilter();
      this.sirenFilter.type = 'lowpass';
      this.sirenFilter.frequency.setValueAtTime(16000, now);

      this.sirenPanner = this.ctx.createStereoPanner();
      this.sirenPanner.pan.setValueAtTime(0, now);

      this.sirenFilter.connect(this.sirenPanner);
      this.sirenPanner.connect(this.sirenGain);
      this.sirenGain.connect(this.getWorldDryNode());
      const rev = this.getWorldReverbNode();
      if (rev) {
        const send = this.ctx.createGain();
        send.gain.setValueAtTime(0.28, now);
        this.sirenPanner.connect(send);
        send.connect(rev);
      }

      const buf = audioAssets.getCached('siren_loop');
      if (buf) {
        this.sirenSrc = this.ctx.createBufferSource();
        this.sirenSrc.buffer = buf;
        this.sirenSrc.loop = true;
        this.sirenSrc.connect(this.sirenFilter);
        this.sirenSrc.start(now, Math.random() * Math.max(0.1, buf.duration - 0.1));
      } else {
        void audioAssets.getBuffer(this.ctx, 'siren_loop');
        this.sirenOsc = this.ctx.createOscillator();
        this.sirenOsc.type = 'triangle';
        this.sirenOsc.frequency.setValueAtTime(720, now);
        this.sirenOsc.connect(this.sirenFilter);
        this.sirenOsc.start(now);
      }

      this.updateSiren(0.016, coords?.x, coords?.y, coords?.vx, coords?.vy);
    } catch {}
  }

  public updateSiren(dt: number, x?: number, y?: number, vx: number = 0, vy: number = 0) {
    if (!this.ctx || this.isMuted || !this.isSirenPlaying) return;
    const now = this.ctx.currentTime;
    this.sirenPhase = (this.sirenPhase + dt * 2.2) % (Math.PI * 2);

    // Upgrade from fallback osc to real sample buffer once decoded
    if (!this.sirenSrc && this.sirenFilter) {
      const buf = audioAssets.getCached('siren_loop');
      if (buf) {
        if (this.sirenOsc) {
          try { this.sirenOsc.stop(); this.sirenOsc.disconnect(); } catch {}
          this.sirenOsc = null;
        }
        this.sirenSrc = this.ctx.createBufferSource();
        this.sirenSrc.buffer = buf;
        this.sirenSrc.loop = true;
        this.sirenSrc.connect(this.sirenFilter);
        this.sirenSrc.start(now);
      }
    }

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
      if (this.sirenGain) this.sirenGain.gain.setTargetAtTime(ac.audible ? ac.gain * 0.28 : 0, now, 0.05);
      if (this.sirenFilter) this.sirenFilter.frequency.setTargetAtTime(ac.lowpassHz, now, 0.05);
      if (this.sirenPanner) this.sirenPanner.pan.setTargetAtTime(ac.pan, now, 0.04);
      if (this.sirenSrc) this.sirenSrc.playbackRate.setTargetAtTime(ac.dopplerRate, now, 0.04);
      if (this.sirenOsc) {
        const wail = 660 + 260 * Math.sin(this.sirenPhase);
        this.sirenOsc.frequency.setTargetAtTime(wail * ac.dopplerRate, now, 0.03);
      }
    } else {
      if (this.sirenGain) this.sirenGain.gain.setTargetAtTime(0.22, now, 0.06);
      if (this.sirenOsc) {
        const wail = 660 + 260 * Math.sin(this.sirenPhase);
        this.sirenOsc.frequency.setTargetAtTime(wail, now, 0.03);
      }
    }
  }

  public stopSiren() {
    if (!this.isSirenPlaying) return;
    this.isSirenPlaying = false;
    this.sirenGen++;
    const src = this.sirenSrc;
    const osc = this.sirenOsc;
    const filter = this.sirenFilter;
    const pan = this.sirenPanner;
    const gain = this.sirenGain;
    this.sirenSrc = null;
    this.sirenOsc = null;
    this.sirenFilter = null;
    this.sirenPanner = null;
    this.sirenGain = null;

    if (gain && this.ctx) {
      gain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
    }
    setTimeout(() => {
      try { src?.stop(); src?.disconnect(); } catch {}
      try { osc?.stop(); osc?.disconnect(); } catch {}
      try { filter?.disconnect(); pan?.disconnect(); gain?.disconnect(); } catch {}
    }, 100);
  }

  // --- CONTINUOUS SPATIAL TRAFFIC, TRAIN, RIVER ---
  private updateTrafficPool(traffic: readonly TrafficEmitterSample[], now: number) {
    if (!this.ctx) return;
    const maxSlots = 4;

    // Score & pick closest moving vehicles within 120m (1920px)
    const lx = this.physics.listener.x;
    const ly = this.physics.listener.y;
    const candidates: Array<{ v: TrafficEmitterSample; d2: number }> = [];
    for (let i = 0; i < traffic.length; i++) {
      const v = traffic[i];
      if (!v || v.speedPxS < 6) continue;
      const dx = v.x - lx;
      const dy = v.y - ly;
      const d2 = dx * dx + dy * dy;
      if (d2 < 1800 * 1800) {
        candidates.push({ v, d2 });
      }
    }
    candidates.sort((a, b) => a.d2 - b.d2);
    const chosen = candidates.slice(0, maxSlots);

    // Ensure slot pool exists
    while (this.trafficSlots.length < maxSlots) {
      this.trafficSlots.push({
        vehicleId: null,
        family: 'petrol',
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
        if (slot.gain) slot.gain.gain.setTargetAtTime(0, now, 0.08);
        if (now - slot.lastActiveTime > 0.35) {
          this.disposeTrafficSlot(slot);
        }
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
      const targetGain = ac.audible ? ac.gain * (0.06 + speedFactor * 0.11) * this.engineVolume : 0;
      const targetRate = clampVal((0.85 + speedFactor * 0.52) * ac.dopplerRate, 0.55, 1.9);

      slot.gain?.gain.setTargetAtTime(targetGain, now, 0.08);
      slot.filter?.frequency.setTargetAtTime(Math.min(ac.lowpassHz, 2800), now, 0.08);
      slot.panner?.pan.setTargetAtTime(ac.pan, now, 0.06);
      slot.src?.playbackRate.setTargetAtTime(targetRate, now, 0.07);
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
      if (this.trainGain) {
        this.trainGain.gain.setTargetAtTime(0, now, 0.12);
      }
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
        this.trainSrcRumble.start(now);
      }
      if (wheelBuf) {
        this.trainSrcWheels = this.ctx.createBufferSource();
        this.trainSrcWheels.buffer = wheelBuf;
        this.trainSrcWheels.loop = true;
        this.trainSrcWheels.connect(this.trainFilter);
        this.trainSrcWheels.start(now);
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
    this.trainGain?.gain.setTargetAtTime(vol, now, 0.1);
    this.trainFilter?.frequency.setTargetAtTime(ac.lowpassHz, now, 0.08);
    this.trainPanner?.pan.setTargetAtTime(ac.pan, now, 0.06);
    const rate = clampVal((0.82 + speedNorm * 0.36) * ac.dopplerRate, 0.6, 1.6);
    this.trainSrcRumble?.playbackRate.setTargetAtTime(rate, now, 0.08);
    this.trainSrcWheels?.playbackRate.setTargetAtTime(rate, now, 0.08);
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
      if (this.riverGain) this.riverGain.gain.setTargetAtTime(0, now, 0.2);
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
      this.riverSrc = this.ctx.createBufferSource();
      this.riverSrc.buffer = buf;
      this.riverSrc.loop = true;
      this.riverSrc.connect(this.riverFilter);
      this.riverFilter.connect(this.riverPanner);
      this.riverPanner.connect(this.riverGain);
      this.riverGain.connect(this.getWorldDryNode());
      this.riverSrc.start(now);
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
    const vol = ac.audible ? ac.gain * clampVal(river.flowIntensity, 0.35, 1.0) * 0.22 : 0;
    this.riverGain?.gain.setTargetAtTime(vol, now, 0.16);
    this.riverFilter?.frequency.setTargetAtTime(Math.min(ac.lowpassHz, 6200), now, 0.14);
    this.riverPanner?.pan.setTargetAtTime(ac.pan * 0.75, now, 0.1);
  }

  private stopRiverLoop() {
    try { this.riverSrc?.stop(); this.riverSrc?.disconnect(); } catch {}
    try { this.riverFilter?.disconnect(); this.riverPanner?.disconnect(); this.riverGain?.disconnect(); } catch {}
    this.riverSrc = null;
    this.riverFilter = null;
    this.riverPanner = null;
    this.riverGain = null;
  }

  // --- WEATHER: RAIN, SNOW/BLIZZARD WIND, THUNDER ---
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
        this.rainExtGain?.gain.setTargetAtTime(0, now, 0.2);
        this.rainIntGain?.gain.setTargetAtTime(0, now, 0.2);
        setTimeout(() => {
          if (this.rainTargetVol <= 0.005) this.teardownRain();
        }, 420);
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
      this.rainIntGain = this.ctx.createGain();
      this.rainExtGain.gain.setValueAtTime(0.0001, now);
      this.rainIntGain.gain.setValueAtTime(0.0001, now);
      this.rainExtGain.connect(this.getWorldDryNode());
      this.rainIntGain.connect(this.getWorldDryNode());

      if (extBuf) {
        this.rainExtSrc = this.ctx.createBufferSource();
        this.rainExtSrc.buffer = extBuf;
        this.rainExtSrc.loop = true;
        this.rainExtSrc.connect(this.rainExtGain);
        this.rainExtSrc.start(now);
      }
      if (intBuf) {
        this.rainIntSrc = this.ctx.createBufferSource();
        this.rainIntSrc.buffer = intBuf;
        this.rainIntSrc.loop = true;
        this.rainIntSrc.connect(this.rainIntGain);
        this.rainIntSrc.start(now);
      }
    }
    this.applyRainMix(now);
  }

  private applyRainMix(now: number) {
    const v = this.rainTargetVol;
    const inside = this.physics.listener.isInsideBuilding
      ? 1.0
      : clampVal(this.physics.listener.vehicleCabinEnclosure, 0, 0.9);
    const extLevel = v * (1 - inside * 0.88) * 0.28;
    const intLevel = v * inside * 0.25;
    this.rainExtGain?.gain.setTargetAtTime(extLevel, now, 0.16);
    this.rainIntGain?.gain.setTargetAtTime(intLevel, now, 0.16);
  }

  private teardownRain() {
    this.rainActive = false;
    try { this.rainExtSrc?.stop(); this.rainExtSrc?.disconnect(); } catch {}
    try { this.rainIntSrc?.stop(); this.rainIntSrc?.disconnect(); } catch {}
    try { this.rainExtGain?.disconnect(); this.rainIntGain?.disconnect(); } catch {}
    this.rainExtSrc = null;
    this.rainIntSrc = null;
    this.rainExtGain = null;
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
        this.windGain?.gain.setTargetAtTime(0, now, 0.25);
        this.blizzardGain?.gain.setTargetAtTime(0, now, 0.25);
        setTimeout(() => {
          if (Math.max(this.snowTargetVol, this.blizzardTargetVol) <= 0.01) this.stopSnowAmbient();
        }, 450);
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
      this.blizzardGain = this.ctx.createGain();
      this.windGain.gain.setValueAtTime(0.0001, now);
      this.blizzardGain.gain.setValueAtTime(0.0001, now);
      this.windGain.connect(this.snowFilter);
      this.blizzardGain.connect(this.snowFilter);

      if (wBuf) {
        this.windExtSrc = this.ctx.createBufferSource();
        this.windExtSrc.buffer = wBuf;
        this.windExtSrc.loop = true;
        this.windExtSrc.connect(this.windGain);
        this.windExtSrc.start(now);
      }
      if (bBuf) {
        this.blizzardExtSrc = this.ctx.createBufferSource();
        this.blizzardExtSrc.buffer = bBuf;
        this.blizzardExtSrc.loop = true;
        this.blizzardExtSrc.connect(this.blizzardGain);
        this.blizzardExtSrc.start(now);
      }
    }
    this.applySnowWindMix(now);
  }

  private applySnowWindMix(now: number) {
    const inside = this.physics.listener.isInsideBuilding
      ? 0.85
      : this.physics.listener.vehicleCabinEnclosure * 0.72;
    const damp = 1 - clampVal(inside, 0, 0.88);
    this.windGain?.gain.setTargetAtTime(this.snowTargetVol * 0.14 * damp, now, 0.25);
    this.blizzardGain?.gain.setTargetAtTime(this.blizzardTargetVol * 0.34 * damp, now, 0.2);
    this.snowFilter?.frequency.setTargetAtTime(
      inside > 0.3 ? 650 : 1800 + this.blizzardTargetVol * 2400,
      now,
      0.25
    );
  }

  private stopSnowAmbient() {
    this.snowActive = false;
    try { this.windExtSrc?.stop(); this.windExtSrc?.disconnect(); } catch {}
    try { this.blizzardExtSrc?.stop(); this.blizzardExtSrc?.disconnect(); } catch {}
    try { this.windGain?.disconnect(); this.blizzardGain?.disconnect(); this.snowFilter?.disconnect(); } catch {}
    this.windExtSrc = null;
    this.blizzardExtSrc = null;
    this.windGain = null;
    this.blizzardGain = null;
    this.snowFilter = null;
  }

  public playThunder(coords?: SpatialCoords & { distM?: number }) {
    if (!this.ctx || this.isMuted) return;
    // Physical lightning-to-thunder flash delay (~1.2km .. 3.5km if no coords given)
    const distM = coords?.distM ?? (coords?.x !== undefined ? undefined : 220 + Math.random() * 480);
    const isClose = distM !== undefined ? distM < 320 : Math.random() > 0.55;
    const bank: AudioBankKey = isClose ? 'thunder_close' : 'thunder_distant';

    if (coords?.x !== undefined && coords?.y !== undefined) {
      if (
        this.playSpatialSample(bank, 0.75, {
          x: coords.x,
          y: coords.y,
          refDistM: 120,
          maxDistM: 1200,
          rolloff: 0.9,
          enableDelay: true,
          enableOcclusion: false,
          reverbScale: 1.2,
          rate: 0.9 + Math.random() * 0.16,
        })
      ) {
        return;
      }
    }

    const buf = audioAssets.getCached(bank);
    if (buf) {
      const now = this.ctx.currentTime;
      const delay = clampVal((distM ?? 260) / 340, 0.18, 1.45);
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.playbackRate.setValueAtTime(0.88 + Math.random() * 0.18, now);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      const insideCutoff = this.physics.listener.isInsideBuilding
        ? 420
        : this.physics.listener.vehicleCabinEnclosure > 0.3
        ? 950
        : isClose
        ? 12000
        : 3200;
      lp.frequency.setValueAtTime(insideCutoff, now);
      const pan = this.ctx.createStereoPanner();
      pan.pan.setValueAtTime((Math.random() * 2 - 1) * 0.55, now);
      const g = this.ctx.createGain();
      const insideAtten = this.physics.listener.isInsideBuilding ? 0.52 : 1.0;
      g.gain.setValueAtTime((isClose ? 0.65 : 0.48) * insideAtten, now);

      src.connect(lp);
      lp.connect(pan);
      pan.connect(g);
      g.connect(this.getWorldDryNode());
      const rev = this.getWorldReverbNode();
      if (rev) {
        const send = this.ctx.createGain();
        send.gain.setValueAtTime(0.55, now);
        g.connect(send);
        send.connect(rev);
        this.bindAutoCleanup(src, lp, pan, g, send);
      } else {
        this.bindAutoCleanup(src, lp, pan, g);
      }
      src.start(now + delay);
      return;
    }
    this.playThumpFallback(0.45, 42, 0.9);
  }

  // --- FOOTSTEPS & JUMPING ---
  public playSnowFootstep(tempC: number = -2, isSprinting: boolean = false, isSlush: boolean = false) {
    if (isSlush) {
      this.playSpatialSample('step_wet', isSprinting ? 0.36 : 0.24, {
        bus: 'foley',
        rate: (isSprinting ? 1.08 : 0.96) + (Math.random() - 0.5) * 0.08,
        lowpassHz: 3200,
      });
      this.playSpatialSample('step_snow', isSprinting ? 0.22 : 0.14, {
        bus: 'foley',
        rate: 0.88,
        lowpassHz: 2600,
      });
      return;
    }
    // Colder snow squeaks sharper and higher
    const coldRate = tempC < -8 ? 1.12 : tempC < -2 ? 1.02 : 0.94;
    if (
      this.playSpatialSample('step_snow', isSprinting ? 0.34 : 0.22, {
        bus: 'foley',
        rate: coldRate * (isSprinting ? 1.05 : 1.0),
        rateJitter: 0.06,
      })
    ) {
      return;
    }
    this.playThumpFallback(0.12, 160, 0.07);
  }

  public playWetFootstep(isPuddle: boolean = false, isSprinting: boolean = false) {
    const vol = (isPuddle ? 0.42 : 0.26) * (isSprinting ? 1.25 : 1.0);
    if (
      this.playSpatialSample('step_wet', vol, {
        bus: 'foley',
        rate: isSprinting ? 1.12 : 0.98,
        rateJitter: 0.08,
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

    const vol = clampVal((isSprinting ? 0.32 : 0.2) * (0.75 + 0.25 * speedRatio), 0.1, 0.42);
    if (
      this.playSpatialSample(bank, vol, {
        bus: 'foley',
        rate: (isSprinting ? 1.08 : 0.97) * clampVal(0.92 + speedRatio * 0.1, 0.85, 1.18),
        rateJitter: 0.07,
      })
    ) {
      return;
    }
    this.playThumpFallback(0.1, 140, 0.06);
  }

  public playJumpTakeoff(carriedWeightKg: number = 0) {
    const heavy = clampVal(carriedWeightKg / 45, 0, 1);
    this.playSpatialSample('ui_pickup', 0.22 + heavy * 0.14, {
      bus: 'foley',
      rate: 0.88 - heavy * 0.14,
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
    this.playSpatialSample(bank, 0.36 * imp, { bus: 'foley', rate: 0.82, rateJitter: 0.05 });
    // Secondary boot heel thud 22ms later
    setTimeout(() => {
      this.playSpatialSample(bank, 0.26 * imp, { bus: 'foley', rate: 0.76 });
    }, 22);
  }

  // --- WATER & PROPS ---
  public playWaterSpray(coords?: SpatialCoords) {
    this.playSpatialSample('water_hose', 0.24, {
      ...coords,
      bus: coords?.x !== undefined ? 'world' : 'foley',
      maxDur: 0.42,
      offset: Math.random() * 1.4,
      rateJitter: 0.08,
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
        rateJitter: 0.06,
        refDistM: 8,
        maxDistM: 75,
      })
    ) {
      return;
    }
    this.playThumpFallback(0.18 * imp, 220, 0.15);
  }

  public playWadingStep(volume: number = 0.35) {
    this.playSpatialSample('step_wet', clampVal(volume * 0.9, 0.1, 0.5), {
      bus: 'foley',
      rate: 0.85,
      rateJitter: 0.08,
    });
  }

  public playWaterRoosterTail(intensity: number = 0.4, coords?: SpatialCoords) {
    this.playSpatialSample('water_hose', clampVal(intensity * 0.3, 0.06, 0.32), {
      ...coords,
      maxDur: 0.26,
      offset: Math.random() * 1.8,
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
      this.playSpatialSample(bank, bank === 'explosion_small' ? 0.42 : 0.46, {
        ...coords,
        rateJitter: 0.08,
        refDistM: 8,
        maxDistM: 110,
      })
    ) {
      return;
    }
    this.playThumpFallback(0.28, 130, 0.14);
  }

  public playManholeClank(coords?: SpatialCoords) {
    this.playSpatialSample('metal_hit', 0.34, {
      ...coords,
      bus: coords?.x !== undefined ? 'world' : 'cabin',
      rate: 0.84,
      rateJitter: 0.07,
      refDistM: 6,
      maxDistM: 55,
    });
  }

  // --- BIRDS & ANIMALS ---
  public playBirdFlap(coords?: SpatialCoords) {
    if (!this.ctx || this.isMuted) return;
    const noise = this.getNoiseBuffer();
    if (!noise) return;
    const now = this.ctx.currentTime;
    const hasCoords = coords?.x !== undefined && coords?.y !== undefined;
    const ac = hasCoords
      ? this.physics.solvePoint(coords!.x!, coords!.y!, { refDistM: 6, maxDistM: 45, enableDelay: false })
      : null;
    if (ac && !ac.audible) return;

    // 3 rapid soft wingbeat whooshes
    for (let i = 0; i < 3; i++) {
      const t = now + i * 0.085;
      const src = this.ctx.createBufferSource();
      src.buffer = noise;
      const bp = this.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(520 - i * 45, t);
      bp.Q.setValueAtTime(1.4, t);
      const g = this.ctx.createGain();
      const amp = (0.14 - i * 0.025) * (ac ? ac.gain : 1);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(amp, t + 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      src.connect(bp);
      bp.connect(g);
      if (ac) {
        const p = this.ctx.createStereoPanner();
        p.pan.setValueAtTime(ac.pan, t);
        g.connect(p);
        p.connect(this.getWorldDryNode());
        this.bindAutoCleanup(src, bp, g, p);
      } else {
        g.connect(this.getWorldDryNode());
        this.bindAutoCleanup(src, bp, g);
      }
      src.start(t, Math.random() * 0.5, 0.09);
    }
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
    const vol = clampVal(0.42 * distanceAtten, 0.04, 0.72);

    this.playSpatialSample(bank, vol, {
      ...coords,
      rate: baseRate * moodRate,
      rateJitter: 0.07,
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
        this.forestBirdSrc.start(now, Math.random() * 2);
      }
      if (cricketBuf) {
        this.forestCricketSrc = this.ctx.createBufferSource();
        this.forestCricketSrc.buffer = cricketBuf;
        this.forestCricketSrc.loop = true;
        this.forestCricketSrc.connect(this.forestCricketGain);
        this.forestCricketSrc.start(now, Math.random() * 2);
      }
      if (windBuf) {
        this.forestWindSrc = this.ctx.createBufferSource();
        this.forestWindSrc.buffer = windBuf;
        this.forestWindSrc.loop = true;
        this.forestWindSrc.connect(this.forestWindGain);
        this.forestWindSrc.start(now, Math.random() * 2);
      }
    }

    const birdLvl = isDay && !isWinter && !isWet ? dens * 0.16 * insideFactor : dens * 0.02 * insideFactor;
    const cricketLvl = isNight && !isWinter && !isWet ? dens * 0.13 * insideFactor : 0;
    const windLvl = dens * clampVal(windSpeed / 12, 0.15, 1.0) * 0.12 * insideFactor;

    this.forestBirdGain?.gain.setTargetAtTime(birdLvl, now, 0.4);
    this.forestCricketGain?.gain.setTargetAtTime(cricketLvl, now, 0.4);
    this.forestWindGain?.gain.setTargetAtTime(windLvl, now, 0.35);

    // Random spatialized forest bird / crow / frog one-shots around listener
    const lx = this.physics.listener.x;
    const ly = this.physics.listener.y;
    if (isDay && !isWinter && !isWet) {
      this.nextBirdTweetTimer -= dt;
      if (this.nextBirdTweetTimer <= 0) {
        this.nextBirdTweetTimer = 2.5 + Math.random() * 5.0;
        const ang = Math.random() * Math.PI * 2;
        const r = 180 + Math.random() * 480;
        this.playSpatialSample('bird_chirp', 0.25 * dens, {
          x: lx + Math.cos(ang) * r,
          y: ly + Math.sin(ang) * r,
          rateJitter: 0.12,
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
      this.playSpatialSample('animal_crow', 0.22 * dens, {
        x: lx + Math.cos(ang) * r,
        y: ly + Math.sin(ang) * r,
        rateJitter: 0.08,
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
        this.playSpatialSample('frog', 0.22 * dens, {
          x: lx + Math.cos(ang) * r,
          y: ly + Math.sin(ang) * r,
          rateJitter: 0.1,
          refDistM: 10,
          maxDistM: 70,
        });
      }
    }
    if (isPlayerWalkingInForest) {
      this.forestStepTimer -= dt;
      if (this.forestStepTimer <= 0) {
        this.forestStepTimer = 0.55 + Math.random() * 0.45;
        this.playSpatialSample('step_leaves', 0.12, { bus: 'foley', rateJitter: 0.1 });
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

    // Pneumatic / airguns (crisp mechanical valve + compressed air snap, NOT firearm boom)
    if (profile.startsWith('air_')) {
      this.playAirgunShot(profile, scale, coords);
      return;
    }

    let bank: AudioBankKey = 'gun_pistol';
    let rate = 1.0;
    let baseVol = 0.62;
    let maxDistM = 280;

    switch (profile) {
      case 'pistol_9x18':
        bank = 'gun_pistol';
        rate = 1.04;
        baseVol = 0.58;
        maxDistM = 210;
        break;
      case 'pistol_tt':
        bank = 'gun_pistol';
        rate = 0.96;
        baseVol = 0.66;
        maxDistM = 240;
        break;
      case 'pistol_9x19':
        bank = 'gun_pistol';
        rate = 1.0;
        baseVol = 0.62;
        maxDistM = 230;
        break;
      case 'revolver_357':
        bank = 'gun_pistol';
        rate = 0.85;
        baseVol = 0.72;
        maxDistM = 270;
        break;
      case 'smg':
        bank = 'gun_pistol';
        rate = 1.1;
        baseVol = 0.56;
        maxDistM = 220;
        break;
      case 'rimfire_22':
        bank = 'gun_pistol';
        rate = 1.24;
        baseVol = 0.4;
        maxDistM = 140;
        break;
      case 'rifle_545':
        bank = 'gun_rifle';
        rate = 1.05;
        baseVol = 0.72;
        maxDistM = 340;
        break;
      case 'rifle_762':
        bank = 'gun_rifle';
        rate = 0.94;
        baseVol = 0.78;
        maxDistM = 380;
        break;
      case 'sniper_54r':
        bank = 'gun_sniper';
        rate = 0.96;
        baseVol = 0.84;
        maxDistM = 460;
        break;
      case 'shotgun_12g':
        bank = 'gun_shotgun';
        rate = 0.98;
        baseVol = 0.82;
        maxDistM = 340;
        break;
    }

    const ok = this.playSpatialSample(bank, clampVal(baseVol * scale, 0.08, 0.95), {
      ...coords,
      refDistM: 18,
      maxDistM,
      rolloff: 1.15,
      rate,
      rateJitter: 0.04,
      reverbScale: isIndoors ? 1.55 : 1.0,
      bus: coords?.x !== undefined ? 'world' : 'foley',
    });

    // Sub-bass muzzle pressure chest punch (at speed of sound delay!)
    const hasCoords = coords?.x !== undefined && coords?.y !== undefined;
    const ac = hasCoords
      ? this.physics.solvePoint(coords!.x!, coords!.y!, { refDistM: 18, maxDistM, enableDelay: true })
      : null;
    if (!ac || ac.audible) {
      const now = this.ctx.currentTime + (ac ? ac.delaySec : 0);
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = 'sine';
      const f0 = profile === 'shotgun_12g' || profile === 'sniper_54r' ? 145 : 190;
      o.frequency.setValueAtTime(f0, now);
      o.frequency.exponentialRampToValueAtTime(34, now + 0.09);
      g.gain.setValueAtTime(clampVal(0.28 * scale * (ac ? ac.gain : 1), 0.01, 0.45), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
      o.connect(g);
      g.connect(this.getWorldDryNode());
      this.bindAutoCleanup(o, g);
      o.start(now);
      o.stop(now + 0.12);
    }

    if (!ok) {
      this.playThumpFallback(0.5 * scale, 140, 0.22);
    }
  }

  private playAirgunShot(profile: string, scale: number, coords?: SpatialCoords) {
    if (!this.ctx) return;
    const noise = this.getNoiseBuffer();
    if (!noise) return;
    const hasCoords = coords?.x !== undefined && coords?.y !== undefined;
    const ac = hasCoords
      ? this.physics.solvePoint(coords!.x!, coords!.y!, { refDistM: 7, maxDistM: 60 })
      : null;
    if (ac && !ac.audible) return;

    const now = this.ctx.currentTime + (ac ? ac.delaySec : 0);
    const isSilent = profile === 'air_pcp_silent';
    const isSpring = profile === 'air_spring';
    const vol = (isSilent ? 0.16 : 0.34) * scale * (ac ? ac.gain : 1);

    const src = this.ctx.createBufferSource();
    src.buffer = noise;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.setValueAtTime(isSilent ? 1400 : 2800, now);
    bp.Q.setValueAtTime(1.5, now);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + (isSilent ? 0.045 : 0.075));
    src.connect(bp);
    bp.connect(g);
    g.connect(this.getWorldDryNode());
    this.bindAutoCleanup(src, bp, g);
    src.start(now, Math.random() * 0.4, 0.09);

    if (isSpring) {
      const o = this.ctx.createOscillator();
      const og = this.ctx.createGain();
      o.type = 'triangle';
      o.frequency.setValueAtTime(320, now);
      o.frequency.exponentialRampToValueAtTime(95, now + 0.06);
      og.gain.setValueAtTime(vol * 0.45, now);
      og.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
      o.connect(og);
      og.connect(this.getWorldDryNode());
      this.bindAutoCleanup(o, og);
      o.start(now);
      o.stop(now + 0.07);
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
        this.playSpatialSample('reload_pistol', 0.28 * imp, { ...coords, bus: 'foley', maxDur: 0.36, rate: 1.05 });
        return;
      case 'mag_in':
        this.playSpatialSample('reload_pistol', 0.32 * imp, { ...coords, bus: 'foley', offset: 0.35, maxDur: 0.42 });
        return;
      case 'bolt_rack':
        this.playSpatialSample('shotgun_cock', 0.36 * imp, { ...coords, bus: 'foley', rateJitter: 0.05 });
        return;
      case 'shell_insert':
        this.playSpatialSample('reload_rifle', 0.26 * imp, { ...coords, bus: 'foley', maxDur: 0.3, offset: 0.15, rate: 1.15 });
        return;
      case 'break_barrel':
        this.playSpatialSample('gear_latch', 0.34 * imp, { ...coords, bus: 'foley', rate: 0.86 });
        return;
      case 'dry_fire':
      case 'safety_click':
        this.playSpatialSample('ui_button', 0.22 * imp, { ...coords, bus: 'foley', rate: kind === 'dry_fire' ? 1.18 : 1.35 });
        return;
      case 'co2_pierce':
        this.playSpatialSample('steam_hiss', 0.26 * imp, { ...coords, bus: 'foley', maxDur: 0.18, rate: 1.4 });
        return;
      case 'pump_air':
        this.playSpatialSample('gear_latch', 0.28 * imp, { ...coords, bus: 'foley', rate: 1.08 });
        return;
      case 'casing_clink':
        this.playSpatialSample('ui_coin', 0.16 * imp, { ...coords, maxDur: 0.2, rate: 1.55, rateJitter: 0.12 });
        return;
      case 'metal_hit':
        this.playSpatialSample('metal_hit', 0.34 * imp, { ...coords, rateJitter: 0.1, refDistM: 7, maxDistM: 75 });
        return;
      case 'wood_hit':
        this.playSpatialSample('wood_hit', 0.32 * imp, { ...coords, rateJitter: 0.1, refDistM: 7, maxDistM: 65 });
        return;
      case 'glass_hit':
        this.playSpatialSample('glass_break', 0.38 * imp, { ...coords, rateJitter: 0.08, refDistM: 8, maxDistM: 90 });
        return;
      case 'flesh_hit':
        this.playSpatialSample('human_hurt', 0.28 * imp, { ...coords, rate: 0.72, lowpassHz: 950, refDistM: 6, maxDistM: 50 });
        return;
      case 'ricochet': {
        this.playSpatialSample('metal_hit', 0.28 * imp, { ...coords, rate: 1.45, refDistM: 9, maxDistM: 85 });
        const hasCoords = coords?.x !== undefined && coords?.y !== undefined;
        const ac = hasCoords ? this.physics.solvePoint(coords!.x!, coords!.y!, { refDistM: 9, maxDistM: 85 }) : null;
        if (!ac || ac.audible) {
          const now = this.ctx.currentTime + (ac ? ac.delaySec : 0);
          const o = this.ctx.createOscillator();
          const g = this.ctx.createGain();
          o.type = 'sine';
          const startHz = 2100 + Math.random() * 900;
          o.frequency.setValueAtTime(startHz, now);
          o.frequency.exponentialRampToValueAtTime(680, now + 0.16);
          g.gain.setValueAtTime(0.11 * imp * (ac ? ac.gain : 1), now);
          g.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
          o.connect(g);
          g.connect(this.getWorldDryNode());
          this.bindAutoCleanup(o, g);
          o.start(now);
          o.stop(now + 0.18);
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
        rateJitter: 0.06,
      })
    ) {
      this.playThumpFallback(0.55, 55, 0.45);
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
        rateJitter: 0.05,
      })
    ) {
      this.playThumpFallback(0.7, 45, 0.6);
    }
  }

  // --- VEHICLE POWERTRAIN & MECHANICAL EXTRAS ---
  public playGearShift() {
    if (!this.playSpatialSample('gear_latch', 0.28, { bus: 'cabin', rateJitter: 0.06 })) {
      this.playThumpFallback(0.18, 120, 0.08);
    }
  }

  public playEngineStall() {
    if (!this.playSpatialSample('engine_stall', 0.34, { bus: 'cabin', rateJitter: 0.04 })) {
      this.playThumpFallback(0.22, 65, 0.25);
    }
  }

  public updateEngineKnocking(active: boolean, engineRPM: number = 1000, dt: number = 0.016) {
    if (!this.ctx || this.isMuted || !active) return;
    const now = this.ctx.currentTime;
    const interval = clampVal(60 / Math.max(450, engineRPM) * 2, 0.06, 0.28);
    if (now - this.lastKnockTime >= interval) {
      this.lastKnockTime = now;
      this.playEngineKnock(engineRPM);
    }
    void dt;
  }

  public playEngineKnock(engineRPM: number = 1000) {
    if (!this.ctx || this.isMuted) return;
    const rate = clampVal(0.85 + (engineRPM / 4500) * 0.45, 0.75, 1.45);
    if (
      !this.playSpatialSample('engine_knock', 0.22 * this.engineVolume, {
        bus: 'cabin',
        maxDur: 0.14,
        offset: Math.random() * 1.2,
        rate,
      })
    ) {
      this.playThumpFallback(0.14, 180, 0.05);
    }
  }

  public updateOverheatingSteam(active: boolean, intensity: number = 0.5) {
    if (!this.ctx || this.isMuted || !active) {
      if (this.steamActive) {
        this.steamActive = false;
        const src = this.steamSrc;
        const f = this.steamFilter;
        const g = this.steamGain;
        this.steamSrc = null;
        this.steamFilter = null;
        this.steamGain = null;
        if (g && this.ctx) g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
        setTimeout(() => {
          try { src?.stop(); src?.disconnect(); } catch {}
          try { f?.disconnect(); g?.disconnect(); } catch {}
        }, 120);
      }
      return;
    }

    const now = this.ctx.currentTime;
    const imp = clampVal(intensity, 0.1, 1.0);
    if (!this.steamActive) {
      const buf = audioAssets.getCached('steam_hiss');
      if (!buf) {
        void audioAssets.getBuffer(this.ctx, 'steam_hiss');
        return;
      }
      this.steamActive = true;
      this.steamFilter = this.ctx.createBiquadFilter();
      this.steamFilter.type = 'bandpass';
      this.steamFilter.frequency.setValueAtTime(2400, now);
      this.steamFilter.Q.setValueAtTime(0.8, now);
      this.steamGain = this.ctx.createGain();
      this.steamGain.gain.setValueAtTime(0.001, now);
      this.steamSrc = this.ctx.createBufferSource();
      this.steamSrc.buffer = buf;
      this.steamSrc.loop = true;
      this.steamSrc.connect(this.steamFilter);
      this.steamFilter.connect(this.steamGain);
      this.steamGain.connect(this.getCabinNode());
      this.steamSrc.start(now);
    }
    this.steamGain?.gain.setTargetAtTime(0.22 * imp, now, 0.1);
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
        if (g && this.ctx) g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.06);
        setTimeout(() => {
          try { src?.stop(); src?.disconnect(); } catch {}
          try { f?.disconnect(); g?.disconnect(); } catch {}
        }, 100);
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
      this.scrapeGain.gain.setValueAtTime(0.001, now);
      this.scrapeSrc = this.ctx.createBufferSource();
      this.scrapeSrc.buffer = buf;
      this.scrapeSrc.loop = true;
      this.scrapeSrc.connect(this.scrapeFilter);
      this.scrapeFilter.connect(this.scrapeGain);
      this.scrapeGain.connect(this.getCabinNode());
      this.scrapeSrc.start(now);
    }
    const speedFactor = clampVal(Math.abs(speed) / 220, 0.1, 1.0);
    this.scrapeGain?.gain.setTargetAtTime(clampVal(rubResistance, 0, 1) * speedFactor * 0.22, now, 0.07);
    this.scrapeSrc?.playbackRate.setTargetAtTime(0.65 + speedFactor * 0.55, now, 0.07);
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
      this.fireGain.gain.setValueAtTime(0.001, now);
      this.fireFilter.connect(this.fireGain);
      this.fireGain.connect(this.getCabinNode());

      if (crackleBuf) {
        this.fireSrc = this.ctx.createBufferSource();
        this.fireSrc.buffer = crackleBuf;
        this.fireSrc.loop = true;
        this.fireSrc.connect(this.fireFilter);
        this.fireSrc.start(now);
      }
      if (roarBuf) {
        this.fireRoarSrc = this.ctx.createBufferSource();
        this.fireRoarSrc.buffer = roarBuf;
        this.fireRoarSrc.loop = true;
        const roarLp = this.ctx.createBiquadFilter();
        roarLp.type = 'lowpass';
        roarLp.frequency.setValueAtTime(360, now);
        const roarG = this.ctx.createGain();
        roarG.gain.setValueAtTime(0.32, now);
        this.fireRoarSrc.connect(roarLp);
        roarLp.connect(roarG);
        roarG.connect(this.fireFilter);
        this.fireRoarSrc.start(now);
      }
    }
    this.fireGain?.gain.setTargetAtTime(0.28 * imp, now, 0.12);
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
    if (g && this.ctx) g.gain.setTargetAtTime(0, this.ctx.currentTime, 0.08);
    setTimeout(() => {
      try { f1?.stop(); f1?.disconnect(); } catch {}
      try { f2?.stop(); f2?.disconnect(); } catch {}
      try { flt?.disconnect(); g?.disconnect(); } catch {}
    }, 120);
  }

  public playDiffLockEngage(isPneumatic: boolean = false) {
    if (isPneumatic) {
      this.playSpatialSample('train_brake_air', 0.28, { bus: 'cabin', maxDur: 0.35, rate: 1.35 });
    }
    this.playSpatialSample('gear_latch', 0.32, { bus: 'cabin', rate: 0.92 });
  }

  public playDiffLockDisengage(isPneumatic: boolean = false) {
    if (isPneumatic) {
      this.playSpatialSample('steam_hiss', 0.22, { bus: 'cabin', maxDur: 0.24, rate: 1.25 });
    }
    this.playSpatialSample('gear_latch', 0.28, { bus: 'cabin', rate: 1.08 });
  }

  public playDiffLockWarning() {
    this.playAlert();
  }

  public playHydraulicHiss(duration: number = 0.22) {
    this.playSpatialSample('steam_hiss', 0.24, {
      bus: 'cabin',
      maxDur: clampVal(duration, 0.1, 1.2),
      rate: 0.92,
      lowpassHz: 3800,
    });
  }

  public playOutriggerLock() {
    this.playSpatialSample('metal_hit', 0.36, { bus: 'cabin', rate: 0.78 });
  }

  public playCraneHorn() {
    this.playHorn('truck', 450);
  }

  public playRopeTension() {
    this.playSpatialSample('wood_hit', 0.16, { bus: 'foley', rate: 0.65, lowpassHz: 1100 });
  }

  public playRopeJerk(intensity: number = 1.0) {
    this.playSpatialSample('crash_light', clampVal(0.28 * intensity, 0.1, 0.5), {
      bus: 'world',
      maxDur: 0.35,
      rate: 1.1,
      lowpassHz: 1400,
    });
  }

  public playRopeSnap() {
    this.playSpatialSample('crash_metal', 0.45, { bus: 'world', maxDur: 0.45, rate: 1.35 });
  }

  // --- TRAINS & RAILWAY ---
  public playTrainHorn(duration: number = 1.6, distanceGain: number = 1.0, coords?: SpatialCoords) {
    const g = clampVal(distanceGain, 0, 1.2);
    if (g < 0.01 && !coords?.x) return;
    this.playSpatialSample('train_horn', 0.48 * g, {
      ...coords,
      maxDur: clampVal(duration, 0.4, 2.4),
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
    this.playSpatialSample('train_whistle', 0.34 * g, {
      ...coords,
      maxDur: 0.9,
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
      rateJitter: 0.08,
      lowpassHz: 1800,
      refDistM: 16,
      maxDistM: 180,
    });
  }

  public playTrainBrakeAir(distanceGain: number = 1.0, coords?: SpatialCoords) {
    const g = clampVal(distanceGain, 0, 1.2);
    if (g < 0.01 && !coords?.x) return;
    this.playSpatialSample('train_brake_air', 0.32 * g, {
      ...coords,
      maxDur: 1.4,
      refDistM: 18,
      maxDistM: 200,
    });
  }

  public playCrossingBell(distanceGain: number = 1.0, coords?: SpatialCoords) {
    const g = clampVal(distanceGain, 0, 1.2);
    if (g < 0.01 && !coords?.x) return;
    this.playSpatialSample('crossing_bell', 0.28 * g, {
      ...coords,
      maxDur: 0.48,
      refDistM: 14,
      maxDistM: 150,
    });
  }

  public playRailwayRelayClick(volume: number = 0.3) {
    this.playSpatialSample('relay_click', clampVal(volume * 0.65, 0.02, 0.4), {
      bus: 'world',
      maxDur: 0.14,
      rateJitter: 0.05,
    });
  }

  public playLevelCrossingChime(volume: number = 0.3) {
    this.playCrossingBell(volume * 1.4);
  }

  // --- HUMAN, BODY & HEALTH ---
  public playEat() {
    this.playSpatialSample('human_eat', 0.34, { bus: 'foley', rateJitter: 0.08 });
  }

  public playDrink() {
    this.playSpatialSample('human_drink', 0.34, { bus: 'foley', rateJitter: 0.07 });
  }

  public playCough() {
    this.playSpatialSample('human_cough', 0.36, { bus: 'foley', rateJitter: 0.06 });
  }

  public playHurt() {
    this.playSpatialSample('human_hurt', 0.38, { bus: 'foley', rateJitter: 0.08 });
  }

  public playGroan() {
    this.playSpatialSample('human_hurt', 0.26, { bus: 'foley', rate: 0.72, lowpassHz: 1100 });
  }

  public playHeavyBreathing() {
    this.playSpatialSample('human_breath', 0.28, { bus: 'foley', rateJitter: 0.05 });
  }

  public playShiver() {
    this.playSpatialSample('human_breath', 0.18, { bus: 'foley', maxDur: 0.45, rate: 1.25, highpassHz: 400 });
  }

  public playSleep() {
    this.playSpatialSample('human_breath', 0.2, { bus: 'foley', rate: 0.78, lowpassHz: 1200 });
  }

  public playTinnitus(durationSec: number = 2.5) {
    if (!this.ctx || this.isMuted) return;
    this.ensureMasterGain();
    const now = this.ctx.currentTime;
    const dur = clampVal(durationSec, 0.8, 6.0);

    // Physical temporary threshold shift: muffle world soundscape, then slowly recover
    if (this.earTraumaFilter) {
      this.earTraumaFilter.frequency.cancelScheduledValues(now);
      this.earTraumaFilter.frequency.setValueAtTime(420, now);
      this.earTraumaFilter.frequency.exponentialRampToValueAtTime(20500, now + dur);
    }

    // Dual subtle ear-ringing sine harmonics (routed directly into masterGain, bypassing world trauma LPF)
    const o1 = this.ctx.createOscillator();
    const o2 = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o1.type = 'sine';
    o2.type = 'sine';
    o1.frequency.setValueAtTime(4120, now);
    o2.frequency.setValueAtTime(5380, now);

    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.055, now + 0.04);
    g.gain.exponentialRampToValueAtTime(0.0005, now + dur);

    o1.connect(g);
    o2.connect(g);
    g.connect(this.getOutNode());
    this.bindAutoCleanup(o1, o2, g);
    o1.start(now);
    o2.start(now);
    o1.stop(now + dur + 0.04);
    o2.stop(now + dur + 0.04);
  }

  public playHeartMonitorBeep() {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(880, now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.006);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    o.connect(g);
    g.connect(this.getUINode());
    this.bindAutoCleanup(o, g);
    o.start(now);
    o.stop(now + 0.13);
  }

  // --- ITEMS, ECONOMY & UI ---
  public playCoinDrop() {
    this.playSpatialSample('ui_coin', 0.34, { bus: 'ui', rateJitter: 0.06 });
  }

  public playCashRustle() {
    this.playSpatialSample('ui_paper', 0.32, { bus: 'ui', rateJitter: 0.08 });
  }

  public playPaperRustle() {
    this.playSpatialSample('ui_paper', 0.3, { bus: 'ui', rateJitter: 0.06 });
  }

  public playPickup() {
    this.playSpatialSample('ui_pickup', 0.32, { bus: 'foley', rateJitter: 0.07 });
  }

  public playUseItem() {
    this.playSpatialSample('ui_button', 0.28, { bus: 'ui', rate: 1.02 });
  }

  public playBuySell() {
    if (!this.playSpatialSample('ui_purchase', 0.32, { bus: 'ui' })) {
      this.playCoinDrop();
    }
  }

  public click() {
    if (!this.playSpatialSample('ui_click', 0.22, { bus: 'ui', rateJitter: 0.04 })) {
      this.playMicroClick(0.12, 1100);
    }
  }

  public playButtonPress() {
    if (!this.playSpatialSample('ui_button', 0.24, { bus: 'ui', rateJitter: 0.05 })) {
      this.playMicroClick(0.14, 820);
    }
  }

  public playPhoneChime() {
    this.playSpatialSample('ui_phone_chime', 0.3, { bus: 'ui' });
  }

  public playPhoneKeypad(digitFreq?: number) {
    if (!this.ctx || this.isMuted) return;
    // Authentic dual-tone keypad dial (DTMF-inspired)
    const now = this.ctx.currentTime;
    const f1 = digitFreq || 697;
    const f2 = digitFreq ? digitFreq * 1.62 : 1209;
    const o1 = this.ctx.createOscillator();
    const o2 = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o1.type = 'sine';
    o2.type = 'sine';
    o1.frequency.setValueAtTime(f1, now);
    o2.frequency.setValueAtTime(f2, now);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.09, now + 0.005);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    o1.connect(g);
    o2.connect(g);
    g.connect(this.getUINode());
    this.bindAutoCleanup(o1, o2, g);
    o1.start(now);
    o2.start(now);
    o1.stop(now + 0.075);
    o2.stop(now + 0.075);
  }

  public playCameraShutter() {
    this.playSpatialSample('ui_camera', 0.36, { bus: 'ui' });
  }

  public playNotificationPing() {
    this.playSpatialSample('ui_notify', 0.28, { bus: 'ui', maxDur: 0.5 });
  }

  public playAlert() {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(620, now);
    o.frequency.setValueAtTime(520, now + 0.08);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.14, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    o.connect(g);
    g.connect(this.getUINode());
    this.bindAutoCleanup(o, g);
    o.start(now);
    o.stop(now + 0.19);
  }

  public playDeny() {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(240, now);
    o.frequency.exponentialRampToValueAtTime(160, now + 0.14);
    g.gain.setValueAtTime(0.001, now);
    g.gain.linearRampToValueAtTime(0.16, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    o.connect(g);
    g.connect(this.getUINode());
    this.bindAutoCleanup(o, g);
    o.start(now);
    o.stop(now + 0.16);
  }

  // --- CLEAN SYNTHESIS FALLBACK HELPERS (while async MP3 buffers warm up) ---
  private playThumpFallback(vol: number, startHz: number, dur: number) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(startHz, now);
    o.frequency.exponentialRampToValueAtTime(Math.max(24, startHz * 0.35), now + dur);
    g.gain.setValueAtTime(clampVal(vol, 0.01, 0.6), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + dur);
    o.connect(g);
    g.connect(this.getWorldDryNode());
    this.bindAutoCleanup(o, g);
    o.start(now);
    o.stop(now + dur + 0.02);
  }

  private playMicroClick(vol: number, freq: number) {
    if (!this.ctx || this.isMuted) return;
    const now = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, now);
    o.frequency.exponentialRampToValueAtTime(320, now + 0.025);
    g.gain.setValueAtTime(vol, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.03);
    o.connect(g);
    g.connect(this.getUINode());
    this.bindAutoCleanup(o, g);
    o.start(now);
    o.stop(now + 0.035);
  }
}

export const sound = new SoundEngine();
void dbToGain;
void ACOUSTIC_PX_PER_M;
