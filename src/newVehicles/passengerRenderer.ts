/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { DeformVertex } from '../types';
import type { VehicleRenderContext } from '../vehicleArchetypes';
import { traceSoftbodyPath } from '../softbodyVisuals';
import { getEngineBayLayout } from '../engineBlueprint';
import {
  createArticulatedHoodDeform,
  drawDetachedHoodHingeStubs,
  drawNativeHoodOverEffects,
  drawNativeHoodUnderEffects,
  isVehicleHoodVisualOpenOrBuckled,
} from '../engineBayVisuals';
import {
  colorLuminance,
  DeformFn,
  drawDeformedDot,
  fillPoly,
  Pt,
  shadePaint,
  strokePoly,
  tracePoly,
} from '../vehicleModelPrimitives';
import {
  buildPassengerOpticsContext,
  drawMirroredQuad,
  drawRoundedRect,
  PassengerOpticsContext,
  renderNewChassisHardware,
  renderNewCHMSL,
  renderNewFrontFascia,
  renderNewFrontOptics,
  renderNewHoodSculpt,
  renderNewRearFascia,
  renderNewRearOptics,
  renderNewRoofFeatures,
  renderNewSpoiler,
  renderNewWingMirrors,
} from './opticsAndDetails';
import type { NewPassengerVisualSpec, NewVehicleEntry } from './types';

function resolveBasePaint(vCtx: VehicleRenderContext, entry: NewVehicleEntry): string {
  const fallback = entry.meta.availableColors[0]?.hex || '#64748b';
  return vCtx.car.color || fallback;
}

function buildFallbackBodyPoly(
  halfL: number,
  halfW: number,
  fc: number,
  rc: number,
  p: NewPassengerVisualSpec
): { x: number; y: number }[] {
  const bc = p.bodyClass;
  const noseW = halfW * Math.min(0.96, Math.max(0.70, p.noseWFrac));
  const tailW = halfW * Math.min(0.96, Math.max(0.58, p.tailWFrac));
  const waistW = halfW * (1 - (p.waistPinch ?? 0));
  const rearHipW = bc === 'pickup' && p.dually
    ? halfW + 2.0
    : bc === 'supercar'
      ? halfW * 1.04
      : bc === 'muscle'
        ? halfW * 1.02
        : bc === 'coupe'
          ? halfW * 0.99
          : halfW + (p.fenderFlare ?? 0) * 0.45;
  const frontShoulderW = Math.max(noseW, halfW * (bc === 'supercar' ? 0.95 : 0.98) + (p.fenderFlare ?? 0) * 0.3);
  const tailCornerW = bc === 'box4x4' || bc === 'suv' || bc === 'wagon' || bc === 'pickup'
    ? Math.max(tailW, rearHipW * 0.95)
    : Math.max(tailW, rearHipW * 0.91);
  const noseInset = bc === 'box4x4' ? 0.15 : bc === 'supercar' ? 1.8 : 0.85;
  const tailInset = bc === 'box4x4' || bc === 'wagon' || bc === 'pickup' ? 0.25 : 0.55;
  const cornerInset = bc === 'supercar' ? 3.2 : bc === 'box4x4' ? 1.5 : 2.1;
  const rearHipX = bc === 'pickup' ? -halfL * 0.55 : bc === 'wagon' || bc === 'suv' ? -halfL * 0.50 : -halfL * 0.45;

  return [
    { x: halfL - fc + (bc === 'supercar' ? 0.45 : 0), y: 0 },
    { x: halfL - fc - noseInset, y: noseW },
    { x: halfL - cornerInset, y: frontShoulderW },
    { x: halfL * 0.42, y: waistW },
    { x: 0, y: waistW },
    { x: rearHipX, y: rearHipW },
    { x: -halfL + (bc === 'box4x4' ? 0.45 : 1.0), y: tailCornerW },
    { x: -halfL + rc + tailInset, y: tailW * 0.72 },
    { x: -halfL + rc, y: 0 },
    { x: -halfL + rc + tailInset, y: -tailW * 0.72 },
    { x: -halfL + (bc === 'box4x4' ? 0.45 : 1.0), y: -tailCornerW },
    { x: rearHipX, y: -rearHipW },
    { x: 0, y: -waistW },
    { x: halfL * 0.42, y: -waistW },
    { x: halfL - cornerInset, y: -frontShoulderW },
    { x: halfL - fc - noseInset, y: -noseW },
  ];
}

function drawWheelUnit(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  wheelL: number,
  wheelW: number,
  steerAngle: number,
  tireStyle: NewPassengerVisualSpec['tireStyle']
): void {
  ctx.save();
  ctx.translate(x, y);
  if (steerAngle !== 0) ctx.rotate(steerAngle);

  const hl = wheelL * 0.5;
  const hw = wheelW * 0.5;
  const r = Math.min(1.1, hw * 0.45);
  const isOffroad = tireStyle === 'offroad' || tireStyle === 'heavy_dually';
  const isSport = tireStyle === 'sport';

  ctx.fillStyle = '#0d1117';
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(-hl, -hw, wheelL, wheelW, r);
  } else {
    ctx.rect(-hl, -hw, wheelL, wheelW);
  }
  ctx.fill();

  ctx.fillStyle = isOffroad ? '#242b35' : isSport ? '#161d26' : '#1b222c';
  ctx.fillRect(-hl + 0.65, -hw + 0.32, wheelL - 1.3, wheelW - 0.64);

  ctx.strokeStyle = 'rgba(0, 0, 0, 0.58)';
  ctx.lineWidth = isOffroad ? 0.58 : isSport ? 0.34 : 0.42;
  const step = isOffroad ? 1.5 : isSport ? 2.3 : 1.85;
  ctx.beginPath();
  for (let tx = -hl + 1.1; tx <= hl - 1.1; tx += step) {
    ctx.moveTo(tx, -hw + 0.2);
    ctx.lineTo(tx, hw - 0.2);
  }
  ctx.stroke();

  if (isSport) {
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.lineWidth = 0.42;
    ctx.beginPath();
    ctx.moveTo(-hl + 0.9, -hw * 0.28);
    ctx.lineTo(hl - 0.9, -hw * 0.28);
    ctx.moveTo(-hl + 0.9, hw * 0.28);
    ctx.lineTo(hl - 0.9, hw * 0.28);
    ctx.stroke();
  }

  ctx.strokeStyle = tireStyle === 'classic_thin' ? 'rgba(226, 232, 240, 0.34)' : 'rgba(148, 163, 184, 0.22)';
  ctx.lineWidth = 0.4;
  ctx.strokeRect(-hl + 0.28, -hw + 0.28, wheelL - 0.56, wheelW - 0.56);

  ctx.restore();
}

export function renderNewPassengerWheels(vCtx: VehicleRenderContext, entry: NewVehicleEntry): void {
  const { ctx, car, halfL, halfW } = vCtx;
  const p = entry.passenger;
  if (!p) return;

  const isOffroad = p.tireStyle === 'offroad' || p.tireStyle === 'heavy_dually';
  const isClassic = p.tireStyle === 'classic_thin';
  const wbRatio = Math.min(0.84, Math.max(0.45, (car.wheelBase || entry.meta.wheelBase) / Math.max(1, car.length || entry.meta.length)));
  const frontAxleX = halfL * wbRatio;
  const rearAxleX = -halfL * wbRatio;
  const wheelL = p.bodyClass === 'micro' ? 9.5 : isOffroad ? 13.5 : 12.2;
  const wheelW = p.bodyClass === 'micro' ? 3.8 : isClassic ? 4.2 : isOffroad ? 5.6 : p.bodyClass === 'supercar' ? 5.4 : 4.8;
  const tuckedTrackY = halfW - wheelW * 0.55;
  const steer = car.steerAngle || 0;

  drawWheelUnit(ctx, rearAxleX, -tuckedTrackY, wheelL, wheelW, 0, p.tireStyle);
  drawWheelUnit(ctx, rearAxleX, tuckedTrackY, wheelL, wheelW, 0, p.tireStyle);
  if (p.dually) {
    const outerY = halfW + 1.4 - wheelW * 0.45;
    drawWheelUnit(ctx, rearAxleX, -outerY, wheelL, wheelW * 0.92, 0, 'heavy_dually');
    drawWheelUnit(ctx, rearAxleX, outerY, wheelL, wheelW * 0.92, 0, 'heavy_dually');
  }
  drawWheelUnit(ctx, frontAxleX, -tuckedTrackY, wheelL, wheelW, steer, p.tireStyle);
  drawWheelUnit(ctx, frontAxleX, tuckedTrackY, wheelL, wheelW, steer, p.tireStyle);
}

function renderPassengerSurfaceAccents(
  ctx: CanvasRenderingContext2D,
  entry: NewVehicleEntry,
  p: NewPassengerVisualSpec,
  halfL: number,
  halfW: number,
  frontX: number,
  rearX: number,
  hoodBackX: number,
  rearDeckStartX: number,
  basePaint: string,
  deform: DeformFn
): void {
  const lum = colorLuminance(basePaint);
  const stripeCol = p.stripeColor || (lum > 0.55 ? '#111827' : '#f1f5f9');

  if (p.woodPanels) {
    for (const side of [-1, 1] as const) {
      drawMirroredQuad(
        ctx,
        rearX + 1.8, halfW * 0.78,
        hoodBackX - 0.5, halfW * 0.78,
        hoodBackX - 0.8, halfW + 0.3,
        rearX + 1.5, halfW + 0.3,
        side,
        '#713f12',
        deform,
        '#fef3c7',
        0.55
      );
      strokePoly(ctx, [[rearX + 2.2, halfW * 0.88 * side], [hoodBackX - 1.0, halfW * 0.88 * side]], '#451a03', 0.4, deform);
    }
  }

  if (p.racingStripes && p.racingStripes !== 'none') {
    if (p.racingStripes === 'twin') {
      for (const side of [-1, 1] as const) {
        drawRoundedRect(ctx, hoodBackX - 0.4, side < 0 ? -2.25 : 0.55, Math.max(2, frontX - hoodBackX + 0.5), 1.7, 0.15, stripeCol, deform);
        if (rearDeckStartX - rearX > 2.2) {
          drawRoundedRect(ctx, rearX + 0.6, side < 0 ? -2.25 : 0.55, rearDeckStartX - rearX - 0.4, 1.7, 0.15, stripeCol, deform);
        }
      }
    } else if (p.racingStripes === 'center') {
      drawRoundedRect(ctx, hoodBackX - 0.4, -2.55, Math.max(2, frontX - hoodBackX + 0.5), 5.1, 0.2, stripeCol, deform);
      if (rearDeckStartX - rearX > 2.2) {
        drawRoundedRect(ctx, rearX + 0.6, -2.55, rearDeckStartX - rearX - 0.4, 5.1, 0.2, stripeCol, deform);
      }
    } else {
      drawRoundedRect(ctx, hoodBackX - 0.4, -3.2, Math.max(2, frontX - hoodBackX + 0.5), 1.85, 0.15, stripeCol, deform);
      if (rearDeckStartX - rearX > 2.2) {
        drawRoundedRect(ctx, rearX + 0.6, -3.2, rearDeckStartX - rearX - 0.4, 1.85, 0.15, stripeCol, deform);
      }
    }
  }

  if (entry.meta.type === 'nv_micro_taejin_bubble') {
    for (const side of [-1, 1] as const) {
      drawMirroredQuad(
        ctx,
        -halfL * 0.2, halfW * 0.72,
        -halfL * 0.78, halfW * 0.7,
        -halfL + 1.5, halfW * 0.94,
        -halfL * 0.15, halfW + 0.2,
        side,
        '#cbd5e1',
        deform
      );
    }
  }
}

export function renderNewPassengerChassis(
  vCtx: VehicleRenderContext,
  entry: NewVehicleEntry,
  bodyPoly?: { x: number; y: number }[],
  polyDvs?: DeformVertex[]
): void {
  const { ctx, car, halfL, halfW, fc, rc, deform, nightAlpha } = vCtx;
  const p = entry.passenger;
  if (!p) return;

  const oc: PassengerOpticsContext = buildPassengerOpticsContext(car, entry, nightAlpha);
  const effectivePoly = bodyPoly && bodyPoly.length >= 3 ? bodyPoly : buildFallbackBodyPoly(halfL, halfW, fc, rc, p);
  const hoodBayOpen = p.bodyClass !== 'supercar' && !p.rearEngine && !p.midEngine && isVehicleHoodVisualOpenOrBuckled(car);

  const basePaint = resolveBasePaint(vCtx, entry);
  const darkPaint = shadePaint(basePaint, -0.34);
  const midDarkPaint = shadePaint(basePaint, -0.14);
  const brightPaint = shadePaint(basePaint, 0.24);
  const specPaint = shadePaint(basePaint, 0.42);
  const panelSeam = colorLuminance(basePaint) > 0.45 ? 'rgba(15, 23, 42, 0.36)' : 'rgba(2, 6, 23, 0.56)';
  const edgeHighlight = 'rgba(255, 255, 255, 0.22)';

  const frontX = halfL - fc;
  const rearX = -halfL + rc;
  const hoodBackX = halfL * p.wsFrontFrac;
  const rearDeckStartX = halfL * p.rearGlassFrac;

  ctx.save();
  ctx.beginPath();
  traceSoftbodyPath(ctx, effectivePoly, polyDvs);
  ctx.closePath();
  ctx.clip();

  const maxBodyW = p.dually ? halfW + 2.2 : halfW + 0.7;
  const bodyGrad = ctx.createLinearGradient(0, -maxBodyW, 0, maxBodyW);
  bodyGrad.addColorStop(0.0, darkPaint);
  bodyGrad.addColorStop(0.09, midDarkPaint);
  bodyGrad.addColorStop(0.20, brightPaint);
  bodyGrad.addColorStop(0.27, basePaint);
  bodyGrad.addColorStop(0.50, shadePaint(basePaint, 0.10));
  bodyGrad.addColorStop(0.73, basePaint);
  bodyGrad.addColorStop(0.80, brightPaint);
  bodyGrad.addColorStop(0.91, midDarkPaint);
  bodyGrad.addColorStop(1.0, darkPaint);
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(-halfL - 4, -maxBodyW - 2, halfL * 2 + 8, maxBodyW * 2 + 4);

  const longGrad = ctx.createLinearGradient(rearX, 0, frontX, 0);
  longGrad.addColorStop(0.0, 'rgba(2, 6, 23, 0.24)');
  longGrad.addColorStop(0.08, 'rgba(2, 6, 23, 0.04)');
  longGrad.addColorStop(0.50, 'rgba(255, 255, 255, 0.04)');
  longGrad.addColorStop(0.90, 'rgba(2, 6, 23, 0.04)');
  longGrad.addColorStop(1.0, 'rgba(2, 6, 23, 0.26)');
  ctx.fillStyle = longGrad;
  ctx.fillRect(-halfL - 4, -maxBodyW - 2, halfL * 2 + 8, maxBodyW * 2 + 4);

  renderPassengerSurfaceAccents(ctx, entry, p, halfL, halfW, frontX, rearX, hoodBackX, rearDeckStartX, basePaint, deform);

  const wbRatio = Math.min(0.84, Math.max(0.45, (car.wheelBase || entry.meta.wheelBase) / Math.max(1, car.length || entry.meta.length)));
  const frontAxleX = halfL * wbRatio;
  const rearAxleX = -halfL * wbRatio;
  const archHalfL = p.bodyClass === 'micro' ? 5.6 : 7.6;

  for (const side of [-1, 1] as const) {
    for (const ax of [frontAxleX, rearAxleX]) {
      const archInner = halfW * 0.85;
      const archOuter = p.dually && ax < 0 ? halfW + 2.3 : halfW + 0.5;
      if (p.archCladding) {
        drawMirroredQuad(
          ctx,
          ax - archHalfL, archInner,
          ax - archHalfL * 0.72, archOuter,
          ax + archHalfL * 0.72, archOuter,
          ax + archHalfL, archInner,
          side,
          '#1e242c',
          deform,
          'rgba(0,0,0,0.48)',
          0.35
        );
      } else {
        strokePoly(
          ctx,
          [
            [ax - archHalfL * 0.85, (halfW - 0.6) * side],
            [ax - archHalfL * 0.4, (halfW - 1.55) * side],
            [ax + archHalfL * 0.4, (halfW - 1.55) * side],
            [ax + archHalfL * 0.85, (halfW - 0.6) * side],
          ],
          edgeHighlight,
          0.6,
          deform
        );
      }
    }

    if (p.dually) {
      strokePoly(
        ctx,
        [
          [-halfL * 0.14, (halfW - 0.25) * side],
          [-halfL * 0.28, (halfW + 1.85) * side],
          [-halfL + 1.8, (halfW + 1.85) * side],
        ],
        panelSeam,
        0.72,
        deform
      );
      for (const [mx, col] of [
        [-halfL * 0.24, oc.lights.positionOn ? '#f59e0b' : '#78350f'],
        [-halfL + 2.2, oc.lights.positionOn ? '#ef4444' : '#7f1d1d'],
      ] as [number, string][]) {
        drawDeformedDot(ctx, mx, (halfW + 1.45) * side, 0.35, col, deform);
      }
    }

    if (p.archCladding) {
      drawRoundedRect(
        ctx,
        rearAxleX + archHalfL - 0.6,
        side < 0 ? -halfW - 0.2 : halfW - 1.25,
        Math.max(4, frontAxleX - rearAxleX - archHalfL * 2 + 1.2),
        1.45,
        0.2,
        '#181e26',
        deform
      );
    }

    if (p.bodyClass === 'supercar') {
      drawMirroredQuad(
        ctx,
        halfL * 0.08, halfW * 0.78,
        -halfL * 0.24, halfW * 0.68,
        -halfL * 0.34, halfW * 0.96,
        halfL * 0.05, halfW * 0.96,
        side,
        '#0c111a',
        deform,
        edgeHighlight,
        0.4
      );
    }

    if (p.rearEngine) {
      for (let gx = -halfL * 0.24; gx > -halfL * 0.44; gx -= 1.25) {
        strokePoly(ctx, [[gx, halfW * 0.76 * side], [gx - 0.5, halfW * 0.94 * side]], '#0f172a', 0.48, deform);
      }
    }
  }

  const beltFrontX = hoodBackX - 0.6;
  const beltRearX = rearDeckStartX + 0.6;
  const doorFrontX = halfL * Math.min(p.wsFrontFrac - 0.06, p.wsFrontFrac * 0.85);
  const doorMidX = halfL * ((p.wsRearFrac + p.roofRearFrac) * 0.5);
  const doorRearX = p.bodyClass === 'pickup'
    ? halfL * p.rearGlassFrac - 0.4
    : Math.max(rearX + 4.0, halfL * Math.max(-0.56, p.roofRearFrac - 0.14));

  for (const side of [-1, 1] as const) {
    const sy = halfW * 0.84 * side;
    const oy = halfW * 0.96 * side;

    strokePoly(ctx, [[frontX - 4.0, sy * 0.94], [rearX + 3.0, sy * 0.96]], edgeHighlight, 0.52, deform);

    if (p.chromeTrim || p.bumper === 'unpainted_90s') {
      const mCol = p.chromeTrim ? 'rgba(226, 232, 240, 0.65)' : '#1e242d';
      strokePoly(ctx, [[beltFrontX - 1.2, oy * 0.96], [beltRearX + 1.5, oy * 0.96]], mCol, p.chromeTrim ? 0.55 : 0.75, deform);
    }

    strokePoly(ctx, [[doorFrontX, sy], [doorFrontX + 0.4, oy]], panelSeam, 0.55, deform);
    if (p.doors === 4) {
      strokePoly(ctx, [[doorMidX, sy], [doorMidX, oy]], panelSeam, 0.58, deform);
      strokePoly(ctx, [[doorRearX, sy], [doorRearX - 0.4, oy]], panelSeam, 0.55, deform);
    } else {
      const coupeDoorRear = doorMidX - 3.6;
      strokePoly(ctx, [[coupeDoorRear, sy], [coupeDoorRear - 0.3, oy]], panelSeam, 0.58, deform);
    }

    const handleStyle = p.doorHandleStyle || (p.chromeTrim ? 'chrome' : 'body');
    const handleColor =
      handleStyle === 'chrome'
        ? '#e2e8f0'
        : handleStyle === 'black'
          ? '#1e293b'
          : handleStyle === 'flush'
            ? shadePaint(basePaint, -0.22)
            : shadePaint(basePaint, 0.25);
    const handleLen = handleStyle === 'flush' ? 1.7 : 1.5;
    const handleY = halfW * 0.86 * side - 0.3;

    const frontHandleX = p.doors === 4 ? doorMidX + 1.3 : doorMidX - 2.3;
    drawRoundedRect(ctx, frontHandleX, handleY, handleLen, 0.6, 0.2, handleColor, deform, panelSeam, 0.3);
    if (p.doors === 4) {
      drawRoundedRect(ctx, doorRearX + 1.2, handleY, handleLen, 0.6, 0.2, handleColor, deform, panelSeam, 0.3);
    }

    if (oc.hasFenderRepeaters) {
      const isLeft = side < 0;
      const sigInt = isLeft ? oc.turnIntensityLeft : oc.turnIntensityRight;
      const rCol = sigInt > 0.06 ? `rgba(245, 158, 11, ${(0.55 + 0.45 * sigInt).toFixed(2)})` : '#b45309';
      const repX = frontAxleX - archHalfL - 1.2;
      const repY = halfW * 0.90 * side;
      if (oc.repeaterStyle === 'fender_round') {
        drawDeformedDot(ctx, repX, repY, 0.42, rCol, deform, '#0f172a', 0.2);
      } else {
        drawRoundedRect(ctx, repX - 0.6, repY - 0.28, 1.2, 0.56, 0.14, rCol, deform, '#0f172a', 0.2);
      }
    }
  }

  const capX = (entry.meta.length || halfL * 2) * entry.meta.fuelCapOffset.localFFrac;
  const capSide = entry.meta.fuelCapOffset.localRFrac >= 0 ? 1 : -1;
  drawRoundedRect(ctx, capX - 1.0, halfW * 0.80 * capSide - 0.65, 2.0, 1.3, 0.35, shadePaint(basePaint, -0.06), deform, panelSeam, 0.48);

  if (hoodBackX < frontX - 2) {
    drawRoundedRect(
      ctx,
      hoodBackX - 0.4,
      -halfW * 0.72,
      1.6,
      halfW * 1.44,
      0.35,
      '#141922',
      deform,
      panelSeam,
      0.35
    );
  }
  if (hoodBayOpen) {
    drawRoundedRect(ctx, hoodBackX + 0.5, -halfW * 0.68, Math.max(3, frontX - hoodBackX - 2.0), halfW * 1.36, 0.6, '#0b0f17', deform);
  }

  if (p.bodyClass === 'pickup') {
    const bedFrontX = halfL * p.rearGlassFrac - 1.0;
    const bedRearX = rearX + 1.65;
    const bedLen = Math.max(6, bedFrontX - bedRearX);
    const bedHalfW = halfW * 0.78;
    const bedRailW = halfW * 0.90;

    drawRoundedRect(ctx, bedRearX - 0.4, -bedRailW, bedLen + 0.8, bedRailW * 2, 0.4, '#11161f', deform);

    if (p.bedLiner === 'tonneau') {
      drawRoundedRect(ctx, bedRearX + 0.15, -bedHalfW, bedLen - 0.3, bedHalfW * 2, 0.35, '#171c25', deform, '#090d14', 0.45);
      for (const frac of [0.33, 0.66]) {
        const fx = bedRearX + bedLen * frac;
        strokePoly(ctx, [[fx, -bedHalfW + 0.3], [fx, bedHalfW - 0.3]], '#334155', 0.55, deform);
      }
    } else if (p.bedLiner === 'wood') {
      drawRoundedRect(ctx, bedRearX + 0.2, -bedHalfW, bedLen - 0.4, bedHalfW * 2, 0.3, '#5c3317', deform, '#271406', 0.45);
      for (let ry = -bedHalfW + 1.25; ry < bedHalfW - 0.8; ry += 1.45) {
        strokePoly(ctx, [[bedRearX + 0.5, ry], [bedFrontX - 0.5, ry]], '#cbd5e1', 0.38, deform);
      }
    } else {
      drawRoundedRect(ctx, bedRearX + 0.2, -bedHalfW, bedLen - 0.4, bedHalfW * 2, 0.35, '#0f141d', deform, '#05080f', 0.5);
      for (let ry = -bedHalfW + 1.2; ry <= bedHalfW - 1.2; ry += 1.35) {
        strokePoly(ctx, [[bedRearX + 0.7, ry], [bedFrontX - 0.7, ry]], '#1e2736', 0.48, deform);
      }
      for (const side of [-1, 1] as const) {
        drawRoundedRect(ctx, rearAxleX - 5.2, side < 0 ? -bedHalfW + 0.2 : bedHalfW - 2.6, 10.4, 2.4, 0.35, '#19202b', deform, '#090d14', 0.35);
      }
    }

    if (p.dually) {
      drawRoundedRect(ctx, bedFrontX - 4.4, -bedHalfW + 0.6, 4.0, (bedHalfW - 0.6) * 2, 0.3, '#94a3b8', deform, '#334155', 0.45);
      strokePoly(ctx, [[bedFrontX - 2.4, -bedHalfW + 1.0], [bedFrontX - 2.4, bedHalfW - 1.0]], '#cbd5e1', 0.4, deform);
    }

    if (p.rollbar) {
      const rx = bedFrontX - 1.1;
      strokePoly(ctx, [[rx, -bedRailW + 0.5], [rx, bedRailW - 0.5]], '#111827', 1.45, deform);
      for (const side of [-1, 1] as const) {
        strokePoly(ctx, [[rx, (bedRailW - 1.1) * side], [rx - 5.5, (bedRailW - 0.7) * side]], '#1e293b', 0.95, deform);
      }
      for (const ly of [-3.2, -1.1, 1.1, 3.2]) {
        drawDeformedDot(ctx, rx + 0.35, ly, 0.55, '#1e293b', deform, '#475569', 0.25);
        drawDeformedDot(ctx, rx + 0.45, ly, 0.3, oc.lights.highBeam || oc.lights.frontFogOn ? '#fef9c3' : '#64748b', deform);
      }
    }

    drawRoundedRect(ctx, rearX + 1.2, -1.8, 0.7, 3.6, 0.15, '#1e293b', deform);
  } else if (p.bodyClass === 'supercar' || p.midEngine) {
    const engineRearX = rearX + 2.8;
    const engineFrontX = rearDeckStartX + 0.2;
    if (engineFrontX - engineRearX > 2.5) {
      drawRoundedRect(ctx, engineRearX, -halfW * 0.46, engineFrontX - engineRearX, halfW * 0.92, 0.45, '#11161f', deform, panelSeam, 0.45);
      for (const side of [-1, 1] as const) {
        for (let lx = engineRearX + 1.4; lx < engineFrontX - 1.2; lx += 1.7) {
          strokePoly(ctx, [[lx, halfW * 0.56 * side], [lx + 0.4, halfW * 0.78 * side]], '#0b0f17', 0.6, deform);
        }
        drawMirroredQuad(ctx, engineFrontX - 0.5, halfW * 0.52, engineRearX + 0.5, halfW * 0.58, engineRearX - 0.5, halfW * 0.76, engineFrontX - 0.2, halfW * 0.72, side, specPaint, deform, panelSeam, 0.35);
      }
    }
  } else if ((p.bodyClass === 'sedan' || p.bodyClass === 'coupe' || p.bodyClass === 'muscle') && rearDeckStartX - rearX > 2.4) {
    const trunkW = halfW * 0.74;
    drawRoundedRect(ctx, rearX + 1.4, -trunkW, Math.max(2, rearDeckStartX - rearX - 1.7), trunkW * 2, 0.4, specPaint, deform, panelSeam, 0.5);
    if (p.chromeTrim) {
      strokePoly(ctx, [[rearX + 1.65, -trunkW * 0.52], [rearX + 1.65, trunkW * 0.52]], 'rgba(226, 232, 240, 0.76)', 0.58, deform);
    }
  }

  renderNewFrontFascia(ctx, entry, p, halfL, halfW, frontX, basePaint, oc, deform);
  renderNewRearFascia(ctx, p, halfW, rearX, oc, deform);
  renderNewFrontOptics(ctx, entry, p, halfL, halfW, frontX, oc, deform);
  renderNewRearOptics(ctx, p, halfL, halfW, rearX, oc, deform);

  ctx.restore();

  ctx.save();
  ctx.beginPath();
  traceSoftbodyPath(ctx, effectivePoly, polyDvs);
  ctx.closePath();
  ctx.strokeStyle = 'rgba(2, 6, 23, 0.65)';
  ctx.lineWidth = 0.95;
  ctx.stroke();
  ctx.restore();

  renderNewChassisHardware(ctx, p, halfL, halfW, frontX, rearX, oc, deform);
}

export function renderNewPassengerUpper(vCtx: VehicleRenderContext, entry: NewVehicleEntry): void {
  const { ctx, car, halfL, halfW, fc, rc, deform, nightAlpha } = vCtx;
  const p = entry.passenger;
  if (!p) return;

  const oc = buildPassengerOpticsContext(car, entry, nightAlpha);
  const basePaint = resolveBasePaint(vCtx, entry);
  const isContrastRoof = p.roof === 'contrast_roof' || p.roof === 'panoramic' || p.roof === 'targa_panel';
  const roofPaint = p.roofAccentHex || car.roofColor || (p.roof === 'contrast_roof' ? '#111827' : basePaint);

  const wsFrontX = halfL * p.wsFrontFrac - fc * 0.25;
  const wsRearX = halfL * p.wsRearFrac;
  const roofRearX = halfL * p.roofRearFrac;
  const rearGlassX = halfL * p.rearGlassFrac + rc * 0.25;

  const baseHalfW = halfW * p.cabinWFrac;
  const roofHalfW = halfW * p.roofWFrac;
  const isFastback = p.bodyClass === 'coupe' || p.bodyClass === 'supercar' || p.bodyClass === 'liftback';

  renderNewWingMirrors(ctx, p, halfW, wsFrontX, wsRearX, basePaint, oc, deform);

  const ghPoly: Pt[] = [
    [wsFrontX, -baseHalfW * 0.92],
    [wsFrontX + 0.55, 0],
    [wsFrontX, baseHalfW * 0.92],
    [wsRearX, baseHalfW],
    [roofRearX, baseHalfW * (isFastback ? 0.92 : 0.98)],
    [rearGlassX, baseHalfW * (isFastback ? 0.80 : 0.88)],
    [rearGlassX - 0.35, 0],
    [rearGlassX, -baseHalfW * (isFastback ? 0.80 : 0.88)],
    [roofRearX, -baseHalfW * (isFastback ? 0.92 : 0.98)],
    [wsRearX, -baseHalfW],
  ];

  ctx.save();
  tracePoly(ctx, ghPoly, deform, true);
  ctx.strokeStyle = 'rgba(2, 6, 23, 0.38)';
  ctx.lineWidth = 1.6;
  ctx.stroke();

  const glassGrad = ctx.createLinearGradient(rearGlassX, -baseHalfW, wsFrontX, baseHalfW);
  glassGrad.addColorStop(0.0, '#0b1220');
  glassGrad.addColorStop(0.35, '#132033');
  glassGrad.addColorStop(0.55, '#1b2d45');
  glassGrad.addColorStop(0.85, '#0f1a2b');
  glassGrad.addColorStop(1.0, '#09101c');
  ctx.fillStyle = glassGrad;
  ctx.fill();
  ctx.clip();

  const dashX = wsFrontX - (wsFrontX - wsRearX) * 0.34;
  fillPoly(
    ctx,
    [
      [wsFrontX + 1.0, -baseHalfW],
      [dashX, -baseHalfW * 0.92],
      [dashX, baseHalfW * 0.92],
      [wsFrontX + 1.0, baseHalfW],
    ],
    'rgba(2, 6, 23, 0.58)',
    deform
  );

  const [swx, swy] = deform(dashX - 0.85, -roofHalfW * 0.44);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 0.55;
  ctx.beginPath();
  ctx.arc(swx, swy, 1.0, 0, Math.PI * 2);
  ctx.stroke();

  const seatX = wsRearX - 1.4;
  for (const side of [-1, 1] as const) {
    drawRoundedRect(ctx, seatX - 1.4, roofHalfW * 0.48 * side - 1.15, 2.2, 2.3, 0.65, 'rgba(30, 41, 59, 0.52)', deform);
  }
  if (p.bodyClass !== 'pickup' && p.bodyClass !== 'supercar' && p.bodyClass !== 'micro') {
    const rSeatX = roofRearX + 0.8;
    for (const side of [-1, 1] as const) {
      drawRoundedRect(ctx, rSeatX - 0.8, roofHalfW * 0.45 * side - 0.9, 1.5, 1.8, 0.5, 'rgba(30, 41, 59, 0.45)', deform);
    }
  }

  const glareGrad = ctx.createLinearGradient(wsFrontX, -baseHalfW, wsRearX, baseHalfW);
  glareGrad.addColorStop(0.0, 'rgba(224, 242, 254, 0.0)');
  glareGrad.addColorStop(0.32, 'rgba(224, 242, 254, 0.16)');
  glareGrad.addColorStop(0.46, 'rgba(255, 255, 255, 0.24)');
  glareGrad.addColorStop(0.58, 'rgba(224, 242, 254, 0.05)');
  glareGrad.addColorStop(1.0, 'rgba(224, 242, 254, 0.0)');
  fillPoly(
    ctx,
    [
      [wsFrontX + 0.8, -baseHalfW],
      [wsFrontX + 0.8, baseHalfW],
      [wsRearX - 0.5, baseHalfW],
      [wsRearX - 0.5, -baseHalfW],
    ],
    glareGrad,
    deform
  );

  if (Math.abs(roofRearX - rearGlassX) > 1.2) {
    fillPoly(
      ctx,
      [
        [roofRearX + 0.3, -baseHalfW * 0.88],
        [roofRearX + 0.3, baseHalfW * 0.2],
        [rearGlassX - 0.5, baseHalfW * 0.65],
        [rearGlassX - 0.5, -baseHalfW * 0.88],
      ],
      'rgba(186, 230, 253, 0.09)',
      deform
    );
    const defStep = Math.max(0.85, (roofRearX - rearGlassX) / 5);
    for (let dx = rearGlassX + 0.7; dx < roofRearX - 0.5; dx += defStep) {
      strokePoly(ctx, [[dx, -roofHalfW * 0.78], [dx, roofHalfW * 0.78]], 'rgba(249, 115, 22, 0.14)', 0.25, deform);
    }
    if (p.bodyClass === 'muscle' && entry.meta.year < 1985) {
      for (let lx = rearGlassX + 0.8; lx < roofRearX - 0.5; lx += 1.25) {
        strokePoly(ctx, [[lx, -roofHalfW * 0.88], [lx, roofHalfW * 0.88]], '#0b0f17', 0.75, deform);
      }
    }
  }
  ctx.restore();

  strokePoly(
    ctx,
    ghPoly,
    p.chromeTrim ? 'rgba(226, 232, 240, 0.76)' : 'rgba(15, 23, 42, 0.85)',
    p.chromeTrim ? 0.75 : 0.65,
    deform,
    true
  );

  const pillarCol = isContrastRoof && p.roof === 'contrast_roof' ? '#111827' : shadePaint(basePaint, -0.08);
  const isEstateOrSuv = p.bodyClass === 'wagon' || p.bodyClass === 'suv' || p.bodyClass === 'crossover' || p.bodyClass === 'box4x4';
  for (const side of [-1, 1] as const) {
    strokePoly(ctx, [[wsFrontX - 0.1, baseHalfW * 0.90 * side], [wsRearX, roofHalfW * side]], pillarCol, 0.95, deform);
    if (p.doors === 4) {
      const bX = wsRearX * 0.52 + roofRearX * 0.48;
      strokePoly(ctx, [[bX, baseHalfW * 0.98 * side], [bX, roofHalfW * side]], '#0f172a', 1.05, deform);
    }
    const cRearX = isEstateOrSuv ? (wsRearX * 0.15 + roofRearX * 0.85) : rearGlassX + 0.2;
    strokePoly(
      ctx,
      [[roofRearX, roofHalfW * side], [cRearX, baseHalfW * (p.bodyClass === 'coupe' ? 0.84 : 0.94) * side]],
      pillarCol,
      p.bodyClass === 'hatch' || p.bodyClass === 'coupe' ? 1.1 : 1.25,
      deform
    );
    if (isEstateOrSuv) {
      strokePoly(ctx, [[roofRearX - 0.2, roofHalfW * side], [rearGlassX, baseHalfW * 0.88 * side]], pillarCol, 1.15, deform);
    }
  }

  const wsSpan = wsFrontX - wsRearX;
  const bladeLen = Math.min(4.4, roofHalfW * 0.82);
  const wAngle = car.wiperAngle !== undefined ? car.wiperAngle : 0;
  const pivotX = wsFrontX + 0.15;
  for (const pivotY of [-roofHalfW * 0.42, roofHalfW * 0.22]) {
    const baseAngle = -Math.PI * 0.5 + 0.18 + wAngle * 0.85;
    const tipX = pivotX - Math.sin(Math.abs(wAngle) * 0.9 + 0.22) * wsSpan * 0.62;
    const tipY = pivotY + Math.cos(baseAngle) * bladeLen * 0.45 - bladeLen * 0.55;
    strokePoly(ctx, [[pivotX, pivotY], [tipX, tipY]], '#0a0e14', 0.55, deform);
  }
  if (p.rearWiper) {
    const rwX = rearGlassX + 0.35;
    strokePoly(ctx, [[rwX, 0], [rwX + 0.75, 2.4]], '#0a0e14', 0.5, deform);
  }

  const rSideFrac = isFastback ? 0.90 : 0.96;
  const roofPoly: Pt[] = [
    [wsRearX, -roofHalfW * 0.96],
    [wsRearX + 0.45, 0],
    [wsRearX, roofHalfW * 0.96],
    [roofRearX, roofHalfW * rSideFrac],
    [roofRearX - 0.35, 0],
    [roofRearX, -roofHalfW * rSideFrac],
  ];
  const roofGrad = ctx.createLinearGradient(0, -roofHalfW, 0, roofHalfW);
  roofGrad.addColorStop(0.0, shadePaint(roofPaint, -0.18));
  roofGrad.addColorStop(0.18, shadePaint(roofPaint, 0.12));
  roofGrad.addColorStop(0.45, shadePaint(roofPaint, 0.26));
  roofGrad.addColorStop(0.55, shadePaint(roofPaint, 0.22));
  roofGrad.addColorStop(0.82, shadePaint(roofPaint, 0.08));
  roofGrad.addColorStop(1.0, shadePaint(roofPaint, -0.20));
  fillPoly(ctx, roofPoly, roofGrad, deform, 'rgba(2, 6, 23, 0.42)', 0.6);

  for (const side of [-1, 1] as const) {
    strokePoly(ctx, [[wsRearX - 0.5, roofHalfW * 0.84 * side], [roofRearX + 0.5, roofHalfW * 0.84 * side]], 'rgba(15, 23, 42, 0.28)', 0.4, deform);
  }

  if (p.racingStripes && p.racingStripes !== 'none') {
    const stripeCol = p.stripeColor || (colorLuminance(roofPaint) > 0.55 ? '#111827' : '#f1f5f9');
    if (p.racingStripes === 'twin') {
      for (const side of [-1, 1] as const) {
        drawRoundedRect(ctx, roofRearX + 0.1, side < 0 ? -2.25 : 0.55, Math.max(1.5, wsRearX - roofRearX - 0.2), 1.7, 0.12, stripeCol, deform);
      }
    } else if (p.racingStripes === 'center') {
      drawRoundedRect(ctx, roofRearX + 0.1, -2.55, Math.max(1.5, wsRearX - roofRearX - 0.2), 5.1, 0.15, stripeCol, deform);
    } else {
      drawRoundedRect(ctx, roofRearX + 0.1, -3.2, Math.max(1.5, wsRearX - roofRearX - 0.2), 1.85, 0.12, stripeCol, deform);
    }
  }

  if (p.bodyClass === 'box4x4') {
    for (const ry of [-roofHalfW * 0.52, -roofHalfW * 0.18, roofHalfW * 0.18, roofHalfW * 0.52]) {
      strokePoly(ctx, [[roofRearX + 1.3, ry], [wsRearX - 1.3, ry]], 'rgba(255,255,255,0.16)', 0.55, deform);
      strokePoly(ctx, [[roofRearX + 1.3, ry + 0.4], [wsRearX - 1.3, ry + 0.4]], 'rgba(2,6,23,0.18)', 0.35, deform);
    }
  }

  renderNewRoofFeatures(ctx, p, wsRearX, roofRearX, roofHalfW, oc, deform);
  renderNewCHMSL(ctx, p, roofRearX, rearGlassX, roofHalfW, oc, deform);
  renderNewSpoiler(ctx, p, halfL, halfW, rc, roofRearX, basePaint, deform);
}

export function isNewPassengerHoodOpen(vCtx: VehicleRenderContext): boolean {
  return isVehicleHoodVisualOpenOrBuckled(vCtx.car);
}

export function renderNewPassengerHood(vCtx: VehicleRenderContext, entry: NewVehicleEntry): void {
  const { ctx, car, halfL, halfW, fc, rc, cabinX, cabinL, cabinW, deform } = vCtx;
  const p = entry.passenger;
  if (!p) return;

  const bay = getEngineBayLayout(car, halfL, halfW, fc, rc, cabinX, cabinL, cabinW);
  if (bay.zone === 'none') return;

  const paintCol = resolveBasePaint(vCtx, entry);
  const isRearHinge = bay.hingeSide === 'rear';
  const hingeX = isRearHinge ? bay.hoodX1 : bay.hoodX2;
  const leadX = isRearHinge ? bay.hoodX2 : bay.hoodX1;
  const hw = bay.hoodHalfW;

  if (car.damage?.hoodDetached) {
    drawDetachedHoodHingeStubs(ctx, deform, hingeX, hw);
    return;
  }

  const hoodOpts = bay.isTransparentCover ? { isTransparentCover: true } : undefined;
  const hoodDeform = createArticulatedHoodDeform(car, deform, hingeX, leadX, hoodOpts);

  drawNativeHoodUnderEffects(ctx, car, deform, hoodDeform, hingeX, leadX, hw, hw, hoodOpts);

  if (bay.zone === 'mid_rear' && bay.isTransparentCover) {
    const deckLen = bay.hoodX2 - bay.hoodX1;
    drawRoundedRect(ctx, bay.hoodX1, -hw, deckLen, hw * 2, 0.45, 'rgba(10, 16, 28, 0.72)', hoodDeform, 'rgba(203, 213, 225, 0.45)', 0.55);
    strokePoly(ctx, [[bay.hoodX1 + 0.5, -hw + 0.5], [bay.hoodX2 - 0.5, hw - 0.5]], 'rgba(148, 163, 184, 0.45)', 0.48, hoodDeform);
    strokePoly(ctx, [[bay.hoodX1 + 0.5, hw - 0.5], [bay.hoodX2 - 0.5, -hw + 0.5]], 'rgba(148, 163, 184, 0.45)', 0.48, hoodDeform);
    drawNativeHoodOverEffects(ctx, car, hoodDeform, hingeX, leadX, hw, hw, paintCol, hoodOpts);
    return;
  }

  const hoodGrad = ctx.createLinearGradient(0, -hw, 0, hw);
  hoodGrad.addColorStop(0.0, shadePaint(paintCol, -0.22));
  hoodGrad.addColorStop(0.22, shadePaint(paintCol, 0.20));
  hoodGrad.addColorStop(0.50, shadePaint(paintCol, 0.14));
  hoodGrad.addColorStop(0.78, shadePaint(paintCol, 0.16));
  hoodGrad.addColorStop(1.0, shadePaint(paintCol, -0.24));

  const cornerR = p.bodyClass === 'box4x4' ? 0.3 : 0.75;
  const x1 = bay.hoodX1;
  const x2 = bay.hoodX2;
  const frontHw = p.hood === 'clamshell' ? hw : hw * 0.88;

  const pts: Pt[] = [
    [x1 + cornerR, -hw],
    [x2 - cornerR, -frontHw],
    [x2, -frontHw * 0.72],
    [x2, frontHw * 0.72],
    [x2 - cornerR, frontHw],
    [x1 + cornerR, hw],
    [x1, hw - cornerR],
    [x1, -hw + cornerR],
  ];

  fillPoly(
    ctx,
    pts,
    hoodGrad,
    hoodDeform,
    colorLuminance(paintCol) > 0.45 ? 'rgba(15, 23, 42, 0.42)' : 'rgba(2, 6, 23, 0.65)',
    0.58
  );

  if (bay.zone === 'rear' || p.hood === 'rear_engine_deck') {
    for (let lx = x1 + 1.2; lx < x2 - 1.0; lx += 1.05) {
      strokePoly(ctx, [[lx, -hw * 0.68], [lx, hw * 0.68]], 'rgba(15, 23, 42, 0.55)', 0.48, hoodDeform);
    }
  } else {
    renderNewHoodSculpt(ctx, p, x1, x2, hw, paintCol, hoodDeform);
  }

  strokePoly(ctx, [[x2 - 0.15, -frontHw * 0.72], [x2 - 0.15, frontHw * 0.72]], 'rgba(255, 255, 255, 0.16)', 0.35, hoodDeform);

  drawNativeHoodOverEffects(ctx, car, hoodDeform, hingeX, leadX, hw, hw, paintCol);
}
