/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
/** Top-down 2.5D animal rendering coordinator, seasonal pelage adaptation, and shadow dispatch. */
import { Animal, GameWorld } from './types';
import { getCurrentSunShadowState, SunShadowState } from './shadowSystem';
import { performanceConfig } from './performanceConfig';
import {
  AnimalRenderContext,
  clamp,
  computeQuadrupedLegs,
  drawAnatomicalGroundShadow,
  drawDownedBloodPool,
  drawWaterWakeRipples,
  lerp,
  mixColor,
  shadeColor,
} from './animalRenderUtils';
import {
  drawBear,
  drawFox,
  drawHare,
  drawHedgehog,
  drawMoose,
  drawRoeDeer,
  drawSquirrel,
  drawWildBoar,
  drawWolf,
} from './animalSpeciesWild';
import {
  drawCat,
  drawCow,
  drawDog,
  drawHorse,
  drawSheep,
} from './animalSpeciesDomestic';

function buildAnimalRenderContext(
  a: Animal,
  sun: SunShadowState,
  nowSec: number,
  isWinter: boolean,
  nightAlpha: number,
  detailZoom: boolean
): AnimalRenderContext {
  const halfLen = a.bodyLength * 0.5;
  const halfWid = a.bodyWidth * 0.5;

  const isDowned = a.state === 'dead' || a.state === 'knocked_down';
  const isDead = a.state === 'dead';
  const isResting = a.state === 'resting' || a.state === 'curled';
  const isSwimming = a.gaitType === 'swim';
  const deathSide: -1 | 1 = (a.deathSide || 1) < 0 ? -1 : 1;

  const collapseT = isDowned ? clamp(a.collapseProgress ?? 1, 0, 1) : 0;
  const restT = isResting ? clamp(a.postureProgress ?? 1, 0, 1) : 0;
  const crushed = clamp(a.crushedLevel || 0, 0, 1);

  // Subtle struggle twitch/head lift while alive and knocked down
  const struggle =
    a.state === 'knocked_down'
      ? Math.sin((a.strugglePhase ?? nowSec * 4.5) + a.seed) * 0.5 +
        Math.sin((a.strugglePhase ?? nowSec * 4.5) * 2.3) * 0.5
      : 0;

  const legs = computeQuadrupedLegs(a, halfLen, halfWid, collapseT, restT);

  // Transform world sun direction into animal-local coordinates (+X forward, +Y right)
  const cosA = Math.cos(a.angle);
  const sinA = Math.sin(a.angle);
  const sunLX = sun.sunDirX * cosA + sun.sunDirY * sinA;
  const sunLY = -sun.sunDirX * sinA + sun.sunDirY * cosA;

  // Seasonal pelage adaptation (winter coat molting)
  let baseCol = a.coat.baseColor;
  let secCol = a.coat.secondaryColor;
  let bellyCol = a.coat.bellyColor;
  const accentCol = a.coat.accentColor;

  if (isWinter) {
    if (a.species === 'hare') {
      baseCol = '#f1f5f9';
      secCol = '#cbd5e1';
      bellyCol = '#ffffff';
    } else if (a.species === 'roe_deer') {
      baseCol = '#7c766e';
      secCol = '#5c5751';
      bellyCol = '#cbd5e1';
    } else if (a.species === 'squirrel') {
      baseCol = '#94a3b8';
      secCol = '#64748b';
      bellyCol = '#f1f5f9';
    }
  }

  // Precompute 3D volumetric shading ramp
  const deepShadow = shadeColor(baseCol, 0.56);
  const midShadow = shadeColor(baseCol, 0.78);
  const highlightCol = mixColor(shadeColor(baseCol, 1.24), '#fff7ed', 0.14);
  const rimCol = mixColor(shadeColor(baseCol, 1.38), '#fef3c7', 0.28);

  // Dead animals do not breathe; knocked_down animals breathe heavily and irregularly
  const breath = isDead
    ? 0.98
    : a.state === 'knocked_down'
      ? 1.0 + Math.sin(a.breathPhase * 1.9) * 0.042
      : 1.0 + Math.sin(a.breathPhase) * 0.024;

  // Grazing / drinking / rooting extends neck forward & lowers head; alert pulls neck up/back
  const pitch = a.headPitch || 0;
  const headDrop = pitch < -0.15 ? -pitch * halfLen * 0.18 : 0;
  const neckExtend =
    collapseT > 0.1
      ? lerp(1.0, 1.08, collapseT)
      : pitch < 0
        ? 1.0 + clamp(-pitch, 0, 1) * 0.26
        : 1.0 - clamp(pitch, 0, 1) * 0.22;

  // Independent ear flick offset
  const twitchAmt = a.earTwitchTimer && a.earTwitchTimer > 0 ? Math.sin(a.earTwitchTimer * 38) * 0.42 : 0;
  const earTwitchL = a.earTwitchSide === -1 ? twitchAmt : 0;
  const earTwitchR = a.earTwitchSide === 1 ? twitchAmt : 0;

  // Lateral head yaw when collapsed onto ground side (head relaxes gently onto cheek)
  const headCollapseYaw =
    collapseT * (deathSide * 0.46 + (a.state === 'knocked_down' ? -deathSide * Math.max(0, struggle) * 0.18 : 0));

  const stalkCrouch = a.actionSubstate === 'stalking' ? 1 : 0;
  const sentinelSit = a.actionSubstate === 'sitting' || a.actionSubstate === 'sentinel' ? 1 : 0;

  return {
    a,
    halfLen,
    halfWid,
    nowSec,
    isWinter,
    nightAlpha,
    detailZoom,
    baseCol,
    secCol,
    bellyCol,
    accentCol,
    deepShadow,
    midShadow,
    highlightCol,
    rimCol,
    sunLX,
    sunLY,
    stretch: legs.bodyStretch,
    breath,
    spineBend: a.spineBend || 0,
    tailWag: isDead ? 0 : Math.sin(a.tailPhase) * (0.35 + a.tailHeight * 0.45),
    headDrop,
    neckExtend,
    isDowned,
    isDead,
    isResting,
    isSwimming,
    collapseT,
    restT,
    deathSide,
    crushed,
    struggle,
    headCollapseYaw,
    earTwitchL,
    earTwitchR,
    stalkCrouch,
    sentinelSit,
    legs,
  };
}

/**
 * Renders a single animal's articulated ultra-realistic model in local space (centered at 0,0, facing +X).
 * Preserves full species anatomy across standing, moving, resting, swimming, stunned, and dead postures.
 */
export function drawAnimalSpeciesBody(
  ctx: CanvasRenderingContext2D,
  a: Animal,
  sun: SunShadowState,
  nowSec: number,
  isWinter: boolean,
  nightAlpha: number,
  detailZoom: boolean
): void {
  const r = buildAnimalRenderContext(a, sun, nowSec, isWinter, nightAlpha, detailZoom);

  drawWaterWakeRipples(ctx, r);

  if (r.isDowned) {
    drawDownedBloodPool(ctx, r);
  }

  switch (a.species) {
    case 'moose':
      drawMoose(ctx, r);
      return;
    case 'roe_deer':
      drawRoeDeer(ctx, r);
      return;
    case 'wild_boar':
      drawWildBoar(ctx, r);
      return;
    case 'bear':
      drawBear(ctx, r);
      return;
    case 'wolf':
      drawWolf(ctx, r);
      return;
    case 'fox':
      drawFox(ctx, r);
      return;
    case 'squirrel':
      drawSquirrel(ctx, r);
      return;
    case 'hedgehog':
      drawHedgehog(ctx, r);
      return;
    case 'hare':
      drawHare(ctx, r);
      return;
    case 'cow':
      drawCow(ctx, r);
      return;
    case 'sheep':
      drawSheep(ctx, r);
      return;
    case 'horse':
      drawHorse(ctx, r);
      return;
    case 'dog':
      drawDog(ctx, r);
      return;
    case 'cat':
      drawCat(ctx, r);
      return;
  }
}

export class AnimalRenderer {
  public static renderAnimals(
    ctx: CanvasRenderingContext2D,
    world: GameWorld,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    nightAlpha: number,
    cameraZoom: number
  ) {
    const animals = world.animals;
    if (!performanceConfig.enableAnimals || !animals || animals.length === 0) return;

    const nowSec = typeof performance !== 'undefined' ? performance.now() * 0.001 : 0;
    const sun = getCurrentSunShadowState();
    const season = world.calendar?.season || world.season || 'summer';
    const isWinter = season === 'winter' || (world.snowCover ?? 0) > 0.55;
    const detailZoom = cameraZoom > 0.48 && !performanceConfig.lowQualityRendering;

    ctx.save();
    for (let i = 0; i < animals.length; i++) {
      const a = animals[i];
      if (a.state === 'in_tree') continue; // Squirrels hidden up inside pine/birch canopy
      const pad = Math.max(28, a.bodyLength * 1.5);
      if (a.x < minX - pad || a.x > maxX + pad || a.y < minY - pad || a.y > maxY + pad) {
        continue;
      }

      const visualY = a.y - (a.z || 0) * 0.72;

      // 1. Anatomical Contact AO + Directional Sun-Projected Cast Shadow
      drawAnatomicalGroundShadow(ctx, a, sun, nightAlpha, isWinter);

      // 2. Articulated Top-Down 2.5D Ultra-Realistic Species Model
      ctx.save();
      ctx.translate(a.x, visualY);
      ctx.rotate(a.angle);

      if (a.z > 0.5) {
        const zScale = 1.0 + Math.min(0.24, a.z * 0.012);
        ctx.scale(zScale, zScale);
      }

      drawAnimalSpeciesBody(ctx, a, sun, nowSec, isWinter, nightAlpha, detailZoom);

      if (a.anatomy && (a.anatomy.bloodLoss > 3 || a.anatomy.gunshotCount > 0)) {
        const halfL = (a.bodyLength || 14) * 0.5;
        const lean = (a.state === 'dead' || a.state === 'knocked_down')
          ? (a.collapseProgress ?? 1) * (a.deathSide || 1) * (a.bodyWidth * 0.14)
          : 0;
        ctx.fillStyle = 'rgba(136, 19, 24, 0.72)';
        if (a.anatomy.zones.vitals.length > 0) {
          ctx.beginPath();
          ctx.ellipse(halfL * 0.2, lean, Math.max(1.3, halfL * 0.22), Math.max(1.1, halfL * 0.16), 0, 0, Math.PI * 2);
          ctx.fill();
        }
        if (a.anatomy.zones.head.length > 0) {
          ctx.beginPath();
          ctx.arc(halfL * 0.72, lean * 1.1, Math.max(1.0, halfL * 0.14), 0, Math.PI * 2);
          ctx.fill();
        }
        if (a.anatomy.zones.abdomen.length > 0) {
          ctx.beginPath();
          ctx.ellipse(-halfL * 0.25, lean, Math.max(1.2, halfL * 0.2), Math.max(1.0, halfL * 0.15), 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.restore();
    }
    ctx.restore();
  }
}
