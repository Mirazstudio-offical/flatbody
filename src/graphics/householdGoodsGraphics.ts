/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
import type { InventoryItem } from '../types';

function drawRoundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rad = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function drawGroundShadow(ctx: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number) {
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawToiletPaperRoll(ctx: CanvasRenderingContext2D, item?: InventoryItem | null) {
  const tint = item?.containerTintColor || '#f8fafc';
  const accent = item?.labelColor || '#38bdf8';

  drawGroundShadow(ctx, 1, 22, 24, 9);

  // Cylinder body
  const bodyGrad = ctx.createLinearGradient(-22, -6, 22, -6);
  bodyGrad.addColorStop(0, '#cbd5e1');
  bodyGrad.addColorStop(0.28, tint);
  bodyGrad.addColorStop(0.62, '#ffffff');
  bodyGrad.addColorStop(1, '#94a3b8');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath();
  ctx.moveTo(-21, -12);
  ctx.lineTo(-21, 14);
  ctx.ellipse(0, 14, 21, 9, 0, Math.PI, 0, true);
  ctx.lineTo(21, -12);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Subtle decorative embossing band
  ctx.save();
  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = 1;
  for (let i = -14; i <= 14; i += 7) {
    ctx.beginPath();
    ctx.arc(i, 4, 2, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  // Unrolled trailing sheet
  ctx.fillStyle = tint;
  ctx.beginPath();
  ctx.moveTo(-8, 12);
  ctx.quadraticCurveTo(-24, 15, -28, 22);
  ctx.lineTo(-9, 25);
  ctx.quadraticCurveTo(-2, 21, 8, 20);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.setLineDash([2, 2]);
  ctx.strokeStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.moveTo(-17, 17);
  ctx.lineTo(-1, 21);
  ctx.stroke();
  ctx.setLineDash([]);

  // Top face (spiral tissue layers)
  ctx.fillStyle = tint;
  ctx.beginPath();
  ctx.ellipse(0, -12, 21, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  ctx.strokeStyle = 'rgba(148,163,184,0.45)';
  ctx.lineWidth = 0.8;
  for (const s of [0.85, 0.72, 0.58]) {
    ctx.beginPath();
    ctx.ellipse(0, -12, 21 * s, 9 * s, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  // Cardboard inner core
  const coreGrad = ctx.createLinearGradient(-8, -12, 8, -12);
  coreGrad.addColorStop(0, '#5c4033');
  coreGrad.addColorStop(0.5, '#a18262');
  coreGrad.addColorStop(1, '#3e2723');
  ctx.fillStyle = coreGrad;
  ctx.beginPath();
  ctx.ellipse(0, -12, 8, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#291c16';
  ctx.beginPath();
  ctx.ellipse(0, -11.5, 6.2, 2.5, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawSoapBar(ctx: CanvasRenderingContext2D, item?: InventoryItem | null) {
  const color = item?.containerTintColor || '#fdf2f8';
  const accent = item?.labelColor || '#38bdf8';
  const label = (item?.labelText || '').slice(0, 10);

  drawGroundShadow(ctx, 1, 16, 25, 9);

  // Side thickness
  ctx.fillStyle = 'rgba(15,23,42,0.18)';
  drawRoundRectPath(ctx, -23, -4, 46, 20, 9);
  ctx.fill();

  const barGrad = ctx.createLinearGradient(-23, -14, 23, 12);
  barGrad.addColorStop(0, '#ffffff');
  barGrad.addColorStop(0.28, color);
  barGrad.addColorStop(1, '#94a3b8');
  ctx.fillStyle = barGrad;
  drawRoundRectPath(ctx, -23, -12, 46, 24, 9);
  ctx.fill();

  // Inner embossed bezel
  ctx.strokeStyle = 'rgba(255,255,255,0.65)';
  ctx.lineWidth = 1.2;
  drawRoundRectPath(ctx, -17, -7, 34, 14, 6);
  ctx.stroke();

  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.45;
  ctx.lineWidth = 1;
  drawRoundRectPath(ctx, -17, -7, 34, 14, 6);
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Glossy specular sheen
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  ctx.beginPath();
  ctx.ellipse(-9, -6, 11, 2.8, -0.15, 0, Math.PI * 2);
  ctx.fill();

  // Outer stroke
  ctx.strokeStyle = 'rgba(51,65,85,0.55)';
  ctx.lineWidth = 1.3;
  drawRoundRectPath(ctx, -23, -12, 46, 24, 9);
  ctx.stroke();

  if (label) {
    ctx.fillStyle = 'rgba(30,41,59,0.72)';
    ctx.font = 'bold 7px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, 0, 0.5);
  }
}

function drawToothbrush(ctx: CanvasRenderingContext2D, item?: InventoryItem | null) {
  const handleColor = item?.labelColor || '#0284c7';
  const gripColor = item?.labelAccentColor || '#e2e8f0';

  ctx.save();
  ctx.rotate(-0.62);
  drawGroundShadow(ctx, 2, 7, 30, 4.5);

  // Curved ergonomic handle
  ctx.fillStyle = handleColor;
  ctx.beginPath();
  ctx.moveTo(-30, -3);
  ctx.quadraticCurveTo(-8, -5.5, 8, -2.2);
  ctx.lineTo(15, -2.5);
  ctx.lineTo(15, 2.2);
  ctx.lineTo(8, 2.4);
  ctx.quadraticCurveTo(-10, 5.8, -30, 3.2);
  ctx.quadraticCurveTo(-33, 0, -30, -3);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Rubber grip pads
  ctx.fillStyle = gripColor;
  drawRoundRectPath(ctx, -26, -2, 18, 4, 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.45)';
  for (let x = -23; x <= -11; x += 4) {
    ctx.beginPath();
    ctx.arc(x, 0, 0.9, 0, Math.PI * 2);
    ctx.fill();
  }

  // Head plate
  ctx.fillStyle = handleColor;
  drawRoundRectPath(ctx, 14, -3.5, 16, 7, 3);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Bristle rows (two-tone)
  ctx.fillStyle = '#f8fafc';
  drawRoundRectPath(ctx, 15.5, -10.5, 13, 7.5, 1.8);
  ctx.fill();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 0.8;
  ctx.stroke();
  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(19, -10.2, 3.2, 6.8);
  ctx.fillRect(24, -10.2, 2.4, 6.8);
  ctx.restore();
}

function drawDishSponge(ctx: CanvasRenderingContext2D, item?: InventoryItem | null) {
  const foamColor = item?.labelColor || '#facc15';
  const scrubColor = item?.labelAccentColor || '#15803d';

  drawGroundShadow(ctx, 2, 17, 25, 8);

  // Scouring abrasive pad (bottom layer)
  ctx.fillStyle = scrubColor;
  ctx.beginPath();
  ctx.moveTo(-22, 3);
  ctx.lineTo(22, 3);
  ctx.lineTo(25, 13);
  ctx.lineTo(-19, 13);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Foam top block
  const foamGrad = ctx.createLinearGradient(-22, -12, 22, 4);
  foamGrad.addColorStop(0, '#fef08a');
  foamGrad.addColorStop(0.5, foamColor);
  foamGrad.addColorStop(1, '#ca8a04');
  ctx.fillStyle = foamGrad;
  ctx.beginPath();
  ctx.moveTo(-24, -9);
  ctx.lineTo(18, -9);
  ctx.lineTo(22, 3);
  ctx.lineTo(-22, 3);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1.1;
  ctx.stroke();

  // Foam pores
  ctx.fillStyle = 'rgba(146,64,14,0.28)';
  const pores: Array<[number, number, number]> = [
    [-16, -4, 1.8], [-9, -6, 1.3], [-2, -2, 2.0], [6, -5, 1.5], [14, -2, 1.7],
    [-12, 0.5, 1.4], [2, 1, 1.2], [11, -6, 1.1],
  ];
  for (const [px, py, pr] of pores) {
    ctx.beginPath();
    ctx.arc(px, py, pr, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawWetWipesPack(ctx: CanvasRenderingContext2D, item?: InventoryItem | null) {
  const main = item?.labelColor || '#0284c7';
  const accent = item?.labelAccentColor || '#38bdf8';
  const label = (item?.labelText || 'WIPES').slice(0, 10);

  drawGroundShadow(ctx, 1, 18, 28, 7);

  // Crimped pouch body
  const pouchGrad = ctx.createLinearGradient(-26, -12, 26, 12);
  pouchGrad.addColorStop(0, '#ffffff');
  pouchGrad.addColorStop(0.2, main);
  pouchGrad.addColorStop(1, '#0f172a');
  ctx.fillStyle = pouchGrad;
  drawRoundRectPath(ctx, -26, -13, 52, 26, 6);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Side heat seals
  ctx.fillStyle = accent;
  ctx.fillRect(-26, -11, 4.5, 22);
  ctx.fillRect(21.5, -11, 4.5, 22);

  // Flip-top white valve lid
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.ellipse(0, -1, 12, 7.5, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 1.1;
  ctx.stroke();
  ctx.fillStyle = accent;
  ctx.beginPath();
  ctx.ellipse(0, -1, 7.5, 4.5, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 6.5px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 0, 9.2);
}

function drawFoilRoll(ctx: CanvasRenderingContext2D, item?: InventoryItem | null) {
  const finish = item?.materialFinish || 'foil';
  const boxColor = item?.labelColor || (finish === 'transparent' ? '#059669' : finish === 'kraft' ? '#92400e' : '#2563eb');
  const label = (item?.labelText || (finish === 'transparent' ? 'ПЛЁНКА' : finish === 'kraft' ? 'ПЕРГАМЕНТ' : 'ФОЛЬГА')).slice(0, 11);

  drawGroundShadow(ctx, 1, 15, 30, 7);

  // Long box
  ctx.fillStyle = boxColor;
  drawRoundRectPath(ctx, -29, -8, 58, 19, 3);
  ctx.fill();
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Metallic/film/kraft roll peeking out right end
  const rollColor = finish === 'transparent' ? '#e0f2fe' : finish === 'kraft' ? '#d6a66a' : '#cbd5e1';
  ctx.fillStyle = rollColor;
  ctx.beginPath();
  ctx.ellipse(27, -1, 4.5, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.fillStyle = '#78350f';
  ctx.beginPath();
  ctx.ellipse(27, -1, 2, 3.2, 0, 0, Math.PI * 2);
  ctx.fill();

  // Serrated tearing lip
  ctx.fillStyle = '#e2e8f0';
  ctx.beginPath();
  ctx.moveTo(-27, -8);
  for (let x = -27; x <= 23; x += 4) {
    ctx.lineTo(x + 2, -10.5);
    ctx.lineTo(x + 4, -8);
  }
  ctx.closePath();
  ctx.fill();

  // Label band
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.fillRect(-24, -2, 44, 9);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 6.8px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, -2, 2.5);
}

function drawMatchesBox(ctx: CanvasRenderingContext2D, item?: InventoryItem | null) {
  const accent = item?.labelColor || '#dc2626';
  const label = (item?.labelText || 'СПИЧКИ').slice(0, 8);

  drawGroundShadow(ctx, 1, 14, 24, 7);

  // Inner sliding tray peeking out
  ctx.fillStyle = '#e2c49c';
  drawRoundRectPath(ctx, 8, -9, 17, 18, 2);
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1;
  ctx.stroke();

  // Match sticks inside tray
  for (let i = -5; i <= 5; i += 3.2) {
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(10, i);
    ctx.lineTo(20, i);
    ctx.stroke();
    ctx.fillStyle = '#7f1d1d';
    ctx.beginPath();
    ctx.arc(21, i, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  // Outer sleeve
  ctx.fillStyle = '#fef3c7';
  drawRoundRectPath(ctx, -23, -10, 36, 20, 2.5);
  ctx.fill();
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1.2;
  ctx.stroke();

  // Side phosphorus striker strip
  ctx.fillStyle = '#5c2d16';
  ctx.fillRect(-23, 7, 36, 3.5);

  // Front label graphic
  ctx.fillStyle = accent;
  ctx.fillRect(-20, -7, 30, 11);
  ctx.fillStyle = '#fffbeb';
  ctx.font = 'bold 6.2px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, -5, -1.5);
}

function drawBatteryAA(ctx: CanvasRenderingContext2D, item?: InventoryItem | null) {
  const body = item?.labelColor || '#18181b';
  const top = item?.labelAccentColor || '#d97706';

  ctx.save();
  ctx.rotate(-0.28);
  drawGroundShadow(ctx, 1, 12, 24, 6);

  // Negative flat cap
  ctx.fillStyle = '#94a3b8';
  drawRoundRectPath(ctx, -23, -9, 4, 18, 1.5);
  ctx.fill();

  // Main cylindrical body
  const grad = ctx.createLinearGradient(0, -9, 0, 9);
  grad.addColorStop(0, '#52525b');
  grad.addColorStop(0.3, body);
  grad.addColorStop(1, '#09090b');
  ctx.fillStyle = grad;
  ctx.fillRect(-20, -9, 28, 18);

  // Copper/gold positive collar
  const topGrad = ctx.createLinearGradient(0, -9, 0, 9);
  topGrad.addColorStop(0, '#fde68a');
  topGrad.addColorStop(0.45, top);
  topGrad.addColorStop(1, '#78350f');
  ctx.fillStyle = topGrad;
  ctx.fillRect(8, -9, 13, 18);

  // Positive terminal nub
  ctx.fillStyle = '#e2e8f0';
  drawRoundRectPath(ctx, 21, -4, 4, 8, 1.5);
  ctx.fill();

  ctx.strokeStyle = '#09090b';
  ctx.lineWidth = 1.2;
  ctx.strokeRect(-20, -9, 41, 18);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 7px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('AA', -6, 0.5);
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 8px sans-serif';
  ctx.fillText('+', 14.5, 0.5);
  ctx.restore();
}

export function drawHouseholdGoodsItem(
  ctx: CanvasRenderingContext2D,
  itemId: string,
  item?: InventoryItem | null
): boolean {
  switch (itemId) {
    case 'toilet_paper_roll':
      drawToiletPaperRoll(ctx, item);
      return true;
    case 'soap_bar':
      drawSoapBar(ctx, item);
      return true;
    case 'toothbrush':
      drawToothbrush(ctx, item);
      return true;
    case 'dish_sponge':
      drawDishSponge(ctx, item);
      return true;
    case 'wet_wipes_pack':
      drawWetWipesPack(ctx, item);
      return true;
    case 'foil_roll':
      drawFoilRoll(ctx, item);
      return true;
    case 'matches_box':
      drawMatchesBox(ctx, item);
      return true;
    case 'battery_aa':
      drawBatteryAA(ctx, item);
      return true;
    default:
      return false;
  }
}
