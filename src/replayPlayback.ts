/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type {
  Animal,
  Bird,
  BladeClearedSwath,
  Building,
  BulletImpactMark,
  Camera,
  FluidStain,
  FootprintMark,
  GameWorld,
  LitterItem,
  Pedestrian,
  Player,
  Puddle,
  RollingStockCar,
  SkidMark,
  StreetProp,
  SidewalkBlock,
  Tree,
  Vehicle,
  VehicleDamage,
} from './types';
import type { RemotePlayerState, SpeechBubble } from './onlineSystem';
import { loadMap } from './loadMap';
import { setPendingOsmConfig } from './osmMapGenerator';
import { SpatialGrid } from './spatialGrid';
import { getPropSpatialBounds, getVehicleSpatialBounds } from './physics';
import { ensureVehicleDamage, ensureVehicleEngineState } from './vehicleHelpers';
import { GameRenderer } from './renderer';
import { GpuPostFx } from './gpu/postFx';
import {
  DEFAULT_CONFIG,
  GRAPHICS_PRESETS,
  capNearest,
  performanceConfig,
  type PerformanceConfig,
} from './performanceConfig';
import { setReplayVisualClockMs } from './replayClock';
import { getRiverWaterAt } from './riverSystem';
import type {
  ReplayCameraMark,
  ReplayCameraSettings,
  ReplayFrame,
  ReplayRecording,
  ReplayVehicleSnapshot,
} from './replayTypes';

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpAngle(a: number, b: number, t: number): number {
  let diff = b - a;
  while (diff < -Math.PI) diff += Math.PI * 2;
  while (diff > Math.PI) diff -= Math.PI * 2;
  return a + diff * t;
}

export function createDefaultCameraSettings(baseFrame?: ReplayFrame): ReplayCameraSettings {
  return {
    mode: 'game',
    freeX: baseFrame?.camera.x ?? 0,
    freeY: baseFrame?.camera.y ?? 0,
    freeZoom: baseFrame?.camera.zoom ?? 0.9,
    freeAngle: baseFrame?.camera.angle ?? 0,
    zoomOverride: 1.0,
    orbitSpeed: 0.35,
    orbitRadius: 95,
    tripodX: (baseFrame?.camera.x ?? 0) + 180,
    tripodY: (baseFrame?.camera.y ?? 0) + 140,
    rotateWithCar: false,
  };
}

interface DecalCumulativeState {
  skidMarks: SkidMark[];
  stains: FluidStain[];
  footprints: FootprintMark[];
  bulletImpacts: BulletImpactMark[];
  bladeSwaths: BladeClearedSwath[];
  lastPuddles: Puddle[];
  lastLitter: LitterItem[];
}

export class ReplayPlaybackSession {
  public readonly recording: ReplayRecording;
  private world: GameWorld;
  private renderer: GameRenderer;
  private gpuFx: GpuPostFx | null = null;
  private canvas2d: HTMLCanvasElement;
  private canvasGpu: HTMLCanvasElement;
  private compositeCanvas: HTMLCanvasElement;
  private compositeCtx: CanvasRenderingContext2D;

  private bldGrid = new SpatialGrid<Building>(250, { boundsMode: 'topLeft' });
  private treeGrid = new SpatialGrid<Tree>(250);
  private propGrid = new SpatialGrid<StreetProp>(200, { getBounds: getPropSpatialBounds });
  private swGrid = new SpatialGrid<SidewalkBlock>(300, { boundsMode: 'topLeft' });
  private vehGrid = new SpatialGrid<Vehicle>(200, { getBounds: getVehicleSpatialBounds });
  private pedGrid = new SpatialGrid<Pedestrian>(150);

  private scratchBuildings: Building[] = [];
  private scratchVehicles: Vehicle[] = [];
  private scratchPeds: Pedestrian[] = [];
  private scratchTrees: Tree[] = [];
  private scratchProps: StreetProp[] = [];
  private scratchSidewalks: SidewalkBlock[] = [];

  private decalCacheByFrame: DecalCumulativeState[] = [];
  private vehicleInstancePool = new Map<string, Vehicle>();
  private renderWidth = 1280;
  private renderHeight = 720;
  private renderDpr = 1;

  private constructor(
    recording: ReplayRecording,
    world: GameWorld,
    canvas2d: HTMLCanvasElement,
    canvasGpu: HTMLCanvasElement
  ) {
    this.recording = recording;
    this.world = world;
    this.canvas2d = canvas2d;
    this.canvasGpu = canvasGpu;

    const ctx2d = canvas2d.getContext('2d', { alpha: false });
    if (!ctx2d) throw new Error('Не удалось создать 2D контекст для студии повторов');
    this.renderer = new GameRenderer(ctx2d);

    this.compositeCanvas = document.createElement('canvas');
    const compCtx = this.compositeCanvas.getContext('2d', { alpha: false });
    if (!compCtx) throw new Error('Не удалось создать композитный canvas');
    this.compositeCtx = compCtx;

    // Build static spatial grids once for the loaded replay map
    world.buildings.forEach(b => this.bldGrid.insert(b));
    world.trees.forEach(t => this.treeGrid.insert(t));
    world.props.forEach(p => this.propGrid.insert(p));
    (world.sidewalks || []).forEach(sw => this.swGrid.insert(sw));

    // Precompute cumulative decal checkpoints at keyframes every 24 frames (1s)
    // and build per-frame slice pointers lazily up to frame N
    this.buildDecalIndex();
  }

  public static async create(recording: ReplayRecording): Promise<ReplayPlaybackSession> {
    if (recording.meta.mapId === 'osm' && recording.meta.osmConfig) {
      setPendingOsmConfig(recording.meta.osmConfig);
    }
    const world = await loadMap(recording.meta.mapId || 'flatbody');
    const canvas2d = document.createElement('canvas');
    const canvasGpu = document.createElement('canvas');
    canvas2d.width = 1280;
    canvas2d.height = 720;
    canvasGpu.width = 1280;
    canvasGpu.height = 720;
    return new ReplayPlaybackSession(recording, world, canvas2d, canvasGpu);
  }

  private buildDecalIndex(): void {
    const frames = this.recording.frames;
    const skids: SkidMark[] = [];
    const stains: FluidStain[] = [];
    const foots: FootprintMark[] = [];
    const impacts: BulletImpactMark[] = [];
    const swaths: BladeClearedSwath[] = [];
    let lastPuddles: Puddle[] = [];
    let lastLitter: LitterItem[] = [];

    this.decalCacheByFrame = new Array(frames.length);
    for (let i = 0; i < frames.length; i++) {
      const f = frames[i];
      if (f.skidMarksAdded) skids.push(...f.skidMarksAdded);
      if (f.stainsAdded) stains.push(...f.stainsAdded);
      if (f.footprintsAdded) foots.push(...f.footprintsAdded);
      if (f.bulletImpactsAdded) impacts.push(...f.bulletImpactsAdded);
      if (f.bladeSwathsAdded) swaths.push(...f.bladeSwathsAdded);
      if (f.puddles) lastPuddles = f.puddles;
      if (f.litter) lastLitter = f.litter;

      // Store shared prefixes / lengths at every frame via cheap shallow reference at checkpoints
      if (i % 24 === 0 || i === frames.length - 1) {
        this.decalCacheByFrame[i] = {
          skidMarks: skids.slice(-3500),
          stains: stains.slice(-1500),
          footprints: foots.slice(-800),
          bulletImpacts: impacts.slice(-300),
          bladeSwaths: swaths.slice(-600),
          lastPuddles,
          lastLitter,
        };
      }
    }
  }

  private getDecalsAtFrame(frameIndex: number): DecalCumulativeState {
    const frames = this.recording.frames;
    const clamped = Math.max(0, Math.min(frames.length - 1, frameIndex));
    if (this.decalCacheByFrame[clamped]) return this.decalCacheByFrame[clamped];

    const baseIdx = Math.floor(clamped / 24) * 24;
    const base = this.decalCacheByFrame[baseIdx];
    const skids = base.skidMarks.slice();
    const stains = base.stains.slice();
    const foots = base.footprints.slice();
    const impacts = base.bulletImpacts.slice();
    const swaths = base.bladeSwaths.slice();
    let lastPuddles = base.lastPuddles;
    let lastLitter = base.lastLitter;

    for (let i = baseIdx + 1; i <= clamped; i++) {
      const f = frames[i];
      if (f.skidMarksAdded) skids.push(...f.skidMarksAdded);
      if (f.stainsAdded) stains.push(...f.stainsAdded);
      if (f.footprintsAdded) foots.push(...f.footprintsAdded);
      if (f.bulletImpactsAdded) impacts.push(...f.bulletImpactsAdded);
      if (f.bladeSwathsAdded) swaths.push(...f.bladeSwathsAdded);
      if (f.puddles) lastPuddles = f.puddles;
      if (f.litter) lastLitter = f.litter;
    }

    return {
      skidMarks: skids,
      stains,
      footprints: foots,
      bulletImpacts: impacts,
      bladeSwaths: swaths,
      lastPuddles,
      lastLitter,
    };
  }

  public setOutputSize(width: number, height: number, dpr: number = 1): void {
    const w = Math.max(160, Math.round(width));
    const h = Math.max(90, Math.round(height));
    const scale = Math.max(1, Math.min(2, dpr));
    if (w === this.renderWidth && h === this.renderHeight && scale === this.renderDpr) {
      return;
    }
    this.renderWidth = w;
    this.renderHeight = h;
    this.renderDpr = scale;

    const bw = Math.round(w * scale);
    const bh = Math.round(h * scale);

    this.canvas2d.width = bw;
    this.canvas2d.height = bh;
    this.canvasGpu.width = bw;
    this.canvasGpu.height = bh;
    this.compositeCanvas.width = bw;
    this.compositeCanvas.height = bh;

    this.renderer.resize(w, h, scale);
    if (this.gpuFx && this.gpuFx.available) {
      this.gpuFx.resize(bw, bh);
    }
  }

  private ensureGpuFx(): GpuPostFx | null {
    if (!this.gpuFx) {
      const fx = new GpuPostFx(this.canvas2d, this.canvasGpu, { preserveDrawingBuffer: true });
      if (fx.available) {
        fx.resize(this.canvas2d.width, this.canvas2d.height);
        this.gpuFx = fx;
      } else {
        fx.dispose();
        return null;
      }
    }
    return this.gpuFx;
  }

  private findBracketingFrames(timeSec: number): { a: ReplayFrame; b: ReplayFrame; alpha: number; idxA: number } {
    const frames = this.recording.frames;
    const n = frames.length;
    if (n === 0) {
      throw new Error('В записи нет кадров');
    }
    if (n === 1 || timeSec <= frames[0].t) {
      return { a: frames[0], b: frames[0], alpha: 0, idxA: 0 };
    }
    if (timeSec >= frames[n - 1].t) {
      return { a: frames[n - 1], b: frames[n - 1], alpha: 0, idxA: n - 1 };
    }

    let lo = 0;
    let hi = n - 1;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >> 1;
      if (frames[mid].t <= timeSec) lo = mid;
      else hi = mid;
    }

    const a = frames[lo];
    const b = frames[hi];
    const span = Math.max(0.0001, b.t - a.t);
    const alpha = Math.max(0, Math.min(1, (timeSec - a.t) / span));
    return { a, b, alpha, idxA: lo };
  }

  private buildVehicleFromSnapshot(snap: ReplayVehicleSnapshot, nextSnap: ReplayVehicleSnapshot | undefined, alpha: number): Vehicle {
    let veh = this.vehicleInstancePool.get(snap.id);
    if (!veh) {
      veh = {
        id: snap.id,
        type: snap.type,
        nameRu: snap.nameRu,
        licensePlate: snap.licensePlate,
        x: snap.x,
        y: snap.y,
        vx: snap.vx,
        vy: snap.vy,
        angle: snap.angle,
        steerAngle: snap.steerAngle,
        targetSteerAngle: snap.steerAngle,
        speed: snap.speed,
        lateralVelocity: 0,
        angularVelocity: snap.angularVelocity,
        isDrifting: snap.isDrifting,
        driftFactor: snap.driftFactor,
        mass: 1400,
        width: snap.width,
        length: snap.length,
        wheelBase: snap.wheelBase,
        frameId: snap.frameId,
        bodyId: snap.bodyId,
        roofLightbarId: snap.roofLightbarId,
        liveryId: snap.liveryId,
        frontAttachmentId: snap.frontAttachmentId,
        rearAttachmentId: snap.rearAttachmentId,
        color: snap.color,
        roofColor: snap.roofColor,
        dumpColor: snap.dumpColor,
        headlightsOn: snap.headlightsOn,
        headlightMode: snap.headlightMode,
        brakeLightsOn: snap.brakeLightsOn,
        turnSignal: snap.turnSignal,
        turnSignalTimer: snap.turnSignalTimer,
        requiredFuel: 'ai95',
        damage: ensureVehicleDamage({ id: snap.id, type: snap.type } as Vehicle),
        engineState: ensureVehicleEngineState({ id: snap.id, type: snap.type } as Vehicle),
        isPlayerControlled: Boolean(snap.isPlayerControlled),
        isParked: false,
        targetSpeed: 0,
        currentLaneId: null,
        targetWaypointIndex: 0,
        routeWaypoints: [],
        aiState: 'driving',
        inIntersection: false,
        plannedTurn: 'straight',
        stuckTimer: 0,
        honkTimer: 0,
        isHonking: false,
        hornEffectTimer: 0,
      };
      this.vehicleInstancePool.set(snap.id, veh);
    }

    veh.type = snap.type;
    veh.width = snap.width;
    veh.length = snap.length;
    veh.wheelBase = snap.wheelBase;
    veh.frameId = snap.frameId;
    veh.bodyId = snap.bodyId;
    veh.roofLightbarId = snap.roofLightbarId;
    veh.liveryId = snap.liveryId;
    veh.frontAttachmentId = snap.frontAttachmentId;
    veh.rearAttachmentId = snap.rearAttachmentId;
    veh.color = snap.color;
    veh.roofColor = snap.roofColor;
    veh.dumpColor = snap.dumpColor;

    if (nextSnap) {
      veh.x = lerp(snap.x, nextSnap.x, alpha);
      veh.y = lerp(snap.y, nextSnap.y, alpha);
      veh.vx = lerp(snap.vx, nextSnap.vx, alpha);
      veh.vy = lerp(snap.vy, nextSnap.vy, alpha);
      veh.angle = lerpAngle(snap.angle, nextSnap.angle, alpha);
      veh.steerAngle = lerp(snap.steerAngle, nextSnap.steerAngle, alpha);
      veh.speed = lerp(snap.speed, nextSnap.speed, alpha);
      veh.angularVelocity = lerp(snap.angularVelocity, nextSnap.angularVelocity, alpha);
      veh.driftFactor = lerp(snap.driftFactor, nextSnap.driftFactor, alpha);
      veh.turnSignalTimer = lerp(snap.turnSignalTimer, nextSnap.turnSignalTimer, alpha);
    } else {
      veh.x = snap.x;
      veh.y = snap.y;
      veh.vx = snap.vx;
      veh.vy = snap.vy;
      veh.angle = snap.angle;
      veh.steerAngle = snap.steerAngle;
      veh.speed = snap.speed;
      veh.angularVelocity = snap.angularVelocity;
      veh.driftFactor = snap.driftFactor;
      veh.turnSignalTimer = snap.turnSignalTimer;
    }

    veh.isDrifting = snap.isDrifting;
    veh.headlightsOn = snap.headlightsOn;
    veh.headlightMode = snap.headlightMode;
    veh.highBeamFlash = snap.highBeamFlash;
    veh.positionLightsOn = snap.positionLightsOn;
    veh.frontFogLightsOn = snap.frontFogLightsOn;
    veh.rearFogLightsOn = snap.rearFogLightsOn;
    veh.roadTrainLightsOn = snap.roadTrainLightsOn;
    veh.brakeLightsOn = snap.brakeLightsOn;
    veh.isBrakeLocked = snap.isBrakeLocked;
    veh.isReversing = snap.isReversing;
    veh.turnSignal = snap.turnSignal;
    veh.windowOpen = snap.windowOpen;

    const extVeh = veh as unknown as Record<string, unknown>;
    extVeh.sirenOn = snap.sirenOn;
    extVeh.sirenPhase = snap.sirenPhase;
    extVeh.lightbarActive = snap.lightbarActive;
    extVeh.isPlayerControlled = snap.isPlayerControlled;
    extVeh.hoodOpen = snap.hoodOpen;
    extVeh.trunkOpen = snap.trunkOpen;
    extVeh.cabTilted = snap.cabTilted;
    extVeh.trailerId = snap.trailerId;
    extVeh.towingId = snap.towingId;
    extVeh.dumpAngle = nextSnap && typeof snap.dumpAngle === 'number' && typeof nextSnap.dumpAngle === 'number'
      ? lerp(snap.dumpAngle, nextSnap.dumpAngle, alpha)
      : snap.dumpAngle;
    extVeh.craneAngle = nextSnap && typeof snap.craneAngle === 'number' && typeof nextSnap.craneAngle === 'number'
      ? lerpAngle(snap.craneAngle, nextSnap.craneAngle, alpha)
      : snap.craneAngle;
    extVeh.craneBoomExtension = nextSnap && typeof snap.craneBoomExtension === 'number' && typeof nextSnap.craneBoomExtension === 'number'
      ? lerp(snap.craneBoomExtension, nextSnap.craneBoomExtension, alpha)
      : snap.craneBoomExtension;
    extVeh.bladeHeight = snap.bladeHeight;
    extVeh.bladeAngle = snap.bladeAngle;
    extVeh.brushActive = snap.brushActive;
    extVeh.brushSpinPhase = snap.brushSpinPhase;
    extVeh.wheelSpinPhase = snap.wheelSpinPhase;

    if (veh.engineState) {
      veh.engineState.engineRPM = snap.rpm ?? 0;
      veh.engineState.engineRunning = Boolean(snap.engineRunning);
    }

    const d = veh.damage as VehicleDamage;
    const sd = snap.damage;
    d.frontCrumple = sd.frontCrumple;
    d.rearCrumple = sd.rearCrumple;
    d.leftDent = sd.leftDent;
    d.rightDent = sd.rightDent;
    d.frontLeftDent = sd.frontLeftDent;
    d.frontRightDent = sd.frontRightDent;
    d.rearLeftDent = sd.rearLeftDent;
    d.rearRightDent = sd.rearRightDent;
    d.windshieldCracked = sd.windshieldCracked;
    d.rearGlassCracked = sd.rearGlassCracked;
    d.hoodBuckled = sd.hoodBuckled;
    d.leftHeadlightBroken = sd.leftHeadlightBroken;
    d.rightHeadlightBroken = sd.rightHeadlightBroken;
    d.leftTaillightBroken = sd.leftTaillightBroken;
    d.rightTaillightBroken = sd.rightTaillightBroken;
    d.engineSmoking = sd.engineSmoking;
    d.underHoodSmolder = sd.underHoodSmolder;
    d.underHoodSteam = sd.underHoodSteam;
    d.underHoodSmoke = sd.underHoodSmoke;
    d.engineFire = sd.engineFire;
    d.fuelTankFire = sd.fuelTankFire;
    d.cabinFire = sd.cabinFire;
    d.fireOrigin = sd.fireOrigin;
    d.fireProgress = sd.fireProgress;
    d.fireIntensity = sd.fireIntensity;
    d.isFullyBurnt = sd.isFullyBurnt;
    d.frameBentAngle = sd.frameBentAngle;
    d.hoodRaisedAmount = sd.hoodRaisedAmount;
    d.bumperSagLeft = sd.bumperSagLeft;
    d.bumperSagRight = sd.bumperSagRight;
    d.hoodDetached = sd.hoodDetached;
    d.frontBumperDetached = sd.frontBumperDetached;
    d.rearBumperDetached = sd.rearBumperDetached;
    d.leftDoorDetached = sd.leftDoorDetached;
    d.rightDoorDetached = sd.rightDoorDetached;
    d.doorRLDetached = sd.doorRLDetached;
    d.doorRRDetached = sd.doorRRDetached;
    d.fenderFLDetached = sd.fenderFLDetached;
    d.fenderFRDetached = sd.fenderFRDetached;
    d.trunkDetached = sd.trunkDetached;
    d.doorFLAjar = sd.doorFLAjar;
    d.doorFRAjar = sd.doorFRAjar;
    d.doorRLAjar = sd.doorRLAjar;
    d.doorRRAjar = sd.doorRRAjar;
    d.scratches = sd.scratches;
    d.deformedVertices = sd.deformedVertices;
    if (sd.nodePositions && d.nodeBeam && d.nodeBeam.nodes.length === sd.nodePositions.length) {
      const nextNodes = nextSnap?.damage.nodePositions;
      for (let i = 0; i < sd.nodePositions.length; i++) {
        const cur = sd.nodePositions[i];
        const nxt = nextNodes && nextNodes.length === sd.nodePositions.length ? nextNodes[i] : cur;
        d.nodeBeam.nodes[i].x = lerp(cur.x, nxt.x, alpha);
        d.nodeBeam.nodes[i].y = lerp(cur.y, nxt.y, alpha);
      }
    }
    return veh;
  }

  public resolveActiveCameraSettings(
    timeSec: number,
    manualSettings: ReplayCameraSettings,
    marks: ReplayCameraMark[]
  ): ReplayCameraSettings {
    if (!marks || marks.length === 0) return manualSettings;
    let activeMark: ReplayCameraMark | null = null;
    for (let i = 0; i < marks.length; i++) {
      if (marks[i].timeSec <= timeSec) {
        if (!activeMark || marks[i].timeSec >= activeMark.timeSec) {
          activeMark = marks[i];
        }
      }
    }
    return activeMark ? activeMark.settings : manualSettings;
  }

  private computeCamera(
    timeSec: number,
    a: ReplayFrame,
    b: ReplayFrame,
    alpha: number,
    playerX: number,
    playerY: number,
    playerAngle: number,
    vehicles: Vehicle[],
    camSettings: ReplayCameraSettings
  ): Camera {
    const baseX = lerp(a.camera.x, b.camera.x, alpha);
    const baseY = lerp(a.camera.y, b.camera.y, alpha);
    const baseAngle = lerpAngle(a.camera.angle, b.camera.angle, alpha);
    const baseZoom = lerp(a.camera.zoom, b.camera.zoom, alpha);

    const playerVeh = a.player.currentVehicleId
      ? vehicles.find(v => v.id === a.player.currentVehicleId)
      : undefined;
    const subjectX = playerVeh ? playerVeh.x : playerX;
    const subjectY = playerVeh ? playerVeh.y : playerY;
    const subjectAngle = playerVeh ? playerVeh.angle : playerAngle;

    let x = baseX;
    let y = baseY;
    let angle = baseAngle;
    let zoom = baseZoom * Math.max(0.35, Math.min(2.5, camSettings.zoomOverride || 1));

    switch (camSettings.mode) {
      case 'follow_player': {
        x = subjectX;
        y = subjectY;
        angle = camSettings.rotateWithCar && playerVeh ? playerVeh.angle + Math.PI / 2 : 0;
        break;
      }
      case 'chase_car': {
        const targetVeh = playerVeh || vehicles[0];
        if (targetVeh) {
          const speedAbs = Math.abs(targetVeh.speed || 0);
          const lead = Math.min(130, speedAbs * 0.28);
          x = targetVeh.x + Math.cos(targetVeh.angle) * lead;
          y = targetVeh.y + Math.sin(targetVeh.angle) * lead;
          angle = camSettings.rotateWithCar ? targetVeh.angle + Math.PI / 2 : 0;
          zoom = (baseZoom * Math.max(0.35, Math.min(2.5, camSettings.zoomOverride || 1))) * (1 - Math.min(0.22, speedAbs / 2400));
        }
        break;
      }
      case 'cinematic_orbit': {
        const theta = timeSec * (camSettings.orbitSpeed || 0.35);
        const rad = camSettings.orbitRadius || 95;
        x = subjectX + Math.cos(theta) * rad * 0.45;
        y = subjectY + Math.sin(theta) * rad * 0.45;
        angle = theta * 0.35;
        break;
      }
      case 'tripod_track': {
        x = camSettings.tripodX;
        y = camSettings.tripodY;
        angle = Math.atan2(subjectY - y, subjectX - x) + Math.PI / 2;
        if (!Number.isFinite(angle)) angle = 0;
        break;
      }
      case 'free': {
        x = camSettings.freeX;
        y = camSettings.freeY;
        zoom = Math.max(0.25, Math.min(3.0, camSettings.freeZoom || 0.9));
        angle = camSettings.freeAngle || 0;
        break;
      }
      case 'game':
      default:
        angle = baseAngle;
        void subjectAngle;
        break;
    }

    return {
      x,
      y,
      targetX: x,
      targetY: y,
      angle,
      targetAngle: angle,
      zoom,
      targetZoom: zoom,
      shakeTimer: camSettings.mode === 'game' ? lerp(a.camera.shakeTimer, b.camera.shakeTimer, alpha) : 0,
      shakeIntensity: camSettings.mode === 'game' ? lerp(a.camera.shakeIntensity, b.camera.shakeIntensity, alpha) : 0,
    };
  }

  /**
   * Renders one exact replay frame at `timeSec`.
   * If `forceUltra` is true, swaps global performanceConfig to full Ultra quality during the draw call
   * and restores the previous user config immediately afterward (never saving to localStorage).
   */
  public renderFrame(
    timeSec: number,
    camSettings: ReplayCameraSettings,
    cameraMarks: ReplayCameraMark[] = [],
    options: { forceUltra?: boolean } = {}
  ): HTMLCanvasElement {
    const forceUltra = options.forceUltra !== false;
    const prevPerfSnapshot: PerformanceConfig = { ...performanceConfig };

    if (forceUltra) {
      Object.assign(performanceConfig, DEFAULT_CONFIG, GRAPHICS_PRESETS.ultra, {
        renderScale: 1,
        hiDpi: this.renderDpr > 1,
        enableMinimap: false,
      });
    }

    try {
      const { a, b, alpha, idxA } = this.findBracketingFrames(timeSec);
      const effectiveCamSettings = this.resolveActiveCameraSettings(timeSec, camSettings, cameraMarks);

      // Visual animation clock synced strictly to replay timeline time
      setReplayVisualClockMs(this.recording.meta.baseClockMs + timeSec * 1000);

      // Interpolate Player
      const playerX = lerp(a.player.x, b.player.x, alpha);
      const playerY = lerp(a.player.y, b.player.y, alpha);
      const playerAngle = lerpAngle(a.player.angle, b.player.angle, alpha);
      const player: Player = {
        ...a.player,
        x: playerX,
        y: playerY,
        vx: lerp(a.player.vx, b.player.vx, alpha),
        vy: lerp(a.player.vy, b.player.vy, alpha),
        angle: playerAngle,
        speed: lerp(a.player.speed, b.player.speed, alpha),
        walkCycle: lerp(a.player.walkCycle, b.player.walkCycle, alpha),
        z: a.player.z !== undefined && b.player.z !== undefined ? lerp(a.player.z, b.player.z, alpha) : a.player.z,
        aimAngle: a.player.aimAngle !== undefined && b.player.aimAngle !== undefined
          ? lerpAngle(a.player.aimAngle, b.player.aimAngle, alpha)
          : a.player.aimAngle,
        needs: { health: 100, hunger: 100, thirst: 100, energy: 100, sleepiness: 0, fullness: 50, nausea: 0 },
        inventory: [],
        maxInventorySlots: 20,
        notifications: [],
      };

      // Interpolate Vehicles
      const nextVehMap = new Map<string, ReplayVehicleSnapshot>();
      for (let i = 0; i < b.vehicles.length; i++) {
        nextVehMap.set(b.vehicles[i].id, b.vehicles[i]);
      }
      const vehicles: Vehicle[] = [];
      for (let i = 0; i < a.vehicles.length; i++) {
        const va = a.vehicles[i];
        vehicles.push(this.buildVehicleFromSnapshot(va, nextVehMap.get(va.id), alpha));
      }

      // Interpolate Pedestrians
      const nextPedMap = new Map<string, Pedestrian>();
      for (let i = 0; i < b.pedestrians.length; i++) nextPedMap.set(b.pedestrians[i].id, b.pedestrians[i]);
      const pedestrians: Pedestrian[] = a.pedestrians.map(pa => {
        const pb = nextPedMap.get(pa.id);
        if (!pb) return pa;
        return {
          ...pa,
          x: lerp(pa.x, pb.x, alpha),
          y: lerp(pa.y, pb.y, alpha),
          angle: lerpAngle(pa.angle, pb.angle, alpha),
          walkCycle: lerp(pa.walkCycle, pb.walkCycle, alpha),
        };
      });

      // Interpolate Birds
      const nextBirdMap = new Map<string, Bird>();
      for (let i = 0; i < b.birds.length; i++) nextBirdMap.set(b.birds[i].id, b.birds[i]);
      const birds: Bird[] = a.birds.map(ba => {
        const bb = nextBirdMap.get(ba.id);
        if (!bb) return ba;
        return {
          ...ba,
          x: lerp(ba.x, bb.x, alpha),
          y: lerp(ba.y, bb.y, alpha),
          angle: lerpAngle(ba.angle, bb.angle, alpha),
          altitude: lerp(ba.altitude, bb.altitude, alpha),
          wingCycle: lerp(ba.wingCycle, bb.wingCycle, alpha),
        };
      });

      // Interpolate Animals
      const nextAnimalMap = new Map<string, Animal>();
      for (let i = 0; i < b.animals.length; i++) nextAnimalMap.set(b.animals[i].id, b.animals[i]);
      const animals: Animal[] = a.animals.map(aa => {
        const ab = nextAnimalMap.get(aa.id);
        if (!ab) return aa;
        return {
          ...aa,
          x: lerp(aa.x, ab.x, alpha),
          y: lerp(aa.y, ab.y, alpha),
          angle: lerpAngle(aa.angle, ab.angle, alpha),
          gaitPhase: lerp(aa.gaitPhase, ab.gaitPhase, alpha),
          tailPhase: lerp(aa.tailPhase, ab.tailPhase, alpha),
        };
      });

      // Interpolate Rolling Stock
      const nextTrainMap = new Map<string, RollingStockCar>();
      for (let i = 0; i < b.rollingStock.length; i++) nextTrainMap.set(b.rollingStock[i].id, b.rollingStock[i]);
      const rollingStock: RollingStockCar[] = a.rollingStock.map(ra => {
        const rb = nextTrainMap.get(ra.id);
        if (!rb) return ra;
        return {
          ...ra,
          x: lerp(ra.x, rb.x, alpha),
          y: lerp(ra.y, rb.y, alpha),
          angle: lerpAngle(ra.angle, rb.angle, alpha),
        };
      });

      // Apply intersection traffic light phases
      if (a.intersectionSignals.length > 0) {
        const sigMap = new Map(a.intersectionSignals.map(s => [s.id, s]));
        for (let i = 0; i < this.world.intersections.length; i++) {
          const inter = this.world.intersections[i];
          const snapSig = sigMap.get(inter.id);
          if (!snapSig) continue;
          inter.currentPhaseIndex = snapSig.phaseIndex;
          inter.phaseTimer = snapSig.phaseTimer;
          for (let j = 0; j < inter.stopLines.length && j < snapSig.stopLightStates.length; j++) {
            inter.stopLines[j].lightState = snapSig.stopLightStates[j];
          }
        }
      }

      const decals = this.getDecalsAtFrame(idxA);

      // Update dynamic world properties
      let timeDelta = b.timeHour - a.timeHour;
      while (timeDelta < -12) timeDelta += 24;
      while (timeDelta > 12) timeDelta -= 24;
      const timeHour = ((a.timeHour + timeDelta * alpha) % 24 + 24) % 24;

      const world = this.world;
      world.player = player;
      world.vehicles = vehicles;
      world.pedestrians = pedestrians;
      world.birds = birds;
      world.animals = animals;
      world.particles = a.particles;
      world.rollingStock = rollingStock;
      world.towingRopes = a.towingRopes;
      world.detachedParts = a.detachedParts;
      world.skidMarks = decals.skidMarks;
      world.stains = decals.stains;
      world.footprints = decals.footprints;
      world.bulletImpacts = decals.bulletImpacts;
      world.bladeSwaths = decals.bladeSwaths;
      world.puddles = decals.lastPuddles;
      world.litter = decals.lastLitter;
      world.weather = a.weather;
      world.previousWeather = a.previousWeather;
      world.weatherTransition = lerp(a.weatherTransition, b.weatherTransition, alpha);
      world.timeHour = timeHour;
      world.season = a.season;
      world.outsideTemp = a.outsideTemp;
      world.humidity = a.humidity;
      world.calendar = a.calendar;
      world.wind = a.wind;
      world.surfaceWetness = a.surfaceWetness;
      world.soilMoisture = a.soilMoisture;
      world.snowCover = a.snowCover;
      world.roadSnowCover = a.roadSnowCover;
      world.slushLevel = a.slushLevel;
      world.roadIceLevel = a.roadIceLevel;
      world.iceFreezeProgress = a.iceFreezeProgress;
      world.lightningFlashTimer = a.lightningFlashTimer;
      world.lightningStrike = a.lightningStrike;

      // Refresh dynamic spatial grids for culling
      this.vehGrid.clear();
      for (let i = 0; i < vehicles.length; i++) this.vehGrid.insert(vehicles[i]);
      this.pedGrid.clear();
      for (let i = 0; i < pedestrians.length; i++) this.pedGrid.insert(pedestrians[i]);

      const camera = this.computeCamera(timeSec, a, b, alpha, playerX, playerY, playerAngle, vehicles, effectiveCamSettings);

      const viewHalfDiag = ((Math.hypot(this.renderWidth, this.renderHeight) / (2 * camera.zoom)) + 160) * performanceConfig.drawDistance;
      const vpMargin = Math.min(viewHalfDiag, 3400);

      const vpBuildings = this.bldGrid.queryRect(
        camera.x - vpMargin,
        camera.y - vpMargin,
        vpMargin * 2,
        vpMargin * 2,
        this.scratchBuildings
      );
      const vpVehicles = capNearest(
        this.vehGrid.queryRect(camera.x - vpMargin, camera.y - vpMargin, vpMargin * 2, vpMargin * 2, this.scratchVehicles),
        performanceConfig.maxVisibleVehicles,
        camera.x,
        camera.y
      );
      const vpPedestrians = capNearest(
        this.pedGrid.queryRect(camera.x - vpMargin, camera.y - vpMargin, vpMargin * 2, vpMargin * 2, this.scratchPeds),
        performanceConfig.maxVisiblePedestrians,
        camera.x,
        camera.y
      );
      const vpTrees = capNearest(
        this.treeGrid.queryRect(camera.x - vpMargin, camera.y - vpMargin, vpMargin * 2, vpMargin * 2, this.scratchTrees),
        performanceConfig.maxVisibleTrees,
        camera.x,
        camera.y
      );
      const vpProps = capNearest(
        this.propGrid.queryRect(camera.x - vpMargin, camera.y - vpMargin, vpMargin * 2, vpMargin * 2, this.scratchProps),
        performanceConfig.maxVisibleProps,
        camera.x,
        camera.y
      );
      const vpSidewalks = this.swGrid.queryRect(
        camera.x - vpMargin,
        camera.y - vpMargin,
        vpMargin * 2,
        vpMargin * 2,
        this.scratchSidewalks
      );

      const remotePlayers: RemotePlayerState[] = a.remotePlayers || [];
      const speechBubbles = a.speechBubbles ? new Map<string, SpeechBubble>(a.speechBubbles) : undefined;

      this.renderer.render(
        world,
        player,
        camera,
        timeHour,
        world.weatherTransition ?? 1,
        vpBuildings,
        vpVehicles,
        vpPedestrians,
        vpTrees,
        vpProps,
        vpSidewalks,
        null,
        null,
        remotePlayers,
        speechBubbles,
        null
      );

      let postFxRendered = false;
      if (performanceConfig.enableGpuPostFx) {
        const fx = this.ensureGpuFx();
        if (fx) {
          const camRiver = getRiverWaterAt(camera.x, camera.y);
          const camShake = this.renderer.getActiveCameraShake();
          const windGust = world.wind?.gust ?? 1;
          const freezeProg = world.iceFreezeProgress ?? 0;
          postFxRendered = fx.render(
            {
              hour: timeHour,
              weather: world.weather,
              cameraAngle: camera.angle,
              cameraX: camera.x - camShake.x,
              cameraY: camera.y - camShake.y,
              cameraZoom: camera.zoom,
              isFreezing: freezeProg >= 0.5,
              freezeProgress: freezeProg,
              surfaceWetness: world.surfaceWetness ?? 0,
              soilMoisture: world.soilMoisture ?? 0,
              snowCover: world.snowCover ?? 0,
              roadSnowCover: world.roadSnowCover ?? 0,
              slushLevel: world.slushLevel ?? 0,
              roadIceLevel: world.roadIceLevel ?? 0,
              windVx: world.wind ? world.wind.vx * windGust : 14,
              windVy: world.wind ? world.wind.vy * windGust : 4,
              riverFlowVx: camRiver.currentVx,
              riverFlowVy: camRiver.currentVy,
              timeSec: (this.recording.meta.baseClockMs / 1000) + timeSec,
              dt: 1 / 24,
              sunrise: world.calendar?.sunriseHour,
              sunset: world.calendar?.sunsetHour,
              season: world.season,
              hasResidualWetness: (world.surfaceWetness ?? 0) > 0.05,
              lightmap: this.renderer.getFxLightmap(),
              lightColor: this.renderer.getFxLightColorMap(),
              materialMap: this.renderer.getFxMaterialMap(),
              fires: this.renderer.getActivePostFxFires(),
              wakes: a.wakes || [],
            },
            {
              bloom: performanceConfig.gpuBloom,
              bloomRadius: performanceConfig.gpuBloomRadius,
              grading: performanceConfig.gpuGrading,
              clarity: performanceConfig.gpuClarity,
              relief: performanceConfig.gpuRelief,
              sharpness: performanceConfig.gpuSharpness,
              vignette: performanceConfig.gpuVignette,
              grain: performanceConfig.gpuGrain,
              chromatic: performanceConfig.gpuChromatic,
              antiAlias: performanceConfig.gpuAntiAlias,
              bicubicUpscale: performanceConfig.gpuBicubicUpscale,
              gi: performanceConfig.gpuGi,
              wet: performanceConfig.gpuWet,
              waterShader: performanceConfig.gpuWaterShader,
              waterWakes: performanceConfig.gpuWaterWakes,
              heatShimmer: performanceConfig.gpuHeatShimmer,
              fireLighting: performanceConfig.gpuFireLighting,
              fogScattering: performanceConfig.gpuFogScattering,
              exposure: performanceConfig.gpuExposure,
              contrast: performanceConfig.gpuContrast,
              saturation: performanceConfig.gpuSaturation,
            }
          );
        }
      }

      // Composite final output (WebGL2 post-FX when active, or 2D fallback)
      const compCtx = this.compositeCtx;
      const bw = this.compositeCanvas.width;
      const bh = this.compositeCanvas.height;
      compCtx.clearRect(0, 0, bw, bh);
      compCtx.drawImage(postFxRendered ? this.canvasGpu : this.canvas2d, 0, 0, bw, bh);
      return this.compositeCanvas;
    } finally {
      setReplayVisualClockMs(null);
      if (forceUltra) {
        Object.assign(performanceConfig, prevPerfSnapshot);
      }
    }
  }

  public dispose(): void {
    setReplayVisualClockMs(null);
    if (this.gpuFx) {
      this.gpuFx.dispose();
      this.gpuFx = null;
    }
    this.vehicleInstancePool.clear();
  }
}
