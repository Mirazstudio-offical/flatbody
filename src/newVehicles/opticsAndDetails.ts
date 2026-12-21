/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { Vehicle } from '../types';
import type { HeadlightBulbType } from '../vehicleMasterRegistry';
import { getVehicleTurnSignalDynamicState } from '../vehicleHelpers';
import {
  colorLuminance,
  createCylindricalGradient,
  DeformFn,
  drawDeformedDot,
  fillPoly,
  getLiveOpticsState,
  LiveOpticsState,
  Pt,
  shadePaint,
  strokePoly,
} from '../vehicleModelPrimitives';
import type { NewPassengerVisualSpec, NewVehicleEntry } from './types';

export interface PassengerOpticsContext {
  lights: LiveOpticsState;
  nightAlpha: number;
  turnSweep: number;
  turnIntensityLeft: number;
  turnIntensityRight: number;
  turnType: string;
  hasMirrorRepeaters: boolean;
  hasFenderRepeaters: boolean;
  repeaterStyle: string;
  bulbType: HeadlightBulbType;
}

export function buildPassengerOpticsContext(
  car: Vehicle,
  entry: NewVehicleEntry,
  nightAlpha: number
): PassengerOpticsContext {
  const lights = getLiveOpticsState(car);
  const dyn = getVehicleTurnSignalDynamicState(car);
  return {
    lights,
    nightAlpha,
    turnSweep: dyn.sweepProgress,
    turnIntensityLeft: lights.leftTurn,
    turnIntensityRight: lights.rightTurn,
    turnType: entry.meta.turnType,
    hasMirrorRepeaters: !!entry.meta.hasMirrorRepeaters,
    hasFenderRepeaters: !!entry.meta.hasFenderRepeaters,
    repeaterStyle: dyn.config.repeaterStyle || entry.meta.repeaterStyle || 'fender_rect',
    bulbType: entry.meta.bulbType,
  };
}

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | CanvasGradient | null,
  deform: DeformFn,
  stroke?: string,
  lineWidth = 0.45
): void {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return;
  }
  const cr = Math.min(Math.max(0, r), w * 0.48, h * 0.48);
  const pts: Pt[] = cr < 0.14
    ? [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
      ]
    : [
        [x + cr, y],
        [x + w - cr, y],
        [x + w - cr * 0.25, y + cr * 0.25],
        [x + w, y + cr],
        [x + w, y + h - cr],
        [x + w - cr * 0.25, y + h - cr * 0.25],
        [x + w - cr, y + h],
        [x + cr, y + h],
        [x + cr * 0.25, y + h - cr * 0.25],
        [x, y + h - cr],
        [x, y + cr],
        [x + cr * 0.25, y + cr * 0.25],
      ];
  if (fill) {
    fillPoly(ctx, pts, fill, deform, stroke, lineWidth);
  } else if (stroke) {
    strokePoly(ctx, pts, stroke, lineWidth, deform, true);
  }
}

export function drawMirroredQuad(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  x3: number,
  y3: number,
  x4: number,
  y4: number,
  side: -1 | 1,
  fill: string | CanvasGradient,
  deform: DeformFn,
  stroke?: string,
  lineWidth = 0.4
): void {
  const pts: Pt[] = [
    [x1, y1 * side],
    [x2, y2 * side],
    [x3, y3 * side],
    [x4, y4 * side],
  ];
  fillPoly(ctx, pts, fill, deform, stroke, lineWidth);
}

export function renderSequentialStrip(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  segments: number,
  sweep: number,
  deform: DeformFn,
  litColor = '#f59e0b',
  coreColor = '#fef08a'
): void {
  for (let i = 0; i < segments; i++) {
    const t0 = i / segments;
    const t1 = (i + 0.76) / segments;
    const lit = sweep >= t0 * 0.92;
    const col = lit ? litColor : 'rgba(120, 53, 15, 0.45)';
    strokePoly(
      ctx,
      [
        [x1 + (x2 - x1) * t0, y1 + (y2 - y1) * t0],
        [x1 + (x2 - x1) * t1, y1 + (y2 - y1) * t1],
      ],
      col,
      lit ? 0.72 : 0.42,
      deform
    );
    if (lit) {
      strokePoly(
        ctx,
        [
          [x1 + (x2 - x1) * (t0 + 0.03), y1 + (y2 - y1) * (t0 + 0.03)],
          [x1 + (x2 - x1) * (t1 - 0.03), y1 + (y2 - y1) * (t1 - 0.03)],
        ],
        coreColor,
        0.28,
        deform
      );
    }
  }
}

function getBulbColors(bulb: HeadlightBulbType): { beam: string; core: string; drl: string; offLens: string } {
  switch (bulb) {
    case 'vintage_sealed_beam':
      return { beam: '#fcd34d', core: '#fef3c7', drl: '#fde68a', offLens: '#94a3b8' };
    case 'halogen_standard':
      return { beam: '#fef08a', core: '#fefce8', drl: '#e2e8f0', offLens: '#cbd5e1' };
    case 'hid_xenon':
      return { beam: '#bae6fd', core: '#ffffff', drl: '#e0f2fe', offLens: '#cbd5e1' };
    case 'led_matrix':
      return { beam: '#e0f2fe', core: '#ffffff', drl: '#f8fafc', offLens: '#94a3b8' };
  }
}

// ============================================================================
// INTEGRATED FRONT FASCIA, BUMPERS, GRILLES & BRAND CRESTS
// ============================================================================

export function renderNewFrontFascia(
  ctx: CanvasRenderingContext2D,
  entry: NewVehicleEntry,
  p: NewPassengerVisualSpec,
  halfL: number,
  halfW: number,
  frontX: number,
  basePaint: string,
  oc: PassengerOpticsContext,
  deform: DeformFn
): void {
  const noseW = halfW * Math.min(0.95, p.noseWFrac + 0.02);
  const accent = p.accentHex || '#dc2626';

  if (p.bumper === 'chrome_blade') {
    const bw = noseW * 0.96;
    const chromeGrad = createCylindricalGradient(ctx, -bw, bw, '#cbd5e1', 0.44);
    fillPoly(
      ctx,
      [
        [frontX - 1.85, -bw],
        [frontX - 0.1, -bw * 0.88],
        [frontX + 0.3, 0],
        [frontX - 0.1, bw * 0.88],
        [frontX - 1.85, bw],
        [frontX - 2.15, bw * 0.94],
        [frontX - 1.15, 0],
        [frontX - 2.15, -bw * 0.94],
      ],
      chromeGrad,
      deform,
      '#475569',
      0.45
    );
    for (const side of [-1, 1] as const) {
      drawRoundedRect(ctx, frontX - 1.1, noseW * 0.36 * side - 0.42, 1.25, 0.84, 0.2, '#0f172a', deform, '#475569', 0.25);
    }
  } else if (p.bumper === 'retro_pods') {
    for (const side of [-1, 1] as const) {
      drawRoundedRect(ctx, frontX - 1.2, noseW * 0.52 * side - 1.6, 1.25, 3.2, 0.45, '#e2e8f0', deform, '#475569', 0.4);
      drawRoundedRect(ctx, frontX - 0.45, noseW * 0.46 * side - 0.4, 0.8, 0.8, 0.2, '#111827', deform);
    }
  } else if (p.bumper === 'steel_winch') {
    const bw = noseW * 0.98;
    drawRoundedRect(ctx, frontX - 1.95, -bw, 2.05, bw * 2, 0.35, '#111827', deform, '#334155', 0.5);
    drawRoundedRect(ctx, frontX - 2.1, -bw * 0.46, 0.9, bw * 0.92, 0.2, '#94a3b8', deform, '#334155', 0.3);
  } else if (p.bumper === 'chrome_step') {
    const bw = noseW * 0.98;
    const stepGrad = createCylindricalGradient(ctx, -bw, bw, '#d4dce6', 0.45);
    drawRoundedRect(ctx, frontX - 1.9, -bw, 2.0, bw * 2, 0.35, stepGrad, deform, '#475569', 0.45);
    drawRoundedRect(ctx, frontX - 1.8, -bw * 0.48, 1.0, bw * 0.96, 0.2, '#1e293b', deform);
  } else if (p.bumper === 'carbon_splitter' || p.bumper === 'aero_lip') {
    const bw = noseW * 0.96;
    const isSplitter = p.bumper === 'carbon_splitter';
    fillPoly(
      ctx,
      [
        [frontX - 1.75, -bw],
        [frontX - 0.05, -bw * 0.78],
        [frontX + 0.35, 0],
        [frontX - 0.05, bw * 0.78],
        [frontX - 1.75, bw],
        [frontX - 2.15, bw * 0.9],
        [frontX - 1.15, 0],
        [frontX - 2.15, -bw * 0.9],
      ],
      '#11161f',
      deform,
      isSplitter ? accent : '#334155',
      isSplitter ? 0.52 : 0.38
    );
    if (isSplitter) {
      for (const side of [-1, 1] as const) {
        drawRoundedRect(ctx, frontX - 2.05, (bw * 0.88) * side - 0.36, 1.15, 0.72, 0.15, '#1e293b', deform);
      }
    }
  } else if (p.bumper === 'cladding_offroad' || p.bumper === 'unpainted_90s') {
    const bw = noseW * 0.98;
    fillPoly(
      ctx,
      [
        [frontX - 1.75, -bw],
        [frontX - 0.2, -bw * 0.84],
        [frontX + 0.1, 0],
        [frontX - 0.2, bw * 0.84],
        [frontX - 1.75, bw],
        [frontX - 2.15, bw * 0.9],
        [frontX - 1.35, 0],
        [frontX - 2.15, -bw * 0.9],
      ],
      p.bumper === 'cladding_offroad' ? '#1c222b' : '#181e28',
      deform,
      '#090d14',
      0.4
    );
    if (p.bumper === 'cladding_offroad') {
      drawRoundedRect(ctx, frontX - 1.45, -bw * 0.40, 0.8, bw * 0.80, 0.2, '#94a3b8', deform, '#334155', 0.25);
    }
  } else {
    const bw = noseW * 0.92;
    strokePoly(
      ctx,
      [
        [frontX - 1.95, -bw],
        [frontX - 1.35, 0],
        [frontX - 1.95, bw],
      ],
      'rgba(2, 6, 23, 0.34)',
      0.65,
      deform
    );
    drawRoundedRect(ctx, frontX - 1.35, -bw * 0.48, 0.78, bw * 0.96, 0.25, '#0b1018', deform, 'rgba(148,163,184,0.18)', 0.25);
  }

  const gx = frontX - 2.15;
  const gHalfW = Math.min(halfW * 0.42, noseW * 0.54);
  const gXLen = p.bodyClass === 'supercar' ? 1.45 : 1.2;

  switch (p.grille) {
    case 'chrome_bars':
    case 'chrome_waterfall': {
      drawRoundedRect(ctx, gx, -gHalfW, gXLen, gHalfW * 2, 0.3, '#0b1018', deform, '#cbd5e1', 0.55);
      if (p.grille === 'chrome_waterfall') {
        for (let gy = -gHalfW + 0.7; gy <= gHalfW - 0.7; gy += 0.95) {
          strokePoly(ctx, [[gx + 0.15, gy], [gx + gXLen - 0.15, gy]], '#e2e8f0', 0.34, deform);
        }
      } else {
        for (const ox of [gx + 0.45, gx + gXLen - 0.45]) {
          strokePoly(ctx, [[ox, -gHalfW + 0.35], [ox, gHalfW - 0.35]], '#e2e8f0', 0.38, deform);
        }
      }
      break;
    }
    case 'split_kidney': {
      for (const side of [-1, 1] as const) {
        const ky = side < 0 ? -gHalfW * 0.92 : gHalfW * 0.16;
        drawRoundedRect(ctx, gx, ky, gXLen * 0.96, gHalfW * 0.76, 0.35, '#090d14', deform, p.chromeTrim ? '#e2e8f0' : '#475569', 0.5);
        for (let gy = ky + 0.6; gy < ky + gHalfW * 0.76 - 0.4; gy += 0.8) {
          strokePoly(ctx, [[gx + 0.2, gy], [gx + gXLen - 0.2, gy]], p.chromeTrim ? '#cbd5e1' : '#334155', 0.28, deform);
        }
      }
      break;
    }
    case 'hex_sport':
    case 'black_mesh': {
      drawRoundedRect(
        ctx,
        gx,
        -gHalfW,
        gXLen,
        gHalfW * 2,
        0.35,
        '#0c111a',
        deform,
        p.grille === 'hex_sport' ? accent : '#334155',
        0.48
      );
      for (let gy = -gHalfW + 0.8; gy < gHalfW - 0.5; gy += 1.05) {
        strokePoly(ctx, [[gx + 0.2, gy], [gx + gXLen - 0.2, gy + 0.4]], '#1e293b', 0.28, deform);
      }
      break;
    }
    case 'wide_slats':
    case 'minimal_retro': {
      drawRoundedRect(ctx, gx + 0.1, -gHalfW, gXLen * 0.88, gHalfW * 2, 0.25, '#0d131d', deform, p.chromeTrim ? '#94a3b8' : '#1e293b', 0.35);
      strokePoly(ctx, [[gx + gXLen * 0.5, -gHalfW + 0.3], [gx + gXLen * 0.5, gHalfW - 0.3]], p.chromeTrim ? '#e2e8f0' : '#475569', 0.45, deform);
      break;
    }
    case 'closed_ev': {
      drawRoundedRect(
        ctx,
        gx + 0.2,
        -gHalfW * 0.9,
        gXLen * 0.82,
        gHalfW * 1.8,
        0.4,
        shadePaint(basePaint, -0.14),
        deform,
        'rgba(56, 189, 248, 0.55)',
        0.4
      );
      if (oc.lights.positionOn || oc.lights.headlightsOn) {
        strokePoly(ctx, [[gx + 0.75, -gHalfW * 0.72], [gx + 0.75, gHalfW * 0.72]], '#bae6fd', 0.42, deform);
      }
      break;
    }
    case 'muscle_blackout': {
      drawRoundedRect(ctx, gx, -noseW * 0.72, gXLen * 0.95, noseW * 1.44, 0.25, '#090c12', deform, '#475569', 0.38);
      for (const ox of [gx + 0.45, gx + 0.95]) {
        strokePoly(ctx, [[ox, -noseW * 0.66], [ox, noseW * 0.66]], '#1e293b', 0.3, deform);
      }
      break;
    }
    case 'offroad_winch':
    case 'truck_crossbar':
    case 'hd_chrome': {
      const heavyW = noseW * 0.58;
      const borderCol = p.grille === 'hd_chrome' ? '#e2e8f0' : '#334155';
      drawRoundedRect(ctx, gx - 0.1, -heavyW, gXLen * 1.1, heavyW * 2, 0.28, '#0b0f17', deform, borderCol, p.grille === 'hd_chrome' ? 0.65 : 0.45);
      strokePoly(ctx, [[gx + gXLen * 0.5, -heavyW + 0.4], [gx + gXLen * 0.5, heavyW - 0.4]], p.grille === 'hd_chrome' ? '#f8fafc' : '#475569', 0.65, deform);
      break;
    }
    case 'supercar_vents': {
      for (const side of [-1, 1] as const) {
        drawMirroredQuad(ctx, gx - 0.15, 1.25, gx + 1.25, 1.45, gx + 0.9, noseW * 0.60, gx - 0.35, noseW * 0.52, side, '#0a0f17', deform, '#1e293b', 0.35);
        strokePoly(ctx, [[gx + 0.3, 1.55 * side], [gx + 0.1, noseW * 0.52 * side]], accent, 0.32, deform);
      }
      break;
    }
  }

  const emblemX = gx - 0.28;
  drawDeformedDot(
    ctx,
    emblemX,
    0,
    p.bodyClass === 'supercar' ? 0.45 : 0.52,
    p.grille === 'hex_sport' ? accent : '#e2e8f0',
    deform,
    '#0f172a',
    0.25
  );

  if (p.bodyClass !== 'supercar') {
    drawRoundedRect(ctx, frontX - 0.95, -1.7, 0.6, 3.4, 0.12, '#f1f5f9', deform, '#0f172a', 0.22);
  }

  if (entry.meta.type === 'nv_sedan_cl_volzhmash_2104' || entry.meta.type === 'nv_wagon_cl_volzhmash_2106') {
    strokePoly(ctx, [[gx + gXLen * 0.5, -gHalfW * 0.35], [gx + gXLen * 0.5, gHalfW * 0.35]], '#e2e8f0', 0.52, deform);
  }
}

// ============================================================================
// INTEGRATED REAR FASCIA & DIFFUSERS
// ============================================================================

export function renderNewRearFascia(
  ctx: CanvasRenderingContext2D,
  p: NewPassengerVisualSpec,
  halfW: number,
  rearX: number,
  oc: PassengerOpticsContext,
  deform: DeformFn
): void {
  const tailW = halfW * Math.min(0.94, p.tailWFrac + 0.02);
  const accent = p.accentHex || '#dc2626';

  if (p.bumper === 'chrome_blade') {
    const chromeGrad = createCylindricalGradient(ctx, -tailW, tailW, '#cbd5e1', 0.44);
    fillPoly(
      ctx,
      [
        [rearX + 1.65, -tailW * 0.96],
        [rearX + 0.15, -tailW * 0.84],
        [rearX - 0.15, 0],
        [rearX + 0.15, tailW * 0.84],
        [rearX + 1.65, tailW * 0.96],
        [rearX + 2.05, tailW * 0.9],
        [rearX + 0.85, 0],
        [rearX + 2.05, -tailW * 0.9],
      ],
      chromeGrad,
      deform,
      '#475569',
      0.42
    );
  } else if (p.bumper === 'retro_pods') {
    for (const side of [-1, 1] as const) {
      drawRoundedRect(ctx, rearX - 0.15, tailW * 0.48 * side - 1.5, 1.15, 3.0, 0.35, '#e2e8f0', deform, '#475569', 0.35);
    }
  } else if (p.bumper === 'steel_winch' || p.bumper === 'chrome_step') {
    const col = p.bumper === 'chrome_step' ? createCylindricalGradient(ctx, -tailW, tailW, '#d4dce6', 0.44) : '#141a24';
    drawRoundedRect(ctx, rearX - 0.1, -tailW * 0.96, 1.65, tailW * 1.92, 0.3, col, deform, '#334155', 0.42);
    drawRoundedRect(ctx, rearX + 0.1, -3.0, 1.1, 6.0, 0.15, '#0f172a', deform);
  } else if (p.bumper === 'carbon_splitter' || p.bumper === 'aero_lip') {
    const dw = tailW * 0.72;
    drawRoundedRect(ctx, rearX + 0.15, -dw, 1.45, dw * 2, 0.25, '#0b0f17', deform, p.bumper === 'carbon_splitter' ? accent : '#334155', 0.38);
    for (let dy = -dw + 1.0; dy <= dw - 1.0; dy += 1.45) {
      strokePoly(ctx, [[rearX + 0.15, dy], [rearX + 1.55, dy]], '#334155', 0.4, deform);
    }
  } else if (p.bumper === 'cladding_offroad' || p.bumper === 'unpainted_90s') {
    drawRoundedRect(ctx, rearX + 0.05, -tailW * 0.9, 1.35, tailW * 1.8, 0.25, '#181e28', deform, '#090d14', 0.35);
  } else {
    drawRoundedRect(ctx, rearX + 0.2, -tailW * 0.46, 0.95, tailW * 0.92, 0.2, '#0f172a', deform);
  }

  drawRoundedRect(ctx, rearX + 0.95, -1.85, 0.55, 3.7, 0.12, '#f1f5f9', deform, '#0f172a', 0.2);
  for (const side of [-1, 1] as const) {
    const refCol = oc.lights.positionOn || oc.lights.braking ? '#dc2626' : '#7f1d1d';
    drawRoundedRect(ctx, rearX + 0.35, tailW * 0.62 * side - 0.85, 0.32, 1.7, 0.1, refCol, deform);
  }
}

// ============================================================================
// INTEGRATED HEADLIGHTS, DRLs, PROJECTORS, FOG LAMPS & TURN SIGNALS
// ============================================================================

export function renderNewFrontOptics(
  ctx: CanvasRenderingContext2D,
  entry: NewVehicleEntry,
  p: NewPassengerVisualSpec,
  halfL: number,
  halfW: number,
  frontX: number,
  oc: PassengerOpticsContext,
  deform: DeformFn
): void {
  const { lights } = oc;
  const palette = getBulbColors(oc.bulbType);
  const hlInset = p.headlightInset ?? 1.7;
  const hlBaseX = halfL - hlInset;
  const hlAnchorY = halfW * (p.headlightYFrac ?? 0.68);
  const noseW = halfW * p.noseWFrac;

  for (const side of [-1, 1] as const) {
    const isLeft = side < 0;
    const broken = isLeft ? lights.leftHeadBroken : lights.rightHeadBroken;
    const sigInt = !broken ? (isLeft ? oc.turnIntensityLeft : oc.turnIntensityRight) : 0;
    const mainActive = !broken && lights.headlightsOn;
    const drlActive = !broken && (lights.headlightsOn || lights.positionOn || lights.ignitionOn);
    const housingColor = broken ? '#090d14' : '#111827';
    const mainFill = broken ? '#0f172a' : mainActive ? palette.beam : palette.offLens;
    const amberFill = broken
      ? '#1e293b'
      : sigInt > 0.05
        ? `rgba(245, 158, 11, ${(0.5 + 0.5 * sigInt).toFixed(2)})`
        : '#92400e';

    const style = p.frontLamp;

    if (style === 'round_single' || style === 'round_twin' || style === 'bug_eye') {
      const outerYAbs = Math.min(noseW * 0.80, hlAnchorY);
      const outerY = outerYAbs * side;
      const rad = style === 'round_twin' ? 1.15 : style === 'bug_eye' ? 1.45 : 1.38;
      const lx = Math.min(frontX - 0.9, hlBaseX - 0.2);

      drawDeformedDot(ctx, lx, outerY, rad + 0.35, housingColor, deform, p.chromeTrim ? '#e2e8f0' : '#334155', 0.42);
      drawDeformedDot(ctx, lx, outerY, rad, mainFill, deform, '#334155', 0.28);
      if (mainActive) {
        drawDeformedDot(ctx, lx + 0.12, outerY, rad * 0.56, palette.core, deform);
      }

      if (style === 'round_twin') {
        const innerY = Math.min(outerYAbs - 1.15, Math.max(noseW * 0.34, outerYAbs * 0.66)) * side;
        drawDeformedDot(ctx, lx - 0.08, innerY, 0.98, housingColor, deform, p.chromeTrim ? '#cbd5e1' : '#334155', 0.35);
        const innerLit = !broken && (lights.highBeam || lights.headlightsOn);
        drawDeformedDot(ctx, lx - 0.08, innerY, 0.72, innerLit ? palette.core : '#94a3b8', deform);
      }

      const indX = lx - 0.95;
      const indY = Math.min(noseW * 0.94, outerYAbs + rad + 0.25) * side;
      drawRoundedRect(ctx, indX - 0.55, indY - 0.42, 1.1, 0.84, 0.22, amberFill, deform, '#0f172a', 0.28);
      if (sigInt > 0.35 && !broken) {
        drawDeformedDot(ctx, indX, indY, 0.28, '#fef08a', deform);
      }
    } else if (style === 'muscle_hidden' || style === 'muscle_halo') {
      const outY = Math.min(noseW * 0.94, hlAnchorY * 1.18);
      const inY = Math.min(outY - 1.4, hlAnchorY * 0.64);
      const lx = frontX - 2.0;
      drawMirroredQuad(
        ctx,
        lx, inY,
        lx + 1.35, inY,
        lx + 1.05, outY,
        lx - 0.4, outY,
        side,
        '#090d14',
        deform,
        p.chromeTrim ? '#cbd5e1' : '#334155',
        0.38
      );
      if (!broken) {
        for (const frac of [0.3, 0.7]) {
          const ly = (inY + (outY - inY) * frac) * side;
          drawDeformedDot(ctx, lx + 0.52, ly, 0.70, mainActive ? palette.beam : '#64748b', deform);
          if (style === 'muscle_halo' && (mainActive || drlActive)) {
            const [hx, hy] = deform(lx + 0.52, ly);
            ctx.strokeStyle = palette.drl;
            ctx.lineWidth = 0.35;
            ctx.beginPath();
            ctx.arc(hx, hy, 0.80, 0, Math.PI * 2);
            ctx.stroke();
          }
          if (mainActive) drawDeformedDot(ctx, lx + 0.57, ly, 0.34, palette.core, deform);
        }
        drawRoundedRect(ctx, lx - 0.35, outY * side - 0.42, 1.05, 0.84, 0.2, amberFill, deform);
      }
    } else if (style === 'c_clamp') {
      const outY = Math.min(noseW * 0.94, hlAnchorY * 1.14);
      const inY = Math.min(outY - 1.2, hlAnchorY * 0.72);
      const lx = frontX - 2.1;
      drawMirroredQuad(ctx, lx, inY, lx + 1.45, inY, lx + 1.15, outY, lx - 0.45, outY, side, housingColor, deform, '#475569', 0.35);
      if (!broken) {
        const drlCol = sigInt > 0.2 ? amberFill : drlActive ? '#f8fafc' : '#94a3b8';
        strokePoly(
          ctx,
          [
            [lx + 0.35, inY * side],
            [lx + 1.25, inY * side],
            [lx + 1.0, outY * side],
            [lx + 0.1, outY * side],
          ],
          drlCol,
          0.58,
          deform
        );
        const cy = ((inY + outY) * 0.5) * side;
        drawDeformedDot(ctx, lx + 0.78, cy, 0.56, mainActive ? palette.beam : '#64748b', deform);
        if (mainActive) drawDeformedDot(ctx, lx + 0.88, cy, 0.27, palette.core, deform);
      }
    } else if (style === 'split_drl' || style === 'razor_blade' || style === 'slit_modern') {
      const outY = Math.min(noseW * 0.94, hlAnchorY * 1.16);
      const inY = Math.min(outY - 1.3, hlAnchorY * 0.68);
      const lx = frontX - 2.1;
      drawMirroredQuad(
        ctx,
        lx + 0.15, inY,
        lx + 1.4, inY,
        lx + 0.85, outY,
        lx - 0.8, outY,
        side,
        housingColor,
        deform,
        '#334155',
        0.32
      );
      if (!broken) {
        if (sigInt > 0.05 && oc.turnType === 'dynamic_sequential_led') {
          renderSequentialStrip(ctx, lx + 0.9, (inY + 0.2) * side, lx + 0.1, (outY - 0.1) * side, 4, oc.turnSweep, deform);
        } else {
          const browCol = sigInt > 0.1 ? amberFill : drlActive ? palette.drl : '#94a3b8';
          strokePoly(ctx, [[lx + 0.95, (inY + 0.2) * side], [lx + 0.2, (outY - 0.15) * side]], browCol, 0.62, deform);
        }
        const py = ((inY + outY) * 0.48) * side;
        drawDeformedDot(ctx, lx + 0.42, py, 0.50, mainActive ? palette.beam : '#64748b', deform);
        if (mainActive) {
          drawDeformedDot(ctx, lx + 0.48, py, 0.25, palette.core, deform);
          drawDeformedDot(ctx, lx + 0.15, ((inY + outY) * 0.56) * side, 0.34, palette.core, deform);
        }
      }
    } else {
      const isModern = style === 'swept_led' || style === 'matrix_lux';
      const outY = Math.min(noseW * 0.94, hlAnchorY * 1.15);
      const inY = Math.min(outY - 1.3, hlAnchorY * 0.68);
      const lx = frontX - 2.1;
      const sweep = isModern ? 1.35 : 0.7;

      drawMirroredQuad(
        ctx,
        lx, inY,
        lx + 1.45, inY,
        lx + 1.05, outY,
        lx - sweep, outY,
        side,
        housingColor,
        deform,
        p.chromeTrim ? '#cbd5e1' : '#334155',
        0.38
      );

      if (!broken) {
        const span = outY - inY;
        const mainEnd = inY + span * 0.72;
        drawMirroredQuad(
          ctx,
          lx + 0.15, inY + 0.15,
          lx + 1.28, inY + 0.15,
          lx + 0.95, mainEnd,
          lx - sweep * 0.45, mainEnd,
          side,
          mainFill,
          deform
        );
        const p1Y = (inY + span * 0.24) * side;
        const p2Y = (inY + span * 0.52) * side;
        drawDeformedDot(ctx, lx + 0.60, p1Y, 0.40, mainActive ? palette.core : '#475569', deform);
        drawDeformedDot(ctx, lx + 0.50, p2Y, 0.46, mainActive ? palette.beam : '#64748b', deform);
        if (mainActive) drawDeformedDot(ctx, lx + 0.54, p2Y, 0.23, palette.core, deform);

        if (isModern && (drlActive || mainActive)) {
          strokePoly(ctx, [[lx + 1.26, (inY + 0.25) * side], [lx + 0.85, (outY - 0.25) * side]], palette.drl, 0.45, deform);
        }

        if (sigInt > 0.05 && oc.turnType === 'dynamic_sequential_led') {
          renderSequentialStrip(ctx, lx + 0.65, mainEnd * side, lx - sweep * 0.6, (outY - 0.2) * side, 4, oc.turnSweep, deform);
        } else {
          drawMirroredQuad(
            ctx,
            lx - sweep * 0.45, mainEnd,
            lx + 0.95, mainEnd,
            lx + 0.82, outY - 0.12,
            lx - sweep * 0.85, outY - 0.12,
            side,
            amberFill,
            deform
          );
          if (sigInt > 0.35) {
            drawDeformedDot(ctx, lx + 0.15, ((mainEnd + outY) * 0.5) * side, 0.28, '#fef08a', deform);
          }
        }
      }
    }

    if (p.hasFogLights) {
      const fx = frontX - 0.82;
      const fy = Math.min(noseW * 0.84, hlAnchorY * 0.84) * side;
      const fogLit = !broken && lights.frontFogOn;
      drawRoundedRect(ctx, fx - 0.40, fy - 0.56, 0.80, 1.12, 0.24, broken ? '#0f172a' : fogLit ? '#fef9c3' : '#263142', deform, '#090d14', 0.28);
      if (fogLit) {
        drawDeformedDot(ctx, fx, fy, 0.30, '#ffffff', deform);
      }
    }
  }

  if (p.hoodTopIndicators) {
    const hoodBackX = halfL * p.wsFrontFrac;
    const indX = Math.min(frontX - 2.3, hoodBackX + (frontX - hoodBackX) * 0.68);
    const indYAbs = Math.min(noseW * 0.90, halfW * 0.74);
    for (const side of [-1, 1] as const) {
      const isLeft = side < 0;
      const sigInt = isLeft ? oc.turnIntensityLeft : oc.turnIntensityRight;
      const col = sigInt > 0.1 ? '#f59e0b' : '#b45309';
      drawRoundedRect(ctx, indX - 0.55, indYAbs * side - 0.42, 1.1, 0.84, 0.2, col, deform, '#0f172a', 0.28);
    }
  }

  if (entry.meta.type === 'nv_hatch_montclair_lio' && (lights.positionOn || lights.headlightsOn)) {
    strokePoly(ctx, [[frontX - 1.4, -Math.min(noseW * 0.45, hlAnchorY * 0.45)], [frontX - 1.4, Math.min(noseW * 0.45, hlAnchorY * 0.45)]], '#e0f2fe', 0.38, deform);
  }
}

// ============================================================================
// INTEGRATED REAR OPTICS (TAILLIGHTS, BRAKE, REVERSE, REAR FOG, SEQUENTIAL)
// ============================================================================

export function renderNewRearOptics(
  ctx: CanvasRenderingContext2D,
  p: NewPassengerVisualSpec,
  halfL: number,
  halfW: number,
  rearX: number,
  oc: PassengerOpticsContext,
  deform: DeformFn
): void {
  const { lights } = oc;
  const rx = rearX + (p.bumper === 'chrome_blade' || p.bumper === 'steel_winch' || p.bumper === 'chrome_step' ? 1.65 : 1.0);
  const tlAnchorY = halfW * (p.taillightYFrac ?? 0.72);
  const tailW = halfW * p.tailWFrac;

  if (p.rearLamp === 'full_lightbar') {
    const barW = Math.min(tailW * 0.88, tlAnchorY + 0.6);
    drawRoundedRect(ctx, rx - 0.2, -barW, 1.0, barW * 2, 0.28, '#18080b', deform);
    const barCol = lights.braking ? '#ff3b3b' : lights.positionOn ? '#dc2626' : '#6b1218';
    strokePoly(ctx, [[rx + 0.3, -barW + 0.3], [rx + 0.3, barW - 0.3]], barCol, lights.braking ? 0.9 : 0.62, deform);
    if (lights.braking) {
      strokePoly(ctx, [[rx + 0.3, -barW + 0.6], [rx + 0.3, barW - 0.6]], '#fecaca', 0.35, deform);
    }
  }

  for (const side of [-1, 1] as const) {
    const isLeft = side < 0;
    const broken = isLeft ? lights.leftTailBroken : lights.rightTailBroken;
    const sigInt = !broken ? (isLeft ? oc.turnIntensityLeft : oc.turnIntensityRight) : 0;
    const rubyMain = broken ? '#111827' : lights.braking ? '#ef4444' : lights.positionOn ? '#dc2626' : '#7f1d1d';
    const rubyCore = broken ? '#1e293b' : lights.braking ? '#ffffff' : lights.positionOn ? '#fca5a5' : '#991b1b';
    const amberCol = broken ? '#1e293b' : sigInt > 0.05 ? `rgba(245, 158, 11, ${(0.5 + 0.5 * sigInt).toFixed(2)})` : '#78350f';
    const revCol = broken ? '#111827' : lights.reversing ? '#ffffff' : (lights.rearFogOn && isLeft) ? '#ef4444' : '#94a3b8';

    const style = p.rearLamp;

    if (style === 'quad_sport' || style === 'classic_round_pair') {
      const outY = Math.min(tailW * 0.90, tlAnchorY * 1.12);
      const inY = Math.min(outY - 1.2, tlAnchorY * 0.68);
      drawRoundedRect(ctx, rx - 0.15, Math.min(outY, inY) * side - 1.1, 1.4, Math.abs(outY - inY) + 2.2, 0.35, '#0c1018', deform);
      const ox = rx + 0.55;
      drawDeformedDot(ctx, ox, outY * side, 0.72, sigInt > 0.25 ? amberCol : rubyMain, deform, p.chromeTrim ? '#cbd5e1' : '#334155', 0.28);
      if (!broken && (lights.braking || lights.positionOn)) {
        drawDeformedDot(ctx, ox, outY * side, 0.34, sigInt > 0.25 ? '#fef08a' : rubyCore, deform);
      }
      drawDeformedDot(ctx, ox, inY * side, 0.64, lights.reversing ? '#ffffff' : rubyMain, deform, '#334155', 0.24);
      if (!broken && (lights.braking || lights.reversing)) {
        drawDeformedDot(ctx, ox, inY * side, 0.3, lights.reversing ? '#e0f2fe' : rubyCore, deform);
      }
    } else if (style === 'muscle_triple') {
      const outY = Math.min(tailW * 0.92, tlAnchorY * 1.18);
      const inY = Math.min(outY - 1.5, tlAnchorY * 0.52);
      drawMirroredQuad(ctx, rx - 0.1, inY, rx + 1.15, inY, rx + 1.15, outY, rx - 0.1, outY, side, '#090d14', deform, '#cbd5e1', 0.35);
      if (!broken) {
        const span = outY - inY - 0.45;
        for (let b = 0; b < 3; b++) {
          const by = (inY + 0.3 + (b + 0.5) * (span / 3)) * side;
          const seqLit = sigInt > 0.05 && (oc.turnType !== 'dynamic_sequential_led' || oc.turnSweep >= (b + 0.3) / 3);
          const col = seqLit ? '#f59e0b' : (b === 0 && lights.reversing) ? '#ffffff' : rubyMain;
          drawRoundedRect(ctx, rx + 0.12, by - 0.48, 0.85, 0.96, 0.18, col, deform);
          if (lights.braking || seqLit) {
            drawRoundedRect(ctx, rx + 0.32, by - 0.22, 0.4, 0.44, 0.1, seqLit ? '#fef08a' : '#fecaca', deform);
          }
        }
      }
    } else if (style === 'truck_vert' || style === 'classic_vert' || style === 'micro_pod') {
      const ly = Math.min(tailW * 0.86, tlAnchorY * 1.10) * side;
      const lenX = style === 'micro_pod' ? 1.55 : 2.1;
      const wY = style === 'micro_pod' ? 1.35 : 1.55;
      drawRoundedRect(ctx, rx - 0.1, ly - wY * 0.5, lenX, wY, 0.35, '#111827', deform, '#334155', 0.28);
      if (!broken) {
        drawRoundedRect(ctx, rx + 0.08, ly - wY * 0.4, lenX * 0.54, wY * 0.8, 0.18, rubyMain, deform);
        if (lights.braking || lights.positionOn) {
          drawRoundedRect(ctx, rx + 0.28, ly - wY * 0.2, lenX * 0.24, wY * 0.4, 0.1, rubyCore, deform);
        }
        drawRoundedRect(ctx, rx + lenX * 0.56, ly - wY * 0.4, lenX * 0.36, wY * 0.8, 0.16, lights.reversing ? '#ffffff' : amberCol, deform);
      }
    } else {
      const isModern = style === 'modern_split_led' || style === 'full_lightbar' || style === 'boomerang_led';
      const outY = Math.min(tailW * 0.92, tlAnchorY * 1.18);
      const inY = Math.min(outY - 1.3, tlAnchorY * (isModern ? 0.58 : 0.68));
      const wrapX = style === 'boomerang_led' ? 1.8 : isModern ? 1.45 : 0.95;

      drawMirroredQuad(
        ctx,
        rx - 0.15, inY,
        rx + 0.95, inY,
        rx + 0.95 + wrapX * 0.62, outY - 0.2,
        rx + 0.2, outY,
        side,
        '#14090d',
        deform,
        'rgba(15,23,42,0.55)',
        0.35
      );
      if (!broken) {
        const span = outY - inY;
        const yInb = inY + span * 0.28;
        const yMid = inY + span * 0.72;
        drawMirroredQuad(ctx, rx - 0.04, inY + 0.15, rx + 0.82, inY + 0.15, rx + 0.84, yInb, rx, yInb, side, revCol, deform);
        drawMirroredQuad(ctx, rx, yInb, rx + 0.84, yInb, rx + 1.02, yMid, rx + 0.1, yMid, side, rubyMain, deform);
        if (lights.braking || lights.positionOn) {
          drawMirroredQuad(ctx, rx + 0.22, yInb + 0.2, rx + 0.64, yInb + 0.2, rx + 0.76, yMid - 0.2, rx + 0.32, yMid - 0.2, side, rubyCore, deform);
        }
        if (sigInt > 0.05 && oc.turnType === 'dynamic_sequential_led') {
          renderSequentialStrip(ctx, rx + 0.45, (inY + 0.28) * side, rx + 0.85, (outY - 0.3) * side, 5, oc.turnSweep, deform);
        } else {
          drawMirroredQuad(ctx, rx + 0.1, yMid, rx + 1.02, yMid, rx + 0.88 + wrapX * 0.52, outY - 0.24, rx + 0.24, outY - 0.1, side, amberCol, deform);
          if (sigInt > 0.3) {
            drawDeformedDot(ctx, rx + 0.62, ((yMid + outY) * 0.5) * side, 0.35, '#fef08a', deform);
          }
        }
      }
    }
  }
}

// ============================================================================
// SCULPTED HOOD PANEL DETAILS (VENTS, SCOOPS, GILLS, CREASES, STRIPES, NOZZLES)
// ============================================================================

export function renderNewHoodSculpt(
  ctx: CanvasRenderingContext2D,
  p: NewPassengerVisualSpec,
  hoodX1: number,
  hoodX2: number,
  hw: number,
  paintCol: string,
  deform: DeformFn
): void {
  const len = hoodX2 - hoodX1;
  if (len <= 1.2) return;
  const lum = colorLuminance(paintCol);
  const seam = lum > 0.45 ? 'rgba(15, 23, 42, 0.34)' : 'rgba(2, 6, 23, 0.55)';
  const stripeCol = p.stripeColor || (lum > 0.55 ? '#111827' : '#f1f5f9');

  if (p.racingStripes && p.racingStripes !== 'none') {
    if (p.racingStripes === 'twin') {
      for (const side of [-1, 1] as const) {
        drawRoundedRect(ctx, hoodX1 + 0.2, side < 0 ? -2.25 : 0.55, len - 0.5, 1.7, 0.15, stripeCol, deform);
      }
    } else if (p.racingStripes === 'center') {
      drawRoundedRect(ctx, hoodX1 + 0.2, -2.55, len - 0.5, 5.1, 0.2, stripeCol, deform);
    } else {
      drawRoundedRect(ctx, hoodX1 + 0.2, -3.2, len - 0.5, 1.85, 0.15, stripeCol, deform);
    }
  }

  switch (p.hood) {
    case 'power_dome':
    case 'center_spine': {
      const domeW = p.hood === 'power_dome' ? hw * 0.46 : hw * 0.22;
      fillPoly(
        ctx,
        [
          [hoodX1 + 0.8, -domeW],
          [hoodX2 - 1.6, -domeW * 0.72],
          [hoodX2 - 1.2, 0],
          [hoodX2 - 1.6, domeW * 0.72],
          [hoodX1 + 0.8, domeW],
        ],
        shadePaint(paintCol, 0.14),
        deform,
        seam,
        0.4
      );
      if (p.hood === 'center_spine') {
        strokePoly(ctx, [[hoodX1 + 0.8, 0], [hoodX2 - 1.2, 0]], 'rgba(255,255,255,0.22)', 0.5, deform);
      }
      break;
    }
    case 'ribbed_classic': {
      for (const frac of [-0.52, -0.22, 0.22, 0.52]) {
        const y = hw * frac;
        strokePoly(ctx, [[hoodX1 + 1.0, y], [hoodX2 - 1.8, y * 0.9]], 'rgba(255,255,255,0.22)', 0.55, deform);
        strokePoly(ctx, [[hoodX1 + 1.0, y + 0.35], [hoodX2 - 1.8, y * 0.9 + 0.35]], seam, 0.32, deform);
      }
      break;
    }
    case 'twin_vents':
    case 'side_gills': {
      for (const side of [-1, 1] as const) {
        const vx = hoodX1 + len * (p.hood === 'twin_vents' ? 0.36 : 0.25);
        const vy = hw * (p.hood === 'twin_vents' ? 0.48 : 0.68) * side;
        drawRoundedRect(ctx, vx, vy - 1.15, Math.min(3.8, len * 0.3), 2.3, 0.25, '#0b0f17', deform, '#334155', 0.35);
        for (let sx = vx + 0.65; sx < vx + Math.min(3.4, len * 0.26); sx += 0.72) {
          strokePoly(ctx, [[sx, vy - 0.9], [sx, vy + 0.9]], '#334155', 0.32, deform);
        }
      }
      break;
    }
    case 'muscle_scoop':
    case 'shaker': {
      const isShaker = p.hood === 'shaker';
      const sw = isShaker ? 2.1 : 2.6;
      const sl = Math.min(6.4, len * 0.56);
      const sx1 = hoodX1 + (len - sl) * 0.42;
      drawRoundedRect(
        ctx,
        sx1,
        -sw,
        sl,
        sw * 2,
        0.4,
        isShaker ? '#11161f' : shadePaint(paintCol, 0.16),
        deform,
        isShaker ? '#cbd5e1' : seam,
        0.45
      );
      drawRoundedRect(ctx, sx1 + sl - 1.2, -sw * 0.74, 1.05, sw * 1.48, 0.2, '#090d14', deform);
      break;
    }
    case 'aero_duct': {
      const dw = hw * 0.46;
      fillPoly(
        ctx,
        [
          [hoodX1 + 1.2, -dw],
          [hoodX2 - 1.5, -dw * 0.62],
          [hoodX2 - 1.5, dw * 0.62],
          [hoodX1 + 1.2, dw],
        ],
        '#0c121b',
        deform,
        '#334155',
        0.4
      );
      strokePoly(ctx, [[hoodX1 + 1.5, 0], [hoodX2 - 1.6, 0]], shadePaint(paintCol, 0.1), 0.75, deform);
      break;
    }
    case 'box_louvers': {
      for (const side of [-1, 1] as const) {
        const y = hw * 0.62 * side;
        for (let lx = hoodX1 + 1.2; lx < hoodX1 + len * 0.42; lx += 0.9) {
          strokePoly(ctx, [[lx, y - 0.85], [lx, y + 0.85]], '#0f172a', 0.45, deform);
        }
      }
      break;
    }
    case 'clamshell': {
      strokePoly(ctx, [[hoodX1 + 0.4, -hw * 0.84], [hoodX2 - 0.8, -hw * 0.72]], seam, 0.55, deform);
      strokePoly(ctx, [[hoodX1 + 0.4, hw * 0.84], [hoodX2 - 0.8, hw * 0.72]], seam, 0.55, deform);
      break;
    }
    default:
      for (const side of [-1, 1] as const) {
        strokePoly(ctx, [[hoodX1 + 0.8, hw * 0.45 * side], [hoodX2 - 1.2, hw * 0.32 * side]], 'rgba(255,255,255,0.18)', 0.45, deform);
      }
      break;
  }

  for (const side of [-1, 1] as const) {
    drawDeformedDot(ctx, hoodX1 + 0.9, hw * 0.34 * side, 0.28, '#0f172a', deform);
  }
}

// ============================================================================
// WING MIRRORS WITH LIVE INTEGRATED LED REPEATERS
// ============================================================================

export function renderNewWingMirrors(
  ctx: CanvasRenderingContext2D,
  p: NewPassengerVisualSpec,
  halfW: number,
  wsFrontX: number,
  wsRearX: number,
  basePaint: string,
  oc: PassengerOpticsContext,
  deform: DeformFn
): void {
  const mx = wsFrontX * 0.64 + wsRearX * 0.36;
  const style = p.mirrorStyle || (p.chromeTrim ? 'square_classic' : 'modern_body');
  const mirrorColor =
    style === 'round_chrome'
      ? '#e2e8f0'
      : style === 'aero_carbon'
        ? '#11161f'
        : p.bumper === 'unpainted_90s' || p.bumper === 'steel_winch'
          ? '#1e242d'
          : shadePaint(basePaint, 0.1);

  const reach = style === 'tow_extended' ? 2.65 : p.bodyClass === 'box4x4' ? 2.15 : 1.75;
  const mLen = style === 'tow_extended' ? 1.85 : 1.42;

  for (const side of [-1, 1] as const) {
    const isLeft = side < 0;
    const sigInt = isLeft ? oc.turnIntensityLeft : oc.turnIntensityRight;

    strokePoly(ctx, [[mx + 0.25, (halfW - 0.3) * side], [mx - 0.2, (halfW + reach * 0.52) * side]], '#141923', style === 'tow_extended' ? 0.95 : 0.72, deform);

    if (style === 'round_chrome') {
      drawDeformedDot(ctx, mx, (halfW + reach * 0.7) * side, 0.85, '#e2e8f0', deform, '#334155', 0.38);
    } else {
      drawMirroredQuad(
        ctx,
        mx + mLen * 0.45, halfW + 0.15,
        mx + mLen * 0.25, halfW + reach,
        mx - mLen * 0.65, halfW + reach * 0.92,
        mx - mLen * 0.55, halfW + 0.2,
        side,
        mirrorColor,
        deform,
        'rgba(2, 6, 23, 0.55)',
        0.38
      );
    }

    if (oc.hasMirrorRepeaters) {
      if (sigInt > 0.05 && oc.repeaterStyle === 'mirror_led_dynamic') {
        renderSequentialStrip(
          ctx,
          mx + mLen * 0.34,
          (halfW + 0.35) * side,
          mx + mLen * 0.14,
          (halfW + reach - 0.2) * side,
          3,
          oc.turnSweep,
          deform
        );
      } else {
        const ledCol = sigInt > 0.08 ? `rgba(245, 158, 11, ${(0.55 + 0.45 * sigInt).toFixed(2)})` : 'rgba(203, 213, 225, 0.42)';
        strokePoly(
          ctx,
          [[mx + mLen * 0.38, (halfW + 0.35) * side], [mx + mLen * 0.18, (halfW + reach - 0.18) * side]],
          ledCol,
          sigInt > 0.08 ? 0.65 : 0.35,
          deform
        );
      }
    }
  }
}

// ============================================================================
// ROOF FEATURES, CHMSL, SPOILERS & EXTERIOR CHASSIS HARDWARE
// ============================================================================

export function renderNewRoofFeatures(
  ctx: CanvasRenderingContext2D,
  p: NewPassengerVisualSpec,
  wsRearX: number,
  roofRearX: number,
  roofHalfW: number,
  oc: PassengerOpticsContext,
  deform: DeformFn
): void {
  const roofLen = wsRearX - roofRearX;
  const roofMidX = (wsRearX + roofRearX) * 0.5;

  if (p.roof === 'sunroof') {
    const srL = Math.min(4.8, roofLen * 0.42);
    const srW = roofHalfW * 1.36;
    drawRoundedRect(ctx, wsRearX - srL - 1.1, -srW * 0.5, srL, srW, 0.48, '#0c1524', deform, '#334155', 0.45);
    strokePoly(ctx, [[wsRearX - 1.9, -srW * 0.35], [wsRearX - srL - 0.3, srW * 0.15]], 'rgba(186,230,253,0.22)', 0.7, deform);
  } else if (p.roof === 'panoramic' || p.roof === 'rails_panoramic') {
    const panL = Math.max(4.0, roofLen - 2.1);
    const panW = roofHalfW * 1.50;
    drawRoundedRect(ctx, roofRearX + 1.05, -panW * 0.5, panL, panW, 0.55, '#0a1220', deform, '#334155', 0.45);
    strokePoly(ctx, [[roofMidX, -panW * 0.48], [roofMidX, panW * 0.48]], '#1e293b', 0.65, deform);
    strokePoly(ctx, [[wsRearX - 1.8, -panW * 0.34], [roofRearX + 2.1, panW * 0.24]], 'rgba(186,230,253,0.18)', 1.1, deform);
  } else if (p.roof === 'targa_panel') {
    const tpL = Math.max(3.6, roofLen * 0.72);
    const tpW = roofHalfW * 1.44;
    drawRoundedRect(ctx, roofMidX - tpL * 0.5, -tpW * 0.5, tpL, tpW, 0.35, '#111827', deform, '#94a3b8', 0.4);
  }

  if (p.roof === 'rails' || p.roof === 'rails_panoramic') {
    const railCol = p.chromeTrim || p.roof === 'rails_panoramic' ? '#cbd5e1' : '#1e293b';
    for (const side of [-1, 1] as const) {
      const ry = roofHalfW * 0.86 * side;
      strokePoly(ctx, [[roofRearX + 1.2, ry], [wsRearX - 1.0, ry]], railCol, 0.85, deform);
      for (const sx of [roofRearX + 1.6, roofMidX, wsRearX - 1.4]) {
        const [px, py] = deform(sx, ry);
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(px - 0.45, py - 0.45, 0.9, 0.9);
      }
    }
  }

  if (p.roof === 'rack_vintage') {
    const rx1 = roofRearX + 1.2;
    const rx2 = wsRearX - 1.0;
    const rw = roofHalfW * 0.76;
    drawRoundedRect(ctx, rx1, -rw, Math.max(2, rx2 - rx1), rw * 2, 0.35, null, deform, '#cbd5e1', 0.65);
    for (let sx = rx1 + 1.6; sx < rx2 - 0.8; sx += 2.0) {
      strokePoly(ctx, [[sx, -rw], [sx, rw]], '#94a3b8', 0.45, deform);
    }
  }

  if (p.roof === 'expedition_rack') {
    const rx1 = roofRearX + 0.9;
    const rx2 = wsRearX - 0.8;
    const rw = roofHalfW * 0.86;
    drawRoundedRect(ctx, rx1, -rw, Math.max(3, rx2 - rx1), rw * 2, 0.4, null, deform, '#111827', 0.92);
    for (let sx = rx1 + 1.8; sx < rx2 - 1.0; sx += 2.2) {
      strokePoly(ctx, [[sx, -rw], [sx, rw]], '#1f2937', 0.55, deform);
    }
    drawRoundedRect(ctx, rx1 + 1.0, -rw + 0.65, Math.min(6.2, Math.max(2.5, (rx2 - rx1) * 0.52)), 1.9, 0.25, '#d97706', deform, '#78350f', 0.35);
    drawRoundedRect(ctx, rx1 + 1.2, rw - 2.65, Math.min(3.6, Math.max(1.8, (rx2 - rx1) * 0.34)), 2.0, 0.25, '#365314', deform, '#1a2e05', 0.35);
    const lbCol = oc.lights.highBeam || oc.lights.frontFogOn ? '#ffffff' : '#64748b';
    drawRoundedRect(ctx, rx2 - 0.4, -rw * 0.74, 0.85, rw * 1.48, 0.2, '#0f172a', deform);
    strokePoly(ctx, [[rx2 + 0.2, -rw * 0.68], [rx2 + 0.2, rw * 0.68]], lbCol, 0.6, deform);
  }

  if (p.roof === 'hd_markers') {
    const mx = wsRearX - 0.95;
    const mCol = oc.lights.positionOn ? '#f59e0b' : '#78350f';
    for (const my of [-roofHalfW * 0.72, -1.6, 0, 1.6, roofHalfW * 0.72]) {
      drawRoundedRect(ctx, mx - 0.35, my - 0.42, 0.7, 0.84, 0.2, mCol, deform, '#0f172a', 0.25);
      if (oc.lights.positionOn) {
        drawRoundedRect(ctx, mx - 0.15, my - 0.18, 0.32, 0.36, 0.1, '#fef08a', deform);
      }
    }
  }

  if (p.antenna === 'sharkfin') {
    fillPoly(
      ctx,
      [
        [roofRearX + 2.5, 0],
        [roofRearX + 0.9, -0.45],
        [roofRearX + 0.9, 0.45],
      ],
      '#111827',
      deform
    );
  } else if (p.antenna === 'whip_front') {
    drawDeformedDot(ctx, wsRearX - 0.8, 0, 0.42, '#0f172a', deform);
    strokePoly(ctx, [[wsRearX - 0.8, 0], [wsRearX - 3.6, 0]], 'rgba(15,23,42,0.55)', 0.35, deform);
  } else if (p.antenna === 'whip_rear') {
    drawDeformedDot(ctx, roofRearX + 1.0, 0, 0.45, '#0f172a', deform);
    strokePoly(ctx, [[roofRearX + 1.0, 0], [roofRearX - 2.2, 0]], 'rgba(15,23,42,0.55)', 0.35, deform);
  }
}

export function renderNewCHMSL(
  ctx: CanvasRenderingContext2D,
  p: NewPassengerVisualSpec,
  roofRearX: number,
  rearGlassX: number,
  roofHalfW: number,
  oc: PassengerOpticsContext,
  deform: DeformFn
): void {
  if (!p.hasChmsl) return;
  const chmslX = p.bodyClass === 'sedan' || p.bodyClass === 'coupe' || p.bodyClass === 'muscle'
    ? rearGlassX + 0.75
    : roofRearX + 0.35;
  const barHalfW = Math.min(2.6, roofHalfW * 0.44);
  drawRoundedRect(
    ctx,
    chmslX - 0.35,
    -barHalfW,
    0.7,
    barHalfW * 2,
    0.2,
    oc.lights.braking ? '#ef4444' : '#450a0a',
    deform,
    '#0f172a',
    0.25
  );
  if (oc.lights.braking) {
    strokePoly(ctx, [[chmslX, -barHalfW + 0.35], [chmslX, barHalfW - 0.35]], '#ffffff', 0.35, deform);
  }
}

export function renderNewSpoiler(
  ctx: CanvasRenderingContext2D,
  p: NewPassengerVisualSpec,
  halfL: number,
  halfW: number,
  rc: number,
  roofRearX: number,
  basePaint: string,
  deform: DeformFn
): void {
  if (p.spoiler === 'none') return;
  const rearX = -halfL + rc;
  const accent = p.accentHex || '#dc2626';
  const deckHalfW = halfW * Math.min(0.76, p.tailWFrac * 0.96);

  if (p.spoiler === 'lip' || p.spoiler === 'ducktail') {
    const isDuck = p.spoiler === 'ducktail';
    const sw = isDuck ? deckHalfW : deckHalfW * 0.94;
    drawRoundedRect(
      ctx,
      rearX + 1.05,
      -sw,
      isDuck ? 1.45 : 1.05,
      sw * 2,
      0.3,
      isDuck ? shadePaint(basePaint, 0.06) : '#111827',
      deform,
      'rgba(148,163,184,0.28)',
      0.32
    );
  } else if (p.spoiler === 'hatch_wing') {
    drawRoundedRect(ctx, roofRearX - 1.15, -halfW * 0.68, 1.35, halfW * 1.36, 0.35, shadePaint(basePaint, -0.06), deform, 'rgba(2,6,23,0.45)', 0.4);
  } else if (p.spoiler === 'rally_wing') {
    drawRoundedRect(ctx, roofRearX - 1.7, -halfW * 0.76, 1.9, halfW * 1.52, 0.35, '#111827', deform, '#334155', 0.4);
    for (const side of [-1, 1] as const) {
      drawRoundedRect(ctx, roofRearX - 2.0, halfW * 0.76 * side - 0.35, 2.3, 0.7, 0.15, accent, deform);
    }
  } else if (p.spoiler === 'gt_wing' || p.spoiler === 'active_aero') {
    const isSuper = p.spoiler === 'active_aero';
    const wingW = halfW * (isSuper ? 0.92 : 0.86);
    const wx = rearX + (isSuper ? 0.45 : 0.75);
    for (const side of [-1, 1] as const) {
      drawRoundedRect(ctx, wx + 0.5, wingW * 0.42 * side - 0.35, 1.8, 0.7, 0.15, '#1e293b', deform);
    }
    drawRoundedRect(ctx, wx - 0.3, -wingW, 2.1, wingW * 2, 0.35, '#11161f', deform, 'rgba(226,232,240,0.35)', 0.4);
    strokePoly(ctx, [[wx + 1.45, -wingW + 0.5], [wx + 1.45, wingW - 0.5]], 'rgba(255,255,255,0.22)', 0.4, deform);
    for (const side of [-1, 1] as const) {
      drawRoundedRect(ctx, wx - 0.65, wingW * side - 0.42, 2.8, 0.84, 0.2, shadePaint(basePaint, 0.06), deform, '#090d14', 0.35);
    }
  } else if (p.spoiler === 'muscle_pedestal') {
    drawRoundedRect(ctx, rearX + 1.4, -deckHalfW, 1.65, deckHalfW * 2, 0.25, '#111827', deform, '#334155', 0.4);
  }
}

export function renderNewChassisHardware(
  ctx: CanvasRenderingContext2D,
  p: NewPassengerVisualSpec,
  halfL: number,
  halfW: number,
  frontX: number,
  rearX: number,
  oc: PassengerOpticsContext,
  deform: DeformFn
): void {
  const drawPipe = (py: number, chrome: boolean, rad = 0.72) => {
    drawRoundedRect(ctx, rearX - 0.75, py - rad * 0.55, 1.15, rad * 1.1, 0.2, chrome ? '#e2e8f0' : '#475569', deform, '#0f172a', 0.32);
  };

  switch (p.exhaust) {
    case 'single_left':
      drawPipe(-halfW * 0.48, p.chromeTrim, 0.68);
      break;
    case 'single_right':
      drawPipe(halfW * 0.48, p.chromeTrim, 0.68);
      break;
    case 'dual':
    case 'dual_chrome':
      drawPipe(-halfW * 0.50, p.exhaust === 'dual_chrome', 0.78);
      drawPipe(halfW * 0.50, p.exhaust === 'dual_chrome', 0.78);
      break;
    case 'center_twin':
      drawPipe(-0.85, true, 0.76);
      drawPipe(0.85, true, 0.76);
      break;
    case 'quad':
      drawPipe(-halfW * 0.54, true, 0.62);
      drawPipe(-halfW * 0.40, true, 0.62);
      drawPipe(halfW * 0.40, true, 0.62);
      drawPipe(halfW * 0.54, true, 0.62);
      break;
    case 'side_exit':
      for (const side of [-1, 1] as const) {
        drawRoundedRect(ctx, -halfL * 0.14, side < 0 ? -halfW - 0.6 : halfW - 0.25, 1.4, 0.85, 0.18, '#cbd5e1', deform, '#0f172a', 0.3);
      }
      break;
  }

  if (p.runningBoards || p.bodyClass === 'box4x4' || p.bodyClass === 'pickup' || (p.bodyClass === 'suv' && p.chromeTrim)) {
    const rbFront = Math.min(halfL * p.wsFrontFrac - 0.6, halfL * 0.34);
    const rbRear = Math.max(-halfL * 0.40, p.bodyClass === 'pickup' ? halfL * p.rearGlassFrac : -halfL * 0.36);
    if (rbFront - rbRear > 2.5) {
      for (const side of [-1, 1] as const) {
        drawRoundedRect(
          ctx,
          rbRear,
          side < 0 ? -halfW - 0.8 : halfW - 0.2,
          rbFront - rbRear,
          1.0,
          0.25,
          '#1f2937',
          deform,
          p.chromeTrim ? '#cbd5e1' : '#0f172a',
          0.35
        );
      }
    }
  }

  if (p.snorkel) {
    const cowlX = halfL * p.wsFrontFrac;
    strokePoly(ctx, [[cowlX + 0.4, halfW * 0.94], [cowlX - 0.8, halfW * 0.98], [cowlX - 1.4, halfW * 0.90]], '#0f172a', 0.95, deform);
    drawRoundedRect(ctx, cowlX - 1.85, halfW * 0.82, 0.9, 1.1, 0.2, '#1e293b', deform, '#090d14', 0.3);
  }

  if (p.bullbar) {
    const barW = halfW * Math.min(0.64, p.noseWFrac * 0.72);
    drawRoundedRect(ctx, frontX - 0.2, -barW, 1.3, barW * 2, 0.3, '#111827', deform, '#334155', 0.4);
    for (const side of [-1, 1] as const) {
      drawRoundedRect(ctx, frontX - 0.55, barW * 0.68 * side - 0.5, 1.8, 1.0, 0.2, '#1f2937', deform, '#090d14', 0.32);
    }
    if (oc.lights.sirenOn) {
      const phase = Math.floor(performance.now() / 110) % 2;
      drawRoundedRect(ctx, frontX + 0.55, -barW * 0.42 - 0.55, 0.55, 1.1, 0.15, phase === 0 ? '#3b82f6' : '#1e3a8a', deform);
      drawRoundedRect(ctx, frontX + 0.55, barW * 0.42 - 0.55, 0.55, 1.1, 0.15, phase === 1 ? '#ef4444' : '#7f1d1d', deform);
    }
  }

  if (p.grille === 'offroad_winch' || p.bumper === 'steel_winch') {
    drawRoundedRect(ctx, frontX - 0.45, -2.5, 1.65, 5.0, 0.32, '#1e293b', deform, '#090d14', 0.42);
    drawRoundedRect(ctx, frontX - 0.08, -1.7, 0.96, 3.4, 0.18, '#64748b', deform);
    for (let cy = -1.3; cy <= 1.3; cy += 0.55) {
      strokePoly(ctx, [[frontX - 0.08, cy], [frontX + 0.88, cy]], '#334155', 0.28, deform);
    }
    for (const side of [-1, 1] as const) {
      drawRoundedRect(ctx, frontX + 0.38, 3.9 * side - 0.42, 0.9, 0.84, 0.24, '#dc2626', deform, '#7f1d1d', 0.3);
    }
  }

  if (p.spareOnTailgate) {
    const spareW = 2.65;
    const spareD = 1.75;
    const isHardCover = p.roof === 'rails' || p.chromeTrim;
    const spareX = rearX - spareD + 0.75;
    drawRoundedRect(
      ctx,
      spareX,
      -spareW,
      spareD,
      spareW * 2,
      0.65,
      isHardCover ? '#181e28' : '#0f172a',
      deform,
      isHardCover ? '#94a3b8' : '#1e293b',
      isHardCover ? 0.65 : 0.45
    );
    if (!isHardCover) {
      for (let sy = -spareW + 0.55; sy <= spareW - 0.55; sy += 0.8) {
        strokePoly(ctx, [[spareX + 0.25, sy], [spareX + spareD - 0.25, sy]], '#334155', 0.45, deform);
      }
    } else {
      strokePoly(ctx, [[spareX + 0.45, -spareW + 0.6], [spareX + 0.45, spareW - 0.6]], 'rgba(226,232,240,0.68)', 0.55, deform);
      drawRoundedRect(ctx, spareX + 0.62, -1.05, 0.65, 2.1, 0.2, '#334155', deform);
    }
  }
}
