import type { Building } from './types';

export const ACOUSTIC_PX_PER_M = 16.0;

export type AcousticEnvPreset = 'open' | 'forest' | 'urban' | 'indoor';

export interface AcousticListenerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  cameraAngle: number;
  zoom: number;
  tempC: number;
  humidity: number;       // 0..1
  rainWeight: number;     // 0..1
  snowWeight: number;     // 0..1
  blizzardWeight: number; // 0..1
  isInsideBuilding: boolean;
  insideBuildingId?: string | number | null;
  vehicleId?: string | null; // Vehicle the listener rides in, null on foot
  vehicleCabinEnclosure: number; // 0 = foot/bike/convertible, 0.4 = open window/missing glass, 0.8 = closed cabin
  forestDensity: number;  // 0..1
  urbanDensity: number;   // 0..1
  buildings: readonly Building[];
}

export interface SpatialSolveOpts {
  vx?: number;
  vy?: number;
  refDistM?: number;      // Distance where source begins decaying (default 6m)
  maxDistM?: number;      // Maximum audible distance (default 140m)
  rolloff?: number;       // Spreading exponent (default 1.35)
  stereoSpreadM?: number; // Near-field stereo center blend radius (default 3.2m)
  enableDelay?: boolean;  // Apply speed-of-sound propagation delay
  enableDoppler?: boolean;
  enableOcclusion?: boolean;
  ignoreCabinFilter?: boolean; // True for player's own cabin-coupled sounds
  airAbsorptionScale?: number;
}

export interface SpatialAcousticsResult {
  distPx: number;
  distM: number;
  gain: number;           // Combined distance * occlusion * cabin * zoom gain
  distanceGain: number;
  occlusionGain: number;
  pan: number;            // -1 (left) .. +1 (right) aligned with screen camera
  lowpassHz: number;      // Combined air absorption + wall occlusion + cabin filter
  delaySec: number;       // Speed-of-sound arrival delay
  dopplerRate: number;    // PlaybackRate multiplier from radial relative velocity
  reverbSend: number;     // 0..1 wet send multiplier (increases when occluded/distant)
  occludingWalls: number;
  audible: boolean;
}

export function clampVal(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

/** Speed of sound in dry/humid air: c ≈ 331.3 + 0.606 * T_C */
export function getSpeedOfSound(tempC: number): number {
  return 331.3 + 0.606 * clampVal(tempC, -45, 48);
}

const OPEN_NON_WALL_BUILDINGS = new Set([
  'gas_station_canopy',
  'gas_station_island',
  'railway_platform',
  'park_monument',
  'garage_ramp',
]);

/**
 * Fast 2D segment vs Building AABB intersection test.
 * Buildings in this world use top-left (b.x, b.y) with width and height.
 */
function segmentIntersectsBuilding(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  b: Building
): boolean {
  if (OPEN_NON_WALL_BUILDINGS.has(b.type)) return false;

  const minX = b.x;
  const minY = b.y;
  const maxX = b.x + (b.width || 120);
  const maxY = b.y + (b.height || 120);

  // Quick bounding box rejection
  if (maxX < (ax < bx ? ax : bx) || minX > (ax > bx ? ax : bx)) return false;
  if (maxY < (ay < by ? ay : by) || minY > (ay > by ? ay : by)) return false;

  let tMin = 0.0;
  let tMax = 1.0;
  const dx = bx - ax;
  const dy = by - ay;

  if (Math.abs(dx) < 1e-6) {
    if (ax < minX || ax > maxX) return false;
  } else {
    const inv = 1 / dx;
    let t1 = (minX - ax) * inv;
    let t2 = (maxX - ax) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return false;
  }

  if (Math.abs(dy) < 1e-6) {
    if (ay < minY || ay > maxY) return false;
  } else {
    const inv = 1 / dy;
    let t1 = (minY - ay) * inv;
    let t2 = (maxY - ay) * inv;
    if (t1 > t2) { const tmp = t1; t1 = t2; t2 = tmp; }
    if (t1 > tMin) tMin = t1;
    if (t2 < tMax) tMax = t2;
    if (tMin > tMax) return false;
  }

  return tMin < tMax;
}

export class AcousticPhysicsEngine {
  public listener: AcousticListenerState = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    cameraAngle: 0,
    zoom: 1,
    tempC: 16,
    humidity: 0.45,
    rainWeight: 0,
    snowWeight: 0,
    blizzardWeight: 0,
    isInsideBuilding: false,
    insideBuildingId: null,
    vehicleId: null,
    vehicleCabinEnclosure: 0,
    forestDensity: 0,
    urbanDensity: 0,
    buildings: [],
  };

  public updateListener(next: Partial<AcousticListenerState>) {
    Object.assign(this.listener, next);
  }

  public getEnvironmentMix(): {
    open: number;
    forest: number;
    urban: number;
    indoor: number;
  } {
    const l = this.listener;
    if (l.isInsideBuilding) {
      return { open: 0.04, forest: 0, urban: 0.08, indoor: 0.88 };
    }
    const u = clampVal(l.urbanDensity, 0, 1);
    const f = clampVal(l.forestDensity * (1 - u * 0.6), 0, 1);
    const o = Math.max(0.1, 1 - Math.min(0.9, u * 0.8 + f * 0.75));
    const sum = o + f + u;
    return {
      open: o / sum,
      forest: f / sum,
      urban: u / sum,
      indoor: 0,
    };
  }

  public solvePoint(srcX: number, srcY: number, opts: SpatialSolveOpts = {}): SpatialAcousticsResult {
    const l = this.listener;
    const dx = srcX - l.x;
    const dy = srcY - l.y;
    const distPx = Math.hypot(dx, dy);
    const distM = distPx / ACOUSTIC_PX_PER_M;

    const refDistM = opts.refDistM ?? 6.0;
    const maxDistM = opts.maxDistM ?? 140.0;
    const rolloff = opts.rolloff ?? 1.32;
    const stereoSpreadPx = (opts.stereoSpreadM ?? 3.2) * ACOUSTIC_PX_PER_M;

    if (distM >= maxDistM) {
      return {
        distPx,
        distM,
        gain: 0,
        distanceGain: 0,
        occlusionGain: 0,
        pan: 0,
        lowpassHz: 700,
        delaySec: 0,
        dopplerRate: 1,
        reverbSend: 0.5,
        occludingWalls: 0,
        audible: false,
      };
    }

    // 1. Inverse-power spreading with smooth cosine tail rolloff in final 28% of maxDistM
    let distanceGain = 1 / (1 + Math.pow(distM / Math.max(0.5, refDistM), rolloff));
    const fadeStartM = maxDistM * 0.72;
    if (distM > fadeStartM) {
      const t = clampVal((distM - fadeStartM) / (maxDistM - fadeStartM), 0, 1);
      distanceGain *= 0.5 * (1 + Math.cos(t * Math.PI));
    }

    // Subtle acoustic zoom presence when camera zooms in/out
    const zoomPresence = clampVal(0.9 + 0.1 * (l.zoom || 1), 0.78, 1.12);
    distanceGain *= zoomPresence;

    // 2. Screen-aligned stereo azimuth panning (matching renderer.ts rotate(-angle - PI/2))
    // Right ear vector in world space = (-sin(cameraAngle), cos(cameraAngle))
    const rightX = -Math.sin(l.cameraAngle);
    const rightY = Math.cos(l.cameraAngle);
    const rightProj = dx * rightX + dy * rightY;
    const pan = clampVal(rightProj / Math.hypot(distPx, stereoSpreadPx), -1, 1);

    // 3. Speed-of-sound propagation delay (c = 331.3 + 0.606 * T)
    const c = getSpeedOfSound(l.tempC);
    const delaySec = opts.enableDelay === false ? 0 : clampVal(distM / c, 0, 2.2);

    // 4. Doppler pitch ratio from relative radial velocity
    let dopplerRate = 1.0;
    if (opts.enableDoppler !== false && distPx > 4) {
      const ux = (l.x - srcX) / distPx; // unit vector source -> listener
      const uy = (l.y - srcY) / distPx;
      const svxM = (opts.vx || 0) / ACOUSTIC_PX_PER_M;
      const svyM = (opts.vy || 0) / ACOUSTIC_PX_PER_M;
      const lvxM = (l.vx || 0) / ACOUSTIC_PX_PER_M;
      const lvyM = (l.vy || 0) / ACOUSTIC_PX_PER_M;
      const vSrcToward = svxM * ux + svyM * uy;
      const vLisToward = -(lvxM * ux + lvyM * uy);
      const denom = Math.max(40, c - clampVal(vSrcToward, -80, 120));
      const num = Math.max(40, c + clampVal(vLisToward, -80, 120));
      dopplerRate = clampVal(num / denom, 0.72, 1.38);
    }

    // 5. Atmospheric air absorption (ISO-style HF rolloff with distance, rain, and snow)
    const airScale = opts.airAbsorptionScale ?? 1.0;
    const weatherDamp = 1 + l.rainWeight * 0.35 + l.snowWeight * 0.55 + l.blizzardWeight * 0.45 + l.humidity * 0.15;
    let lowpassHz = 20500 * Math.exp(-0.0115 * distM * weatherDamp * airScale);
    lowpassHz = clampVal(lowpassHz, 820, 20500);

    // 6. Line-of-sight building occlusion (2D rotated OBB ray test)
    let occludingWalls = 0;
    let occlusionGain = 1.0;
    if (opts.enableOcclusion !== false && distM > 2.5 && l.buildings.length > 0) {
      const maxCheck = Math.min(28, l.buildings.length);
      for (let i = 0; i < maxCheck; i++) {
        const b = l.buildings[i];
        if (!b || b.id === l.insideBuildingId) continue;
        if (segmentIntersectsBuilding(srcX, srcY, l.x, l.y, b)) {
          occludingWalls++;
          if (occludingWalls >= 3) break;
        }
      }
      if (occludingWalls > 0) {
        occlusionGain *= Math.pow(0.42, occludingWalls);
        lowpassHz = Math.min(lowpassHz, Math.max(420, 1650 / occludingWalls));
      }
    }

    // 7. Listener enclosure filtering (vehicle cabin / indoor building transmission)
    let cabinAtten = 1.0;
    if (!opts.ignoreCabinFilter) {
      if (l.isInsideBuilding) {
        cabinAtten *= 0.38;
        lowpassHz = Math.min(lowpassHz, 720);
      } else if (l.vehicleCabinEnclosure > 0.05) {
        const enc = clampVal(l.vehicleCabinEnclosure, 0, 1);
        cabinAtten *= 1 - enc * 0.48;
        const cabinCutoff = 18000 * Math.pow(0.055, enc); // ~1000 Hz when enc=1, ~3800 Hz when enc=0.55
        lowpassHz = Math.min(lowpassHz, cabinCutoff);
      }
    }

    // Snow surface acoustic absorption slightly softens reflections & crispness
    if (l.snowWeight > 0.25 && !l.isInsideBuilding) {
      lowpassHz = Math.min(lowpassHz, 16500 - l.snowWeight * 3200);
    }

    const gain = distanceGain * occlusionGain * cabinAtten;
    const reverbSend = clampVal(
      0.16 + Math.min(0.45, distM / 120) * 0.45 + occludingWalls * 0.14 - (l.snowWeight * 0.12),
      0.04,
      0.85
    );

    return {
      distPx,
      distM,
      gain,
      distanceGain,
      occlusionGain,
      pan,
      lowpassHz,
      delaySec,
      dopplerRate,
      reverbSend,
      occludingWalls,
      audible: gain > 0.0025,
    };
  }
}

/**
 * Generates physically modeled stereo Convolution Impulse Responses for real acoustic spaces:
 * - open: wide outdoor field with faint single ground reflection & natural air decay
 * - forest: dense diffuse scattering off tree trunks & needles (warm, zero harsh metallic echo)
 * - urban: distinct early slap-echoes off concrete building facades + street canyon tail
 * - indoor: short bright small-room modal decay
 */
export function createAcousticIR(ctx: AudioContext, preset: AcousticEnvPreset): AudioBuffer {
  const sr = ctx.sampleRate;
  let duration = 0.55;
  let decayPower = 3.2;
  let dampingHz = 5500;
  let earlyReflections: Array<{ delayMs: number; gain: number; pan: number }> = [];

  if (preset === 'open') {
    duration = 0.45;
    decayPower = 4.2;
    dampingHz = 4200;
    earlyReflections = [
      { delayMs: 14, gain: 0.22, pan: -0.3 },
      { delayMs: 29, gain: 0.14, pan: 0.35 },
      { delayMs: 58, gain: 0.08, pan: -0.15 },
    ];
  } else if (preset === 'forest') {
    duration = 0.95;
    decayPower = 2.6;
    dampingHz = 3100;
    earlyReflections = [
      { delayMs: 19, gain: 0.26, pan: -0.55 },
      { delayMs: 31, gain: 0.22, pan: 0.6 },
      { delayMs: 47, gain: 0.19, pan: -0.2 },
      { delayMs: 68, gain: 0.15, pan: 0.45 },
      { delayMs: 95, gain: 0.11, pan: -0.7 },
    ];
  } else if (preset === 'urban') {
    duration = 1.45;
    decayPower = 2.2;
    dampingHz = 6800;
    earlyReflections = [
      { delayMs: 24, gain: 0.42, pan: -0.75 },
      { delayMs: 41, gain: 0.36, pan: 0.72 },
      { delayMs: 73, gain: 0.28, pan: -0.45 },
      { delayMs: 112, gain: 0.21, pan: 0.55 },
      { delayMs: 165, gain: 0.14, pan: -0.25 },
    ];
  } else {
    // indoor
    duration = 0.52;
    decayPower = 3.0;
    dampingHz = 4800;
    earlyReflections = [
      { delayMs: 5, gain: 0.52, pan: -0.65 },
      { delayMs: 9, gain: 0.48, pan: 0.65 },
      { delayMs: 15, gain: 0.34, pan: -0.35 },
      { delayMs: 23, gain: 0.24, pan: 0.4 },
      { delayMs: 34, gain: 0.15, pan: 0.0 },
    ];
  }

  const len = Math.floor(sr * duration);
  const buf = ctx.createBuffer(2, len, sr);
  const L = buf.getChannelData(0);
  const R = buf.getChannelData(1);

  // Deterministic pseudo-random seeded per preset so IR doesn't vary weirdly
  let seed = preset.charCodeAt(0) * 7919 + 17;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return (seed / 0xffffffff) * 2 - 1;
  };

  // Early discrete reflections
  for (const r of earlyReflections) {
    const idx = Math.floor((r.delayMs / 1000) * sr);
    if (idx < len) {
      const gL = r.gain * Math.cos(((r.pan + 1) * 0.25) * Math.PI);
      const gR = r.gain * Math.sin(((r.pan + 1) * 0.25) * Math.PI);
      L[idx] += gL;
      R[idx] += gR;
    }
  }

  // Diffuse frequency-damped late tail (one-pole LPF inside loop models air/surface damping)
  const alpha = Math.exp((-2 * Math.PI * dampingHz) / sr);
  let lpL = 0;
  let lpR = 0;
  const tailScale = preset === 'urban' ? 0.32 : preset === 'forest' ? 0.24 : preset === 'indoor' ? 0.28 : 0.16;

  for (let i = 0; i < len; i++) {
    const t = i / len;
    const env = Math.pow(1 - t, decayPower) * Math.min(1, i / (sr * 0.012)) * tailScale;
    lpL = lpL * alpha + rand() * (1 - alpha);
    lpR = lpR * alpha + rand() * (1 - alpha);
    L[i] += lpL * env;
    R[i] += lpR * env;
  }

  return buf;
}
