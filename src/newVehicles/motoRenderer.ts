/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { VehicleRenderContext } from '../vehicleArchetypes';
import {
  createBodyMetallicGradient,
  createGlassGradient,
  drawBoxShadow,
  drawChromePipe,
  drawDeformedDot,
  drawGlassGlint,
  drawRoundedBox,
  drawTreadedTire,
  fillPoly,
  shadePaint,
  strokePoly,
} from '../vehicleModelPrimitives';
import type { NewVehicleEntry } from './types';
import { getNewVehicleLightState } from './opticsAndDetails';

export function renderNewMotoChassis(vCtx: VehicleRenderContext, entry: NewVehicleEntry): void {
  const { ctx, car, halfL, deform } = vCtx;
  const m = entry.moto!;
  const paint = car.color || m.accentHex;
  const isSidecar = m.kind === 'sidecar';
  const yCenter = isSidecar ? -3.4 : 0;
  const fX = halfL - 3.6;
  const rX = -halfL + 3.6;
  const steer = car.steerAngle || 0;
  const metalCol = m.chromeLevel === 'blackout' ? '#1e293b' : '#cbd5e1';

  drawBoxShadow(ctx, -halfL + 1, isSidecar ? -6.5 : -2.6, halfL - 1, isSidecar ? 7.8 : 2.6, 1.2, 0.8, 1.0, 0.28, deform);

  // Rear & Front Treaded Tires
  const [rx, ry] = deform(rX, yCenter);
  drawTreadedTire(ctx, rx, ry, m.kind === 'moped' ? 5.6 : 7.0, m.rearWheelW, 0, m.tireStyle === 'sport' ? 'slick' : m.tireStyle === 'knobby' ? 'agri' : 'road', metalCol);
  const [fx, fy] = deform(fX, yCenter);
  drawTreadedTire(ctx, fx, fy, m.kind === 'moped' ? 5.4 : 6.6, m.frontWheelW, steer, m.tireStyle === 'sport' ? 'slick' : m.tireStyle === 'knobby' ? 'agri' : 'road', metalCol);

  // Brake discs
  if (m.dualDisc) {
    strokePoly(ctx, [[fX - 1.8, yCenter - m.frontWheelW * 0.6], [fX + 1.8, yCenter - m.frontWheelW * 0.6]], '#94a3b8', 0.45, deform);
    strokePoly(ctx, [[fX - 1.8, yCenter + m.frontWheelW * 0.6], [fX + 1.8, yCenter + m.frontWheelW * 0.6]], '#94a3b8', 0.45, deform);
  }

  // Tubular frame backbone & engine block with cooling fins
  strokePoly(ctx, [[rX + 1.0, yCenter], [fX - 1.5, yCenter]], '#0f172a', 1.4, deform);
  drawRoundedBox(ctx, -3.2, yCenter - 2.2, 3.2, yCenter + 2.2, 0.4, '#334155', deform, '#0f172a', 0.45);
  for (let fx2 = -2.2; fx2 <= 2.2; fx2 += 1.1) {
    strokePoly(ctx, [[fx2, yCenter - 2.3], [fx2, yCenter + 2.3]], '#64748b', 0.25, deform);
  }

  // Exhaust pipes (single or dual chrome/blackout)
  if (m.dualExhaust) {
    drawChromePipe(ctx, [[-1.5, yCenter - 2.1], [rX + 0.5, yCenter - 2.3]], 0.85, deform, metalCol);
    drawChromePipe(ctx, [[-1.5, yCenter + 2.1], [rX + 0.5, yCenter + 2.3]], 0.85, deform, metalCol);
  } else {
    drawChromePipe(ctx, [[-1.5, yCenter + 2.0], [rX + 0.5, yCenter + 2.2]], 0.9, deform, metalCol);
  }

  // Sidecar tub + third wheel + mounting struts
  if (isSidecar) {
    const scY = 4.6;
    strokePoly(ctx, [[-3.5, yCenter + 1.5], [-3.5, scY - 2.2]], '#0f172a', 0.9, deform);
    strokePoly(ctx, [[3.5, yCenter + 1.5], [3.5, scY - 2.2]], '#0f172a', 0.9, deform);
    const [sx, sy] = deform(-2.8, scY + 3.2);
    drawTreadedTire(ctx, sx, sy, 6.2, 1.5, 0, 'agri', metalCol);
    drawRoundedBox(ctx, -halfL + 3.2, scY - 2.8, halfL - 2.2, scY + 2.6, 1.8, createBodyMetallicGradient(ctx, 2.8, paint), deform, '#0f172a', 0.6);
    // Passenger seat inside tub
    drawRoundedBox(ctx, -6.5, scY - 1.9, -0.5, scY + 1.9, 0.6, '#1e293b', deform, '#475569', 0.3);
    // Sidecar windscreen
    drawRoundedBox(ctx, -0.4, scY - 1.9, 1.2, scY + 1.9, 0.3, createGlassGradient(ctx, -0.4, scY - 1.9, 1.2, scY + 1.9), deform, '#334155', 0.3);
    drawGlassGlint(ctx, -0.2, scY - 1.6, 1.0, scY + 1.2, 0.28, deform);
    if (m.sidecarDriven) {
      strokePoly(ctx, [[-3.0, yCenter + 1.4], [-3.0, scY + 2.8]], '#475569', 0.7, deform);
    }
  }

  // Pedals on vintage mopeds
  if (m.hasPedals) {
    for (const s of [-1, 1] as const) {
      strokePoly(ctx, [[0, yCenter + s * 1.4], [0, yCenter + s * 3.0]], '#64748b', 0.45, deform);
      drawRoundedBox(ctx, -0.7, yCenter + s * 2.9 - 0.35, 0.7, yCenter + s * 2.9 + 0.35, 0.15, '#0f172a', deform);
    }
  }

  // Step-through fairing shields (Cub / scooter)
  if (m.hasStepThrough) {
    drawRoundedBox(ctx, 1.8, yCenter - 2.8, 5.2, yCenter + 2.8, 0.8, shadePaint(paint, 0.08), deform, '#0f172a', 0.45);
  }
}

export function renderNewMotoUpper(vCtx: VehicleRenderContext, entry: NewVehicleEntry): void {
  const { ctx, car, halfL, nightAlpha, deform } = vCtx;
  const m = entry.moto!;
  const paint = car.color || m.accentHex;
  const isSidecar = m.kind === 'sidecar';
  const yCenter = isSidecar ? -3.4 : 0;
  const fX = halfL - 3.6;
  const rX = -halfL + 3.6;
  const steer = car.steerAngle || 0;
  const lights = getNewVehicleLightState(car, nightAlpha);

  // Rear Fender & Fuel Tank
  drawRoundedBox(ctx, rX - 1.5, yCenter - 1.3, rX + 2.5, yCenter + 1.3, 0.6, paint, deform, '#0f172a', 0.4);
  if (m.tankStyle !== 'underseat') {
    const tW = m.tankStyle === 'sculpted_sport' ? 2.5 : m.tankStyle === 'peanut' ? 1.8 : 2.15;
    drawRoundedBox(ctx, 0.5, yCenter - tW, 6.2, yCenter + tW, 1.0, createBodyMetallicGradient(ctx, tW, paint), deform, '#0f172a', 0.5);
    drawDeformedDot(ctx, 3.6, yCenter, 0.55, '#cbd5e1', deform, '#0f172a', 0.25);
  }

  // Saddle / Seat
  drawRoundedBox(ctx, -6.4, yCenter - 1.85, 0.8, yCenter + 1.85, 0.7, '#111827', deform, '#334155', 0.35);

  // Hard saddlebags (bagger cruiser)
  if (m.hasSaddlebags) {
    for (const s of [-1, 1] as const) {
      drawRoundedBox(ctx, rX - 0.5, yCenter + s * 2.9 - 1.25, rX + 5.6, yCenter + s * 2.9 + 1.25, 0.5, shadePaint(paint, -0.06), deform, '#0f172a', 0.45);
    }
  }

  // Rear luggage rack
  if (m.hasLuggageRack) {
    strokePoly(ctx, [[rX - 2.0, yCenter - 1.6], [rX + 1.6, yCenter - 1.6], [rX + 1.6, yCenter + 1.6], [rX - 2.0, yCenter + 1.6], [rX - 2.0, yCenter - 1.6]], '#94a3b8', 0.48, deform);
  }

  // Sport fairing & aero winglets
  if (m.hasFairing) {
    fillPoly(
      ctx,
      [[halfL - 0.6, yCenter], [halfL - 4.0, yCenter - 2.9], [halfL - 7.8, yCenter - 2.6], [halfL - 7.8, yCenter + 2.6], [halfL - 4.0, yCenter + 2.9]],
      createBodyMetallicGradient(ctx, 2.8, paint),
      deform,
      '#0f172a',
      0.55
    );
    if (m.hasWinglets) {
      for (const s of [-1, 1] as const) {
        drawRoundedBox(ctx, halfL - 5.2, yCenter + s * 3.1 - 0.65, halfL - 2.8, yCenter + s * 3.1 + 0.65, 0.2, '#0f172a', deform, m.accentHex, 0.3);
      }
    }
  }

  // Windshield
  if (m.hasWindshield) {
    drawRoundedBox(ctx, fX - 2.4, yCenter - 2.4, fX - 0.8, yCenter + 2.4, 0.4, createGlassGradient(ctx, fX - 2.4, yCenter - 2.4, fX - 0.8, yCenter + 2.4), deform, '#475569', 0.3);
  }

  // Steered Handlebars & Mirrors
  const barW = m.handlebarStyle === 'ape' || m.handlebarStyle === 'cruiser_wide' ? 4.4 : m.handlebarStyle === 'clipon' ? 2.9 : 3.5;
  const [hx, hy] = deform(fX - 1.8, yCenter);
  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(steer);
  ctx.strokeStyle = m.chromeLevel === 'blackout' ? '#1e293b' : '#cbd5e1';
  ctx.lineWidth = 0.72;
  ctx.beginPath();
  ctx.moveTo(0, -barW);
  ctx.lineTo(0, barW);
  ctx.stroke();
  ctx.fillStyle = '#090d16';
  ctx.fillRect(-0.5, -barW - 0.2, 1.0, 1.4);
  ctx.fillRect(-0.5, barW - 1.2, 1.0, 1.4);
  ctx.restore();

  // Live Integrated Front Headlight
  const hlCol = lights.headlightsOn && !lights.leftFrontBroken ? (lights.highBeam ? '#ffffff' : '#fef3c7') : '#cbd5e1';
  if (m.lampStyle === 'dual_projector') {
    drawDeformedDot(ctx, halfL - 1.6, yCenter - 0.95, 0.85, hlCol, deform, '#0f172a', 0.3);
    drawDeformedDot(ctx, halfL - 1.6, yCenter + 0.95, 0.85, hlCol, deform, '#0f172a', 0.3);
  } else if (m.lampStyle === 'slit_led' || m.lampStyle === 'moped_rect') {
    drawRoundedBox(ctx, halfL - 2.1, yCenter - 1.5, halfL - 0.9, yCenter + 1.5, 0.28, hlCol, deform, '#0f172a', 0.3);
  } else {
    drawDeformedDot(ctx, halfL - 1.8, yCenter, 1.15, hlCol, deform, '#1e293b', 0.38);
  }
  if (isSidecar) {
    drawDeformedDot(ctx, halfL - 2.6, 4.6, 0.82, lights.headlightsOn ? '#fef3c7' : '#cbd5e1', deform, '#1e293b', 0.3);
  }

  // Live Integrated Rear Brake / Tail Light & Turn Signals
  const tailCol = lights.braking ? '#ff2a2a' : lights.positionOn ? '#ef4444' : '#7f1d1d';
  drawRoundedBox(ctx, -halfL + 1.0, yCenter - 1.1, -halfL + 2.0, yCenter + 1.1, 0.25, tailCol, deform, '#0f172a', 0.25);
  if (lights.leftSignal && lights.turnIntensity > 0.08) {
    drawDeformedDot(ctx, -halfL + 1.5, yCenter - 1.8, 0.45, '#fbbf24', deform);
  }
  if (lights.rightSignal && lights.turnIntensity > 0.08) {
    drawDeformedDot(ctx, -halfL + 1.5, yCenter + 1.8, 0.45, '#fbbf24', deform);
  }
}
