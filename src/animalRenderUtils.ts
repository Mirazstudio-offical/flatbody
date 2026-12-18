/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/** Anatomical 3-joint quadruped kinematics, lateral/sternal posture mechanics, volumetric lighting, fur/feature primitives, and cast shadows. */
import { Animal } from './types';
import { SunShadowState } from './shadowSystem';
import { performanceConfig } from './performanceConfig';

// ============================================================================
// FAST CACHED COLOR & MATH UTILITIES (Zero per-frame GC churn)
// ============================================================================

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function seededRand(seed: number, salt: number): number {
  const h = Math.imul((seed ^ (salt * 2654435761)) >>> 0, 2246822519);
  const h2 = Math.imul(h ^ (h >>> 13), 3266489917);
  return ((h2 ^ (h2 >>> 16)) >>> 0) / 4294967296;
}

const _rgbCache = new Map<string, [number, number, number]>();
const _shadeCache = new Map<string, string>();
const _mixCache = new Map<string, string>();
const _rgbaCache = new Map<string, string>();

export function parseHexRgb(hex: string): [number, number, number] {
  const hit = _rgbCache.get(hex);
  if (hit) return hit;
  let clean = hex.startsWith('#') ? hex.slice(1) : hex;
  if (clean.length === 3) {
    clean = clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2];
  }
  const num = parseInt(clean, 16);
  const rgb: [number, number, number] = Number.isNaN(num)
    ? [120, 110, 100]
    : [(num >> 16) & 255, (num >> 8) & 255, num & 255];
  if (_rgbCache.size < 512) _rgbCache.set(hex, rgb);
  return rgb;
}

export function shadeColor(hex: string, factor: number): string {
  const fKey = Math.round(factor * 100);
  const key = `${hex}_${fKey}`;
  const hit = _shadeCache.get(key);
  if (hit) return hit;
  const [r, g, b] = parseHexRgb(hex);
  const nr = clamp(Math.round(r * factor), 0, 255);
  const ng = clamp(Math.round(g * factor), 0, 255);
  const nb = clamp(Math.round(b * factor), 0, 255);
  const out = `rgb(${nr},${ng},${nb})`;
  if (_shadeCache.size < 2048) _shadeCache.set(key, out);
  return out;
}

export function mixColor(hexA: string, hexB: string, t: number): string {
  const tKey = Math.round(clamp(t, 0, 1) * 100);
  const key = `${hexA}_${hexB}_${tKey}`;
  const hit = _mixCache.get(key);
  if (hit) return hit;
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  const k = tKey / 100;
  const r = clamp(Math.round(r1 + (r2 - r1) * k), 0, 255);
  const g = clamp(Math.round(g1 + (g2 - g1) * k), 0, 255);
  const b = clamp(Math.round(b1 + (b2 - b1) * k), 0, 255);
  const out = `rgb(${r},${g},${b})`;
  if (_mixCache.size < 2048) _mixCache.set(key, out);
  return out;
}

export function rgbaColor(hex: string, alpha: number): string {
  const aKey = Math.round(clamp(alpha, 0, 1) * 100);
  const key = `${hex}_${aKey}`;
  const hit = _rgbaCache.get(key);
  if (hit) return hit;
  const [r, g, b] = parseHexRgb(hex);
  const out = `rgba(${r},${g},${b},${(aKey / 100).toFixed(2)})`;
  if (_rgbaCache.size < 2048) _rgbaCache.set(key, out);
  return out;
}

// ============================================================================
// RENDER CONTEXT & 3-JOINT KINEMATIC STATE
// ============================================================================

export interface LimbFootPose {
  hipX: number;
  hipY: number;
  elbowX: number;
  elbowY: number;
  kneeX: number;
  kneeY: number;
  footX: number;
  footY: number;
  lift: number;
  isFront: boolean;
  side: -1 | 1;
  isUnderBody: boolean;
}

export interface QuadrupedLegState {
  fl: LimbFootPose;
  fr: LimbFootPose;
  bl: LimbFootPose;
  br: LimbFootPose;
  bodyStretch: number;
  shoulderRoll: number;
  pelvisRoll: number;
  visible: boolean;
}

export interface AnimalRenderContext {
  a: Animal;
  halfLen: number;
  halfWid: number;
  nowSec: number;
  isWinter: boolean;
  nightAlpha: number;
  detailZoom: boolean;
  baseCol: string;
  secCol: string;
  bellyCol: string;
  accentCol: string;
  deepShadow: string;
  midShadow: string;
  highlightCol: string;
  rimCol: string;
  sunLX: number;
  sunLY: number;
  stretch: number;
  breath: number;
  spineBend: number;
  tailWag: number;
  headDrop: number;
  neckExtend: number;
  isDowned: boolean;
  isDead: boolean;
  isResting: boolean;
  isSwimming: boolean;
  collapseT: number;
  restT: number;
  deathSide: -1 | 1;
  crushed: number;
  struggle: number;
  headCollapseYaw: number;
  earTwitchL: number;
  earTwitchR: number;
  stalkCrouch: number;
  sentinelSit: number;
  legs: QuadrupedLegState;
}

/**
 * Biologically accurate 3-joint PARASAGITTAL mammal limb kinematics across ALL states:
 * - Standing / Walking / Trotting / Canid Direct-Register / Bear Ipsilateral Amble / Bounding / Gallop
 * - Asymmetric injured limb guarding when a leg is fractured
 * - Swimming paddle beneath water surface
 * - Sternal recumbency (folded hocks and tucked elbows along ribcage, NEVER missing legs)
 * - Lateral collapse (ground-side limbs tucked beneath ribcage, upper-side limbs draped naturally with struggle twitches)
 */
export function computeQuadrupedLegs(
  a: Animal,
  halfLen: number,
  halfWid: number,
  collapseT: number,
  restT: number
): QuadrupedLegState {
  const p = a.gaitPhase;
  const g = a.gaitType;
  const sp = a.species;
  const deathSide: -1 | 1 = (a.deathSide || 1) < 0 ? -1 : 1;

  const frontAnchor = halfLen * 0.44;
  const rearAnchor = -halfLen * 0.48;
  const hipLat = halfWid * 0.44;
  const isNarrowTracker = sp === 'fox' || sp === 'cat' || sp === 'roe_deer';
  const footLat =
    sp === 'bear'
      ? halfWid * 0.82
      : sp === 'moose' || sp === 'horse' || sp === 'cow'
        ? halfWid * 0.72
        : isNarrowTracker
          ? halfWid * 0.56
          : halfWid * 0.68;

  const strideAmp = halfLen * 0.42;

  let sFL = 0, sFR = 0, sBL = 0, sBR = 0;
  let lFL = 0, lFR = 0, lBL = 0, lBR = 0;
  let bodyStretch = 1.0;

  // Standing animals show subtle ground contact hooves/paws unless small crouched rodent/cat resting
  const showStandLimbs =
    sp === 'moose' ||
    sp === 'horse' ||
    sp === 'cow' ||
    sp === 'bear' ||
    sp === 'roe_deer' ||
    sp === 'wild_boar' ||
    sp === 'wolf' ||
    sp === 'dog' ||
    sp === 'fox' ||
    sp === 'cat' ||
    sp === 'sheep';

  if (collapseT > 0.02 || restT > 0.02) {
    // Use base standing pose before blending into sternal rest or lateral collapse below
    sFL = halfLen * 0.08;
    sFR = -halfLen * 0.04;
    sBL = -halfLen * 0.08;
    sBR = halfLen * 0.04;
  } else if (g === 'stand') {
    if (a.actionSubstate === 'sitting' && (sp === 'hare' || sp === 'squirrel')) {
      sFL = -halfLen * 0.08;
      sFR = -halfLen * 0.08;
      sBL = halfLen * 0.18;
      sBR = halfLen * 0.18;
      bodyStretch = 0.82;
    } else if (a.actionSubstate === 'stalking') {
      sFL = halfLen * 0.16;
      sFR = -halfLen * 0.1;
      sBL = -halfLen * 0.12;
      sBR = halfLen * 0.12;
      bodyStretch = 1.08;
    } else {
      sFL = halfLen * 0.1;
      sFR = -halfLen * 0.02;
      sBL = -halfLen * 0.08;
      sBR = halfLen * 0.03;
    }
  } else if (g === 'walk') {
    if (sp === 'bear') {
      // Ursid ipsilateral ambling pace (same-side fore + hind advance nearly together)
      sFL = Math.sin(p) * strideAmp * 0.72;
      lFL = Math.max(0, Math.cos(p));
      sBL = Math.sin(p - 0.35) * strideAmp * 0.72;
      lBL = Math.max(0, Math.cos(p - 0.35));
      sFR = Math.sin(p + Math.PI) * strideAmp * 0.72;
      lFR = Math.max(0, Math.cos(p + Math.PI));
      sBR = Math.sin(p + Math.PI - 0.35) * strideAmp * 0.72;
      lBR = Math.max(0, Math.cos(p + Math.PI - 0.35));
    } else {
      // Standard quadruped 4-beat lateral sequence walk (BL -> FL -> BR -> FR)
      sBL = Math.sin(p) * strideAmp * 0.74;
      lBL = Math.max(0, Math.cos(p));
      sFL = Math.sin(p + Math.PI * 0.5) * strideAmp * 0.74;
      lFL = Math.max(0, Math.cos(p + Math.PI * 0.5));
      sBR = Math.sin(p + Math.PI) * strideAmp * 0.74;
      lBR = Math.max(0, Math.cos(p + Math.PI));
      sFR = Math.sin(p + Math.PI * 1.5) * strideAmp * 0.74;
      lFR = Math.max(0, Math.cos(p + Math.PI * 1.5));
    }
  } else if (g === 'trot') {
    // Crisp 2-beat diagonal suspension trot
    sFL = Math.sin(p) * strideAmp * 0.96;
    lFL = Math.max(0, Math.cos(p));
    sBR = Math.sin(p) * strideAmp * 0.96;
    lBR = Math.max(0, Math.cos(p));
    sFR = Math.sin(p + Math.PI) * strideAmp * 0.96;
    lFR = Math.max(0, Math.cos(p + Math.PI));
    sBL = Math.sin(p + Math.PI) * strideAmp * 0.96;
    lBL = Math.max(0, Math.cos(p + Math.PI));
    bodyStretch = 1.0 + Math.abs(Math.sin(p)) * 0.045;
  } else if (g === 'gallop' || g === 'bound') {
    const flex = Math.sin(p);
    if (g === 'bound') {
      // Paired hind & forelimbs over-striding synchronously (hare, squirrel, bounding roe deer)
      sFL = Math.sin(p) * strideAmp * 1.24;
      lFL = Math.max(0, Math.cos(p));
      sFR = Math.sin(p + 0.16) * strideAmp * 1.24;
      lFR = Math.max(0, Math.cos(p + 0.16));
      sBL = Math.sin(p + Math.PI * 0.88) * strideAmp * 1.36;
      lBL = Math.max(0, Math.cos(p + Math.PI * 0.88));
      sBR = Math.sin(p + Math.PI * 0.94) * strideAmp * 1.36;
      lBR = Math.max(0, Math.cos(p + Math.PI * 0.94));
      bodyStretch = 1.0 + flex * 0.16;
    } else {
      // Authentic rotary/transverse gallop (BL -> BR -> FL -> FR)
      sBL = Math.sin(p) * strideAmp * 1.26;
      lBL = Math.max(0, Math.cos(p));
      sBR = Math.sin(p + 0.42) * strideAmp * 1.26;
      lBR = Math.max(0, Math.cos(p + 0.42));
      sFL = Math.sin(p + Math.PI * 0.95) * strideAmp * 1.28;
      lFL = Math.max(0, Math.cos(p + Math.PI * 0.95));
      sFR = Math.sin(p + Math.PI * 1.28) * strideAmp * 1.28;
      lFR = Math.max(0, Math.cos(p + Math.PI * 1.28));
      bodyStretch = 1.0 + flex * 0.11;
    }
  } else if (g === 'limp') {
    const broken = a.anatomy?.brokenLegs?.[0] ?? 0;
    const gFL = broken === 0 ? 0.18 : 0.82;
    const gFR = broken === 1 ? 0.18 : 0.82;
    const gBL = broken === 2 ? 0.18 : 0.78;
    const gBR = broken === 3 ? 0.18 : 0.78;
    sFL = Math.sin(p) * strideAmp * gFL;
    lFL = Math.max(0, Math.cos(p)) * (broken === 0 ? 0.25 : 0.9);
    sFR = Math.sin(p + Math.PI) * strideAmp * gFR;
    lFR = Math.max(0, Math.cos(p + Math.PI)) * (broken === 1 ? 0.25 : 0.9);
    sBL = Math.sin(p + Math.PI * 0.85) * strideAmp * gBL;
    lBL = Math.max(0, Math.cos(p + Math.PI * 0.85)) * (broken === 2 ? 0.25 : 0.9);
    sBR = Math.sin(p + Math.PI * 1.85) * strideAmp * gBR;
    lBR = Math.max(0, Math.cos(p + Math.PI * 1.85)) * (broken === 3 ? 0.25 : 0.9);
  } else if (g === 'swim') {
    sFL = Math.sin(p) * strideAmp * 0.9;
    lFL = 0.75;
    sFR = Math.sin(p + Math.PI) * strideAmp * 0.9;
    lFR = 0.75;
    sBL = Math.sin(p + Math.PI * 0.75) * strideAmp * 0.85;
    lBL = 0.75;
    sBR = Math.sin(p + Math.PI * 1.75) * strideAmp * 0.85;
    lBR = 0.75;
  }

  const buildLimb = (
    anchorX: number,
    side: -1 | 1,
    stride: number,
    lift: number,
    isFront: boolean,
    limbIdx: number
  ): LimbFootPose => {
    const restBias = isFront ? halfLen * 0.16 : -halfLen * 0.17;
    let fx = anchorX + restBias + stride;
    const reachMag = isFront ? Math.max(0, stride) : Math.max(0, -stride);
    const stalkFlare = a.actionSubstate === 'stalking' ? halfWid * 0.16 : 0;
    let fy = side * (footLat + stalkFlare + reachMag * 0.08 + lift * halfWid * 0.05);
    let hx = anchorX + stride * 0.14;
    let hy = side * hipLat;

    // 3-joint parasagittal anatomy:
    // Forelimb: shoulder -> elbow (sweeps slightly back-outward) -> carpus (wrist) -> hoof/paw
    // Hindlimb: hip -> stifle (sweeps forward-outward) -> hock (points back) -> hoof/paw
    let ex = isFront ? lerp(hx, fx, 0.36) - halfLen * 0.05 : lerp(hx, fx, 0.38) + halfLen * 0.05;
    let ey = lerp(hy, fy, 0.42) + side * halfWid * 0.08;
    let kx = isFront ? lerp(hx, fx, 0.68) + halfLen * 0.03 : lerp(hx, fx, 0.70) - halfLen * 0.07;
    let ky = lerp(hy, fy, 0.76);
    let isUnderBody = false;

    // --- STERNAL RECUMBENCY (Natural tucked legs under chest & along flanks) ---
    if (restT > 0.02 && collapseT <= 0.02) {
      const curlShrink = a.state === 'curled' ? 0.52 : 1.0;
      const tuckHx = anchorX * 0.92;
      const tuckHy = side * halfWid * 0.48;
      // Forelegs fold at elbow -> wrist tucked forward beneath/beside brisket
      // Hindlegs fold thigh forward -> hock sticking slightly out behind thigh -> hoof forward
      const foldEx = (isFront ? anchorX - halfLen * 0.06 : anchorX + halfLen * 0.18) * curlShrink;
      const foldEy = side * halfWid * (isFront ? 0.78 : 0.88) * curlShrink;
      const foldKx = (isFront ? anchorX + halfLen * 0.18 : anchorX - halfLen * 0.06) * curlShrink;
      const foldKy = side * halfWid * (isFront ? 0.82 : 0.86) * curlShrink;
      const foldFx = (isFront ? anchorX + halfLen * 0.28 : anchorX + halfLen * 0.12) * curlShrink;
      const foldFy = side * halfWid * (isFront ? 0.54 : 0.72) * curlShrink;

      hx = lerp(hx, tuckHx, restT);
      hy = lerp(hy, tuckHy, restT);
      ex = lerp(ex, foldEx, restT);
      ey = lerp(ey, foldEy, restT);
      kx = lerp(kx, foldKx, restT);
      ky = lerp(ky, foldKy, restT);
      fx = lerp(fx, foldFx, restT);
      fy = lerp(fy, foldFy, restT);
    }

    // --- ANATOMICAL LATERAL COLLAPSE (Stunned / Dead side-lying pose) ---
    if (collapseT > 0.02) {
      const isGroundSide = side === deathSide;
      const seedJitter = (seededRand(a.seed, limbIdx * 17 + 9) - 0.5) * 0.26;
      // Alive knocked_down animals twitch/kick weakly with upper-side limbs
      const kick =
        a.state === 'knocked_down' && !isGroundSide
          ? Math.sin((a.strugglePhase ?? 0) + limbIdx * 1.4) * halfLen * 0.12
          : 0;

      // Ground-side limbs tuck partially under the body; upper-side limbs drape out toward the ground side (deathSide)
      // because gravity pulls all 4 legs downward onto the ground side when an animal collapses onto its flank!
      const leanShift = deathSide * halfWid * 0.18;
      const targetHx = anchorX + (isFront ? 0.02 : -0.02) * halfLen;
      const targetHy = isGroundSide ? deathSide * halfWid * 0.36 : -deathSide * halfWid * 0.12 + leanShift;

      let targetEx: number, targetEy: number, targetKx: number, targetKy: number, targetFx: number, targetFy: number;
      if (isGroundSide) {
        // Under-side limb: pinned & tucked snugly under the ground flank, feet emerging gently
        isUnderBody = true;
        targetEx = targetHx + (isFront ? 0.04 : -0.06) * halfLen + seedJitter * halfLen * 0.14;
        targetEy = deathSide * halfWid * 0.92;
        targetKx = targetEx + (isFront ? 0.14 : -0.14) * halfLen + seedJitter * halfLen * 0.18;
        targetKy = deathSide * halfWid * 1.18;
        targetFx = targetKx + (isFront ? 0.16 : 0.08) * halfLen + seedJitter * halfLen * 0.22;
        targetFy = deathSide * halfWid * 1.38;
      } else {
        // Upper-side limb: emerges over the top ribcage/hip and drapes relaxed down toward ground side
        const ext = 0.85 + seededRand(a.seed, limbIdx * 31 + 3) * 0.3;
        targetEx = targetHx + (isFront ? -0.02 : 0.06) * halfLen + kick * 0.25;
        targetEy = deathSide * halfWid * 0.45;
        targetKx = targetEx + (isFront ? 0.18 : -0.12) * halfLen * ext + kick * 0.55;
        targetKy = deathSide * halfWid * (0.98 + seedJitter * 0.22);
        targetFx = targetKx + (isFront ? 0.18 : 0.12) * halfLen * ext + kick;
        targetFy = deathSide * halfWid * (1.42 * ext + Math.abs(kick) * 0.08);
      }

      hx = lerp(hx, targetHx, collapseT);
      hy = lerp(hy, targetHy, collapseT);
      ex = lerp(ex, targetEx, collapseT);
      ey = lerp(ey, targetEy, collapseT);
      kx = lerp(kx, targetKx, collapseT);
      ky = lerp(ky, targetKy, collapseT);
      fx = lerp(fx, targetFx, collapseT);
      fy = lerp(fy, targetFy, collapseT);
    }

    return {
      hipX: hx,
      hipY: hy,
      elbowX: ex,
      elbowY: ey,
      kneeX: kx,
      kneeY: ky,
      footX: fx,
      footY: fy,
      lift,
      isFront,
      side,
      isUnderBody,
    };
  };

  if (collapseT > 0.02) {
    bodyStretch = lerp(bodyStretch, 1.04 + (a.crushedLevel || 0) * 0.12, collapseT);
  } else if (restT > 0.02) {
    bodyStretch = lerp(bodyStretch, a.state === 'curled' ? 0.72 : 0.88, restT);
  }

  return {
    fl: buildLimb(frontAnchor, -1, sFL, lFL, true, 0),
    fr: buildLimb(frontAnchor, 1, sFR, lFR, true, 1),
    bl: buildLimb(rearAnchor, -1, sBL, lBL, false, 2),
    br: buildLimb(rearAnchor, 1, sBR, lBR, false, 3),
    bodyStretch,
    shoulderRoll: collapseT > 0.1 || restT > 0.1 ? 0 : ((sFL - sFR) / Math.max(1, strideAmp)) * 0.05,
    pelvisRoll: collapseT > 0.1 || restT > 0.1 ? 0 : ((sBL - sBR) / Math.max(1, strideAmp)) * 0.05,
    visible: showStandLimbs || g !== 'stand' || collapseT > 0.05 || restT > 0.05,
  };
}

// ============================================================================
// VOLUMETRIC SHADING & GRADIENT HELPERS
// ============================================================================

export function makeVolumetricGradient(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  sunLX: number,
  sunLY: number,
  highlightCol: string,
  baseCol: string,
  shadowCol: string
): CanvasGradient {
  const r = Math.max(0.5, radius);
  const g = ctx.createLinearGradient(
    cx + sunLX * r * 0.92,
    cy + sunLY * r * 0.92,
    cx - sunLX * r * 0.96,
    cy - sunLY * r * 0.96
  );
  g.addColorStop(0, highlightCol);
  g.addColorStop(0.45, baseCol);
  g.addColorStop(1, shadowCol);
  return g;
}

export function makeDomeGradient(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  sunLX: number,
  sunLY: number,
  highlightCol: string,
  baseCol: string,
  shadowCol: string
): CanvasGradient {
  const r = Math.max(0.5, radius);
  const hx = cx + sunLX * r * 0.34;
  const hy = cy + sunLY * r * 0.34;
  const g = ctx.createRadialGradient(hx, hy, r * 0.06, cx, cy, r);
  g.addColorStop(0, highlightCol);
  g.addColorStop(0.56, baseCol);
  g.addColorStop(1, shadowCol);
  return g;
}

// ============================================================================
// SCULPTED ORGANIC BODY CONTOUR BUILDER (With Lateral Collapse Asymmetry)
// ============================================================================

export interface TorsoProfilePoint {
  x: number;
  w: number;
}

export function traceOrganicTorsoPath(
  ctx: CanvasRenderingContext2D,
  profile: TorsoProfilePoint[],
  spineBend: number,
  halfLen: number,
  collapseT: number = 0,
  deathSide: -1 | 1 = 1
): void {
  const n = profile.length;
  if (n < 3) return;

  const leanBase = collapseT * deathSide * halfLen * 0.14;
  const bendY = (x: number) => {
    const t = x / Math.max(1, halfLen);
    // Natural passive C-curve of spine when collapsed laterally
    const collapseCurve = collapseT * deathSide * (1 - t * t) * halfLen * 0.09;
    return spineBend * (t * t) * halfLen * 0.2 + leanBase * 0.45 + collapseCurve;
  };

  // When collapsed onto deathSide, the ground-side belly swells slightly while the spinal top flattens subtly
  const topWidthFactor = (s: number) => {
    if (collapseT <= 0.01) return 1.0;
    const isBellyEdge = s === deathSide;
    return lerp(1.0, isBellyEdge ? 1.18 : 0.92, collapseT);
  };

  const p0 = profile[0];
  ctx.beginPath();
  ctx.moveTo(p0.x, bendY(p0.x));

  const wTop = (w: number) => w * topWidthFactor(-1);
  const wBot = (w: number) => w * topWidthFactor(1);

  for (let i = 0; i < n - 1; i++) {
    const a = profile[i];
    const b = profile[i + 1];
    const mx = (a.x + b.x) * 0.5;
    const my = bendY(mx) - wTop((a.w + b.w) * 0.5);
    if (i === 0) {
      ctx.quadraticCurveTo(a.x, bendY(a.x) - wTop(b.w * 0.58), mx, my);
    } else {
      ctx.quadraticCurveTo(a.x, bendY(a.x) - wTop(a.w), mx, my);
    }
  }
  const last = profile[n - 1];
  const prev = profile[n - 2];
  ctx.quadraticCurveTo(prev.x, bendY(prev.x) - wTop(prev.w), last.x, bendY(last.x));

  ctx.quadraticCurveTo(
    prev.x,
    bendY(prev.x) + wBot(prev.w),
    (prev.x + last.x) * 0.5,
    bendY((prev.x + last.x) * 0.5) + wBot((prev.w + last.w) * 0.5)
  );
  for (let i = n - 2; i >= 1; i--) {
    const curr = profile[i];
    const next = profile[i - 1];
    const mx = (curr.x + next.x) * 0.5;
    const my = bendY(mx) + wBot((curr.w + next.w) * 0.5);
    ctx.quadraticCurveTo(curr.x, bendY(curr.x) + wBot(curr.w), mx, my);
  }
  ctx.quadraticCurveTo(p0.x, bendY(p0.x) + wBot(profile[1].w * 0.58), p0.x, bendY(p0.x));
  ctx.closePath();
}

// ============================================================================
// WATER WAKE RIPPLES, BLOOD POOLING & MUSCLE RELIEF
// ============================================================================

export function drawWaterWakeRipples(ctx: CanvasRenderingContext2D, r: AnimalRenderContext): void {
  const depth = r.a.waterDepth ?? 0;
  if (depth < 0.14 && !r.isSwimming) return;
  const spd = Math.hypot(r.a.vx, r.a.vy);
  const pulse = (r.nowSec * 1.4 + r.a.seed * 0.17) % 1;
  const baseRx = r.halfLen * (r.isSwimming ? 1.08 : 0.72);
  const baseRy = r.halfWid * (r.isSwimming ? 1.45 : 1.05);

  ctx.save();
  ctx.strokeStyle = `rgba(219, 234, 254, ${(0.32 * (1 - pulse * 0.6)).toFixed(2)})`;
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.ellipse(0, 0, baseRx * (0.9 + pulse * 0.35), baseRy * (0.9 + pulse * 0.4), 0, 0, Math.PI * 2);
  ctx.stroke();

  if (spd > 12) {
    ctx.strokeStyle = 'rgba(224, 242, 254, 0.28)';
    ctx.lineWidth = 0.6;
    ctx.beginPath();
    ctx.moveTo(r.halfLen * 0.55, 0);
    ctx.lineTo(-r.halfLen * 1.15, -r.halfWid * 1.4);
    ctx.moveTo(r.halfLen * 0.55, 0);
    ctx.lineTo(-r.halfLen * 1.15, r.halfWid * 1.4);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawDownedBloodPool(ctx: CanvasRenderingContext2D, r: AnimalRenderContext): void {
  const { a, halfLen, halfWid, deathSide, collapseT } = r;
  const bloodLoss = a.anatomy?.bloodLoss ?? 0;
  if (!r.isDead && a.injuryLevel <= 0.42 && bloodLoss <= 3) return;
  const spread = clamp(0.45 + collapseT * 0.55 + Math.min(0.4, bloodLoss * 0.025), 0.35, 1.35);

  const poolGrad = ctx.createRadialGradient(
    -halfLen * 0.04,
    deathSide * halfWid * 0.2,
    halfWid * 0.08,
    -halfLen * 0.04,
    deathSide * halfWid * 0.2,
    halfLen * 0.82 * spread
  );
  poolGrad.addColorStop(0, 'rgba(69, 10, 10, 0.78)');
  poolGrad.addColorStop(0.55, 'rgba(127, 29, 29, 0.52)');
  poolGrad.addColorStop(1, 'rgba(127, 29, 29, 0)');
  ctx.fillStyle = poolGrad;
  ctx.beginPath();
  ctx.ellipse(
    -halfLen * 0.04,
    deathSide * halfWid * 0.22,
    halfLen * 0.76 * spread,
    halfWid * 0.96 * spread,
    0.2 * deathSide,
    0,
    Math.PI * 2
  );
  ctx.fill();
}

export function drawAnatomicalMuscleRelief(
  ctx: CanvasRenderingContext2D,
  r: AnimalRenderContext,
  scapulaScale: number = 1.0,
  croupScale: number = 1.0
): void {
  const { halfLen, halfWid, stretch, highlightCol, deepShadow, sunLX, sunLY, collapseT, deathSide } = r;
  const shRoll = r.legs.shoulderRoll;
  const pelRoll = r.legs.pelvisRoll;

  // Dynamic gliding shoulder blades (scapulae)
  if (scapulaScale > 0) {
    const sx = halfLen * 0.32 * stretch;
    const syOff = halfWid * 0.34;
    for (const s of [-1, 1]) {
      const shiftX = s === -1 ? shRoll * halfLen * 0.35 : -shRoll * halfLen * 0.35;
      const lit = (s * sunLY) >= 0 ? highlightCol : deepShadow;
      const alp = (s * sunLY) >= 0 ? 0.22 : 0.16;
      ctx.fillStyle = rgbaColor(lit, alp * scapulaScale);
      ctx.beginPath();
      ctx.ellipse(sx + shiftX, s * syOff, halfLen * 0.18, halfWid * 0.26, s * -0.18, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Muscular pelvic croup & thigh domes
  if (croupScale > 0) {
    const px = -halfLen * 0.45 * stretch;
    const pyOff = halfWid * 0.32;
    for (const s of [-1, 1]) {
      const shiftX = s === -1 ? pelRoll * halfLen * 0.35 : -pelRoll * halfLen * 0.35;
      const lit = (s * sunLY + -sunLX * 0.2) >= 0 ? highlightCol : deepShadow;
      const alp = (s * sunLY) >= 0 ? 0.24 : 0.18;
      ctx.fillStyle = rgbaColor(lit, alp * croupScale);
      ctx.beginPath();
      ctx.ellipse(px + shiftX, s * pyOff, halfLen * 0.21, halfWid * 0.3, s * 0.15, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Subtle ribcage arch & spinal ridge shadow when collapsed laterally
  if (collapseT > 0.15) {
    ctx.fillStyle = rgbaColor(highlightCol, 0.2 * collapseT);
    ctx.beginPath();
    ctx.ellipse(halfLen * 0.04, -deathSide * halfWid * 0.18, halfLen * 0.42, halfWid * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = rgbaColor(deepShadow, 0.26 * collapseT);
    ctx.beginPath();
    ctx.ellipse(0, deathSide * halfWid * 0.56, halfLen * 0.58, halfWid * 0.32, 0, 0, Math.PI * 2);
    ctx.fill();
  }
}

// ============================================================================
// ARTICULATED 3-JOINT TAPERED LIMBS
// ============================================================================

export function drawTaperedLimbSegment(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  r1: number,
  x2: number,
  y2: number,
  r2: number,
  fill: string | CanvasGradient
): void {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 0.06) {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.arc(x1, y1, Math.max(r1, r2), 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const nx = -dy / len;
  const ny = dx / len;
  const ang = Math.atan2(dy, dx);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(x1 + nx * r1, y1 + ny * r1);
  ctx.lineTo(x2 + nx * r2, y2 + ny * r2);
  ctx.arc(x2, y2, r2, ang + Math.PI * 0.5, ang - Math.PI * 0.5, true);
  ctx.lineTo(x1 - nx * r1, y1 - ny * r1);
  ctx.arc(x1, y1, r1, ang - Math.PI * 0.5, ang + Math.PI * 0.5, true);
  ctx.closePath();
  ctx.fill();
}

export type FootTerminalStyle =
  | 'cloven_hoof'
  | 'solid_hoof'
  | 'canid_paw'
  | 'feline_paw'
  | 'bear_claw_paw'
  | 'rodent_paw';

export interface LimbDrawOptions {
  upperColor: string;
  lowerColor: string;
  footColor: string;
  clawColor?: string;
  upperRadius: number;
  kneeRadius: number;
  footRadius: number;
  terminalStyle: FootTerminalStyle;
  detailZoom: boolean;
  collapseT?: number;
  restT?: number;
  deathSide?: -1 | 1;
}

export function drawArticulatedLimbs(
  ctx: CanvasRenderingContext2D,
  legs: QuadrupedLegState,
  opts: LimbDrawOptions
): void {
  if (!legs.visible) return;
  const collapseT = opts.collapseT ?? 0;
  const restT = opts.restT ?? 0;
  const deathSide = opts.deathSide ?? 1;

  // Draw ground-side limbs first so upper-side limbs layer naturally over them when collapsed
  const ordered: LimbFootPose[] = collapseT > 0.1
    ? [legs.bl, legs.br, legs.fl, legs.fr].sort((a, b) => Number(b.isUnderBody) - Number(a.isUnderBody))
    : [legs.bl, legs.br, legs.fl, legs.fr];

  const upperShadow = shadeColor(opts.upperColor, 0.7);
  const lowerShadow = shadeColor(opts.lowerColor, 0.75);
  const elbowRadius = lerp(opts.upperRadius, opts.kneeRadius, 0.52);

  for (let i = 0; i < 4; i++) {
    const f = ordered[i];
    const s = 1 + f.lift * 0.06;
    const dimFactor = f.isUnderBody ? 0.82 : 1.0;

    // Ground contact shadow beneath planted or resting foot
    const aoAlpha = clamp((0.28 - f.lift * 0.2) * (1 - collapseT * 0.35), 0.04, 0.3);
    ctx.fillStyle = `rgba(6, 12, 10, ${aoAlpha.toFixed(2)})`;
    ctx.beginPath();
    ctx.ellipse(f.footX + 0.15, f.footY, opts.footRadius * 1.4, opts.footRadius * 1.08, 0, 0, Math.PI * 2);
    ctx.fill();

    // Segment 1: Hip / Scapula -> Elbow / Stifle
    drawTaperedLimbSegment(
      ctx,
      f.hipX,
      f.hipY,
      opts.upperRadius * s,
      f.elbowX,
      f.elbowY,
      elbowRadius * s,
      f.isUnderBody ? upperShadow : shadeColor(opts.upperColor, 0.78 * dimFactor)
    );
    drawTaperedLimbSegment(
      ctx,
      f.hipX,
      f.hipY,
      opts.upperRadius * 0.76 * s,
      f.elbowX,
      f.elbowY,
      elbowRadius * 0.76 * s,
      f.isUnderBody ? upperShadow : opts.upperColor
    );

    // Segment 2: Elbow / Stifle -> Carpus / Hock
    drawTaperedLimbSegment(
      ctx,
      f.elbowX,
      f.elbowY,
      elbowRadius * 0.94 * s,
      f.kneeX,
      f.kneeY,
      opts.kneeRadius * s,
      lowerShadow
    );
    drawTaperedLimbSegment(
      ctx,
      f.elbowX,
      f.elbowY,
      elbowRadius * 0.7 * s,
      f.kneeX,
      f.kneeY,
      opts.kneeRadius * 0.74 * s,
      f.isUnderBody ? lowerShadow : mixColor(opts.upperColor, opts.lowerColor, 0.55)
    );

    // Segment 3: Carpus / Hock -> Foot (Cannon / Metatarsus)
    drawTaperedLimbSegment(
      ctx,
      f.kneeX,
      f.kneeY,
      opts.kneeRadius * 0.88 * s,
      f.footX,
      f.footY,
      opts.footRadius * 0.82 * s,
      lowerShadow
    );
    drawTaperedLimbSegment(
      ctx,
      f.kneeX,
      f.kneeY,
      opts.kneeRadius * 0.66 * s,
      f.footX,
      f.footY,
      opts.footRadius * 0.64 * s,
      f.isUnderBody ? lowerShadow : opts.lowerColor
    );

    // Foot terminal orientation: forward (+X) when standing/walking, relaxed toward limb vector when collapsed
    const fr = opts.footRadius * s;
    const standYaw = clamp((f.footY - f.kneeY) * 0.06, -0.22, 0.22);
    const collapseYaw = Math.atan2(f.footY - f.kneeY, f.footX - f.kneeX) * 0.72 + deathSide * 0.22;
    const restYaw = f.side * -0.18;
    const footYaw = collapseT > 0.05 ? lerp(standYaw, collapseYaw, collapseT) : lerp(standYaw, restYaw, restT);

    ctx.save();
    ctx.translate(f.footX, f.footY);
    ctx.rotate(footYaw);

    if (opts.terminalStyle === 'cloven_hoof') {
      ctx.fillStyle = opts.footColor;
      ctx.beginPath();
      ctx.ellipse(fr * 0.35, -fr * 0.34, fr * 0.88, fr * 0.38, 0.08, 0, Math.PI * 2);
      ctx.ellipse(fr * 0.35, fr * 0.34, fr * 0.88, fr * 0.38, -0.08, 0, Math.PI * 2);
      ctx.fill();
      if (opts.detailZoom) {
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.beginPath();
        ctx.arc(fr * 0.55, -fr * 0.3, fr * 0.2, 0, Math.PI * 2);
        ctx.arc(fr * 0.55, fr * 0.3, fr * 0.2, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (opts.terminalStyle === 'solid_hoof') {
      ctx.fillStyle = opts.footColor;
      ctx.beginPath();
      ctx.ellipse(fr * 0.3, 0, fr * 0.98, fr * 0.82, 0, 0, Math.PI * 2);
      ctx.fill();
      if (opts.detailZoom) {
        ctx.strokeStyle = 'rgba(255,255,255,0.18)';
        ctx.lineWidth = Math.max(0.28, fr * 0.18);
        ctx.beginPath();
        ctx.arc(fr * 0.32, 0, fr * 0.62, -0.75, 0.75);
        ctx.stroke();
      }
    } else if (opts.terminalStyle === 'bear_claw_paw') {
      ctx.fillStyle = opts.footColor;
      ctx.beginPath();
      ctx.ellipse(fr * 0.3, 0, fr * 1.15, fr * 0.86, 0, 0, Math.PI * 2);
      ctx.fill();
      if (opts.detailZoom) {
        ctx.strokeStyle = opts.clawColor || '#a89985';
        ctx.lineWidth = Math.max(0.32, fr * 0.18);
        ctx.lineCap = 'round';
        ctx.beginPath();
        for (let c = -1.5; c <= 1.5; c += 1) {
          const cy = c * fr * 0.36;
          ctx.moveTo(fr * 0.92, cy);
          ctx.lineTo(fr * 1.62, cy * 1.05);
        }
        ctx.stroke();
      }
    } else if (opts.terminalStyle === 'canid_paw' || opts.terminalStyle === 'feline_paw') {
      ctx.fillStyle = opts.footColor;
      ctx.beginPath();
      ctx.ellipse(fr * 0.35, 0, fr * 1.08, fr * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
      if (opts.detailZoom) {
        ctx.fillStyle = shadeColor(opts.footColor, 0.68);
        ctx.beginPath();
        ctx.arc(fr * 0.82, -fr * 0.3, fr * 0.22, 0, Math.PI * 2);
        ctx.arc(fr * 0.98, 0, fr * 0.22, 0, Math.PI * 2);
        ctx.arc(fr * 0.82, fr * 0.3, fr * 0.22, 0, Math.PI * 2);
        ctx.fill();
      }
    } else {
      ctx.fillStyle = opts.footColor;
      ctx.beginPath();
      ctx.ellipse(fr * 0.35, 0, fr * 1.05, fr * 0.56, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

// ============================================================================
// FINE DIRECTIONAL FUR & DORSAL SPINE HELPERS
// ============================================================================

export function drawFurTextureStrokes(
  ctx: CanvasRenderingContext2D,
  seed: number,
  halfLen: number,
  halfWid: number,
  lightCol: string,
  darkCol: string,
  count: number,
  strokeLen: number,
  strokeWidth: number,
  spineBend: number = 0
): void {
  ctx.lineCap = 'round';
  ctx.lineWidth = strokeWidth;

  ctx.strokeStyle = darkCol;
  ctx.beginPath();
  for (let i = 0; i < count; i++) {
    const rx = (seededRand(seed, i * 3 + 11) - 0.5) * 1.68;
    const ry = (seededRand(seed, i * 3 + 12) - 0.5) * 1.64;
    const x = rx * halfLen;
    const bend = spineBend * (rx * rx) * halfLen * 0.2;
    const y = ry * halfWid + bend;
    const ang = Math.PI + ry * 0.26 + (seededRand(seed, i * 3 + 13) - 0.5) * 0.22;
    const len = strokeLen * (0.65 + seededRand(seed, i * 5 + 7) * 0.6);
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
  }
  ctx.stroke();

  ctx.strokeStyle = lightCol;
  ctx.lineWidth = strokeWidth * 0.85;
  ctx.beginPath();
  const hiCount = Math.max(5, Math.floor(count * 0.68));
  for (let i = 0; i < hiCount; i++) {
    const rx = (seededRand(seed, i * 4 + 91) - 0.5) * 1.52;
    const ry = (seededRand(seed, i * 4 + 92) - 0.5) * 1.08;
    const x = rx * halfLen;
    const bend = spineBend * (rx * rx) * halfLen * 0.2;
    const y = ry * halfWid + bend;
    const ang = Math.PI + ry * 0.2 + (seededRand(seed, i * 4 + 93) - 0.5) * 0.18;
    const len = strokeLen * (0.6 + seededRand(seed, i * 4 + 94) * 0.55);
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
  }
  ctx.stroke();
}

export function drawDorsalSpineHighlight(
  ctx: CanvasRenderingContext2D,
  x0: number,
  x1: number,
  width: number,
  color: string,
  spineBend: number,
  halfLen: number
): void {
  const bendAt = (x: number) => {
    const t = x / Math.max(1, halfLen);
    return spineBend * (t * t) * halfLen * 0.2;
  };
  const mx = (x0 + x1) * 0.5;
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x0, bendAt(x0));
  ctx.quadraticCurveTo(mx, bendAt(mx), x1, bendAt(x1));
  ctx.stroke();
}

// ============================================================================
// REALISTIC TOP-DOWN HEAD ANATOMY: EYES (ALIVE / STUNNED / DEAD), EARS, NOSES, ANTLERS
// ============================================================================

export function drawAnatomicalEyes(
  ctx: CanvasRenderingContext2D,
  eyeX: number,
  eyeYOffset: number,
  eyeSize: number,
  irisColor: string,
  eyeShineIntensity: number,
  eyeShineColor: string,
  detailZoom: boolean,
  isDead: boolean = false,
  isStunned: boolean = false
): void {
  const rx = eyeSize * 0.92;
  const ry = eyeSize * 0.52;

  for (const s of [-1, 1]) {
    const ey = s * eyeYOffset;
    if (isDead) {
      // Closed lifeless eye slit (zero corneal glint, zero tapetum shine)
      ctx.strokeStyle = '#0c0a09';
      ctx.lineWidth = Math.max(0.28, eyeSize * 0.42);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(eyeX - rx * 0.72, ey);
      ctx.quadraticCurveTo(eyeX, ey + s * ry * 0.25, eyeX + rx * 0.75, ey);
      ctx.stroke();
      continue;
    }

    ctx.fillStyle = 'rgba(12, 10, 9, 0.55)';
    ctx.beginPath();
    ctx.ellipse(eyeX, ey, rx * 1.25, ry * 1.32, s * 0.28, 0, Math.PI * 2);
    ctx.fill();

    const lidScale = isStunned ? 0.55 : 1.0;
    ctx.fillStyle = '#0d0b0a';
    ctx.beginPath();
    ctx.ellipse(eyeX + rx * 0.08, ey + s * ry * 0.14, rx, ry * lidScale, s * 0.26, 0, Math.PI * 2);
    ctx.fill();

    if (detailZoom && eyeSize >= 0.34 && !isStunned) {
      ctx.fillStyle = rgbaColor(irisColor, 0.58);
      ctx.beginPath();
      ctx.ellipse(eyeX + rx * 0.14, ey + s * ry * 0.18, rx * 0.58, ry * 0.58, s * 0.26, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.beginPath();
      ctx.arc(eyeX + rx * 0.32, ey + s * ry * 0.05, Math.max(0.11, eyeSize * 0.22), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  if (!isDead && !isStunned && eyeShineIntensity > 0.08) {
    ctx.save();
    const alpha = clamp(eyeShineIntensity, 0, 0.96);
    for (const s of [-1, 1]) {
      const ey = s * eyeYOffset;
      ctx.fillStyle = rgbaColor(eyeShineColor, alpha * 0.42);
      ctx.beginPath();
      ctx.arc(eyeX + rx * 0.15, ey, Math.max(1.3, eyeSize * 2.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = eyeShineColor;
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(eyeX + rx * 0.15, ey, Math.max(0.7, eyeSize * 1.05), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

export function drawWetNose(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  color: string,
  detailZoom: boolean,
  isDead: boolean = false
): void {
  ctx.fillStyle = isDead ? mixColor(color, '#3f3f46', 0.35) : color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();

  if (detailZoom && rx >= 0.42) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.58)';
    ctx.beginPath();
    ctx.ellipse(x + rx * 0.1, y - ry * 0.42, rx * 0.28, ry * 0.17, 0.25, 0, Math.PI * 2);
    ctx.ellipse(x + rx * 0.1, y + ry * 0.42, rx * 0.28, ry * 0.17, -0.25, 0, Math.PI * 2);
    ctx.fill();

    if (!isDead) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.beginPath();
      ctx.ellipse(x - rx * 0.15, y - ry * 0.12, rx * 0.3, ry * 0.18, -0.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

/**
 * Draws anatomically angled top-down mammalian ears with independent L/R ear flicks and ground-drape when collapsed.
 */
export function drawSculptedEars(
  ctx: CanvasRenderingContext2D,
  baseX: number,
  baseYOffset: number,
  length: number,
  width: number,
  sweepAngle: number,
  outerColor: string,
  innerColor: string,
  tipColor: string | null,
  detailZoom: boolean,
  twitchL: number = 0,
  twitchR: number = 0,
  collapseT: number = 0,
  deathSide: -1 | 1 = 1
): void {
  for (const s of [-1, 1] as const) {
    const twitch = s === -1 ? twitchL : twitchR;
    // Ground-side ear flattens subtly against dirt; upper ear drapes slightly outward
    const drape = collapseT * (s === deathSide ? 0.35 : -0.22);
    ctx.save();
    ctx.translate(baseX, s * baseYOffset);
    ctx.rotate(s * (sweepAngle + twitch + drape));

    ctx.fillStyle = 'rgba(10, 8, 6, 0.24)';
    ctx.beginPath();
    ctx.moveTo(-0.15, -s * width * 0.38);
    ctx.quadraticCurveTo(length * 0.45, -s * width * 0.8, length * 1.02, 0.15 * s);
    ctx.quadraticCurveTo(length * 0.45, s * width * 0.72, -0.15, s * width * 0.38);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = outerColor;
    ctx.beginPath();
    ctx.moveTo(0, -s * width * 0.4);
    ctx.quadraticCurveTo(length * 0.46, -s * width * 0.78, length, 0);
    ctx.quadraticCurveTo(length * 0.46, s * width * 0.68, 0, s * width * 0.4);
    ctx.closePath();
    ctx.fill();

    if (detailZoom) {
      ctx.fillStyle = rgbaColor(innerColor, 0.72);
      ctx.beginPath();
      ctx.moveTo(length * 0.16, -s * width * 0.18);
      ctx.quadraticCurveTo(length * 0.48, -s * width * 0.38, length * 0.76, 0);
      ctx.quadraticCurveTo(length * 0.48, s * width * 0.3, length * 0.16, s * width * 0.18);
      ctx.closePath();
      ctx.fill();
    }

    if (tipColor) {
      ctx.fillStyle = tipColor;
      ctx.beginPath();
      ctx.moveTo(length * 0.7, -s * width * 0.32);
      ctx.quadraticCurveTo(length * 0.88, -s * width * 0.2, length, 0);
      ctx.quadraticCurveTo(length * 0.88, s * width * 0.2, length * 0.7, s * width * 0.32);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }
}

export function drawWhiskers(
  ctx: CanvasRenderingContext2D,
  x: number,
  yOffset: number,
  length: number,
  color: string = 'rgba(241, 245, 249, 0.42)'
): void {
  ctx.strokeStyle = color;
  ctx.lineWidth = 0.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const s of [-1, 1]) {
    const by = s * yOffset;
    ctx.moveTo(x, by);
    ctx.lineTo(x + length * 0.18, by + s * length * 0.88);
    ctx.moveTo(x - length * 0.1, by);
    ctx.lineTo(x - length * 0.22, by + s * length * 0.98);
    ctx.moveTo(x - length * 0.22, by);
    ctx.lineTo(x - length * 0.56, by + s * length * 0.82);
  }
  ctx.stroke();
}

export function drawMooseAntlers(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  span: number,
  detailZoom: boolean
): void {
  ctx.save();
  ctx.translate(x, y);

  for (const s of [-1, 1]) {
    ctx.fillStyle = 'rgba(10, 8, 6, 0.22)';
    ctx.beginPath();
    ctx.moveTo(-0.35, s * 1.25);
    ctx.quadraticCurveTo(span * 0.1, s * span * 0.56, -span * 0.26, s * span * 0.96);
    ctx.lineTo(span * 0.34, s * span * 1.08);
    ctx.lineTo(span * 0.46, s * span * 0.78);
    ctx.lineTo(span * 0.42, s * span * 0.38);
    ctx.closePath();
    ctx.fill();

    const grad = ctx.createLinearGradient(0, s * 1.0, span * 0.35, s * span * 1.1);
    grad.addColorStop(0, '#6e5842');
    grad.addColorStop(0.28, '#baa284');
    grad.addColorStop(0.76, '#dad0bd');
    grad.addColorStop(1, '#f2ece0');

    ctx.fillStyle = grad;
    ctx.strokeStyle = '#66523d';
    ctx.lineWidth = 0.4;
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(0, s * 0.88);
    ctx.quadraticCurveTo(span * 0.04, s * span * 0.34, -span * 0.14, s * span * 0.62);
    ctx.quadraticCurveTo(-span * 0.34, s * span * 0.85, -span * 0.18, s * span * 1.04);
    ctx.lineTo(0.02 * span, s * span * 0.86);
    ctx.lineTo(span * 0.16, s * span * 1.12);
    ctx.lineTo(span * 0.14, s * span * 0.84);
    ctx.lineTo(span * 0.38, s * span * 0.98);
    ctx.lineTo(span * 0.24, s * span * 0.72);
    ctx.lineTo(span * 0.48, s * span * 0.74);
    ctx.lineTo(span * 0.26, s * span * 0.54);
    ctx.lineTo(span * 0.44, s * span * 0.42);
    ctx.lineTo(span * 0.22, s * span * 0.36);
    ctx.lineTo(span * 0.34, s * span * 0.22);
    ctx.quadraticCurveTo(span * 0.12, s * span * 0.2, 0.3, s * 1.18);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (detailZoom) {
      ctx.strokeStyle = 'rgba(84, 64, 46, 0.42)';
      ctx.lineWidth = 0.32;
      ctx.beginPath();
      ctx.moveTo(0.1, s * span * 0.25);
      ctx.quadraticCurveTo(span * 0.05, s * span * 0.55, span * 0.18, s * span * 0.86);
      ctx.moveTo(0.15, s * span * 0.32);
      ctx.quadraticCurveTo(span * 0.14, s * span * 0.48, span * 0.32, s * span * 0.66);
      ctx.stroke();

      ctx.fillStyle = '#574534';
      ctx.beginPath();
      ctx.ellipse(0.1, s * 1.2, 0.8, 0.5, s * 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

export function drawRoeAntlers(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  span: number,
  detailZoom: boolean
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.lineCap = 'round';

  for (const s of [-1, 1]) {
    ctx.strokeStyle = '#735e48';
    ctx.lineWidth = 0.82;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.52);
    ctx.quadraticCurveTo(-span * 0.3, s * span * 0.34, -span * 0.72, s * span * 0.68);
    ctx.stroke();

    ctx.strokeStyle = '#d4c6b0';
    ctx.lineWidth = 0.58;
    ctx.beginPath();
    ctx.moveTo(-span * 0.22, s * span * 0.28);
    ctx.quadraticCurveTo(span * 0.06, s * span * 0.46, span * 0.24, s * span * 0.54);
    ctx.moveTo(-span * 0.45, s * span * 0.48);
    ctx.lineTo(-span * 0.74, s * span * 0.42);
    ctx.stroke();

    if (detailZoom) {
      ctx.fillStyle = '#5c4a38';
      ctx.beginPath();
      ctx.arc(0, s * 0.58, 0.46, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

// ============================================================================
// ANATOMICAL GROUND SHADOWS (Contact AO + Directional Cast Shadow)
// ============================================================================

export function drawAnatomicalGroundShadow(
  ctx: CanvasRenderingContext2D,
  a: Animal,
  sun: SunShadowState,
  nightAlpha: number,
  isWinter: boolean
): void {
  if (!performanceConfig.enableShadows || nightAlpha > 0.84) return;
  const alt = Math.max(0, a.z || 0);
  const halfLen = a.bodyLength * 0.5;
  const halfWid = a.bodyWidth * 0.5;
  const isDowned = a.state === 'dead' || a.state === 'knocked_down';
  const isResting = a.state === 'resting' || a.state === 'curled';
  const collapseT = isDowned ? clamp(a.collapseProgress ?? 1, 0, 1) : 0;
  const restT = isResting ? clamp(a.postureProgress ?? 1, 0, 1) : 0;
  const deathSide = (a.deathSide || 1) < 0 ? -1 : 1;

  let heightPx = halfWid * 1.05;
  if (a.species === 'moose' || a.species === 'horse') heightPx = halfLen * 0.42;
  else if (a.species === 'cow' || a.species === 'bear') heightPx = halfLen * 0.34;
  else if (a.species === 'roe_deer' || a.species === 'wolf') heightPx = halfLen * 0.32;
  else if (a.species === 'hedgehog' || a.species === 'squirrel') heightPx = halfWid * 0.65;
  heightPx *= lerp(1.0, 0.2, Math.max(collapseT, restT));

  const baseAlpha = clamp((0.36 - alt * 0.012) * (1.0 - nightAlpha * 0.82), 0.06, 0.38);

  // 1. Soft ground-contact AO directly underneath the body (shifts slightly with lateral collapse)
  ctx.save();
  ctx.translate(a.x, a.y);
  ctx.rotate(a.angle);
  const aoShiftY = collapseT * deathSide * halfWid * 0.22;
  const aoAlpha = clamp(baseAlpha * lerp(0.76, 1.0, collapseT) * (1 - alt * 0.04), 0.04, 0.36);
  const aoGrad = ctx.createRadialGradient(0, aoShiftY, halfWid * 0.18, 0, aoShiftY, Math.max(halfLen, halfWid) * 1.12);
  aoGrad.addColorStop(0, `rgba(6, 12, 10, ${aoAlpha.toFixed(3)})`);
  aoGrad.addColorStop(0.68, `rgba(6, 12, 10, ${(aoAlpha * 0.46).toFixed(3)})`);
  aoGrad.addColorStop(1, 'rgba(6, 12, 10, 0)');
  ctx.fillStyle = aoGrad;
  ctx.beginPath();
  ctx.ellipse(0, aoShiftY, halfLen * 1.04, halfWid * (1.1 + collapseT * 0.32), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Directional sun-projected cast shadow silhouette
  const castDist = heightPx * sun.lengthFactor * 0.4 + alt * 0.52;
  const shiftX = sun.shadowDirX * castDist;
  const shiftY = sun.shadowDirY * castDist;
  const shrink = clamp(1.0 - alt * 0.012, 0.68, 1.04);

  ctx.save();
  ctx.translate(a.x + shiftX, a.y + shiftY);
  ctx.rotate(a.angle);
  ctx.fillStyle = `rgba(8, 16, 14, ${(baseAlpha * 0.68).toFixed(3)})`;

  ctx.beginPath();
  if (a.state === 'curled') {
    ctx.arc(0, 0, halfWid * 1.06 * shrink, 0, Math.PI * 2);
  } else {
    ctx.ellipse(0, aoShiftY * 0.8, halfLen * 0.9 * shrink, halfWid * (0.92 + collapseT * 0.2) * shrink, 0, 0, Math.PI * 2);
  }
  ctx.fill();

  if (collapseT < 0.5 && restT < 0.5 && a.species !== 'hedgehog') {
    ctx.beginPath();
    const headExtend =
      a.species === 'moose' || a.species === 'horse' || a.species === 'roe_deer'
        ? halfLen * 1.1
        : halfLen * 0.9;
    ctx.ellipse(
      headExtend * shrink,
      Math.sin(a.headYaw) * halfWid * 0.32,
      halfLen * 0.26 * shrink,
      halfWid * 0.42 * shrink,
      a.headYaw * 0.6,
      0,
      Math.PI * 2
    );
    ctx.fill();

    if (a.hasAntlers && a.species === 'moose' && !isWinter) {
      ctx.beginPath();
      ctx.ellipse(headExtend * 0.94 * shrink, -halfWid * 1.12, halfWid * 0.5, halfWid * 0.9, 0.25, 0, Math.PI * 2);
      ctx.ellipse(headExtend * 0.94 * shrink, halfWid * 1.12, halfWid * 0.5, halfWid * 0.9, -0.25, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}
