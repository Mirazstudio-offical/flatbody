/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type {
  Camera,
  GameCalendarState,
  GameMode,
  GameWorld,
  Player,
  Vehicle,
  VehicleDamage,
  WeatherType,
} from './types';
import type { RemotePlayerState, SpeechBubble } from './onlineSystem';
import type { OsmMapConfig } from './osmMapGenerator';
import { getActivePostFxWaterWakes } from './riverSystem';
import type {
  ReplayFrame,
  ReplayIntersectionSignalSnapshot,
  ReplayMetadata,
  ReplayPlayerSnapshot,
  ReplayRecording,
  ReplayVehicleDamageSnapshot,
  ReplayVehicleSnapshot,
} from './replayTypes';

export const REPLAY_SAMPLE_FPS = 24;
const SAMPLE_INTERVAL_SEC = 1 / REPLAY_SAMPLE_FPS;
const MAX_RECORDING_SECONDS = 180; // 3 minutes soft cap per clip (~4320 frames)
const VEHICLE_CAPTURE_RADIUS = 2800;
const ENTITY_CAPTURE_RADIUS = 2400;

export interface ReplayRecorderSessionInfo {
  mapId: string;
  mapName: string;
  gameMode: GameMode;
  osmConfig?: OsmMapConfig | null;
}

function cloneDamageSnapshot(damage: VehicleDamage | undefined): ReplayVehicleDamageSnapshot {
  if (!damage) {
    return {
      frontCrumple: 0,
      rearCrumple: 0,
      leftDent: 0,
      rightDent: 0,
      frontLeftDent: 0,
      frontRightDent: 0,
      rearLeftDent: 0,
      rearRightDent: 0,
      windshieldCracked: false,
      rearGlassCracked: false,
      hoodBuckled: false,
      leftHeadlightBroken: false,
      rightHeadlightBroken: false,
      leftTaillightBroken: false,
      rightTaillightBroken: false,
      scratches: [],
    };
  }
  return {
    frontCrumple: damage.frontCrumple || 0,
    rearCrumple: damage.rearCrumple || 0,
    leftDent: damage.leftDent || 0,
    rightDent: damage.rightDent || 0,
    frontLeftDent: damage.frontLeftDent || 0,
    frontRightDent: damage.frontRightDent || 0,
    rearLeftDent: damage.rearLeftDent || 0,
    rearRightDent: damage.rearRightDent || 0,
    windshieldCracked: Boolean(damage.windshieldCracked),
    rearGlassCracked: Boolean(damage.rearGlassCracked),
    hoodBuckled: Boolean(damage.hoodBuckled),
    leftHeadlightBroken: Boolean(damage.leftHeadlightBroken),
    rightHeadlightBroken: Boolean(damage.rightHeadlightBroken),
    leftTaillightBroken: Boolean(damage.leftTaillightBroken),
    rightTaillightBroken: Boolean(damage.rightTaillightBroken),
    engineSmoking: damage.engineSmoking,
    underHoodSmolder: damage.underHoodSmolder,
    underHoodSteam: damage.underHoodSteam,
    underHoodSmoke: damage.underHoodSmoke,
    engineFire: damage.engineFire,
    fuelTankFire: damage.fuelTankFire,
    cabinFire: damage.cabinFire,
    fireOrigin: damage.fireOrigin,
    fireProgress: damage.fireProgress,
    fireIntensity: damage.fireIntensity,
    isFullyBurnt: damage.isFullyBurnt,
    frameBentAngle: damage.frameBentAngle,
    hoodRaisedAmount: damage.hoodRaisedAmount,
    bumperSagLeft: damage.bumperSagLeft,
    bumperSagRight: damage.bumperSagRight,
    hoodDetached: damage.hoodDetached,
    frontBumperDetached: damage.frontBumperDetached,
    rearBumperDetached: damage.rearBumperDetached,
    leftDoorDetached: damage.leftDoorDetached,
    rightDoorDetached: damage.rightDoorDetached,
    doorRLDetached: damage.doorRLDetached,
    doorRRDetached: damage.doorRRDetached,
    fenderFLDetached: damage.fenderFLDetached,
    fenderFRDetached: damage.fenderFRDetached,
    trunkDetached: damage.trunkDetached,
    doorFLAjar: damage.doorFLAjar,
    doorFRAjar: damage.doorFRAjar,
    doorRLAjar: damage.doorRLAjar,
    doorRRAjar: damage.doorRRAjar,
    scratches: Array.isArray(damage.scratches) ? damage.scratches.slice(0, 60).map(s => ({ ...s })) : [],
    deformedVertices: Array.isArray(damage.deformedVertices)
      ? damage.deformedVertices.map(v => ({ ...v }))
      : undefined,
    nodePositions: damage.nodeBeam?.nodes
      ? damage.nodeBeam.nodes.map(n => ({ x: Math.round(n.x * 10) / 10, y: Math.round(n.y * 10) / 10 }))
      : undefined,
  };
}

function snapshotVehicle(v: Vehicle): ReplayVehicleSnapshot {
  return {
    id: v.id,
    type: v.type,
    nameRu: v.nameRu,
    licensePlate: v.licensePlate,
    x: v.x,
    y: v.y,
    vx: v.vx || 0,
    vy: v.vy || 0,
    angle: v.angle || 0,
    steerAngle: v.steerAngle || 0,
    speed: v.speed || 0,
    angularVelocity: v.angularVelocity || 0,
    isDrifting: Boolean(v.isDrifting),
    driftFactor: v.driftFactor || 0,
    width: v.width,
    length: v.length,
    wheelBase: v.wheelBase,
    frameId: v.frameId,
    bodyId: v.bodyId,
    roofLightbarId: v.roofLightbarId,
    liveryId: v.liveryId,
    frontAttachmentId: v.frontAttachmentId,
    rearAttachmentId: v.rearAttachmentId,
    color: v.color,
    roofColor: v.roofColor,
    dumpColor: v.dumpColor,
    headlightsOn: Boolean(v.headlightsOn),
    headlightMode: v.headlightMode || 'off',
    highBeamFlash: v.highBeamFlash,
    positionLightsOn: v.positionLightsOn,
    frontFogLightsOn: v.frontFogLightsOn,
    rearFogLightsOn: v.rearFogLightsOn,
    roadTrainLightsOn: v.roadTrainLightsOn,
    brakeLightsOn: Boolean(v.brakeLightsOn),
    isBrakeLocked: v.isBrakeLocked,
    isReversing: v.isReversing,
    turnSignal: v.turnSignal || 'none',
    turnSignalTimer: v.turnSignalTimer || 0,
    sirenOn: (v as unknown as { sirenOn?: boolean }).sirenOn,
    sirenPhase: (v as unknown as { sirenPhase?: number }).sirenPhase,
    lightbarActive: (v as unknown as { lightbarActive?: boolean }).lightbarActive,
    rpm: v.engineState?.engineRPM,
    engineRunning: v.engineState?.engineRunning,
    isPlayerControlled: Boolean((v as unknown as { isPlayerControlled?: boolean }).isPlayerControlled),
    windowOpen: v.windowOpen,
    hoodOpen: (v as unknown as { hoodOpen?: boolean }).hoodOpen,
    trunkOpen: (v as unknown as { trunkOpen?: boolean }).trunkOpen,
    cabTilted: (v as unknown as { cabTilted?: boolean }).cabTilted,
    trailerId: (v as unknown as { trailerId?: string | null }).trailerId,
    towingId: (v as unknown as { towingId?: string | null }).towingId,
    dumpAngle: (v as unknown as { dumpAngle?: number }).dumpAngle,
    craneAngle: (v as unknown as { craneAngle?: number }).craneAngle,
    craneBoomExtension: (v as unknown as { craneBoomExtension?: number }).craneBoomExtension,
    bladeHeight: (v as unknown as { bladeHeight?: number }).bladeHeight,
    bladeAngle: (v as unknown as { bladeAngle?: number }).bladeAngle,
    brushActive: (v as unknown as { brushActive?: boolean }).brushActive,
    brushSpinPhase: (v as unknown as { brushSpinPhase?: number }).brushSpinPhase,
    wheelSpinPhase: (v as unknown as { wheelSpinPhase?: number }).wheelSpinPhase,
    damage: cloneDamageSnapshot(v.damage),
  };
}

function snapshotPlayer(p: Player): ReplayPlayerSnapshot {
  return {
    x: p.x,
    y: p.y,
    vx: p.vx || 0,
    vy: p.vy || 0,
    angle: p.angle || 0,
    speed: p.speed || 0,
    isInVehicle: Boolean(p.isInVehicle),
    currentVehicleId: p.currentVehicleId || null,
    vehicleId: p.vehicleId,
    craneOperatorActive: p.craneOperatorActive,
    walkCycle: p.walkCycle || 0,
    skinColor: p.skinColor,
    shirtColor: p.shirtColor,
    pantsColor: p.pantsColor,
    hairColor: p.hairColor,
    isInsideBuilding: p.isInsideBuilding,
    insideBuildingId: p.insideBuildingId,
    currentFloor: p.currentFloor,
    isInsideApartment: p.isInsideApartment,
    insideApartmentId: p.insideApartmentId,
    insideEntranceNumber: p.insideEntranceNumber,
    insideCarId: p.insideCarId,
    carLocalX: p.carLocalX,
    carLocalY: p.carLocalY,
    insideBusId: p.insideBusId,
    busLocalX: p.busLocalX,
    busLocalY: p.busLocalY,
    sittingState: p.sittingState ? { ...p.sittingState } : p.sittingState,
    isFlying: p.isFlying,
    isDashing: p.isDashing,
    z: p.z,
    vz: p.vz,
    isJumping: p.isJumping,
    landingImpact: p.landingImpact,
    aimAngle: p.aimAngle,
    flashlightOn: p.flashlightOn,
    phoneFlashlightOn: p.phoneFlashlightOn,
    actionAnim: p.actionAnim ? { ...p.actionAnim } : null,
    isSwimming: p.isSwimming,
    isWading: p.isWading,
    waterDepth: p.waterDepth,
    swimStrokePhase: p.swimStrokePhase,
    equippedClothing: structuredCloneSafe(p.equippedClothing || {}),
    name: p.name,
    heldItemId: p.heldItemId,
    leftHandItem: p.leftHandItem ? structuredCloneSafe(p.leftHandItem) : null,
    rightHandItem: p.rightHandItem ? structuredCloneSafe(p.rightHandItem) : null,
    activeHand: p.activeHand,
  };
}

function structuredCloneSafe<T>(val: T): T {
  try {
    return structuredClone(val);
  } catch {
    return JSON.parse(JSON.stringify(val)) as T;
  }
}

export class ReplayRecorder {
  private active = false;
  private frames: ReplayFrame[] = [];
  private elapsedSec = 0;
  private nextSampleSec = 0;
  private baseClockMs = Date.now();
  private startedAt = Date.now();
  private sessionInfo: ReplayRecorderSessionInfo;
  private vehicleLabel = '';

  private prevSkidCount = 0;
  private prevStainCount = 0;
  private prevFootprintCount = 0;
  private prevImpactCount = 0;
  private prevSwathCount = 0;
  private lastSkidTail: unknown = null;
  private lastStainTail: unknown = null;
  private lastFootTail: unknown = null;
  private lastImpactTail: unknown = null;
  private lastSwathTail: unknown = null;

  constructor(sessionInfo: ReplayRecorderSessionInfo) {
    this.sessionInfo = sessionInfo;
  }

  public isRecording(): boolean {
    return this.active;
  }

  public getElapsedSec(): number {
    return this.elapsedSec;
  }

  public getFrameCount(): number {
    return this.frames.length;
  }

  public start(sessionInfo: ReplayRecorderSessionInfo, world: GameWorld, player: Player): void {
    this.sessionInfo = sessionInfo;
    this.active = true;
    this.frames = [];
    this.elapsedSec = 0;
    this.nextSampleSec = 0;
    this.startedAt = Date.now();
    this.baseClockMs = Date.now();

    const curVeh = player.isInVehicle && player.currentVehicleId
      ? world.vehicles.find(v => v.id === player.currentVehicleId)
      : undefined;
    this.vehicleLabel = curVeh?.nameRu || (player.isInVehicle ? curVeh?.type || 'Авто' : 'Пешком');

    this.prevSkidCount = 0;
    this.prevStainCount = 0;
    this.prevFootprintCount = 0;
    this.prevImpactCount = 0;
    this.prevSwathCount = 0;
    this.lastSkidTail = null;
    this.lastStainTail = null;
    this.lastFootTail = null;
    this.lastImpactTail = null;
    this.lastSwathTail = null;
  }

  public recordStep(
    dt: number,
    world: GameWorld,
    player: Player,
    camera: Camera,
    timeHour: number,
    weather: WeatherType,
    previousWeather: WeatherType | undefined,
    weatherTransition: number,
    calendar: GameCalendarState | undefined,
    remotePlayers: RemotePlayerState[] = [],
    speechBubbles?: Map<string, SpeechBubble>
  ): boolean {
    if (!this.active) return false;

    this.elapsedSec += Math.max(0, Math.min(dt, 0.1));
    if (this.elapsedSec > MAX_RECORDING_SECONDS) {
      return false;
    }
    if (this.frames.length > 0 && this.elapsedSec < this.nextSampleSec) {
      return true;
    }
    while (this.nextSampleSec <= this.elapsedSec) {
      this.nextSampleSec += SAMPLE_INTERVAL_SEC;
    }

    if (!this.vehicleLabel && player.isInVehicle && player.currentVehicleId) {
      const curVeh = world.vehicles.find(v => v.id === player.currentVehicleId);
      if (curVeh) this.vehicleLabel = curVeh.nameRu || curVeh.type;
    }

    const cx = camera.x;
    const cy = camera.y;
    const vehR2 = VEHICLE_CAPTURE_RADIUS * VEHICLE_CAPTURE_RADIUS;
    const entR2 = ENTITY_CAPTURE_RADIUS * ENTITY_CAPTURE_RADIUS;

    const vehicles: ReplayVehicleSnapshot[] = [];
    for (let i = 0; i < world.vehicles.length; i++) {
      const v = world.vehicles[i];
      const dx = v.x - cx;
      const dy = v.y - cy;
      if (dx * dx + dy * dy <= vehR2 || v.id === player.currentVehicleId) {
        vehicles.push(snapshotVehicle(v));
      }
    }

    const pedestrians = world.pedestrians
      .filter(p => {
        const dx = p.x - cx;
        const dy = p.y - cy;
        return dx * dx + dy * dy <= entR2;
      })
      .map(p => ({
        ...p,
        routeWaypoints: [],
        greetedIds: undefined,
      }));

    const birds = world.birds
      .filter(b => {
        const dx = b.x - cx;
        const dy = b.y - cy;
        return dx * dx + dy * dy <= entR2;
      })
      .map(b => ({ ...b }));

    const animals = (world.animals || [])
      .filter(a => {
        const dx = a.x - cx;
        const dy = a.y - cy;
        return dx * dx + dy * dy <= entR2;
      })
      .map(a => ({ ...a, coat: { ...a.coat } }));

    const particles = world.particles
      .filter(pt => {
        const dx = pt.x - cx;
        const dy = pt.y - cy;
        return dx * dx + dy * dy <= entR2;
      })
      .slice(-450)
      .map(pt => ({ ...pt }));

    const rollingStock = (world.rollingStock || []).map(c => ({ ...c }));
    const towingRopes = (world.towingRopes || []).map(r => ({
      ...r,
      segments: r.segments.map(s => ({ ...s })),
    }));
    const detachedParts = (world.detachedParts || []).map(d => ({ ...d }));

    const intersectionSignals: ReplayIntersectionSignalSnapshot[] = [];
    for (let i = 0; i < world.intersections.length; i++) {
      const inter = world.intersections[i];
      if (!inter.hasLights) continue;
      intersectionSignals.push({
        id: inter.id,
        phaseIndex: inter.currentPhaseIndex,
        phaseTimer: inter.phaseTimer,
        stopLightStates: inter.stopLines.map(sl => sl.lightState),
      });
    }

    const isFirstFrame = this.frames.length === 0;
    const puddles = isFirstFrame || this.frames.length % 72 === 0
      ? world.puddles.slice(0, 600).map(p => ({ ...p }))
      : undefined;
    const litter = isFirstFrame
      ? world.litter.slice(0, 250).map(l => ({ ...l }))
      : undefined;

    // Delta tracking for append-mostly decals
    const skids = world.skidMarks || [];
    let skidMarksAdded: typeof skids | undefined;
    if (isFirstFrame) {
      skidMarksAdded = skids.slice(-1200).map(s => ({ ...s }));
    } else if (skids.length > 0) {
      if (this.lastSkidTail && skids[Math.min(this.prevSkidCount - 1, skids.length - 1)] === this.lastSkidTail && skids.length > this.prevSkidCount) {
        skidMarksAdded = skids.slice(this.prevSkidCount).map(s => ({ ...s }));
      } else {
        const idx = this.lastSkidTail ? skids.lastIndexOf(this.lastSkidTail as typeof skids[number]) : -1;
        if (idx >= 0 && idx < skids.length - 1) {
          skidMarksAdded = skids.slice(idx + 1).map(s => ({ ...s }));
        }
      }
    }
    this.prevSkidCount = skids.length;
    this.lastSkidTail = skids.length > 0 ? skids[skids.length - 1] : null;

    const stains = world.stains || [];
    let stainsAdded: typeof stains | undefined;
    if (isFirstFrame) {
      stainsAdded = stains.slice(-600).map(s => ({ ...s }));
    } else if (stains.length > 0) {
      const idx = this.lastStainTail ? stains.lastIndexOf(this.lastStainTail as typeof stains[number]) : -1;
      if (idx >= 0 && idx < stains.length - 1) {
        stainsAdded = stains.slice(idx + 1).map(s => ({ ...s }));
      }
    }
    this.prevStainCount = stains.length;
    this.lastStainTail = stains.length > 0 ? stains[stains.length - 1] : null;

    const foots = world.footprints || [];
    let footprintsAdded: typeof foots | undefined;
    if (isFirstFrame) {
      footprintsAdded = foots.slice(-400).map(f => ({ ...f }));
    } else if (foots.length > 0) {
      const idx = this.lastFootTail ? foots.lastIndexOf(this.lastFootTail as typeof foots[number]) : -1;
      if (idx >= 0 && idx < foots.length - 1) {
        footprintsAdded = foots.slice(idx + 1).map(f => ({ ...f }));
      }
    }
    this.prevFootprintCount = foots.length;
    this.lastFootTail = foots.length > 0 ? foots[foots.length - 1] : null;

    const impacts = world.bulletImpacts || [];
    let bulletImpactsAdded: typeof impacts | undefined;
    if (isFirstFrame) {
      bulletImpactsAdded = impacts.slice(-200).map(b => ({ ...b }));
    } else if (impacts.length > 0) {
      const idx = this.lastImpactTail ? impacts.lastIndexOf(this.lastImpactTail as typeof impacts[number]) : -1;
      if (idx >= 0 && idx < impacts.length - 1) {
        bulletImpactsAdded = impacts.slice(idx + 1).map(b => ({ ...b }));
      }
    }
    this.prevImpactCount = impacts.length;
    this.lastImpactTail = impacts.length > 0 ? impacts[impacts.length - 1] : null;

    const swaths = world.bladeSwaths || [];
    let bladeSwathsAdded: typeof swaths | undefined;
    if (isFirstFrame) {
      bladeSwathsAdded = swaths.slice(-400).map(s => ({ ...s }));
    } else if (swaths.length > 0) {
      const idx = this.lastSwathTail ? swaths.lastIndexOf(this.lastSwathTail as typeof swaths[number]) : -1;
      if (idx >= 0 && idx < swaths.length - 1) {
        bladeSwathsAdded = swaths.slice(idx + 1).map(s => ({ ...s }));
      }
    }
    this.prevSwathCount = swaths.length;
    this.lastSwathTail = swaths.length > 0 ? swaths[swaths.length - 1] : null;

    const wakes = getActivePostFxWaterWakes(cx, cy, 32).map(w => ({ ...w }));

    const frame: ReplayFrame = {
      t: Math.round(this.elapsedSec * 1000) / 1000,
      timeHour,
      weather,
      previousWeather,
      weatherTransition,
      season: calendar?.season ?? world.season,
      outsideTemp: world.outsideTemp,
      humidity: world.humidity,
      calendar: calendar ? { ...calendar } : undefined,
      wind: world.wind ? { ...world.wind } : undefined,
      surfaceWetness: world.surfaceWetness,
      soilMoisture: world.soilMoisture,
      snowCover: world.snowCover,
      roadSnowCover: world.roadSnowCover,
      slushLevel: world.slushLevel,
      roadIceLevel: world.roadIceLevel,
      iceFreezeProgress: world.iceFreezeProgress,
      lightningFlashTimer: world.lightningFlashTimer,
      lightningStrike: world.lightningStrike ? { ...world.lightningStrike } : null,
      camera: {
        x: camera.x,
        y: camera.y,
        angle: camera.angle,
        zoom: camera.zoom,
        shakeTimer: camera.shakeTimer,
        shakeIntensity: camera.shakeIntensity,
      },
      player: snapshotPlayer(player),
      vehicles,
      pedestrians,
      birds,
      animals,
      particles,
      rollingStock,
      towingRopes,
      detachedParts,
      intersectionSignals,
      remotePlayers: remotePlayers.length > 0 ? remotePlayers.map(r => structuredCloneSafe(r)) : undefined,
      speechBubbles: speechBubbles && speechBubbles.size > 0
        ? Array.from(speechBubbles.entries()).map(([k, b]) => [k, { ...b }])
        : undefined,
      wakes: wakes.length > 0 ? wakes : undefined,
      puddles,
      litter,
      skidMarksAdded: skidMarksAdded && skidMarksAdded.length > 0 ? skidMarksAdded : undefined,
      stainsAdded: stainsAdded && stainsAdded.length > 0 ? stainsAdded : undefined,
      footprintsAdded: footprintsAdded && footprintsAdded.length > 0 ? footprintsAdded : undefined,
      bulletImpactsAdded: bulletImpactsAdded && bulletImpactsAdded.length > 0 ? bulletImpactsAdded : undefined,
      bladeSwathsAdded: bladeSwathsAdded && bladeSwathsAdded.length > 0 ? bladeSwathsAdded : undefined,
    };

    this.frames.push(frame);
    return true;
  }

  public stop(thumbnailDataUrl?: string): ReplayRecording | null {
    this.active = false;
    if (this.frames.length < 2) {
      this.frames = [];
      return null;
    }

    const nowDate = new Date(this.startedAt);
    const pad = (n: number) => String(n).padStart(2, '0');
    const titleDate = `${pad(nowDate.getDate())}.${pad(nowDate.getMonth() + 1)} ${pad(nowDate.getHours())}:${pad(nowDate.getMinutes())}`;
    const title = `${this.sessionInfo.mapName || 'Запись'} · ${titleDate}`;

    const durationSec = Math.max(0.1, this.frames[this.frames.length - 1].t - this.frames[0].t);

    const meta: ReplayMetadata = {
      id: `rep_${this.startedAt}_${Math.random().toString(36).slice(2, 7)}`,
      title,
      createdAt: this.startedAt,
      durationSec,
      frameCount: this.frames.length,
      sampleFps: REPLAY_SAMPLE_FPS,
      mapId: this.sessionInfo.mapId,
      mapName: this.sessionInfo.mapName,
      gameMode: this.sessionInfo.gameMode,
      osmConfig: this.sessionInfo.osmConfig ?? null,
      vehicleLabel: this.vehicleLabel || undefined,
      thumbnailDataUrl,
      baseClockMs: this.baseClockMs,
    };

    const rec: ReplayRecording = {
      meta,
      frames: this.frames,
    };
    this.frames = [];
    return rec;
  }

  public cancel(): void {
    this.active = false;
    this.frames = [];
  }
}
