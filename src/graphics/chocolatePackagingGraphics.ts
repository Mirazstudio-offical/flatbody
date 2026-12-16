/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// Procedural 2D Canvas Models for Artisan & Commercial Chocolate Packaging
// Realistic crinkled foil pleats, cotton-paper wrapper sleeves with gold foil stamping,
// crimped flow-pack bars, 3D triangular prisms, kraft tasting envelopes, and velvet gift boxes.

import { ChocolatePackagingShape } from '../types';
import {
  drawShadow,
  drawCrimpedSeal,
  drawMicroBarcode,
  drawPouchCrinkles,
  drawFilmWindow,
  drawPackagingMaterialFinishOverlay,
  drawPackagingClosureDetail,
  drawAdaptivePackagingLabel,
  resolvePackagingVisualSpec,
  ResolvedPackagingVisualSpec,
  adjustHex,
  hexToRgba,
  hash01,
  drawMicroLabelText,
  isColorLight
} from './itemGraphicShared';
import { drawItemModel2D } from '../itemGraphic';

export type ChocolatePackagingSize = 'xs' | 'mini' | 'small' | 'medium' | 'large' | 'king';

const SCALE_BY_SIZE: Record<ChocolatePackagingSize, number> = {
  xs: 0.72,
  mini: 0.78,
  small: 0.90,
  medium: 1.0,
  large: 1.12,
  king: 1.26
};

export function getChocolatePackagingSize(itemId: string, item?: any): ChocolatePackagingSize {
  if (
    item?.packagingSize &&
    ['xs', 'mini', 'small', 'medium', 'large', 'king'].includes(item.packagingSize)
  ) {
    return item.packagingSize;
  }
  if (itemId.includes('_mini') || itemId.includes('_xs')) return 'mini';
  if (itemId.includes('_bar') || itemId.includes('_small')) return 'small';
  if (itemId.includes('_king') || itemId.includes('_xxl')) return 'large';
  if (itemId.includes('_box') || itemId.includes('_large')) return 'large';
  return 'medium';
}

export function getChocolatePackagingShape(itemId: string, item?: any): ChocolatePackagingShape {
  if (
    item?.packagingShape &&
    [
      'mini_foil_wrap',
      'flow_bar',
      'foil_paper_sleeve',
      'square_flow',
      'triangular_prism',
      'craft_envelope_xl',
      'gift_box'
    ].includes(item.packagingShape)
  ) {
    return item.packagingShape;
  }
  if (itemId.includes('_mini')) return 'mini_foil_wrap';
  if (itemId.includes('_bar')) return 'flow_bar';
  if (itemId.includes('_square')) return 'square_flow';
  if (itemId.includes('_prism')) return 'triangular_prism';
  if (itemId.includes('_king')) return 'craft_envelope_xl';
  if (itemId.includes('_box')) return 'gift_box';
  return 'foil_paper_sleeve';
}

export function getChocolateLabelColor(itemId: string, item?: any): string {
  if (item?.labelColor && typeof item.labelColor === 'string') return item.labelColor;
  if (itemId.includes('_mini')) return '#881337';
  if (itemId.includes('_bar')) return '#5c2d16';
  if (itemId.includes('_square')) return '#115e59';
  if (itemId.includes('_prism')) return '#a16207';
  if (itemId.includes('_king')) return '#1e293b';
  if (itemId.includes('_box')) return '#6b0f26';
  return '#1e3a8a';
}

export function getChocolateFoilColor(itemId: string, item?: any): string {
  if (item?.containerTintColor && typeof item.containerTintColor === 'string') {
    return item.containerTintColor;
  }
  if (itemId.includes('_prism') || itemId.includes('_box') || itemId.includes('_king')) {
    return '#d4af37';
  }
  return '#d1d5db';
}

export function isChocolatePackagingOpen(itemId: string, item?: any): boolean {
  if (item?.isOpen !== undefined) return !!item.isOpen;
  return itemId.includes('_open') || itemId.includes('_torn');
}

export function drawChocolatePackagingItem(
  ctx: CanvasRenderingContext2D,
  itemId: string,
  item?: any
): boolean {
  const isChocPkg = itemId === 'chocolate_pack' || itemId.startsWith('chocolate_pack_');
  if (!isChocPkg) return false;

  const sizeTier = getChocolatePackagingSize(itemId, item);
  const shape = getChocolatePackagingShape(itemId, item);
  const isOpen = isChocolatePackagingOpen(itemId, item);
  const defaultLabel = getChocolateLabelColor(itemId, item);
  const defaultFoil = getChocolateFoilColor(itemId, item);
  const spec = resolvePackagingVisualSpec(item, {
    tint: defaultFoil,
    accent: '#d97706',
    labelColor: defaultLabel,
    labelAccent: '#f59e0b',
    labelPaper: '#faf7ef',
    labelStyle: 'classic_crest',
    materialFinish: shape === 'craft_envelope_xl' ? 'kraft' : 'foil',
    closureType: shape === 'gift_box' ? 'snap_lid' : 'heat_seal',
    capColor: defaultFoil,
    shape,
    size: (sizeTier === 'king' ? 'large' : sizeTier) as any,
    isOpen
  });
  const scale = SCALE_BY_SIZE[sizeTier] || 1.0;

  ctx.save();
  ctx.scale(scale, scale);

  switch (shape) {
    case 'mini_foil_wrap':
      drawMiniFoilWrap(ctx, spec, item);
      break;
    case 'flow_bar':
      drawFlowBarPack(ctx, spec, item);
      break;
    case 'square_flow':
      drawSquareFlowPack(ctx, spec, item);
      break;
    case 'triangular_prism':
      drawTriangularPrismPack(ctx, spec, item);
      break;
    case 'craft_envelope_xl':
      drawCraftEnvelopeXLPack(ctx, spec, item);
      break;
    case 'gift_box':
      drawGiftBoxPack(ctx, spec, item);
      break;
    case 'foil_paper_sleeve':
    default:
      drawFoilPaperSleevePack(ctx, spec, item);
      break;
  }

  ctx.restore();
  return true;
}

// ---------------------------------------------------------------------------
// Internal Studio Helpers
// ---------------------------------------------------------------------------

function drawFoilSurface(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  foilHex: string,
  seed: number = 11
) {
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0.0, adjustHex(foilHex, -0.28));
  g.addColorStop(0.22, adjustHex(foilHex, 0.42));
  g.addColorStop(0.5, foilHex);
  g.addColorStop(0.78, adjustHex(foilHex, -0.25));
  g.addColorStop(1.0, adjustHex(foilHex, 0.16));
  ctx.fillStyle = g;
  ctx.fillRect(x, y, w, h);

  // Embossed diamond / diagonal foil micro-pleats
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.lineWidth = 0.25;
  for (let i = 0; i < 6; i++) {
    const fx = x + hash01(seed, i * 3 + 1) * w;
    const fy = y + hash01(seed, i * 3 + 2) * h;
    const ang = (hash01(seed, i * 3 + 3) - 0.5) * 1.4;
    ctx.beginPath();
    ctx.moveTo(fx - Math.cos(ang) * 1.4, fy - Math.sin(ang) * 1.4);
    ctx.lineTo(fx + Math.cos(ang) * 1.4, fy + Math.sin(ang) * 1.4);
    ctx.stroke();
  }
}

function drawCacaoEmblem(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  goldHex: string = '#f59e0b'
) {
  ctx.save();
  ctx.translate(cx, cy);
  const g = ctx.createRadialGradient(-rx * 0.3, -ry * 0.3, rx * 0.1, 0, 0, rx);
  g.addColorStop(0.0, '#fef3c7');
  g.addColorStop(0.5, goldHex);
  g.addColorStop(1.0, '#78350f');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0.28, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(69, 26, 3, 0.65)';
  ctx.lineWidth = 0.22;
  ctx.beginPath();
  ctx.moveTo(-rx * 0.72, -ry * 0.2);
  ctx.quadraticCurveTo(0, 0.25, rx * 0.72, ry * 0.2);
  ctx.stroke();
  ctx.restore();
}

function drawTemperBarReveal(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  _cols: number,
  _rows: number,
  item?: any
) {
  const validContents = (Array.isArray(item?.contents) ? item.contents : []).filter(
    (inner: any) => inner && inner.itemId && !inner.itemId.startsWith('chocolate_pack')
  );
  if (validContents.length === 0) {
    return;
  }

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 0.5);
  ctx.clip();
  if (validContents.length === 1) {
    const firstInner = validContents[0];
    drawItemModel2D(ctx, firstInner.itemId, x + w * 0.5, y + h * 0.5, Math.min(w, h) * 1.35, firstInner, true);
  } else {
    const showCount = Math.min(4, validContents.length);
    const cellW = w / showCount;
    const sz = Math.min(cellW * 1.25, h * 1.1);
    for (let i = 0; i < showCount; i++) {
      const inner = validContents[i];
      drawItemModel2D(ctx, inner.itemId, x + cellW * (i + 0.5), y + h * 0.5, sz, inner, true);
    }
  }
  ctx.restore();
}

function drawGoldRuleLabel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  spec: ResolvedPackagingVisualSpec,
  isVertical: boolean = true
) {
  if (spec.labelStyle === 'none') return;
  if (spec.labelStyle !== 'classic_crest') {
    drawAdaptivePackagingLabel(ctx, x, y, w, h, spec, {
      hasBarcode: w >= 6.5 && h >= 4.0,
      goldFoil: true
    });
    return;
  }

  const labelColor = spec.labelColor;
  const accentHex = spec.labelAccent;
  const paperHex = spec.labelPaper;

  ctx.save();
  const lGrad = isVertical
    ? ctx.createLinearGradient(x, y, x + w, y)
    : ctx.createLinearGradient(x, y, x, y + h);
  lGrad.addColorStop(0.0, adjustHex(labelColor, -0.32));
  lGrad.addColorStop(0.28, adjustHex(labelColor, 0.14));
  lGrad.addColorStop(0.58, labelColor);
  lGrad.addColorStop(1.0, adjustHex(labelColor, -0.44));
  ctx.fillStyle = lGrad;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 0.45);
  ctx.fill();

  // Matte cotton/parchment inner cartouche
  const mx = x + w * 0.14;
  const my = y + h * 0.16;
  const mw = w * 0.72;
  const mh = h * 0.68;
  ctx.fillStyle = paperHex;
  ctx.fillRect(mx, my, mw, mh);

  // Double hairline foil frame
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 0.28;
  ctx.strokeRect(mx + 0.35, my + 0.35, mw - 0.7, mh - 0.7);

  // Fine typographic lines + botanical cacao pod medallion
  drawCacaoEmblem(ctx, mx + mw * 0.5, my + mh * 0.34, Math.min(mw, mh) * 0.18, Math.min(mw, mh) * 0.12, accentHex);
  if (spec.labelText && spec.labelText.trim()) {
    const ink = isColorLight(paperHex) ? '#1e293b' : '#ffffff';
    drawMicroLabelText(ctx, spec.labelText, mx + mw * 0.5, my + mh * 0.68, mw * 0.82, Math.max(0.7, mh * 0.2), ink);
  } else {
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(mx + mw * 0.18, my + mh * 0.56, mw * 0.64, Math.max(0.28, mh * 0.08));
    ctx.fillStyle = adjustHex(labelColor, 0.05);
    ctx.fillRect(mx + mw * 0.28, my + mh * 0.72, mw * 0.44, Math.max(0.22, mh * 0.06));
  }
  ctx.restore();
}

// ============================================================================
// 1. MINI FOIL WRAP (Мини-шоколадка в фольге с бумажным пояском)
// ============================================================================

function drawMiniFoilWrap(
  ctx: CanvasRenderingContext2D,
  spec: ResolvedPackagingVisualSpec,
  item?: any
) {
  const foilColor = spec.tint;
  const isOpen = spec.isOpen;
  const hw = 4.5;
  const hh = 5.6;

  drawShadow(ctx, 4.8, 1.5, 6.2, 0.26);

  if (!isOpen) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(-hw, -hh, hw * 2, hh * 2, 0.5);
    ctx.clip();
    drawFoilSurface(ctx, -hw, -hh, hw * 2, hh * 2, foilColor, 201);
    drawPackagingMaterialFinishOverlay(ctx, -hw, -hh, hw * 2, hh * 2, spec.materialFinish, 201);
    ctx.restore();

    ctx.strokeStyle = 'rgba(15, 23, 42, 0.24)';
    ctx.lineWidth = 0.28;
    ctx.beginPath();
    ctx.moveTo(-hw, -hh); ctx.lineTo(0, -hh + 1.5); ctx.lineTo(hw, -hh);
    ctx.moveTo(-hw, hh); ctx.lineTo(0, hh - 1.5); ctx.lineTo(hw, hh);
    ctx.stroke();

    drawGoldRuleLabel(ctx, -hw - 0.1, -2.5, hw * 2 + 0.2, 5.2, spec, true);
    if (spec.closureType && spec.closureType !== 'none' && spec.closureType !== 'heat_seal') {
      drawPackagingClosureDetail(ctx, -hw + 1.0, -hh + 0.9, (hw - 1.0) * 2, spec.closureType, spec.capColor);
    }
    ctx.strokeStyle = adjustHex(foilColor, -0.5);
    ctx.lineWidth = 0.34;
    ctx.strokeRect(-hw, -hh, hw * 2, hh * 2);
  } else {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(-hw, -hh, hw * 2, hh * 2, 0.5);
    ctx.clip();
    drawFoilSurface(ctx, -hw, -hh, hw * 2, hh * 2, foilColor, 200);
    drawPackagingMaterialFinishOverlay(ctx, -hw, -hh, hw * 2, hh * 2, spec.materialFinish, 200);
    ctx.restore();

    drawTemperBarReveal(ctx, -hw + 0.5, -hh + 0.4, (hw - 0.5) * 2, 4.4, 2, 1, item);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-hw, -1.6);
    ctx.lineTo(-1.4, -0.5);
    ctx.lineTo(1.2, -1.9);
    ctx.lineTo(hw, -0.7);
    ctx.lineTo(hw, hh);
    ctx.lineTo(-hw, hh);
    ctx.closePath();
    ctx.clip();
    drawFoilSurface(ctx, -hw, -2.0, hw * 2, hh + 2.0, foilColor, 202);
    ctx.restore();

    ctx.fillStyle = adjustHex(foilColor, 0.35);
    ctx.beginPath();
    ctx.moveTo(-hw, -1.6);
    ctx.lineTo(-1.4, -0.5);
    ctx.lineTo(-3.4, 1.0);
    ctx.closePath();
    ctx.fill();

    drawGoldRuleLabel(ctx, -hw - 0.1, 0.3, hw * 2 + 0.2, 4.0, spec, true);
  }
}

// ============================================================================
// 2. FLOW BAR (Шоколадный батончик флоу-пак)
// ============================================================================

function drawFlowBarPack(
  ctx: CanvasRenderingContext2D,
  spec: ResolvedPackagingVisualSpec,
  item?: any
) {
  const foilColor = spec.tint;
  const labelColor = spec.labelColor;
  const isOpen = spec.isOpen;
  const baseColor = spec.labelStyle === 'none' ? foilColor : labelColor;
  const hw = 7.8;
  const hh = 3.2;
  const finW = 1.15;

  drawShadow(ctx, 8.2, 1.5, 3.8, 0.28);

  if (isOpen) {
    drawTemperBarReveal(ctx, -8.3, -2.35, 6.4, 4.7, 3, 2, item);
  }

  const startX = isOpen ? -3.0 : -hw + finW;
  const endX = hw - finW;

  const traceBody = () => {
    ctx.beginPath();
    if (!isOpen) {
      ctx.roundRect(startX, -hh, endX - startX, hh * 2, 0.55);
    } else {
      ctx.moveTo(startX + 0.3, -hh);
      ctx.lineTo(endX, -hh);
      ctx.lineTo(endX, hh);
      ctx.lineTo(startX - 0.3, hh);
      ctx.lineTo(startX + 0.7, 0.6);
      ctx.lineTo(startX - 0.5, -1.1);
      ctx.closePath();
    }
  };

  const bGrad = ctx.createLinearGradient(0, -hh, 0, hh);
  bGrad.addColorStop(0.0, adjustHex(baseColor, -0.38));
  bGrad.addColorStop(0.24, adjustHex(baseColor, 0.24));
  bGrad.addColorStop(0.58, baseColor);
  bGrad.addColorStop(1.0, adjustHex(baseColor, -0.48));
  ctx.fillStyle = bGrad;
  traceBody();
  ctx.fill();

  ctx.save();
  traceBody();
  ctx.clip();

  if (spec.labelStyle !== 'none') {
    if (spec.labelStyle !== 'classic_crest') {
      drawAdaptivePackagingLabel(ctx, startX + 0.7, -1.65, endX - startX - 1.4, 3.3, spec, {
        hasBarcode: false
      });
    } else {
      ctx.fillStyle = spec.labelPaper;
      ctx.fillRect(startX + 0.8, -1.5, endX - startX - 1.6, 3.0);
      ctx.fillStyle = spec.labelAccent;
      ctx.fillRect(startX + 0.8, -1.5, endX - startX - 1.6, 0.32);
      ctx.fillRect(startX + 0.8, 1.18, endX - startX - 1.6, 0.32);

      drawCacaoEmblem(ctx, isOpen ? 2.4 : -2.2, 0, 1.05, 0.7, spec.labelAccent);
      if (spec.labelText && spec.labelText.trim()) {
        const ink = isColorLight(spec.labelPaper) ? '#1e293b' : '#ffffff';
        drawMicroLabelText(ctx, spec.labelText, isOpen ? 5.2 : 1.4, 0, 4.4, 0.9, ink);
      } else {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(isOpen ? 3.8 : -0.4, -0.42, 3.6, 0.42);
        ctx.fillStyle = 'rgba(30, 41, 59, 0.5)';
        ctx.fillRect(isOpen ? 3.8 : -0.4, 0.28, 2.5, 0.25);
      }
    }
  }

  drawPouchCrinkles(ctx, startX, -hh, endX - startX, hh * 2, 304, 0.18);
  drawPackagingMaterialFinishOverlay(ctx, startX, -hh, endX - startX, hh * 2, spec.materialFinish, 304);
  ctx.restore();

  drawCrimpedSeal(ctx, hw - finW, -hh, finW, hh * 2, baseColor, false, 0.65);
  if (!isOpen) {
    drawCrimpedSeal(ctx, -hw, -hh, finW, hh * 2, baseColor, false, 0.65);
    if (spec.closureType && spec.closureType !== 'none' && spec.closureType !== 'heat_seal') {
      drawPackagingClosureDetail(ctx, -hw + finW + 0.6, -hh + 0.8, 3.8, spec.closureType, spec.capColor);
    }
  } else {
    ctx.strokeStyle = adjustHex(foilColor, 0.35);
    ctx.lineWidth = 0.42;
    ctx.beginPath();
    ctx.moveTo(startX + 0.3, -hh);
    ctx.lineTo(startX - 0.5, -1.1);
    ctx.lineTo(startX + 0.7, 0.6);
    ctx.lineTo(startX - 0.3, hh);
    ctx.stroke();
  }

  ctx.strokeStyle = adjustHex(baseColor, -0.6);
  ctx.lineWidth = 0.34;
  traceBody();
  ctx.stroke();
}

// ============================================================================
// 3. FOIL + PAPER SLEEVE BAR (Классическая плитка: фольга + бумажная обертка)
// ============================================================================

function drawFoilPaperSleevePack(
  ctx: CanvasRenderingContext2D,
  spec: ResolvedPackagingVisualSpec,
  item?: any
) {
  const foilColor = spec.tint;
  const isOpen = spec.isOpen;
  const hw = 5.4;
  const hh = 8.4;

  drawShadow(ctx, 6.2, 2.0, 8.8, 0.28);

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(-hw + 0.2, -hh, (hw - 0.2) * 2, hh * 2, 0.45);
  ctx.clip();
  drawFoilSurface(ctx, -hw, -hh, hw * 2, hh * 2, foilColor, 404);
  drawPackagingMaterialFinishOverlay(ctx, -hw, -hh, hw * 2, hh * 2, spec.materialFinish, 404);
  ctx.restore();

  if (!isOpen) {
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.lineWidth = 0.25;
    ctx.beginPath();
    ctx.moveTo(-hw + 0.2, -hh + 1.4); ctx.lineTo(0, -hh); ctx.lineTo(hw - 0.2, -hh + 1.4);
    ctx.moveTo(-hw + 0.2, hh - 1.4); ctx.lineTo(0, hh); ctx.lineTo(hw - 0.2, hh - 1.4);
    ctx.stroke();
  } else {
    drawTemperBarReveal(ctx, -hw + 0.45, -hh + 0.15, (hw - 0.45) * 2, 5.2, 3, 2, item);

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-hw + 0.1, -3.5);
    ctx.lineTo(-1.8, -2.0);
    ctx.lineTo(1.2, -4.0);
    ctx.lineTo(hw - 0.1, -2.4);
    ctx.lineTo(hw - 0.1, 0.5);
    ctx.lineTo(-hw + 0.1, 0.5);
    ctx.closePath();
    ctx.clip();
    drawFoilSurface(ctx, -hw, -4.2, hw * 2, 4.7, foilColor, 409);
    ctx.restore();
  }

  const sleeveTop = isOpen ? -2.2 : -6.6;
  const sleeveBot = hh - 1.1;
  const sleeveH = sleeveBot - sleeveTop;

  if (spec.labelStyle !== 'none') {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.3)';
    ctx.fillRect(-hw, sleeveTop - 0.3, hw * 2, 0.35);
    ctx.fillRect(-hw, sleeveBot, hw * 2, 0.35);

    drawGoldRuleLabel(ctx, -hw, sleeveTop, hw * 2, sleeveH, spec, true);
    drawMicroBarcode(ctx, 1.4, sleeveBot - 1.5, 2.7, 0.9, '#0f172a', spec.labelPaper);
  }

  if (!isOpen && spec.closureType && spec.closureType !== 'none' && spec.closureType !== 'heat_seal') {
    drawPackagingClosureDetail(ctx, -hw + 1.2, -hh + 0.9, (hw - 1.2) * 2, spec.closureType, spec.capColor);
  }
}

// ============================================================================
// 4. SQUARE FLOW PACK (Квадратная плитка-саше 100г)
// ============================================================================

function drawSquareFlowPack(
  ctx: CanvasRenderingContext2D,
  spec: ResolvedPackagingVisualSpec,
  item?: any
) {
  const foilColor = spec.tint;
  const labelColor = spec.labelColor;
  const isOpen = spec.isOpen;
  const bodyColor = spec.labelStyle === 'none' ? foilColor : labelColor;
  const hw = 6.7;
  const hh = 6.7;
  const finH = 0.95;

  drawShadow(ctx, 7.2, 1.9, 7.2, 0.28);

  if (isOpen) {
    drawTemperBarReveal(ctx, -hw + 0.7, -hh + 0.1, (hw - 0.7) * 2, 4.5, 4, 2, item);
  }

  const tearY = -2.4;
  const traceBody = () => {
    ctx.beginPath();
    if (!isOpen) {
      ctx.roundRect(-hw, -hh, hw * 2, hh * 2, 0.55);
    } else {
      ctx.moveTo(-hw, tearY + 0.3);
      ctx.lineTo(-2.4, tearY - 0.65);
      ctx.lineTo(1.8, tearY + 0.45);
      ctx.lineTo(hw, tearY - 0.45);
      ctx.lineTo(hw, hh);
      ctx.lineTo(-hw, hh);
      ctx.closePath();
    }
  };

  ctx.save();
  traceBody();
  ctx.clip();

  const bg = ctx.createLinearGradient(-hw, -hh, hw, hh);
  bg.addColorStop(0.0, adjustHex(bodyColor, -0.3));
  bg.addColorStop(0.35, adjustHex(bodyColor, 0.15));
  bg.addColorStop(1.0, adjustHex(bodyColor, -0.45));
  ctx.fillStyle = bg;
  ctx.fillRect(-hw, -hh, hw * 2, hh * 2);

  if (spec.labelStyle !== 'none') {
    if (spec.labelStyle !== 'classic_crest') {
      drawAdaptivePackagingLabel(ctx, -hw + 0.8, -1.6, hw * 2 - 1.6, hh + 0.6, spec, {
        hasBarcode: true
      });
    } else {
      ctx.fillStyle = spec.labelPaper;
      ctx.beginPath();
      ctx.moveTo(-hw, 1.0);
      ctx.lineTo(hw, -2.5);
      ctx.lineTo(hw, hh);
      ctx.lineTo(-hw, hh);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = spec.labelAccent;
      ctx.lineWidth = 0.32;
      ctx.beginPath();
      ctx.moveTo(-hw, 1.0);
      ctx.lineTo(hw, -2.5);
      ctx.stroke();

      drawCacaoEmblem(ctx, -2.8, 3.2, 1.5, 1.0, spec.labelAccent);
      if (spec.labelText && spec.labelText.trim()) {
        const ink = isColorLight(spec.labelPaper) ? '#1e293b' : '#ffffff';
        drawMicroLabelText(ctx, spec.labelText, 1.8, 2.9, 5.4, 1.15, ink);
      } else {
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(-0.5, 2.4, 5.2, 0.55);
        ctx.fillStyle = 'rgba(30, 41, 59, 0.5)';
        ctx.fillRect(-0.5, 3.4, 3.8, 0.35);
      }
    }
  }

  drawCrimpedSeal(ctx, -hw, hh - finH, hw * 2, finH, bodyColor, true, 0.72);
  if (!isOpen) {
    drawCrimpedSeal(ctx, -hw, -hh, hw * 2, finH, bodyColor, true, 0.72);
    if (spec.closureType && spec.closureType !== 'none' && spec.closureType !== 'heat_seal') {
      drawPackagingClosureDetail(ctx, -hw + 1.2, -hh + finH + 0.5, (hw - 1.2) * 2, spec.closureType, spec.capColor);
    }
  }
  drawPouchCrinkles(ctx, -hw, -hh, hw * 2, hh * 2, 512, 0.15);
  drawPackagingMaterialFinishOverlay(ctx, -hw, -hh, hw * 2, hh * 2, spec.materialFinish, 512);
  ctx.restore();

  if (isOpen) {
    ctx.strokeStyle = adjustHex(foilColor, 0.3);
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    ctx.moveTo(-hw, tearY + 0.3);
    ctx.lineTo(-2.4, tearY - 0.65);
    ctx.lineTo(1.8, tearY + 0.45);
    ctx.lineTo(hw, tearY - 0.45);
    ctx.stroke();
  }

  ctx.strokeStyle = adjustHex(bodyColor, -0.58);
  ctx.lineWidth = 0.36;
  traceBody();
  ctx.stroke();
}

// ============================================================================
// 5. TRIANGULAR PRISM CARTON (Треугольная призма)
// ============================================================================

function drawTriangularPrismPack(
  ctx: CanvasRenderingContext2D,
  spec: ResolvedPackagingVisualSpec,
  item?: any
) {
  const foilColor = spec.tint;
  const labelColor = spec.labelColor;
  const isOpen = spec.isOpen;
  drawShadow(ctx, 8.6, 2.0, 4.4, 0.3);

  const lX = isOpen ? -5.0 : -8.2;
  const rX = 7.6;

  if (isOpen) {
    drawTemperBarReveal(ctx, -9.2, -1.6, 4.4, 4.4, 2, 1, item);
    ctx.save();
    ctx.beginPath();
    ctx.rect(-6.5, -1.9, 2.2, 5.0);
    ctx.clip();
    drawFoilSurface(ctx, -6.5, -1.9, 2.2, 5.0, foilColor, 610);
    ctx.restore();
  }

  // Right shaded carton side (depth shadow)
  const rightFacet = ctx.createLinearGradient(lX, -3.5, rX, 3.8);
  rightFacet.addColorStop(0.0, adjustHex(foilColor, -0.06));
  rightFacet.addColorStop(1.0, adjustHex(foilColor, -0.28));
  ctx.fillStyle = rightFacet;
  ctx.beginPath();
  ctx.moveTo(lX + 1.8, -3.6);
  ctx.lineTo(rX, -3.6);
  ctx.lineTo(rX + 1.4, 2.8);
  ctx.lineTo(lX + 3.2, 2.8);
  ctx.closePath();
  ctx.fill();

  // Sunlit front prism bevel face
  const frontFacet = ctx.createLinearGradient(lX, -3.6, lX + 2.5, 3.6);
  frontFacet.addColorStop(0.0, adjustHex(spec.labelPaper, 0.04));
  frontFacet.addColorStop(0.45, foilColor);
  frontFacet.addColorStop(1.0, adjustHex(foilColor, -0.18));
  ctx.fillStyle = frontFacet;
  ctx.beginPath();
  ctx.moveTo(lX + 1.8, -3.6);
  ctx.lineTo(rX, -3.6);
  ctx.lineTo(rX - 0.8, 3.6);
  ctx.lineTo(lX, 3.6);
  ctx.closePath();
  ctx.fill();

  ctx.save();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, lX, -3.6, rX - lX, 7.2, spec.materialFinish, 615);
  if (spec.labelStyle !== 'none') {
    if (spec.labelStyle === 'classic_crest') {
      ctx.fillStyle = labelColor;
      ctx.fillRect(lX + 1.4, -1.3, rX - lX, 2.8);
      ctx.fillStyle = spec.labelAccent;
      ctx.fillRect(lX + 1.4, -1.45, rX - lX, 0.25);
      ctx.fillRect(lX + 1.4, 1.35, rX - lX, 0.25);
      if (spec.labelText && spec.labelText.trim()) {
        const ink = isColorLight(labelColor) ? '#0f172a' : spec.labelPaper;
        drawMicroLabelText(ctx, spec.labelText, (lX + rX) * 0.5 + 0.3, 0.1, rX - lX - 3.6, 1.15, ink);
      } else {
        ctx.fillStyle = spec.labelPaper;
        ctx.fillRect((lX + rX) * 0.5 - 3.2, -0.3, 6.4, 0.65);
      }
    } else {
      drawAdaptivePackagingLabel(ctx, lX + 2.0, -2.2, rX - lX - 3.2, 4.4, spec, {
        hasBarcode: false,
        goldFoil: true
      });
    }
  }
  ctx.restore();

  // Left triangular end-cap & closure detail
  if (!isOpen) {
    ctx.fillStyle = adjustHex(spec.capColor || labelColor, -0.1);
    ctx.beginPath();
    ctx.moveTo(lX + 1.8, -3.6);
    ctx.lineTo(lX, 3.6);
    ctx.lineTo(lX + 3.2, 2.8);
    ctx.closePath();
    ctx.fill();
    if (spec.closureType && spec.closureType !== 'none' && spec.closureType !== 'heat_seal') {
      drawPackagingClosureDetail(ctx, rX - 2.6, -0.8, 2.4, spec.closureType, spec.capColor);
    }
  } else {
    ctx.fillStyle = '#090d16';
    ctx.beginPath();
    ctx.moveTo(lX + 1.8, -3.6);
    ctx.lineTo(lX, 3.6);
    ctx.lineTo(lX + 3.0, 2.9);
    ctx.closePath();
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.lineWidth = 0.35;
  ctx.beginPath();
  ctx.moveTo(lX + 1.8, -3.6);
  ctx.lineTo(rX, -3.6);
  ctx.stroke();
}

// ============================================================================
// 6. CRAFT ENVELOPE XL (Крафтовый дегустационный конверт XXL)
// ============================================================================

function drawCraftEnvelopeXLPack(
  ctx: CanvasRenderingContext2D,
  spec: ResolvedPackagingVisualSpec,
  item?: any
) {
  const foilColor = spec.tint;
  const isOpen = spec.isOpen;
  const hw = 6.2;
  const hh = 8.4;

  drawShadow(ctx, 7.0, 2.1, 8.8, 0.3);

  if (isOpen) {
    drawTemperBarReveal(ctx, -hw + 0.7, -hh - 0.3, (hw - 0.7) * 2, 4.4, 4, 2, item);
  }

  // Organic kraft cardboard envelope tinted via spec.tint
  const kraftBase = spec.tint === '#d4af37' || spec.tint === '#d1d5db' ? '#b38652' : spec.tint;
  const kraftGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
  kraftGrad.addColorStop(0.0, adjustHex(kraftBase, 0.08));
  kraftGrad.addColorStop(0.38, kraftBase);
  kraftGrad.addColorStop(0.75, adjustHex(kraftBase, -0.18));
  kraftGrad.addColorStop(1.0, adjustHex(kraftBase, -0.35));

  ctx.fillStyle = kraftGrad;
  ctx.beginPath();
  ctx.roundRect(-hw, isOpen ? -4.5 : -hh, hw * 2, isOpen ? hh + 4.5 : hh * 2, 0.45);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(-hw, isOpen ? -4.5 : -hh, hw * 2, isOpen ? hh + 4.5 : hh * 2, 0.45);
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -hw, isOpen ? -4.5 : -hh, hw * 2, isOpen ? hh + 4.5 : hh * 2, spec.materialFinish, 710);
  ctx.restore();

  // Tactile cellulose kraft paper fiber specks
  ctx.fillStyle = 'rgba(69, 26, 3, 0.22)';
  for (let i = 0; i < 18; i++) {
    const fx = -hw + 0.5 + hash01('kraft', i * 2) * (hw * 2 - 1.0);
    const fy = -3.8 + hash01('kraft', i * 2 + 1) * (hh + 3.2);
    ctx.fillRect(fx, fy, 0.35, 0.22);
  }

  if (!isOpen) {
    ctx.fillStyle = 'rgba(41, 18, 5, 0.25)';
    ctx.beginPath();
    ctx.moveTo(-hw, -hh + 1.4);
    ctx.lineTo(0, -hh + 4.1);
    ctx.lineTo(hw, -hh + 1.4);
    ctx.lineTo(hw, -hh + 1.0);
    ctx.lineTo(0, -hh + 3.5);
    ctx.lineTo(-hw, -hh + 1.0);
    ctx.closePath();
    ctx.fill();

    drawCacaoEmblem(ctx, 0, -hh + 3.4, 1.35, 1.15, spec.capColor || foilColor);
    if (spec.closureType && spec.closureType !== 'none' && spec.closureType !== 'heat_seal' && spec.closureType !== 'tuck_flap') {
      drawPackagingClosureDetail(ctx, -hw + 1.2, -hh + 0.9, (hw - 1.2) * 2, spec.closureType, spec.capColor);
    }
  } else {
    ctx.fillStyle = adjustHex(foilColor, 0.15);
    ctx.beginPath();
    ctx.moveTo(-hw + 0.4, -4.5);
    ctx.lineTo(-1.2, -3.5);
    ctx.lineTo(2.0, -4.8);
    ctx.lineTo(hw - 0.4, -4.5);
    ctx.lineTo(hw - 0.4, -2.8);
    ctx.lineTo(-hw + 0.4, -2.8);
    ctx.closePath();
    ctx.fill();
  }

  drawGoldRuleLabel(ctx, -hw - 0.1, -1.6, hw * 2 + 0.2, 8.6, spec, true);
  if (spec.labelStyle !== 'none') {
    drawMicroBarcode(ctx, 1.8, 5.2, 3.0, 0.95, '#0f172a', spec.labelPaper);
  }

  ctx.strokeStyle = '#45240e';
  ctx.lineWidth = 0.38;
  ctx.strokeRect(-hw, isOpen ? -4.5 : -hh, hw * 2, isOpen ? hh + 4.5 : hh * 2);
}

// ============================================================================
// 7. LUXURY PRALINE GIFT BOX (Подарочная коробка конфет)
// ============================================================================

function drawGiftBoxPack(
  ctx: CanvasRenderingContext2D,
  spec: ResolvedPackagingVisualSpec,
  item?: any
) {
  const boxBase = spec.labelStyle === 'none' ? spec.tint : spec.labelColor;
  const foilColor = spec.accent || spec.tint;
  const isOpen = spec.isOpen;
  const hw = 7.6;
  const hh = 5.6;

  drawShadow(ctx, 8.2, 2.0, 6.2, 0.32);

  const boxGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
  boxGrad.addColorStop(0.0, adjustHex(boxBase, 0.12));
  boxGrad.addColorStop(0.5, boxBase);
  boxGrad.addColorStop(1.0, adjustHex(boxBase, -0.45));
  ctx.fillStyle = boxGrad;
  ctx.beginPath();
  ctx.roundRect(-hw, -hh, hw * 2, hh * 2, 0.8);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(-hw, -hh, hw * 2, hh * 2, 0.8);
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -hw, -hh, hw * 2, hh * 2, spec.materialFinish, 801);
  ctx.restore();

  ctx.strokeStyle = foilColor;
  ctx.lineWidth = 0.35;
  ctx.strokeRect(-hw + 0.48, -hh + 0.48, hw * 2 - 0.96, hh * 2 - 0.96);

  if (!isOpen) {
    const traceWin = () => {
      ctx.beginPath();
      ctx.roundRect(-hw + 1.2, -hh + 1.1, hw * 2 - 2.4, hh * 2 - 2.2, 0.5);
    };
    drawFilmWindow(
      ctx,
      traceWin,
      () => drawGiftBoxTrayContents(ctx, hw - 1.5, hh - 1.4, foilColor, item),
      foilColor,
      '#1e0c05'
    );

    // Satin silk ribbon cross & crisp tied bow
    const ribbonColor = spec.capColor || foilColor;
    const ribGrad = ctx.createLinearGradient(-0.8, -hh, 0.8, hh);
    ribGrad.addColorStop(0.0, adjustHex(ribbonColor, 0.35));
    ribGrad.addColorStop(0.5, ribbonColor);
    ribGrad.addColorStop(1.0, adjustHex(ribbonColor, -0.35));

    ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.fillRect(-hw + 0.1, -0.55, hw * 2 - 0.2, 1.35);
    ctx.fillRect(-0.55, -hh + 0.1, 1.35, hh * 2 - 0.2);

    ctx.fillStyle = ribGrad;
    ctx.fillRect(-hw, -0.55, hw * 2, 1.1);
    ctx.fillRect(-0.55, -hh, 1.1, hh * 2);

    ctx.fillStyle = adjustHex(ribbonColor, 0.18);
    ctx.beginPath();
    ctx.ellipse(-1.45, -0.25, 1.35, 0.72, -0.32, 0, Math.PI * 2);
    ctx.ellipse(1.45, -0.25, 1.35, 0.72, 0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = adjustHex(ribbonColor, -0.15);
    ctx.beginPath();
    ctx.roundRect(-0.55, -0.65, 1.1, 1.1, 0.35);
    ctx.fill();

    if (spec.labelStyle !== 'none') {
      if (spec.labelStyle !== 'classic_crest') {
        drawAdaptivePackagingLabel(ctx, -hw + 1.4, hh - 3.6, 5.4, 2.4, spec, { hasBarcode: false });
      } else {
        // Luxury gold-foiled embossed corner cartouche
        ctx.fillStyle = spec.labelPaper;
        ctx.strokeStyle = spec.labelAccent || foilColor;
        ctx.lineWidth = 0.32;
        ctx.beginPath();
        ctx.roundRect(-hw + 1.4, hh - 3.3, 5.2, 2.0, 0.35);
        ctx.fill();
        ctx.stroke();
        if (spec.labelText && spec.labelText.trim()) {
          const ink = isColorLight(spec.labelPaper) ? '#1e293b' : '#ffffff';
          drawMicroLabelText(ctx, spec.labelText, -hw + 4.0, hh - 2.3, 4.4, 0.85, ink);
        } else {
          ctx.fillStyle = spec.labelColor;
          ctx.fillRect(-hw + 2.0, hh - 2.45, 4.0, 0.35);
        }
      }
    }
    if (spec.closureType && spec.closureType !== 'none' && spec.closureType !== 'heat_seal') {
      drawPackagingClosureDetail(ctx, hw - 3.4, hh - 1.15, 2.6, spec.closureType, spec.capColor || foilColor);
    }
  } else {
    ctx.fillStyle = '#291206';
    ctx.beginPath();
    ctx.roundRect(-hw + 0.7, -hh + 0.7, hw * 2 - 1.4, hh * 2 - 1.4, 0.5);
    ctx.fill();

    drawGiftBoxTrayContents(ctx, hw - 1.0, hh - 1.0, foilColor, item);
  }

  ctx.strokeStyle = adjustHex(boxBase, -0.65);
  ctx.lineWidth = 0.38;
  ctx.beginPath();
  ctx.roundRect(-hw, -hh, hw * 2, hh * 2, 0.8);
  ctx.stroke();
}

function drawGiftBoxTrayContents(
  ctx: CanvasRenderingContext2D,
  hw: number,
  hh: number,
  foilColor: string,
  item?: any
) {
  const contents: any[] = Array.isArray(item?.contents) ? item.contents : [];
  const cols = 3;
  const rows = 2;
  const cellW = (hw * 2 - 1.2) / cols;
  const cellH = (hh * 2 - 1.0) / rows;
  const startX = -hw + 0.6 + cellW * 0.5;
  const startY = -hh + 0.5 + cellH * 0.5;

  let idx = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const cx = startX + c * cellW;
      const cy = startY + r * cellH;

      // Fluted gold/cocoa paper cup liner
      ctx.fillStyle = '#120703';
      ctx.beginPath();
      ctx.ellipse(cx, cy, cellW * 0.39, cellH * 0.38, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = hexToRgba(foilColor, 0.45);
      ctx.lineWidth = 0.22;
      ctx.stroke();

      const inner = contents[idx];
      if (inner && inner.itemId && !inner.itemId.startsWith('chocolate_pack')) {
        drawItemModel2D(ctx, inner.itemId, cx, cy, 8.2, inner, true);
      }
      idx++;
    }
  }
}
