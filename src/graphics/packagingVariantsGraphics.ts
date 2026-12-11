/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// Ultra-detailed studio 2D canvas models for individual packaging sizes, containers, vials, cans, and baskets
import {
  drawShadow,
  drawGlossBand,
  drawLitEllipse,
  drawBotanicalLeaf,
  drawCrimpedSeal,
  drawPouchCrinkles,
  drawStudioLabelPanel,
  drawFilmWindow,
  drawMicroBarcode,
  drawScrewCap,
  drawMetalCanLid,
  applyCylinderLightingOverlay,
  drawPackagingMaterialFinishOverlay,
  drawPackagingClosureDetail,
  drawPackagingLabelBadge,
  drawMedicalCross,
  adjustHex,
  hexToRgba,
  hash01
} from './itemGraphicShared';
import { drawItemModel2D } from '../itemGraphic';
import {
  resolveContainerVisualAttributes,
  rgbTupleToCss,
  shiftRgbTuple,
  LIQUID_REGISTRY,
  LiquidId
} from '../liquidSystem';

function getValidContents(item: any, excludedPrefixes: string[]): any[] {
  if (!Array.isArray(item?.contents)) return [];
  return item.contents.filter((inner: any) => {
    const id = inner?.itemId;
    if (!id) return false;
    return !excludedPrefixes.some(prefix => id.startsWith(prefix));
  });
}

function drawGranularMound(
  ctx: CanvasRenderingContext2D,
  left: number,
  top: number,
  width: number,
  height: number,
  radius: number,
  item: any,
  defaultColor: string,
  defaultCapacityMl: number
) {
  const fs = item?.fluidStorage;
  if (!fs || fs.currentMl <= 0) return;

  const maxMl = fs.maxMl || fs.capacityMl || defaultCapacityMl;
  const fillFrac = Math.min(1, Math.max(0.24, fs.currentMl / maxMl));
  const liqDef = fs.liquidId ? LIQUID_REGISTRY[fs.liquidId as LiquidId] : undefined;
  const baseCol = fs.attributes?.customColor || liqDef?.color || defaultColor;
  const moundTopY = top + height - fillFrac * (height * 0.84);
  const botY = top + height;

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(left, top, width, height, radius);
  ctx.clip();

  const pGrad = ctx.createLinearGradient(0, moundTopY, 0, botY);
  pGrad.addColorStop(0.0, baseCol);
  pGrad.addColorStop(0.55, baseCol);
  pGrad.addColorStop(1.0, 'rgba(15, 23, 42, 0.28)');

  ctx.fillStyle = pGrad;
  ctx.beginPath();
  ctx.moveTo(left - 0.5, botY + 0.5);
  ctx.lineTo(left - 0.5, moundTopY + 1.1);
  ctx.quadraticCurveTo(left + width * 0.5, moundTopY - 1.5, left + width + 0.5, moundTopY + 1.1);
  ctx.lineTo(left + width + 0.5, botY + 0.5);
  ctx.closePath();
  ctx.fill();

  // Top powder crest highlight
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.36)';
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.moveTo(left + 0.5, moundTopY + 1.0);
  ctx.quadraticCurveTo(left + width * 0.5, moundTopY - 1.35, left + width - 0.5, moundTopY + 1.0);
  ctx.stroke();

  // Granular crystals & micro-shadows
  const grainSeed = String(fs.liquidId || 'grain');
  for (let i = 0; i < 16; i++) {
    const gx = left + 0.7 + hash01(grainSeed, i * 3 + 1) * (width - 1.4);
    const gy = moundTopY + 0.6 + hash01(grainSeed, i * 3 + 2) * Math.max(0.8, botY - moundTopY - 1.0);
    ctx.fillStyle = i % 3 === 0 ? 'rgba(255, 255, 255, 0.34)' : 'rgba(15, 23, 42, 0.16)';
    ctx.beginPath();
    ctx.arc(gx, gy, 0.24 + hash01(grainSeed, i * 3 + 3) * 0.24, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

// 1. Extra-Small Polyethylene Food Bag (Фасовочный пакет XS 0.28л)
function drawPackageBagXs(ctx: CanvasRenderingContext2D, item?: any): boolean {
  drawShadow(ctx, 4.6, 2.0, 6.2, 0.18);

  // Pinched LDPE neck tuft above wire twist
  ctx.fillStyle = 'rgba(241, 245, 249, 0.8)';
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.75)';
  ctx.lineWidth = 0.32;
  ctx.beginPath();
  ctx.moveTo(-1.0, -5.0);
  ctx.lineTo(-2.1, -7.2);
  ctx.lineTo(-0.5, -6.5);
  ctx.lineTo(0.2, -7.4);
  ctx.lineTo(1.2, -6.4);
  ctx.lineTo(2.1, -7.0);
  ctx.lineTo(1.0, -5.0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Compact spice pouch silhouette (narrower tapered shoulders, crisp bottom weld)
  const traceBody = () => {
    ctx.beginPath();
    ctx.moveTo(-1.4, -4.9);
    ctx.quadraticCurveTo(-3.6, -4.5, -3.9, -2.5);
    ctx.lineTo(-4.1, 4.4);
    ctx.quadraticCurveTo(-4.1, 5.4, -3.0, 5.5);
    ctx.lineTo(3.0, 5.5);
    ctx.quadraticCurveTo(4.1, 5.4, 4.1, 4.4);
    ctx.lineTo(3.9, -2.5);
    ctx.quadraticCurveTo(3.6, -4.5, 1.4, -4.9);
    ctx.closePath();
  };

  const bagGrad = ctx.createLinearGradient(-4.1, -4.9, 4.1, 5.5);
  bagGrad.addColorStop(0.0, 'rgba(248, 250, 252, 0.68)');
  bagGrad.addColorStop(0.45, 'rgba(226, 232, 240, 0.34)');
  bagGrad.addColorStop(1.0, 'rgba(148, 163, 184, 0.56)');
  ctx.fillStyle = bagGrad;
  traceBody();
  ctx.fill();

  // Granular fill or small nested contents (e.g. dried wood ear mushrooms / spices)
  const fs = item?.fluidStorage;
  const validContents = getValidContents(item, ['package_bag']);
  if (fs && fs.currentMl > 0) {
    drawGranularMound(ctx, -3.7, -4.2, 7.4, 9.3, 1.2, item, '#fef9c3', 280);
  } else if (validContents.length > 0) {
    ctx.save();
    traceBody();
    ctx.clip();
    const slots: Array<[number, number, number]> =
      validContents.length === 1
        ? [[0, 1.0, 8.2]]
        : validContents.length === 2
        ? [[-1.3, 1.5, 5.8], [1.4, 1.2, 5.8]]
        : [
            [-1.5, 1.8, 5.0],
            [1.5, 1.6, 5.0],
            [0, -0.4, 5.2],
            [-1.2, -1.8, 4.4]
          ];
    const show = Math.min(slots.length, validContents.length);
    for (let i = 0; i < show; i++) {
      const inner = validContents[i];
      const [bx, by, bsz] = slots[i];
      drawItemModel2D(ctx, inner.itemId, bx, by, bsz, inner, true);
    }
    ctx.restore();
  }

  // Transparent film glint, bottom heat-seal bar & crisp radiating neck folds
  ctx.save();
  traceBody();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -4.1, -4.9, 8.2, 10.4, 'transparent', 1.2);
  drawPouchCrinkles(ctx, -3.6, -4.2, 7.2, 8.8, 11, 0.24);
  // Radial tension creases from neck pinch
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = 0.28;
  ctx.beginPath();
  ctx.moveTo(-0.4, -4.7); ctx.lineTo(-2.2, -1.5);
  ctx.moveTo(0.4, -4.7); ctx.lineTo(2.3, -1.3);
  ctx.moveTo(0, -4.7); ctx.lineTo(0.2, -0.8);
  ctx.stroke();
  // Bottom clear welded flange
  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.fillRect(-4.1, 4.7, 8.2, 0.8);
  ctx.restore();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 0.42;
  traceBody();
  ctx.stroke();

  // Yellow wire-twist tie collar (capColor '#eab308')
  const tieColor = item?.capColor || '#eab308';
  drawPackagingClosureDetail(ctx, -1.6, -4.95, 3.2, 'wire_twist', tieColor);

  // Miniature deli sticker badge on lower-right corner
  drawPackagingLabelBadge(ctx, -0.3, 1.3, 3.8, 2.7, 'deli_sticker', {
    paperColor: '#ffffff',
    bandColor: fs?.attributes?.customColor || item?.labelColor || '#eab308',
    accentColor: '#ca8a04',
    hasBarcode: false
  });
  drawGlossBand(ctx, -3.3, -3.8, 0.75, 7.8, 0.38);
  return true;
}

// 2. Compact Polyethylene Food Bag Mini (Фасовочный пакет Мини 0.65л)
function drawPackageBagMini(ctx: CanvasRenderingContext2D, item?: any): boolean {
  drawShadow(ctx, 5.4, 2.3, 7.0, 0.19);

  // Pleated gathered fan tuft above sky-blue twist tie
  ctx.fillStyle = 'rgba(226, 232, 240, 0.82)';
  ctx.strokeStyle = 'rgba(186, 230, 253, 0.8)';
  ctx.lineWidth = 0.35;
  ctx.beginPath();
  ctx.moveTo(-1.3, -5.6);
  ctx.lineTo(-2.7, -8.1);
  ctx.lineTo(-1.1, -7.2);
  ctx.lineTo(-0.2, -8.3);
  ctx.lineTo(0.9, -7.2);
  ctx.lineTo(2.5, -8.0);
  ctx.lineTo(1.3, -5.6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Draped gusseted compact pouch silhouette
  const traceBody = () => {
    ctx.beginPath();
    ctx.moveTo(-1.6, -5.6);
    ctx.quadraticCurveTo(-4.4, -5.1, -4.7, -2.8);
    ctx.lineTo(-4.9, 5.2);
    ctx.quadraticCurveTo(-4.9, 6.4, -3.5, 6.5);
    ctx.lineTo(3.5, 6.5);
    ctx.quadraticCurveTo(4.9, 6.4, 4.9, 5.2);
    ctx.lineTo(4.7, -2.8);
    ctx.quadraticCurveTo(4.4, -5.1, 1.6, -5.6);
    ctx.closePath();
  };

  const bagGrad = ctx.createLinearGradient(-4.9, -5.6, 4.9, 6.5);
  bagGrad.addColorStop(0.0, 'rgba(248, 250, 252, 0.66)');
  bagGrad.addColorStop(0.38, 'rgba(224, 242, 254, 0.34)');
  bagGrad.addColorStop(0.75, 'rgba(226, 232, 240, 0.40)');
  bagGrad.addColorStop(1.0, 'rgba(148, 163, 184, 0.56)');
  ctx.fillStyle = bagGrad;
  traceBody();
  ctx.fill();

  const fs = item?.fluidStorage;
  const validContents = getValidContents(item, ['package_bag']);
  if (fs && fs.currentMl > 0) {
    drawGranularMound(ctx, -4.4, -4.8, 8.8, 10.8, 1.4, item, '#f8fafc', 650);
  } else if (validContents.length > 0) {
    ctx.save();
    traceBody();
    ctx.clip();
    const slots: Array<[number, number, number]> =
      validContents.length === 1
        ? [[0, 1.1, 9.6]]
        : validContents.length === 2
        ? [[-1.7, 1.8, 6.6], [1.7, 1.5, 6.6]]
        : [
            [-1.9, 2.2, 6.0],
            [1.9, 2.0, 6.0],
            [0, -0.2, 6.2],
            [-1.6, -2.0, 5.2],
            [1.6, -1.9, 5.2]
          ];
    const show = Math.min(slots.length, validContents.length);
    for (let i = 0; i < show; i++) {
      const inner = validContents[i];
      const [bx, by, bsz] = slots[i];
      drawItemModel2D(ctx, inner.itemId, bx, by, bsz, inner, true);
    }
    ctx.restore();
  }

  // Corner bottom gusset folds + vertical side-seam highlights + crinkles
  ctx.save();
  traceBody();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -4.9, -5.6, 9.8, 12.1, 'transparent', 1.4);
  drawPouchCrinkles(ctx, -4.3, -4.8, 8.6, 10.6, 17, 0.26);

  // Diagonal bottom corner fold triangles
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
  ctx.lineWidth = 0.32;
  ctx.beginPath();
  ctx.moveTo(-4.8, 4.4); ctx.lineTo(-2.7, 6.4);
  ctx.moveTo(4.8, 4.4); ctx.lineTo(2.7, 6.4);
  // Radial neck pinch pleats
  ctx.moveTo(-0.5, -5.3); ctx.lineTo(-2.6, -1.4);
  ctx.moveTo(0.5, -5.3); ctx.lineTo(2.7, -1.2);
  ctx.moveTo(0.0, -5.3); ctx.lineTo(-0.2, -0.4);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
  ctx.lineWidth = 0.45;
  traceBody();
  ctx.stroke();

  // Sky-blue wire-twist tie (capColor '#38bdf8')
  const tieColor = item?.capColor || '#38bdf8';
  drawPackagingClosureDetail(ctx, -1.9, -5.65, 3.8, 'wire_twist', tieColor);

  // Crisp sky-blue deli sticker with micro barcode
  drawStudioLabelPanel(ctx, -3.5, 1.1, 7.0, 3.4, {
    paperColor: '#f8fafc',
    bandColor: fs?.attributes?.customColor || item?.labelColor || '#0284c7',
    accentColor: '#38bdf8',
    inkColor: '#0f172a',
    goldFoil: false,
    hasBarcode: true,
    emblem: 'none',
    cylindrical: false
  });
  drawGlossBand(ctx, -3.8, -4.2, 0.88, 9.2, 0.4);
  return true;
}

// 3. Small Heavy-Duty Gusseted Food Bag (Малый фасовочный пакет 1.25л)
function drawPackageBagSmall(ctx: CanvasRenderingContext2D, item?: any): boolean {
  drawShadow(ctx, 6.0, 2.6, 7.6, 0.2);

  // Tall flared fan top tuft above green clip
  ctx.fillStyle = 'rgba(236, 253, 245, 0.82)';
  ctx.strokeStyle = 'rgba(187, 247, 208, 0.8)';
  ctx.lineWidth = 0.35;
  ctx.beginPath();
  ctx.moveTo(-1.5, -6.2);
  ctx.lineTo(-3.1, -8.8);
  ctx.lineTo(-1.3, -7.8);
  ctx.lineTo(0.0, -9.0);
  ctx.lineTo(1.4, -7.8);
  ctx.lineTo(3.1, -8.8);
  ctx.lineTo(1.5, -6.2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  const traceBody = () => {
    ctx.beginPath();
    ctx.moveTo(-1.8, -6.2);
    ctx.quadraticCurveTo(-5.0, -5.7, -5.2, -3.0);
    ctx.lineTo(-5.4, 5.8);
    ctx.quadraticCurveTo(-5.4, 7.1, -4.0, 7.2);
    ctx.lineTo(4.0, 7.2);
    ctx.quadraticCurveTo(5.4, 7.1, 5.4, 5.8);
    ctx.lineTo(5.2, -3.0);
    ctx.quadraticCurveTo(5.0, -5.7, 1.8, -6.2);
    ctx.closePath();
  };

  const bagGrad = ctx.createLinearGradient(-5.4, -6.2, 5.4, 7.2);
  bagGrad.addColorStop(0.0, 'rgba(248, 250, 252, 0.65)');
  bagGrad.addColorStop(0.45, 'rgba(220, 252, 231, 0.30)');
  bagGrad.addColorStop(1.0, 'rgba(148, 163, 184, 0.56)');
  ctx.fillStyle = bagGrad;
  traceBody();
  ctx.fill();

  const fs = item?.fluidStorage;
  const validContents = getValidContents(item, ['package_bag']);
  if (fs && fs.currentMl > 0) {
    drawGranularMound(ctx, -4.9, -5.4, 9.8, 12.1, 1.5, item, '#f8fafc', 1250);
  } else if (validContents.length > 0) {
    ctx.save();
    traceBody();
    ctx.clip();
    const slots: Array<[number, number, number]> =
      validContents.length === 1
        ? [[0, 1.2, 10.8]]
        : validContents.length === 2
        ? [[-1.9, 2.0, 7.4], [1.9, 1.8, 7.4]]
        : [
            [-2.1, 2.5, 6.8],
            [2.1, 2.3, 6.8],
            [0, -0.1, 7.0],
            [-1.8, -2.2, 6.0],
            [1.8, -2.0, 6.0]
          ];
    const show = Math.min(slots.length, validContents.length);
    for (let i = 0; i < show; i++) {
      const inner = validContents[i];
      const [bx, by, bsz] = slots[i];
      drawItemModel2D(ctx, inner.itemId, bx, by, bsz, inner, true);
    }
    ctx.restore();
  }

  // Side gusset fold lines & reinforced bottom weld
  ctx.save();
  traceBody();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -5.4, -6.2, 10.8, 13.4, 'transparent', 1.5);
  drawPouchCrinkles(ctx, -4.7, -5.2, 9.4, 11.4, 21, 0.25);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.lineWidth = 0.34;
  ctx.beginPath();
  ctx.moveTo(-3.6, -4.8); ctx.lineTo(-3.9, 6.8);
  ctx.moveTo(3.6, -4.8); ctx.lineTo(3.9, 6.8);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.fillRect(-5.4, 6.3, 10.8, 0.9);
  ctx.restore();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 0.48;
  traceBody();
  ctx.stroke();

  // Emerald-green twist/clip collar (capColor '#22c55e')
  const tieColor = item?.capColor || '#22c55e';
  drawPackagingClosureDetail(ctx, -2.1, -6.2, 4.2, 'wire_twist', tieColor);

  // Fresh green produce/sugar deli sticker
  drawStudioLabelPanel(ctx, -4.0, 1.4, 8.0, 3.6, {
    paperColor: '#f8fafc',
    bandColor: fs?.attributes?.customColor || item?.labelColor || '#16a34a',
    accentColor: '#22c55e',
    inkColor: '#0f172a',
    goldFoil: false,
    hasBarcode: true,
    emblem: 'leaf',
    cylindrical: false
  });
  drawGlossBand(ctx, -4.3, -4.8, 0.95, 10.4, 0.38);
  return true;
}

// 4. Large Voluminous Polyethylene Produce Bag (Большой фасовочный пакет 4.0л)
function drawPackageBagLarge(ctx: CanvasRenderingContext2D, item?: any): boolean {
  drawShadow(ctx, 7.6, 3.2, 8.4, 0.22);

  // Tied bunny-ear knot & gathered film neck at top
  ctx.fillStyle = 'rgba(248, 250, 252, 0.78)';
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.78)';
  ctx.lineWidth = 0.38;
  ctx.beginPath();
  ctx.moveTo(-1.8, -6.6);
  ctx.quadraticCurveTo(-4.2, -9.2, -2.6, -9.8);
  ctx.quadraticCurveTo(-1.0, -9.2, -0.4, -7.2);
  ctx.lineTo(0.4, -7.2);
  ctx.quadraticCurveTo(1.0, -9.2, 2.6, -9.8);
  ctx.quadraticCurveTo(4.2, -9.2, 1.8, -6.6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Bulging voluminous pear/sack silhouette
  const traceBody = () => {
    ctx.beginPath();
    ctx.moveTo(-2.1, -6.5);
    ctx.bezierCurveTo(-5.8, -5.8, -7.2, -1.8, -7.0, 3.6);
    ctx.quadraticCurveTo(-6.8, 7.4, -4.2, 7.9);
    ctx.quadraticCurveTo(0, 8.5, 4.2, 7.9);
    ctx.quadraticCurveTo(6.8, 7.4, 7.0, 3.6);
    ctx.bezierCurveTo(7.2, -1.8, 5.8, -5.8, 2.1, -6.5);
    ctx.closePath();
  };

  const bagGrad = ctx.createLinearGradient(-7.0, -6.5, 7.0, 8.2);
  bagGrad.addColorStop(0.0, 'rgba(248, 250, 252, 0.62)');
  bagGrad.addColorStop(0.45, 'rgba(254, 243, 199, 0.25)');
  bagGrad.addColorStop(1.0, 'rgba(148, 163, 184, 0.56)');
  ctx.fillStyle = bagGrad;
  traceBody();
  ctx.fill();

  const fs = item?.fluidStorage;
  const validContents = getValidContents(item, ['package_bag']);
  if (fs && fs.currentMl > 0) {
    drawGranularMound(ctx, -6.5, -5.6, 13.0, 13.2, 2.2, item, '#f8fafc', 4000);
  } else if (validContents.length > 0) {
    ctx.save();
    traceBody();
    ctx.clip();
    const slots: Array<[number, number, number]> =
      validContents.length === 1
        ? [[0, 1.4, 12.6]]
        : validContents.length === 2
        ? [[-2.4, 2.0, 8.6], [2.4, 1.8, 8.6]]
        : [
            [-2.7, 2.8, 7.6],
            [2.7, 2.6, 7.6],
            [0, 0.3, 8.0],
            [-2.4, -1.8, 7.0],
            [2.4, -1.7, 7.0],
            [0, 3.8, 7.2]
          ];
    const show = Math.min(slots.length, validContents.length);
    for (let i = 0; i < show; i++) {
      const inner = validContents[i];
      const [bx, by, bsz] = slots[i];
      drawItemModel2D(ctx, inner.itemId, bx, by, bsz, inner, true);
    }
    ctx.restore();
  }

  // Deep radial stretch crinkles & gusset seams
  ctx.save();
  traceBody();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -7.0, -6.5, 14.0, 14.8, 'transparent', 2.2);
  drawPouchCrinkles(ctx, -6.2, -5.4, 12.4, 12.4, 31, 0.28);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
  ctx.lineWidth = 0.36;
  ctx.beginPath();
  ctx.moveTo(-1.0, -6.2); ctx.quadraticCurveTo(-4.0, -2.5, -5.2, 2.2);
  ctx.moveTo(1.0, -6.2); ctx.quadraticCurveTo(4.0, -2.5, 5.2, 2.2);
  ctx.moveTo(0, -6.2); ctx.lineTo(0.3, -1.2);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 0.48;
  traceBody();
  ctx.stroke();

  // Amber wire-twist strap (capColor '#f59e0b')
  const tieColor = item?.capColor || '#f59e0b';
  drawPackagingClosureDetail(ctx, -2.5, -6.55, 5.0, 'wire_twist', tieColor);

  // Produce scale sticker
  drawStudioLabelPanel(ctx, -4.4, 2.0, 8.8, 3.8, {
    paperColor: '#fffbeb',
    bandColor: fs?.attributes?.customColor || item?.labelColor || '#d97706',
    accentColor: '#f59e0b',
    inkColor: '#1c1917',
    goldFoil: false,
    hasBarcode: true,
    emblem: 'none',
    cylindrical: false
  });
  drawGlossBand(ctx, -5.3, -4.5, 1.15, 10.6, 0.36);
  return true;
}

// 5. Small Frosted HDPE T-Shirt Carrier Bag (Малый пакет "Майка" 5л)
function drawPlasticBagSmall(ctx: CanvasRenderingContext2D, item?: any): boolean {
  drawShadow(ctx, 6.4, 2.8, 7.6, 0.18);

  const tintHex = item?.containerTintColor || '#f8fafc';
  const accentHex = item?.containerAccentColor || '#dbeafe';
  const traceBag = () => {
    ctx.beginPath();
    ctx.moveTo(-4.8, -2.6);
    ctx.lineTo(-4.4, -7.2);
    ctx.lineTo(-2.8, -7.2);
    ctx.lineTo(-2.4, -2.4);
    ctx.lineTo(2.4, -2.4);
    ctx.lineTo(2.8, -7.2);
    ctx.lineTo(4.4, -7.2);
    ctx.lineTo(4.8, -2.6);
    ctx.quadraticCurveTo(5.8, 2.6, 5.1, 6.4);
    ctx.quadraticCurveTo(0, 7.2, -5.1, 6.4);
    ctx.quadraticCurveTo(-5.8, 2.6, -4.8, -2.6);
    ctx.closePath();
  };

  const bGrad = ctx.createLinearGradient(-5.5, -7.2, 5.5, 7.2);
  bGrad.addColorStop(0.0, hexToRgba(tintHex, 0.92));
  bGrad.addColorStop(0.55, hexToRgba(accentHex, 0.78));
  bGrad.addColorStop(1.0, 'rgba(148, 163, 184, 0.76)');
  ctx.fillStyle = bGrad;
  traceBag();
  ctx.fill();

  const validContents = getValidContents(item, ['plastic_bag']);
  if (validContents.length > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-4.6, -2.4);
    ctx.lineTo(4.6, -2.4);
    ctx.quadraticCurveTo(5.5, 2.6, 4.8, 6.1);
    ctx.quadraticCurveTo(0, 6.9, -4.8, 6.1);
    ctx.quadraticCurveTo(-5.5, 2.6, -4.6, -2.4);
    ctx.closePath();
    ctx.clip();
    const slots: Array<[number, number, number]> =
      validContents.length === 1
        ? [[0, 1.4, 8.6]]
        : [
            [-1.8, 2.0, 6.0],
            [1.8, 1.8, 6.0],
            [0, -0.3, 6.2]
          ];
    ctx.globalAlpha = 0.62;
    for (let i = 0; i < Math.min(slots.length, validContents.length); i++) {
      const inner = validContents[i];
      const [bx, by, bsz] = slots[i];
      drawItemModel2D(ctx, inner.itemId, bx, by, bsz, inner, true);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(241, 245, 249, 0.36)';
    ctx.fillRect(-6, -8, 12, 16);
    ctx.restore();
  }

  // Frosted HDPE sheen, side gusset pleats & crinkles
  ctx.save();
  traceBag();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -5.6, -7.2, 11.2, 14.4, 'frosted', 1.2);
  drawPouchCrinkles(ctx, -4.4, -2.2, 8.8, 7.8, 19, 0.24);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.42)';
  ctx.lineWidth = 0.32;
  ctx.beginPath();
  ctx.moveTo(-3.4, -6.8); ctx.lineTo(-3.6, 5.8);
  ctx.moveTo(3.4, -6.8); ctx.lineTo(3.6, 5.8);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.72)';
  ctx.lineWidth = 0.45;
  traceBag();
  ctx.stroke();

  // Minimalist blue "МАРКЕТ" retail badge
  const labelCol = item?.labelColor || '#2563eb';
  drawPackagingLabelBadge(ctx, -3.1, 0.3, 6.2, 3.1, 'minimal_band', {
    paperColor: item?.labelPaperColor || '#ffffff',
    bandColor: labelCol,
    accentColor: item?.labelAccentColor || '#60a5fa'
  });
  return true;
}

// 6. Extra-Large Reinforced Bulk Carrier Bag (Большой пакет "Майка" 18л)
function drawPlasticBagLarge(ctx: CanvasRenderingContext2D, item?: any): boolean {
  drawShadow(ctx, 8.8, 3.6, 8.6, 0.22);

  const tintHex = item?.containerTintColor || '#eff6ff';
  const accentHex = item?.containerAccentColor || '#bfdbfe';
  const traceBag = () => {
    ctx.beginPath();
    ctx.moveTo(-7.2, -3.6);
    ctx.lineTo(-6.6, -9.4);
    ctx.lineTo(-4.1, -9.4);
    ctx.lineTo(-3.5, -3.2);
    ctx.lineTo(3.5, -3.2);
    ctx.lineTo(4.1, -9.4);
    ctx.lineTo(6.6, -9.4);
    ctx.lineTo(7.2, -3.6);
    ctx.bezierCurveTo(8.6, 2.2, 8.4, 6.6, 7.2, 8.1);
    ctx.quadraticCurveTo(0, 9.2, -7.2, 8.1);
    ctx.bezierCurveTo(-8.4, 6.6, -8.6, 2.2, -7.2, -3.6);
    ctx.closePath();
  };

  const bGrad = ctx.createLinearGradient(-8.0, -9.4, 8.0, 9.0);
  bGrad.addColorStop(0.0, hexToRgba(tintHex, 0.94));
  bGrad.addColorStop(0.55, hexToRgba(accentHex, 0.78));
  bGrad.addColorStop(1.0, 'rgba(148, 163, 184, 0.78)');
  ctx.fillStyle = bGrad;
  traceBag();
  ctx.fill();

  const validContents = getValidContents(item, ['plastic_bag']);
  if (validContents.length > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-6.9, -3.2);
    ctx.lineTo(6.9, -3.2);
    ctx.bezierCurveTo(8.1, 2.2, 7.9, 6.4, 6.8, 7.8);
    ctx.quadraticCurveTo(0, 8.8, -6.8, 7.8);
    ctx.bezierCurveTo(-7.9, 6.4, -8.1, 2.2, -6.9, -3.2);
    ctx.closePath();
    ctx.clip();
    const slots: Array<[number, number, number]> =
      validContents.length === 1
        ? [[0, 1.8, 11.4]]
        : [
            [-2.8, 2.9, 7.8],
            [2.8, 2.7, 7.8],
            [0, 0.2, 8.2],
            [-2.6, -1.8, 7.0],
            [2.6, -1.7, 7.0],
            [0, 4.0, 7.4]
          ];
    ctx.globalAlpha = 0.65;
    for (let i = 0; i < Math.min(slots.length, validContents.length); i++) {
      const inner = validContents[i];
      const [bx, by, bsz] = slots[i];
      drawItemModel2D(ctx, inner.itemId, bx, by, bsz, inner, true);
    }
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(239, 246, 255, 0.34)';
    ctx.fillRect(-9, -10, 18, 20);
    ctx.restore();
  }

  // Reinforced handle stitch patches, gusset folds & heavy-load stretch wrinkles
  ctx.save();
  traceBag();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -8.2, -9.4, 16.4, 18.6, 'frosted', 1.4);
  drawPouchCrinkles(ctx, -6.8, -2.8, 13.6, 10.2, 27, 0.28);

  // Double-thickness handle reinforcement strips
  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.fillRect(-6.5, -8.8, 2.3, 4.8);
  ctx.fillRect(4.2, -8.8, 2.3, 4.8);

  // Side gusset fold lines
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.42)';
  ctx.lineWidth = 0.38;
  ctx.beginPath();
  ctx.moveTo(-5.3, -9.0); ctx.lineTo(-5.6, 7.4);
  ctx.moveTo(5.3, -9.0); ctx.lineTo(5.6, 7.4);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = 'rgba(100, 116, 139, 0.72)';
  ctx.lineWidth = 0.5;
  traceBag();
  ctx.stroke();

  // Wholesale royal-blue & amber "ОПТ-МАРКЕТ" graphic print
  const labelCol = item?.labelColor || '#1d4ed8';
  const accentCol = item?.labelAccentColor || '#f59e0b';
  drawStudioLabelPanel(ctx, -4.6, 0.6, 9.2, 4.4, {
    paperColor: item?.labelPaperColor || '#ffffff',
    bandColor: labelCol,
    accentColor: accentCol,
    inkColor: '#0f172a',
    goldFoil: false,
    hasBarcode: true,
    emblem: 'diamond',
    cylindrical: false
  });
  return true;
}

// 7. Tall 500ml Aluminum Beverage Can (Алюминиевая банка 0.50л)
function drawCanAlu500(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const isOpen = Boolean(item?.isOpen || item?.fluidStorage?.attributes?.isOpened);
  const vis = resolveContainerVisualAttributes(
    'can_alu_500',
    item?.fluidStorage?.liquidId,
    item?.fluidStorage?.attributes,
    item?.originalCatalogId,
    item?.containerVisuals || item?.fluidStorage?.containerVisuals
  );
  const { materialRgb, labelRgb, labelAccentRgb } = vis;

  const w = 9.4;
  const hw = w / 2;
  const topY = -8.6;
  const botY = 7.8;
  const shoulderY = topY + 1.5;
  const chimeY = botY - 1.1;

  drawShadow(ctx, hw + 0.9, 2.3, botY + 0.7, 0.26);

  const traceBody = () => {
    ctx.beginPath();
    ctx.moveTo(-hw + 0.55, topY + 0.6);
    ctx.lineTo(hw - 0.55, topY + 0.6);
    ctx.quadraticCurveTo(hw, shoulderY - 0.2, hw, shoulderY + 0.5);
    ctx.lineTo(hw, chimeY - 0.4);
    ctx.quadraticCurveTo(hw, botY - 0.2, hw - 0.55, botY - 0.15);
    ctx.lineTo(-hw + 0.55, botY - 0.15);
    ctx.quadraticCurveTo(-hw, botY - 0.2, -hw, chimeY - 0.4);
    ctx.lineTo(-hw, shoulderY + 0.5);
    ctx.quadraticCurveTo(-hw, shoulderY - 0.2, -hw + 0.55, topY + 0.6);
    ctx.closePath();
  };

  const metalGrad = ctx.createLinearGradient(-hw, 0, hw, 0);
  metalGrad.addColorStop(0.0, rgbTupleToCss(shiftRgbTuple(materialRgb, -38)));
  metalGrad.addColorStop(0.24, rgbTupleToCss(shiftRgbTuple(materialRgb, 48)));
  metalGrad.addColorStop(0.5, rgbTupleToCss(materialRgb));
  metalGrad.addColorStop(0.82, rgbTupleToCss(shiftRgbTuple(materialRgb, -44)));
  metalGrad.addColorStop(1.0, rgbTupleToCss(shiftRgbTuple(materialRgb, -72)));

  ctx.fillStyle = metalGrad;
  traceBody();
  ctx.fill();

  // Lithographed high-gloss wrap label
  const wrapCol = labelRgb ? rgbTupleToCss(labelRgb) : '#15803d';
  const waveCol = labelAccentRgb ? rgbTupleToCss(labelAccentRgb) : '#facc15';
  ctx.save();
  traceBody();
  ctx.clip();

  const lblTop = shoulderY + 0.45;
  const lblBot = chimeY - 0.35;
  const lblH = lblBot - lblTop;
  ctx.fillStyle = wrapCol;
  ctx.fillRect(-hw - 1, lblTop, w + 2, lblH);

  // Diagonal swoosh stripe & secondary crown crest
  ctx.fillStyle = waveCol;
  ctx.beginPath();
  ctx.moveTo(-hw - 0.5, lblTop + lblH * 0.62);
  ctx.quadraticCurveTo(-hw * 0.1, lblTop + lblH * 0.24, hw + 0.5, lblTop + lblH * 0.42);
  ctx.lineTo(hw + 0.5, lblTop + lblH * 0.57);
  ctx.quadraticCurveTo(-hw * 0.1, lblTop + lblH * 0.39, -hw - 0.5, lblTop + lblH * 0.77);
  ctx.closePath();
  ctx.fill();

  // Clean emblem & wordmark bars
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(-hw * 0.62, lblTop + lblH * 0.18, hw * 1.24, 0.72);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.fillRect(-hw * 0.45, lblTop + lblH * 0.30, hw * 0.9, 0.45);
  drawMicroBarcode(ctx, hw * 0.12, lblTop + lblH * 0.78, hw * 0.62, 1.05);

  applyCylinderLightingOverlay(ctx, -hw - 1, topY, w + 2, botY - topY, 0.3, 0.36);
  ctx.restore();

  // Crisp tall specular reflection band
  drawGlossBand(ctx, -hw + 1.4, shoulderY + 0.4, 1.3, chimeY - shoulderY - 0.7, 0.42);

  // Brushed aluminum bottom chime ring
  ctx.fillStyle = rgbTupleToCss(shiftRgbTuple(materialRgb, -45));
  ctx.beginPath();
  ctx.ellipse(0, botY - 0.15, hw - 0.45, 0.95, 0, 0, Math.PI * 2);
  ctx.fill();

  // Double-seamed top lid with pull-tab (or open aperture when isOpen)
  if (!isOpen) {
    drawMetalCanLid(ctx, 0, topY + 0.65, hw - 0.4, 1.22, true, '#e2e8f0');
  } else {
    drawMetalCanLid(ctx, 0, topY + 0.65, hw - 0.4, 1.22, false, '#e2e8f0');
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.ellipse(0.9, topY + 0.68, 1.55, 0.68, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.ellipse(-0.9, topY + 0.42, 1.1, 0.48, -0.25, 0, Math.PI * 2);
    ctx.fill();
  }
  return true;
}

// 8. Miniature Woven Berry Basket (Плетёное лукошко мини 0.12л)
function drawLukoshkoMini(ctx: CanvasRenderingContext2D, item?: any): boolean {
  drawShadow(ctx, 5.8, 2.4, 6.2, 0.24);

  // Delicate thin bent-willow hoop handle
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.arc(0, -1.0, 4.7, Math.PI, 0);
  ctx.stroke();
  ctx.strokeStyle = '#f59e0b';
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.arc(0, -1.0, 4.85, Math.PI * 1.15, -Math.PI * 0.15);
  ctx.stroke();

  // Dark woven interior cavity
  ctx.fillStyle = '#451a03';
  ctx.beginPath();
  ctx.ellipse(0, -1.8, 5.2, 1.55, 0, 0, Math.PI * 2);
  ctx.fill();

  // Nested miniature berries / contents inside cavity
  const validContents = getValidContents(item, ['lukoshko', 'basket_wicker', 'berries_basket']);
  if (validContents.length > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(-5.3, -7.0, 10.6, 5.4);
    ctx.clip();
    const slots: Array<[number, number, number]> =
      validContents.length === 1
        ? [[0, -2.1, 6.4]]
        : validContents.length === 2
        ? [[-1.5, -2.0, 5.2], [1.5, -1.9, 5.2]]
        : [
            [-2.2, -2.2, 4.3],
            [0, -2.5, 4.6],
            [2.2, -2.1, 4.3],
            [-1.1, -1.7, 4.2],
            [1.1, -1.7, 4.2]
          ];
    for (let i = 0; i < Math.min(slots.length, validContents.length); i++) {
      const inner = validContents[i];
      const [ix, iy, isz] = slots[i];
      drawItemModel2D(ctx, inner.itemId, ix, iy, isz, inner, true);
    }
    ctx.restore();
  }

  // Rounded cup-shaped honey-amber birch-bark body
  const tint = item?.containerTintColor || '#d97706';
  const traceCup = () => {
    ctx.beginPath();
    ctx.moveTo(-5.3, -1.8);
    ctx.quadraticCurveTo(0, -0.3, 5.3, -1.8);
    ctx.quadraticCurveTo(5.1, 4.5, 3.3, 5.6);
    ctx.quadraticCurveTo(0, 6.2, -3.3, 5.6);
    ctx.quadraticCurveTo(-5.1, 4.5, -5.3, -1.8);
    ctx.closePath();
  };

  const cupGrad = ctx.createLinearGradient(-5.3, -2, 5.3, 6.0);
  cupGrad.addColorStop(0.0, '#fbbf24');
  cupGrad.addColorStop(0.45, tint);
  cupGrad.addColorStop(1.0, '#78350f');
  ctx.fillStyle = cupGrad;
  traceCup();
  ctx.fill();

  // Tight fine wicker weave lattice
  ctx.save();
  traceCup();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -5.3, -2.0, 10.6, 8.2, 'wicker', 0.5);
  ctx.strokeStyle = 'rgba(69, 26, 3, 0.45)';
  ctx.lineWidth = 0.42;
  for (let x = -3.8; x <= 3.8; x += 1.9) {
    ctx.beginPath();
    ctx.moveTo(x, -1.8);
    ctx.lineTo(x * 0.72, 6.0);
    ctx.stroke();
  }
  ctx.restore();

  // Braided top rim cord
  ctx.strokeStyle = '#b45309';
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.ellipse(0, -1.8, 5.3, 1.55, 0, 0.05, Math.PI - 0.05);
  ctx.stroke();

  // Small botanical kraft hanging tag on right side
  ctx.fillStyle = '#fde68a';
  ctx.strokeStyle = '#92400e';
  ctx.lineWidth = 0.25;
  ctx.beginPath();
  ctx.roundRect(1.6, 0.6, 2.8, 2.3, 0.35);
  ctx.fill();
  ctx.stroke();
  drawBotanicalLeaf(ctx, 2.35, 2.05, 1.25, 0.52, -0.5, '#22c55e', '#15803d');
  return true;
}

// 9. Small Flared Wicker Basket (Малое плетёное лукошко 0.28л)
function drawLukoshkoSmall(ctx: CanvasRenderingContext2D, item?: any): boolean {
  drawShadow(ctx, 6.8, 2.8, 6.8, 0.25);

  // Double-twisted arched willow handle
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(0, -1.2, 5.6, Math.PI, 0);
  ctx.stroke();
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 0.45;
  ctx.setLineDash([1.1, 0.9]);
  ctx.beginPath();
  ctx.arc(0, -1.2, 5.65, Math.PI, 0);
  ctx.stroke();
  ctx.setLineDash([]);

  // Dark woven interior cavity
  ctx.fillStyle = '#451a03';
  ctx.beginPath();
  ctx.ellipse(0, -2.5, 6.3, 1.85, 0, 0, Math.PI * 2);
  ctx.fill();

  const validContents = getValidContents(item, ['lukoshko', 'basket_wicker', 'berries_basket']);
  if (validContents.length > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(-6.5, -8.2, 13.0, 6.0);
    ctx.clip();
    const slots: Array<[number, number, number]> =
      validContents.length === 1
        ? [[0, -2.8, 7.2]]
        : validContents.length === 2
        ? [[-1.8, -2.7, 6.0], [1.8, -2.6, 6.0]]
        : [
            [-2.8, -3.1, 5.0],
            [0, -3.4, 5.4],
            [2.8, -3.0, 5.0],
            [-1.5, -2.5, 5.0],
            [1.5, -2.5, 5.0],
            [-3.4, -2.2, 4.4],
            [3.4, -2.2, 4.4]
          ];
    for (let i = 0; i < Math.min(slots.length, validContents.length); i++) {
      const inner = validContents[i];
      const [ix, iy, isz] = slots[i];
      drawItemModel2D(ctx, inner.itemId, ix, iy, isz, inner, true);
    }
    ctx.restore();
  }

  // Flared woven chestnut wicker body
  const tint = item?.containerTintColor || '#b45309';
  const traceBody = () => {
    ctx.beginPath();
    ctx.moveTo(-6.4, -2.5);
    ctx.quadraticCurveTo(0, -0.7, 6.4, -2.5);
    ctx.lineTo(4.6, 6.5);
    ctx.quadraticCurveTo(0, 7.1, -4.6, 6.5);
    ctx.closePath();
  };

  const wGrad = ctx.createLinearGradient(-6.4, -3, 6.4, 7);
  wGrad.addColorStop(0.0, '#d97706');
  wGrad.addColorStop(0.5, tint);
  wGrad.addColorStop(1.0, '#451a03');
  ctx.fillStyle = wGrad;
  traceBody();
  ctx.fill();

  ctx.save();
  traceBody();
  ctx.clip();
  // Alternating horizontal willow splints & dark vertical ribs
  ctx.strokeStyle = '#fef3c7';
  ctx.lineWidth = 0.45;
  for (let y = -0.8; y <= 5.5; y += 1.65) {
    ctx.beginPath();
    ctx.moveTo(-6.2, y);
    ctx.quadraticCurveTo(0, y + 0.9, 6.2, y);
    ctx.stroke();
  }
  ctx.strokeStyle = '#78350f';
  ctx.lineWidth = 0.55;
  for (let x = -4.5; x <= 4.5; x += 2.25) {
    ctx.beginPath();
    ctx.moveTo(x, -2.0);
    ctx.lineTo(x * 0.72, 6.8);
    ctx.stroke();
  }
  ctx.restore();

  // Stitched rim hoop binding
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.ellipse(0, -2.5, 6.4, 1.85, 0, 0.05, Math.PI - 0.05);
  ctx.stroke();

  // Kraft stamp ribbon along front
  drawPackagingLabelBadge(ctx, -3.2, 1.4, 6.4, 2.5, 'kraft_stamp', {
    paperColor: '#fef3c7',
    bandColor: '#78350f',
    accentColor: '#b45309'
  });
  return true;
}

// 10. Mini Hermetic Vacuum Pouch (Мини вакуум-пакет 0.12L)
function drawVacuumPackMini(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const isOpen = Boolean(item?.isOpen || item?.fluidStorage?.attributes?.isOpened);
  const hw = 5.4;
  const hh = 4.2;

  drawShadow(ctx, hw + 0.5, 1.9, hh + 1.0, isOpen ? 0.18 : 0.24);

  const tracePouch = () => {
    ctx.beginPath();
    if (!isOpen) {
      ctx.roundRect(-hw, -hh, hw * 2, hh * 2, 0.85);
    } else {
      ctx.moveTo(-hw, hh);
      ctx.lineTo(-hw + 0.4, -hh + 1.7);
      ctx.lineTo(-hw * 0.35, -hh + 0.6);
      ctx.lineTo(0.2, -hh + 1.5);
      ctx.lineTo(hw * 0.45, -hh + 0.6);
      ctx.lineTo(hw - 0.4, -hh + 1.6);
      ctx.lineTo(hw, hh);
      ctx.closePath();
    }
  };

  // Vacuum-compressed contents inside
  const validVacuum = getValidContents(item, ['vacuum_pack_', 'pouch_vacuum']);
  if (validVacuum.length > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(-hw + 0.9, -hh + (isOpen ? 1.8 : 0.9), hw * 2 - 1.8, hh * 2 - (isOpen ? 2.7 : 1.8), 0.6);
    ctx.clip();
    if (validVacuum.length === 1) {
      drawItemModel2D(ctx, validVacuum[0].itemId, 0, 0.2, 9.4, validVacuum[0], true);
    } else {
      const slots: Array<[number, number, number]> = [
        [-2.0, 0.2, 6.2],
        [2.0, 0.3, 6.2],
        [0, -0.8, 5.8],
        [0, 1.3, 5.8]
      ];
      for (let i = 0; i < Math.min(slots.length, validVacuum.length); i++) {
        const inner = validVacuum[i];
        const [vx, vy, vsz] = slots[i];
        drawItemModel2D(ctx, inner.itemId, vx, vy, vsz, inner, true);
      }
    }
    ctx.restore();
  }

  // High-barrier PA/PE vacuum pouch film + diamond-embossed perimeter weld flange
  ctx.save();
  tracePouch();
  ctx.clip();

  const fGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
  fGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.36)');
  fGrad.addColorStop(0.35, 'rgba(226, 232, 240, 0.14)');
  fGrad.addColorStop(0.65, 'rgba(255, 255, 255, 0.32)');
  fGrad.addColorStop(1.0, 'rgba(148, 163, 184, 0.26)');
  ctx.fillStyle = fGrad;
  ctx.fillRect(-hw, -hh, hw * 2, hh * 2);

  // Embossed ribbed heat-seal flange around perimeter
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.56)';
  ctx.lineWidth = 0.72;
  ctx.strokeRect(-hw + 0.45, -hh + 0.45, hw * 2 - 0.9, hh * 2 - 0.9);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
  ctx.lineWidth = 0.22;
  for (let sx = -hw + 0.8; sx <= hw - 0.8; sx += 0.85) {
    ctx.beginPath();
    ctx.moveTo(sx, hh - 0.8);
    ctx.lineTo(sx, hh);
    if (!isOpen) {
      ctx.moveTo(sx, -hh);
      ctx.lineTo(sx, -hh + 0.8);
    }
    ctx.stroke();
  }

  drawPouchCrinkles(ctx, -hw + 1.0, -hh + 1.0, hw * 2 - 2.0, hh * 2 - 2.0, 41, 0.22);
  ctx.restore();

  ctx.strokeStyle = 'rgba(148, 163, 184, 0.78)';
  ctx.lineWidth = 0.48;
  tracePouch();
  ctx.stroke();

  // Dual V-shaped tear notches at top corners when sealed
  if (!isOpen) {
    ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
    ctx.beginPath();
    ctx.moveTo(-hw, -hh + 1.2); ctx.lineTo(-hw + 0.65, -hh + 1.5); ctx.lineTo(-hw, -hh + 1.8); ctx.closePath();
    ctx.moveTo(hw, -hh + 1.2); ctx.lineTo(hw - 0.65, -hh + 1.5); ctx.lineTo(hw, -hh + 1.8); ctx.closePath();
    ctx.fill();
  }

  // Mini deli sticker on bottom-right corner
  drawStudioLabelPanel(ctx, 0.6, 1.0, 4.2, 2.5, {
    paperColor: '#f8fafc',
    bandColor: item?.labelColor || '#0f766e',
    accentColor: '#ca8a04',
    inkColor: '#0f172a',
    goldFoil: false,
    hasBarcode: true,
    emblem: 'none',
    cylindrical: false
  });
  return true;
}

// 11. Mini Sealed Food Tray (Мини-лоток под плёнкой 0.25л)
function drawTraySealedFoodMini(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const isOpen = Boolean(item?.isOpen || item?.fluidStorage?.attributes?.isOpened);
  drawShadow(ctx, 7.0, 3.0, 5.8, isOpen ? 0.2 : 0.26);

  const trayHex = item?.containerTintColor || '#e2e8f0';
  const hw = 6.6;
  const hh = 5.1;

  // Frosted white/silver polypropylene tray shell
  const trayGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
  trayGrad.addColorStop(0.0, '#ffffff');
  trayGrad.addColorStop(0.55, trayHex);
  trayGrad.addColorStop(1.0, '#94a3b8');
  ctx.fillStyle = trayGrad;
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.roundRect(-hw, -hh, hw * 2, hh * 2, 1.5);
  ctx.fill();
  ctx.stroke();

  // Inner recessed food cavity
  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.roundRect(-hw + 1.0, -hh + 1.0, (hw - 1.0) * 2, (hh - 1.0) * 2, 1.0);
  ctx.fill();

  // Molded absorbent pad & floor ribs
  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  ctx.roundRect(-hw + 1.7, -hh + 1.7, (hw - 1.7) * 2, (hh - 1.7) * 2, 0.7);
  ctx.fill();

  const validTray = getValidContents(item, ['tray_sealed', 'tray_plastic']);
  if (validTray.length > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(-hw + 1.0, -hh + 1.0, (hw - 1.0) * 2, (hh - 1.0) * 2, 0.9);
    ctx.clip();
    if (validTray.length === 1) {
      drawItemModel2D(ctx, validTray[0].itemId, 0, 0, 10.2, validTray[0], true);
    } else {
      const slots: Array<[number, number, number]> =
        validTray.length === 2
          ? [[-2.2, 0, 6.8], [2.2, 0, 6.8]]
          : [
              [-2.5, -1.4, 5.2],
              [2.5, -1.4, 5.2],
              [-2.5, 1.4, 5.2],
              [2.5, 1.4, 5.2],
              [0, 0, 5.4]
            ];
      for (let i = 0; i < Math.min(slots.length, validTray.length); i++) {
        const inner = validTray[i];
        const [tx, ty, tsz] = slots[i];
        drawItemModel2D(ctx, inner.itemId, tx, ty, tsz, inner, true);
      }
    }
    ctx.restore();
  }

  if (!isOpen) {
    const filmGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
    filmGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.08)');
    filmGrad.addColorStop(0.35, 'rgba(255, 255, 255, 0.34)');
    filmGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0.05)');
    filmGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.22)');
    ctx.fillStyle = filmGrad;
    ctx.beginPath();
    ctx.roundRect(-hw + 0.6, -hh + 0.6, (hw - 0.6) * 2, (hh - 0.6) * 2, 1.1);
    ctx.fill();
  } else {
    drawPackagingClosureDetail(ctx, -hw + 0.8, -hh + 0.8, (hw - 0.8) * 2, 'peel_foil');
  }

  // Rim highlight & deli corner sticker
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.lineWidth = 0.35;
  ctx.beginPath();
  ctx.roundRect(-hw + 0.35, -hh + 0.35, (hw - 0.35) * 2, (hh - 0.35) * 2, 1.3);
  ctx.stroke();

  drawStudioLabelPanel(ctx, 1.0, 0.9, 4.7, 3.2, {
    paperColor: '#f8fafc',
    bandColor: item?.labelColor || '#0284c7',
    accentColor: '#ca8a04',
    inkColor: '#0f172a',
    goldFoil: false,
    hasBarcode: true,
    emblem: 'none',
    cylindrical: false
  });
  return true;
}

// 12. Small Rectangular Sealed Food Tray (Малый пищевой лоток 0.375л)
function drawTraySealedFoodSmall(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const isOpen = Boolean(item?.isOpen || item?.fluidStorage?.attributes?.isOpened);
  drawShadow(ctx, 8.4, 3.4, 6.2, isOpen ? 0.22 : 0.28);

  const trayHex = item?.containerTintColor || '#e2e8f0';
  const hw = 7.9;
  const hh = 5.4;

  const trayGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
  trayGrad.addColorStop(0.0, '#ffffff');
  trayGrad.addColorStop(0.5, trayHex);
  trayGrad.addColorStop(1.0, '#94a3b8');
  ctx.fillStyle = trayGrad;
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 0.48;
  ctx.beginPath();
  ctx.roundRect(-hw, -hh, hw * 2, hh * 2, 1.5);
  ctx.fill();
  ctx.stroke();

  // Inner molded well + vertical fluted side ribs
  ctx.fillStyle = '#cbd5e1';
  ctx.beginPath();
  ctx.roundRect(-hw + 1.1, -hh + 1.0, (hw - 1.1) * 2, (hh - 1.0) * 2, 1.0);
  ctx.fill();

  ctx.strokeStyle = 'rgba(71, 85, 105, 0.22)';
  ctx.lineWidth = 0.38;
  for (const rx of [-4.2, -1.4, 1.4, 4.2]) {
    ctx.beginPath();
    ctx.moveTo(rx, -hh + 1.3);
    ctx.lineTo(rx, hh - 1.3);
    ctx.stroke();
  }

  const validTray = getValidContents(item, ['tray_sealed', 'tray_plastic']);
  if (validTray.length > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(-hw + 1.1, -hh + 1.0, (hw - 1.1) * 2, (hh - 1.0) * 2, 1.0);
    ctx.clip();
    if (validTray.length === 1) {
      drawItemModel2D(ctx, validTray[0].itemId, 0, 0, 11.8, validTray[0], true);
    } else {
      const slots: Array<[number, number, number]> =
        validTray.length === 2
          ? [[-2.9, 0, 8.2], [2.9, 0, 8.2]]
          : [
              [-3.6, -1.6, 6.0],
              [0, -1.7, 6.0],
              [3.6, -1.6, 6.0],
              [-3.6, 1.6, 6.0],
              [0, 1.7, 6.0],
              [3.6, 1.6, 6.0]
            ];
      for (let i = 0; i < Math.min(slots.length, validTray.length); i++) {
        const inner = validTray[i];
        const [tx, ty, tsz] = slots[i];
        drawItemModel2D(ctx, inner.itemId, tx, ty, tsz, inner, true);
      }
    }
    ctx.restore();
  }

  if (!isOpen) {
    const filmGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
    filmGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.08)');
    filmGrad.addColorStop(0.32, 'rgba(255, 255, 255, 0.30)');
    filmGrad.addColorStop(0.48, 'rgba(255, 255, 255, 0.04)');
    filmGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.18)');
    ctx.fillStyle = filmGrad;
    ctx.beginPath();
    ctx.roundRect(-hw + 0.7, -hh + 0.7, (hw - 0.7) * 2, (hh - 0.7) * 2, 1.1);
    ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(241, 245, 249, 0.42)';
    ctx.beginPath();
    ctx.moveTo(2.8, -hh + 0.8);
    ctx.lineTo(hw - 0.8, -hh + 0.8);
    ctx.lineTo(hw - 0.8, 0.8);
    ctx.quadraticCurveTo(5.0, -1.5, 2.8, -hh + 0.8);
    ctx.closePath();
    ctx.fill();
  }

  drawStudioLabelPanel(ctx, 1.8, 1.1, 5.2, 3.4, {
    paperColor: '#f8fafc',
    bandColor: item?.labelColor || '#15803d',
    accentColor: '#ca8a04',
    inkColor: '#0f172a',
    goldFoil: false,
    hasBarcode: true,
    emblem: 'none',
    cylindrical: false
  });
  return true;
}

// 13. Deep Family-Size Butcher Tray (Большой пищевой лоток 1.08л)
function drawTraySealedFoodLarge(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const isOpen = Boolean(item?.isOpen || item?.fluidStorage?.attributes?.isOpened);
  drawShadow(ctx, 10.6, 4.6, 8.2, isOpen ? 0.26 : 0.32);

  const trayHex = item?.containerTintColor || '#1e293b';
  const hw = 10.2;
  const hh = 7.1;

  const trayGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
  trayGrad.addColorStop(0.0, '#475569');
  trayGrad.addColorStop(0.5, trayHex);
  trayGrad.addColorStop(1.0, '#020617');
  ctx.fillStyle = trayGrad;
  ctx.beginPath();
  ctx.roundRect(-hw, -hh, hw * 2, hh * 2, 1.9);
  ctx.fill();

  // Thermoformed flange bevel & corner structural ribs
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = 0.48;
  ctx.beginPath();
  ctx.roundRect(-hw + 0.45, -hh + 0.45, (hw - 0.45) * 2, (hh - 0.45) * 2, 1.6);
  ctx.stroke();

  ctx.fillStyle = '#09090b';
  ctx.beginPath();
  ctx.roundRect(-hw + 1.35, -hh + 1.35, (hw - 1.35) * 2, (hh - 1.35) * 2, 1.2);
  ctx.fill();

  // Absorbent butcher pad + floor ribs
  ctx.fillStyle = 'rgba(248, 250, 252, 0.14)';
  ctx.beginPath();
  ctx.roundRect(-hw + 2.4, -hh + 2.2, (hw - 2.4) * 2, (hh - 2.2) * 2, 0.8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 0.45;
  for (const rx of [-5.2, -1.8, 1.8, 5.2]) {
    ctx.beginPath();
    ctx.moveTo(rx, -hh + 1.8);
    ctx.lineTo(rx, hh - 1.8);
    ctx.stroke();
  }

  const validTray = getValidContents(item, ['tray_sealed', 'tray_plastic']);
  if (validTray.length > 0) {
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(-hw + 1.4, -hh + 1.4, (hw - 1.4) * 2, (hh - 1.4) * 2, 1.1);
    ctx.clip();
    if (validTray.length === 1) {
      drawItemModel2D(ctx, validTray[0].itemId, 0, 0, 16.0, validTray[0], true);
    } else {
      const slots: Array<[number, number, number]> =
        validTray.length === 2
          ? [[-3.8, 0, 10.6], [3.8, 0, 10.6]]
          : [
              [-4.8, -2.2, 7.2],
              [0, -2.3, 7.2],
              [4.8, -2.2, 7.2],
              [-4.8, 2.2, 7.2],
              [0, 2.3, 7.2],
              [4.8, 2.2, 7.2]
            ];
      for (let i = 0; i < Math.min(slots.length, validTray.length); i++) {
        const inner = validTray[i];
        const [tx, ty, tsz] = slots[i];
        drawItemModel2D(ctx, inner.itemId, tx, ty, tsz, inner, true);
      }
    }
    ctx.restore();
  }

  if (!isOpen) {
    const filmGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
    filmGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.06)');
    filmGrad.addColorStop(0.32, 'rgba(255, 255, 255, 0.28)');
    filmGrad.addColorStop(0.46, 'rgba(255, 255, 255, 0.04)');
    filmGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0.14)');
    ctx.fillStyle = filmGrad;
    ctx.beginPath();
    ctx.roundRect(-hw + 1.2, -hh + 1.2, (hw - 1.2) * 2, (hh - 1.2) * 2, 1.2);
    ctx.fill();
  } else {
    ctx.fillStyle = 'rgba(241, 245, 249, 0.36)';
    ctx.beginPath();
    ctx.moveTo(3.8, -hh + 1.3);
    ctx.lineTo(hw - 1.3, -hh + 1.3);
    ctx.lineTo(hw - 1.3, 1.8);
    ctx.quadraticCurveTo(6.2, -1.6, 3.8, -hh + 1.3);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 0.35;
    ctx.stroke();
  }

  drawStudioLabelPanel(ctx, 2.3, 1.4, 6.4, 4.1, {
    paperColor: '#f8fafc',
    bandColor: item?.labelColor || '#991b1b',
    accentColor: '#ca8a04',
    inkColor: '#0f172a',
    goldFoil: true,
    hasBarcode: true,
    emblem: 'crest',
    cylindrical: false
  });
  return true;
}

// 14. Mini Foil-Lined Snack Doypack (Мини дой-пак для снеков 0.21л)
function drawPouchSealedSnackMini(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const isOpen = Boolean(item?.isOpen || item?.fluidStorage?.attributes?.isOpened);
  const hw = 4.9;
  const hh = 5.9;
  const baseTint = item?.containerTintColor || '#b45309';
  const bandCol = item?.labelColor || '#0f172a';

  drawShadow(ctx, hw + 0.7, 2.4, hh + 0.5, isOpen ? 0.18 : 0.23);

  const traceBody = () => {
    ctx.beginPath();
    if (!isOpen) {
      ctx.roundRect(-hw, -hh, hw * 2, hh * 2, 1.0);
    } else {
      ctx.moveTo(-hw, hh);
      ctx.lineTo(-hw, -hh + 1.9);
      ctx.lineTo(-2.2, -hh + 2.9);
      ctx.lineTo(0.2, -hh + 1.5);
      ctx.lineTo(2.4, -hh + 3.0);
      ctx.lineTo(hw, -hh + 1.8);
      ctx.lineTo(hw, hh);
      ctx.closePath();
    }
  };

  const pGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
  pGrad.addColorStop(0.0, '#ffffff');
  pGrad.addColorStop(0.22, baseTint);
  pGrad.addColorStop(0.82, baseTint);
  pGrad.addColorStop(1.0, '#475569');
  ctx.fillStyle = pGrad;
  traceBody();
  ctx.fill();

  // Modern diagonal accent stripe
  ctx.save();
  traceBody();
  ctx.clip();
  ctx.fillStyle = bandCol;
  ctx.beginPath();
  ctx.moveTo(-hw, -hh + 2.2);
  ctx.lineTo(hw, -hh + 0.9);
  ctx.lineTo(hw, -hh + 3.0);
  ctx.lineTo(-hw, -hh + 4.3);
  ctx.closePath();
  ctx.fill();
  drawPackagingMaterialFinishOverlay(ctx, -hw, -hh, hw * 2, hh * 2, 'foil', 1.0);
  ctx.restore();

  if (!isOpen) {
    drawCrimpedSeal(ctx, -hw, -hh, hw * 2, 1.2, bandCol, true, 0.68);
  } else {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(0, -hh + 2.6, 3.2, 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 0.4;
    ctx.stroke();
  }
  drawCrimpedSeal(ctx, -hw, hh - 1.1, hw * 2, 1.1, bandCol, true, 0.68);

  drawPouchCrinkles(ctx, -hw + 0.6, -hh + 1.8, hw * 2 - 1.2, hh * 2 - 3.2, 45, 0.16);

  // Clear oval snack window
  drawFilmWindow(
    ctx,
    () => {
      ctx.beginPath();
      ctx.ellipse(0, 0.8, 3.2, 2.3, 0, 0, Math.PI * 2);
    },
    () => {
      const validSnack = getValidContents(item, ['pouch_sealed_snack', 'pouch_torn_snack']);
      if (validSnack.length === 1) {
        drawItemModel2D(ctx, validSnack[0].itemId, 0, 0.8, 9.6, validSnack[0], true);
      } else if (validSnack.length > 1) {
        const slots: Array<[number, number, number]> = [
          [-1.3, 0.4, 6.2],
          [1.3, 0.5, 6.2],
          [0, 1.4, 6.2]
        ];
        for (let i = 0; i < Math.min(slots.length, validSnack.length); i++) {
          const inner = validSnack[i];
          const [sx, sy, ssz] = slots[i];
          drawItemModel2D(ctx, inner.itemId, sx, sy, ssz, inner, true);
        }
      }
    },
    'rgba(255, 255, 255, 0.68)',
    '#0f172a'
  );

  drawMicroBarcode(ctx, 1.1, hh - 2.4, 2.8, 1.0);
  return true;
}

// 15. Small Matte Reclosable Zip-Lock Snack Doypack (Малый дой-пак для снеков 0.34л)
function drawPouchSealedSnackSmall(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const isOpen = Boolean(item?.isOpen || item?.fluidStorage?.attributes?.isOpened);
  const hw = 5.5;
  const hh = 6.7;
  const baseTint = item?.containerTintColor || '#78350f';
  const bandCol = item?.labelColor || '#1e293b';

  drawShadow(ctx, hw + 0.8, 2.8, hh + 0.6, isOpen ? 0.2 : 0.24);

  const traceBody = () => {
    ctx.beginPath();
    if (!isOpen) {
      ctx.roundRect(-hw, -hh, hw * 2, hh * 2, 1.1);
    } else {
      ctx.moveTo(-hw, hh);
      ctx.lineTo(-hw, -hh + 2.2);
      ctx.lineTo(-2.6, -hh + 3.4);
      ctx.lineTo(0, -hh + 1.8);
      ctx.lineTo(2.7, -hh + 3.5);
      ctx.lineTo(hw, -hh + 2.1);
      ctx.lineTo(hw, hh);
      ctx.closePath();
    }
  };

  const pGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
  pGrad.addColorStop(0.0, '#f8fafc');
  pGrad.addColorStop(0.2, baseTint);
  pGrad.addColorStop(0.85, baseTint);
  pGrad.addColorStop(1.0, '#334155');
  ctx.fillStyle = pGrad;
  traceBody();
  ctx.fill();

  ctx.save();
  traceBody();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -hw, -hh, hw * 2, hh * 2, 'matte', 1.1);
  // Classic crest header arch
  ctx.fillStyle = bandCol;
  ctx.fillRect(-hw, -hh, hw * 2, 2.4);
  ctx.fillStyle = '#ca8a04';
  ctx.fillRect(-hw, -hh + 2.35, hw * 2, 0.38);
  ctx.restore();

  if (!isOpen) {
    drawCrimpedSeal(ctx, -hw, -hh, hw * 2, 1.25, bandCol, true, 0.72);
    drawPackagingClosureDetail(ctx, -hw, -hh + 1.85, hw * 2, 'zip_lock');
  } else {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(0, -hh + 3.0, 3.6, 0.95, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 0.4;
    ctx.stroke();
  }

  drawPouchCrinkles(ctx, -hw + 0.6, -hh + 2.5, hw * 2 - 1.2, hh * 2 - 3.6, 49, 0.16);

  // Rounded-rect window framed with gold trim
  drawFilmWindow(
    ctx,
    () => {
      ctx.beginPath();
      ctx.roundRect(-3.7, -1.8, 7.4, 5.2, 1.4);
    },
    () => {
      const validSnack = getValidContents(item, ['pouch_sealed_snack', 'pouch_torn_snack']);
      if (validSnack.length === 1) {
        drawItemModel2D(ctx, validSnack[0].itemId, 0, 0.8, 10.6, validSnack[0], true);
      } else if (validSnack.length > 1) {
        const slots: Array<[number, number, number]> = [
          [-1.5, 0.0, 6.6],
          [1.5, 0.1, 6.6],
          [-1.4, 1.8, 6.6],
          [1.5, 1.7, 6.6]
        ];
        for (let i = 0; i < Math.min(slots.length, validSnack.length); i++) {
          const inner = validSnack[i];
          const [sx, sy, ssz] = slots[i];
          drawItemModel2D(ctx, inner.itemId, sx, sy, ssz, inner, true);
        }
      }
    },
    'rgba(234, 179, 8, 0.7)',
    '#0f172a'
  );

  drawMicroBarcode(ctx, 1.5, hh - 2.1, 3.1, 1.15);
  return true;
}

// 16. Large Glossy Family-Size Stand-Up Doypack (Большой дой-пак для снеков 0.80л)
function drawPouchSealedSnackLarge(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const isOpen = Boolean(item?.isOpen || item?.fluidStorage?.attributes?.isOpened);
  const hw = 7.2;
  const hh = 8.4;
  const baseTint = item?.containerTintColor || '#b91c1c';
  const bandCol = item?.labelColor || '#0f172a';

  drawShadow(ctx, hw + 1.0, 3.4, hh + 0.4, isOpen ? 0.22 : 0.28);

  // Flared stand-up gusset silhouette
  const traceBody = () => {
    ctx.beginPath();
    if (!isOpen) {
      ctx.moveTo(-hw + 0.5, -hh);
      ctx.lineTo(hw - 0.5, -hh);
      ctx.lineTo(hw, hh - 1.5);
      ctx.quadraticCurveTo(hw, hh, hw - 1.4, hh);
      ctx.lineTo(-hw + 1.4, hh);
      ctx.quadraticCurveTo(-hw, hh, -hw, hh - 1.5);
      ctx.closePath();
    } else {
      ctx.moveTo(-hw + 1.4, hh);
      ctx.lineTo(-hw, hh - 1.5);
      ctx.lineTo(-hw + 0.4, -hh + 2.8);
      ctx.lineTo(-3.2, -hh + 4.3);
      ctx.lineTo(0.2, -hh + 2.3);
      ctx.lineTo(3.4, -hh + 4.4);
      ctx.lineTo(hw - 0.4, -hh + 2.7);
      ctx.lineTo(hw, hh - 1.5);
      ctx.quadraticCurveTo(hw, hh, hw - 1.4, hh);
      ctx.closePath();
    }
  };

  const pGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
  pGrad.addColorStop(0.0, '#ffffff');
  pGrad.addColorStop(0.22, baseTint);
  pGrad.addColorStop(0.84, baseTint);
  pGrad.addColorStop(1.0, '#1e293b');
  ctx.fillStyle = pGrad;
  traceBody();
  ctx.fill();

  ctx.save();
  traceBody();
  ctx.clip();
  // Bold diagonal modern brand sash
  ctx.fillStyle = bandCol;
  ctx.beginPath();
  ctx.moveTo(-hw, -hh + 2.6);
  ctx.lineTo(hw, -hh + 1.2);
  ctx.lineTo(hw, -hh + 4.4);
  ctx.lineTo(-hw, -hh + 5.8);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#facc15';
  ctx.fillRect(-hw, hh - 2.6, hw * 2, 0.75);
  drawPackagingMaterialFinishOverlay(ctx, -hw, -hh, hw * 2, hh * 2, 'glossy', 1.2);
  ctx.restore();

  if (!isOpen) {
    drawCrimpedSeal(ctx, -hw + 0.5, -hh, (hw - 0.5) * 2, 1.5, bandCol, true, 0.78);
    drawPackagingClosureDetail(ctx, -hw + 0.3, -hh + 2.1, (hw - 0.3) * 2, 'zip_lock');
  } else {
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.ellipse(0, -hh + 3.6, 4.8, 1.25, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 0.45;
    ctx.stroke();
  }

  drawPouchCrinkles(ctx, -hw + 0.8, -hh + 3.0, hw * 2 - 1.6, hh * 2 - 4.8, 53, 0.18);

  // Panoramic film window
  drawFilmWindow(
    ctx,
    () => {
      ctx.beginPath();
      ctx.ellipse(0, 1.0, 4.9, 3.6, 0, 0, Math.PI * 2);
    },
    () => {
      const validSnack = getValidContents(item, ['pouch_sealed_snack', 'pouch_torn_snack']);
      if (validSnack.length === 1) {
        drawItemModel2D(ctx, validSnack[0].itemId, 0, 1.0, 13.8, validSnack[0], true);
      } else if (validSnack.length > 1) {
        const slots: Array<[number, number, number]> =
          validSnack.length === 2
            ? [[-2.0, 0.9, 9.0], [2.0, 1.1, 9.0]]
            : [
                [-2.2, -0.2, 7.2],
                [2.2, -0.1, 7.2],
                [-1.9, 2.2, 7.2],
                [2.0, 2.1, 7.2],
                [0, 0.9, 7.4]
              ];
        for (let i = 0; i < Math.min(slots.length, validSnack.length); i++) {
          const inner = validSnack[i];
          const [sx, sy, ssz] = slots[i];
          drawItemModel2D(ctx, inner.itemId, sx, sy, ssz, inner, true);
        }
      }
    },
    'rgba(255, 255, 255, 0.68)',
    '#0f172a'
  );

  // Bottom gusset arch line + specular gloss + barcode
  ctx.strokeStyle = 'rgba(15, 23, 42, 0.32)';
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.moveTo(-hw + 1.2, hh - 1.5);
  ctx.quadraticCurveTo(0, hh - 2.3, hw - 1.2, hh - 1.5);
  ctx.stroke();

  drawGlossBand(ctx, -hw + 1.1, -hh + 2.2, 1.1, hh * 2 - 4.0, 0.34);
  drawMicroBarcode(ctx, 2.2, hh - 2.2, 3.6, 1.3);
  return true;
}

// 17. Compact Moisture-Resistant Detergent Carton (Малая коробка порошка 0.55л)
function drawDetergentBoxSmall(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const fs = item?.fluidStorage;
  const isOpen = Boolean(item?.isOpen || fs?.attributes?.isOpened);
  const hasFill = Boolean(fs && fs.liquidId && fs.currentMl > 0);
  const fillFrac = hasFill && fs ? Math.min(1, Math.max(0.16, fs.currentMl / (fs.maxMl || 550))) : 0;
  const primaryColor = fs?.attributes?.customColor || '#eff6ff';
  const brandColor = fs?.attributes?.secondaryColor || '#0284c7';
  const isEco = brandColor === '#65a30d';

  const bw = 9.6;
  const bh = 11.8;
  const bx = -bw / 2;
  const by = -bh / 2 + 0.4;

  drawShadow(ctx, 5.4, 2.1, 6.7, 0.23);

  // Open side pour spout flap if opened
  if (isOpen) {
    ctx.fillStyle = '#e2e8f0';
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 0.42;
    ctx.beginPath();
    ctx.moveTo(bx + bw * 0.66, by + 0.2);
    ctx.lineTo(bx + bw + 0.95, by - 1.2);
    ctx.lineTo(bx + bw + 0.2, by + 1.7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  const frontGrad = ctx.createLinearGradient(bx, by, bx + bw * 0.76, by + bh);
  frontGrad.addColorStop(0.0, isEco ? '#fefce8' : '#ffffff');
  frontGrad.addColorStop(1.0, isEco ? '#ecfccb' : '#dbeafe');
  ctx.fillStyle = frontGrad;
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 0.48;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 0.55);
  ctx.fill();
  ctx.stroke();

  // Matte laminated cardboard finish & side panel depth
  drawPackagingMaterialFinishOverlay(ctx, bx, by, bw, bh, 'matte', 0.55);
  ctx.fillStyle = brandColor;
  ctx.globalAlpha = 0.22;
  ctx.fillRect(bx + bw * 0.75, by + 0.2, bw * 0.24, bh - 0.4);
  ctx.globalAlpha = 1;

  // Bold slanted wave banner
  ctx.fillStyle = brandColor;
  ctx.beginPath();
  ctx.moveTo(bx + 0.2, by + 0.2);
  ctx.lineTo(bx + bw * 0.75, by + 0.2);
  ctx.lineTo(bx + bw * 0.75, by + 3.4);
  ctx.quadraticCurveTo(bx + bw * 0.35, by + 4.2, bx + 0.2, by + 3.5);
  ctx.closePath();
  ctx.fill();

  // Brand typography strips
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(bx + 0.8, by + 1.15, bw * 0.5, 0.72);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.fillRect(bx + 0.8, by + 2.15, bw * 0.35, 0.45);

  // Washing drum swirl emblem + active enzyme granule window
  const cx = bx + bw * 0.38;
  const cy = by + 6.7;
  ctx.fillStyle = brandColor;
  ctx.beginPath();
  ctx.arc(cx, cy, 2.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = hasFill ? primaryColor : '#334155';
  ctx.beginPath();
  ctx.arc(cx, cy, 1.55, 0, Math.PI * 2);
  ctx.fill();

  if (hasFill) {
    for (const [dx, dy, col] of [
      [-0.55, 0.25, brandColor],
      [0.45, 0.45, '#38bdf8'],
      [0.0, -0.45, brandColor]
    ] as Array<[number, number, string]>) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(cx + dx, cy + dy, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Side fill-level gauge strip
  ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
  ctx.fillRect(bx + bw * 0.82, by + 2.0, 0.9, 7.2);
  if (hasFill) {
    const fh = 7.2 * fillFrac;
    ctx.fillStyle = primaryColor;
    ctx.fillRect(bx + bw * 0.82, by + 9.2 - fh, 0.9, fh);
  }

  // Perforated tuck-flap score on side
  drawPackagingClosureDetail(ctx, bx + bw * 0.76, by + 1.2, bw * 0.22, 'tuck_flap');
  drawMicroBarcode(ctx, bx + 0.8, by + bh - 1.85, 3.2, 1.1);
  return true;
}

// 18. Foil Pill Blister Pack 6-Cell (Фольгированный блистер 6 ячеек)
function drawBlisterPack6(ctx: CanvasRenderingContext2D, item?: any): boolean {
  drawShadow(ctx, 5.8, 2.8, 6.2, 0.22);

  const hasContentsArray = Array.isArray(item?.contents);
  const isEmpty = hasContentsArray && item!.contents!.length === 0;
  const hw = 5.3;
  const hh = 5.7;

  // Die-cut rounded clinical aluminum-foil backing card
  const bGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
  bGrad.addColorStop(0.0, '#ffffff');
  bGrad.addColorStop(0.45, item?.containerTintColor || '#cbd5e1');
  bGrad.addColorStop(1.0, '#94a3b8');
  ctx.fillStyle = bGrad;
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 0.48;
  ctx.beginPath();
  ctx.roundRect(-hw, -hh, hw * 2, hh * 2, 1.0);
  ctx.fill();
  ctx.stroke();

  // Foil diagonal micro-hatch texture
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(-hw, -hh, hw * 2, hh * 2, 1.0);
  ctx.clip();
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.16)';
  ctx.lineWidth = 0.22;
  for (let y = -hh + 1.4; y <= hh - 1.0; y += 1.55) {
    ctx.beginPath();
    ctx.moveTo(-hw, y);
    ctx.lineTo(hw, y);
    ctx.stroke();
  }
  ctx.restore();

  // Clinical pharma top header strip + cross emblem
  const hdrCol = item?.labelColor || '#0284c7';
  ctx.fillStyle = hdrCol;
  ctx.beginPath();
  ctx.roundRect(-hw + 0.3, -hh + 0.3, hw * 2 - 0.6, 1.45, [0.7, 0.7, 0, 0]);
  ctx.fill();
  drawMedicalCross(ctx, -hw + 1.35, -hh + 1.02, 0.95, '#ffffff');
  ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
  ctx.fillRect(-2.6, -hh + 0.85, 5.8, 0.36);

  // 2x3 grid of raised PVC blister domes (6 cells)
  const validPills = hasContentsArray
    ? item!.contents!.filter((inner: any) => inner && inner.itemId && !inner.itemId.startsWith('blister_pack'))
    : [];
  const remCount = isEmpty ? 0 : hasContentsArray ? Math.min(6, validPills.length) : 6;

  let idx = 0;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 2; c++) {
      const px = c === 0 ? -2.2 : 2.2;
      const py = -2.2 + r * 2.8;
      if (idx < remCount) {
        const inner = validPills[idx];
        const innerId = inner?.itemId || '';

        // Raised PVC dome shadow
        ctx.fillStyle = 'rgba(15, 23, 42, 0.22)';
        ctx.beginPath();
        ctx.ellipse(px + 0.22, py + 0.28, 1.68, 1.12, 0, 0, Math.PI * 2);
        ctx.fill();

        if (innerId.includes('patch')) {
          ctx.fillStyle = '#fde68a';
          ctx.beginPath();
          ctx.roundRect(px - 1.5, py - 0.82, 3.0, 1.64, 0.45);
          ctx.fill();
          ctx.fillStyle = '#f8fafc';
          ctx.fillRect(px - 0.6, py - 0.5, 1.2, 1.0);
        } else if (
          !innerId ||
          innerId.includes('pill_') ||
          innerId === 'painkillers' ||
          innerId === 'antipyretic' ||
          innerId === 'activated_charcoal' ||
          innerId === 'vitamins'
        ) {
          const slotColor = innerId.includes('charcoal')
            ? '#18181b'
            : innerId.includes('vitamin')
            ? '#f59e0b'
            : innerId.includes('antipyretic')
            ? '#38bdf8'
            : innerId.includes('painkiller')
            ? '#ef4444'
            : item?.labelColor || '#f8fafc';
          drawLitEllipse(ctx, px, py, 1.5, 0.96, 0, '#ffffff', slotColor, '#94a3b8', undefined, 0.28);
        } else {
          drawItemModel2D(ctx, innerId, px, py, 3.5, inner, true);
        }

        // PVC dome glossy specular arc
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.lineWidth = 0.34;
        ctx.beginPath();
        ctx.ellipse(px - 0.35, py - 0.28, 0.88, 0.44, -0.2, Math.PI, Math.PI * 2);
        ctx.stroke();
      } else {
        // Punctured foil cavity
        ctx.fillStyle = '#334155';
        ctx.beginPath();
        ctx.ellipse(px, py, 1.48, 0.95, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath();
        ctx.moveTo(px + 0.1, py);
        ctx.lineTo(px + 1.48, py - 0.55);
        ctx.lineTo(px + 1.1, py + 0.85);
        ctx.closePath();
        ctx.fill();
      }
      idx++;
    }
  }

  const isBlisterOpen = Boolean(item?.isOpen || item?.fluidStorage?.attributes?.isOpened || (!isEmpty && remCount < 6));
  if (isBlisterOpen) {
    drawPackagingClosureDetail(ctx, -hw + 0.3, -hh + 0.3, hw * 2 - 0.6, 'peel_foil');
  }
  return true;
}

// 19. Compact Folded Takeout Snack Box (Малая коробочка снек-бокс 0.25л)
function drawTakeoutBoxMini(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const isOpen = Boolean(item?.isOpen || item?.fluidStorage?.attributes?.isOpened);
  drawShadow(ctx, 5.6, 2.8, 6.2, 0.24);

  const baseHex = item?.containerTintColor || '#d6b282';
  const traceBox = () => {
    ctx.beginPath();
    ctx.moveTo(-5.4, -4.1);
    ctx.lineTo(5.4, -4.1);
    ctx.lineTo(4.2, 5.5);
    ctx.lineTo(-4.2, 5.5);
    ctx.closePath();
  };

  const bGrad = ctx.createLinearGradient(-5.4, -4.1, 5.4, 5.5);
  bGrad.addColorStop(0.0, '#ebd3ad');
  bGrad.addColorStop(0.55, baseHex);
  bGrad.addColorStop(1.0, '#9a7144');
  ctx.fillStyle = bGrad;
  traceBox();
  ctx.fill();

  ctx.save();
  traceBox();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -5.4, -4.1, 10.8, 9.6, 'kraft', 0.4);
  ctx.restore();

  // Origami fold pleats
  ctx.strokeStyle = 'rgba(69, 26, 3, 0.32)';
  ctx.lineWidth = 0.42;
  ctx.beginPath();
  ctx.moveTo(-5.4, -4.1); ctx.lineTo(-3.6, 5.5);
  ctx.moveTo(5.4, -4.1); ctx.lineTo(3.6, 5.5);
  ctx.stroke();

  // Modern red/gold stripe belly label
  drawStudioLabelPanel(ctx, -3.5, -1.6, 7.0, 5.2, {
    paperColor: '#fffbeb',
    bandColor: item?.labelColor || '#dc2626',
    accentColor: '#f59e0b',
    inkColor: '#450a0a',
    goldFoil: false,
    hasBarcode: true,
    emblem: 'diamond',
    cylindrical: false
  });

  if (isOpen) {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-4.4, -4.1, 8.8, 1.7, 0.4);
    ctx.fill();
    const validSnack = getValidContents(item, ['takeout_box']);
    if (validSnack.length > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(-4.5, -7.2, 9.0, 3.8);
      ctx.clip();
      const slots: Array<[number, number, number]> =
        validSnack.length === 1
          ? [[0, -4.2, 5.8]]
          : [
              [-2.0, -4.1, 4.6],
              [0, -4.5, 4.8],
              [2.0, -4.1, 4.6]
            ];
      for (let i = 0; i < Math.min(slots.length, validSnack.length); i++) {
        const inner = validSnack[i];
        const [wx, wy, wsz] = slots[i];
        drawItemModel2D(ctx, inner.itemId, wx, wy, wsz, inner, true);
      }
      ctx.restore();
    }
  } else {
    // Interlocking folded pagoda top flaps
    ctx.fillStyle = '#e7cda4';
    ctx.beginPath();
    ctx.moveTo(-5.4, -4.1);
    ctx.lineTo(0, -5.3);
    ctx.lineTo(5.4, -4.1);
    ctx.closePath();
    ctx.fill();
    drawPackagingClosureDetail(ctx, -5.0, -4.3, 10.0, 'pagoda_lock');
  }
  return true;
}

// 20. Square Apothecary Amber Glass Bottle (Стеклянный флакон 120мл)
function drawBottleGlass100(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const isOpen = Boolean(item?.isOpen || item?.fluidStorage?.attributes?.isOpened);
  const vis = resolveContainerVisualAttributes(
    'bottle_glass_100',
    item?.fluidStorage?.liquidId,
    item?.fluidStorage?.attributes,
    item?.originalCatalogId,
    item?.containerVisuals || item?.fluidStorage?.containerVisuals
  );
  const { materialRgb, labelRgb, labelAccentRgb, capRgb } = vis;

  const hw = 4.2;
  const hnw = 1.6;
  const neckTopY = -6.7;
  const shoulderTopY = -4.7;
  const bodyTopY = -3.1;
  const botY = 6.6;

  drawShadow(ctx, hw + 1.0, 2.2, botY + 0.6, 0.24);

  const traceBottle = () => {
    ctx.beginPath();
    ctx.moveTo(-hnw, neckTopY);
    ctx.lineTo(hnw, neckTopY);
    ctx.lineTo(hnw, shoulderTopY);
    ctx.lineTo(hw, bodyTopY);
    ctx.lineTo(hw, botY - 0.5);
    ctx.quadraticCurveTo(hw, botY + 0.3, hw - 0.8, botY + 0.3);
    ctx.lineTo(-hw + 0.8, botY + 0.3);
    ctx.quadraticCurveTo(-hw, botY + 0.3, -hw, botY - 0.5);
    ctx.lineTo(-hw, bodyTopY);
    ctx.lineTo(-hnw, shoulderTopY);
    ctx.closePath();
  };

  // Rich amber apothecary glass body
  const glassGrad = ctx.createLinearGradient(-hw, neckTopY, hw, botY);
  glassGrad.addColorStop(0.0, rgbTupleToCss(shiftRgbTuple(materialRgb, 34), 0.88));
  glassGrad.addColorStop(0.38, rgbTupleToCss(materialRgb, 0.78));
  glassGrad.addColorStop(0.78, rgbTupleToCss(shiftRgbTuple(materialRgb, -24), 0.88));
  glassGrad.addColorStop(1.0, rgbTupleToCss(shiftRgbTuple(materialRgb, -52), 0.94));
  ctx.fillStyle = glassGrad;
  traceBottle();
  ctx.fill();

  // Dynamic liquid fill inside glass
  const fs = item?.fluidStorage;
  const maxCap = fs?.maxMl || fs?.capacityMl || 120;
  if (fs && fs.currentMl > 0) {
    const fillFrac = Math.min(1, fs.currentMl / maxCap);
    const fluidH = (botY - shoulderTopY - 0.8) * fillFrac;
    const fluidTop = botY - fluidH - 0.4;
    const liqDef = fs.liquidId ? LIQUID_REGISTRY[fs.liquidId as LiquidId] : undefined;
    const fluidColor = fs.attributes?.customColor || liqDef?.color || '#78350f';

    ctx.save();
    traceBottle();
    ctx.clip();
    ctx.fillStyle = fluidColor;
    ctx.globalAlpha = 0.75;
    ctx.fillRect(-hw - 1, fluidTop, hw * 2 + 2, fluidH + 1.0);
    ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.fillRect(-hw - 1, fluidTop, hw * 2 + 2, 0.38);
    ctx.restore();
  }

  // Thick refractive square glass chamfers & base punt
  ctx.strokeStyle = rgbTupleToCss(shiftRgbTuple(materialRgb, 48), 0.58);
  ctx.lineWidth = 0.48;
  ctx.beginPath();
  ctx.moveTo(-hw + 0.95, bodyTopY + 0.1);
  ctx.lineTo(-hw + 0.95, botY - 0.5);
  ctx.moveTo(hw - 0.95, bodyTopY + 0.1);
  ctx.lineTo(hw - 0.95, botY - 0.5);
  ctx.stroke();

  ctx.fillStyle = rgbTupleToCss(shiftRgbTuple(materialRgb, -45), 0.68);
  ctx.fillRect(-hw + 0.6, botY - 0.85, hw * 2 - 1.2, 0.95);

  // Botanical apothecary paper label
  const availH = botY - bodyTopY - 0.6;
  const lblH = Math.max(4.4, availH * 0.6);
  const lblY = bodyTopY + (availH - lblH) * 0.45;
  drawStudioLabelPanel(ctx, -hw + 0.7, lblY, hw * 2 - 1.4, lblH, {
    paperColor: labelRgb ? rgbTupleToCss(labelRgb) : '#fef3c7',
    bandColor: labelAccentRgb ? rgbTupleToCss(labelAccentRgb) : '#16a34a',
    accentColor: '#ca8a04',
    inkColor: '#1e293b',
    goldFoil: true,
    hasBarcode: false,
    emblem: 'leaf',
    cylindrical: false
  });

  // Crisp square Fresnel specular reflection
  drawGlossBand(ctx, -hw + 0.85, bodyTopY + 0.2, 0.95, botY - bodyTopY - 1.1, 0.44);

  ctx.strokeStyle = rgbTupleToCss(shiftRgbTuple(materialRgb, -60), 0.75);
  ctx.lineWidth = 0.42;
  traceBottle();
  ctx.stroke();

  // Knurled phenolic screw cap or open threaded glass rim
  const capCss = capRgb ? rgbTupleToCss(capRgb) : '#18181b';
  if (isOpen) {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(0, neckTopY, hnw * 0.85, 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rgbTupleToCss(shiftRgbTuple(materialRgb, 55), 0.9);
    ctx.lineWidth = 0.48;
    ctx.beginPath();
    ctx.ellipse(0, neckTopY, hnw + 0.15, 0.72, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    drawScrewCap(ctx, 0, neckTopY - 1.0, hnw * 2 + 0.7, 2.0, capCss, true);
  }
  return true;
}

// 21. Mini Dropper Squeeze Bottle (Мини-флакон капельница 60мл)
function drawBottlePlastic50(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const isOpen = Boolean(item?.isOpen || item?.fluidStorage?.attributes?.isOpened);
  const vis = resolveContainerVisualAttributes(
    'bottle_plastic_50',
    item?.fluidStorage?.liquidId,
    item?.fluidStorage?.attributes,
    item?.originalCatalogId,
    item?.containerVisuals || item?.fluidStorage?.containerVisuals
  );
  const { materialRgb, labelRgb, labelAccentRgb, capRgb } = vis;

  const hw = 3.4;
  const hnw = 1.35;
  const neckTopY = -4.2;
  const bodyTopY = -2.2;
  const botY = 6.2;

  drawShadow(ctx, hw + 0.8, 2.0, botY + 0.6, 0.22);

  const traceBody = () => {
    ctx.beginPath();
    ctx.moveTo(-hnw, neckTopY);
    ctx.lineTo(hnw, neckTopY);
    ctx.quadraticCurveTo(hw, neckTopY + 1.0, hw, bodyTopY);
    ctx.lineTo(hw, botY - 0.7);
    ctx.quadraticCurveTo(hw, botY + 0.3, hw - 0.8, botY + 0.3);
    ctx.lineTo(-hw + 0.8, botY + 0.3);
    ctx.quadraticCurveTo(-hw, botY + 0.3, -hw, botY - 0.7);
    ctx.lineTo(-hw, bodyTopY);
    ctx.quadraticCurveTo(-hw, neckTopY + 1.0, -hnw, neckTopY);
    ctx.closePath();
  };

  // Translucent frosted LDPE squeeze bottle body
  const bGrad = ctx.createLinearGradient(-hw, neckTopY, hw, botY);
  bGrad.addColorStop(0.0, '#ffffff');
  bGrad.addColorStop(0.45, rgbTupleToCss(materialRgb, 0.92));
  bGrad.addColorStop(1.0, rgbTupleToCss(shiftRgbTuple(materialRgb, -35), 0.96));
  ctx.fillStyle = bGrad;
  traceBody();
  ctx.fill();

  // Subtle internal antiseptic / essential oil fill visible through semi-translucent LDPE
  const fs = item?.fluidStorage;
  const maxCap = fs?.maxMl || fs?.capacityMl || 60;
  if (fs && fs.currentMl > 0) {
    const fillFrac = Math.min(1, fs.currentMl / maxCap);
    const fluidH = (botY - bodyTopY - 0.4) * fillFrac;
    const fluidTop = botY - fluidH - 0.2;
    const liqDef = fs.liquidId ? LIQUID_REGISTRY[fs.liquidId as LiquidId] : undefined;
    const fluidColor = fs.attributes?.customColor || liqDef?.color || '#10b981';

    ctx.save();
    traceBody();
    ctx.clip();
    ctx.fillStyle = fluidColor;
    ctx.globalAlpha = 0.45;
    ctx.fillRect(-hw - 1, fluidTop, hw * 2 + 2, fluidH + 0.8);
    ctx.globalAlpha = 1;
    ctx.restore();
  }

  // Clinical pharma wrap-around label
  const liqDef = fs?.liquidId ? LIQUID_REGISTRY[fs.liquidId as LiquidId] : undefined;
  const bandHex =
    fs?.attributes?.customColor ||
    (labelRgb && fs?.liquidId ? rgbTupleToCss(labelRgb) : undefined) ||
    liqDef?.color ||
    (labelAccentRgb ? rgbTupleToCss(labelAccentRgb) : '#10b981');
  const paperHex = '#ffffff';
  drawStudioLabelPanel(ctx, -hw + 0.45, -1.0, hw * 2 - 0.9, 5.2, {
    paperColor: paperHex,
    bandColor: bandHex,
    accentColor: '#0284c7',
    inkColor: '#0f172a',
    goldFoil: false,
    hasBarcode: false,
    emblem: 'none',
    cylindrical: true
  });
  // Tiny droplet / medical indicator on label
  ctx.fillStyle = bandHex;
  ctx.beginPath();
  ctx.moveTo(0, 1.1);
  ctx.bezierCurveTo(0.85, 2.25, 0.78, 3.0, 0, 3.0);
  ctx.bezierCurveTo(-0.78, 3.0, -0.85, 2.25, 0, 1.1);
  ctx.fill();

  drawGlossBand(ctx, -hw + 0.75, bodyTopY, 0.78, botY - bodyTopY - 0.7, 0.42);
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.62)';
  ctx.lineWidth = 0.42;
  traceBody();
  ctx.stroke();

  // Dropper nozzle & fluted cap
  const capHex = capRgb
    ? `#${capRgb.map(c => Math.max(0, Math.min(255, c)).toString(16).padStart(2, '0')).join('')}`
    : '#f8fafc';

  if (isOpen) {
    // Exposed precision translucent dropper tip + tamper ring
    ctx.fillStyle = capHex;
    ctx.beginPath();
    ctx.roundRect(-hnw - 0.25, neckTopY - 0.4, hnw * 2 + 0.5, 0.9, 0.25);
    ctx.fill();

    ctx.fillStyle = 'rgba(241, 245, 249, 0.92)';
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 0.3;
    ctx.beginPath();
    ctx.moveTo(-0.85, neckTopY - 0.4);
    ctx.lineTo(-0.32, neckTopY - 2.65);
    ctx.lineTo(0.32, neckTopY - 2.65);
    ctx.lineTo(0.85, neckTopY - 0.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Ribbed tamper-evident screw dropper cap
    drawPackagingClosureDetail(ctx, -hnw - 0.25, neckTopY - 0.35, hnw * 2 + 0.5, 'dropper_cap', capHex);
  }
  return true;
}

// 22. Mini Heat-Sealed Kraft/Foil Spice Sachet (Мини-пакетик специй 60мл)
function drawPackageSachetMini(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const fs = item?.fluidStorage;
  const sLiqId = fs?.liquidId;
  const liqDef = sLiqId ? LIQUID_REGISTRY[sLiqId as LiquidId] : undefined;
  const customC = fs?.attributes?.customColor || liqDef?.color || '#b45309';
  const bandCol = fs?.attributes?.secondaryColor || customC;
  const isOpen = Boolean(item?.isOpen || fs?.attributes?.isOpened);

  const hw = 4.1;
  const hh = 4.6;
  drawShadow(ctx, hw + 0.5, 2.0, hh + 1.0, 0.2);

  // Natural kraft-paper spice pouch silhouette
  const traceSachet = () => {
    ctx.beginPath();
    if (!isOpen) {
      ctx.roundRect(-hw, -hh, hw * 2, hh * 2, 0.65);
    } else {
      ctx.moveTo(-hw, hh);
      ctx.lineTo(-hw, -hh + 1.3);
      ctx.lineTo(-1.8, -hh + 2.1);
      ctx.lineTo(0.1, -hh + 1.0);
      ctx.lineTo(2.0, -hh + 2.0);
      ctx.lineTo(hw, -hh + 1.2);
      ctx.lineTo(hw, hh);
      ctx.closePath();
    }
  };

  const paperGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
  paperGrad.addColorStop(0.0, '#fbf5e8');
  paperGrad.addColorStop(0.55, '#ead8b8');
  paperGrad.addColorStop(1.0, '#cbb082');
  ctx.fillStyle = paperGrad;
  traceSachet();
  ctx.fill();

  ctx.save();
  traceSachet();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -hw, -hh, hw * 2, hh * 2, 'kraft', 0.65);
  ctx.restore();

  // 4-sided crimped heat-seal edges
  drawCrimpedSeal(ctx, -hw, hh - 1.15, hw * 2, 1.15, '#d6c19e', true, 0.62);
  if (isOpen) {
    ctx.fillStyle = '#1c1917';
    ctx.beginPath();
    ctx.ellipse(0, -hh + 1.75, 2.7, 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
    if (fs && fs.currentMl > 0) {
      ctx.fillStyle = customC;
      ctx.beginPath();
      ctx.ellipse(0, -hh + 1.82, 1.85, 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    drawCrimpedSeal(ctx, -hw, -hh, hw * 2, 1.15, '#d6c19e', true, 0.62);
    // Tiny side tear notch
    ctx.fillStyle = 'rgba(15, 23, 42, 0.5)';
    ctx.beginPath();
    ctx.moveTo(-hw, -hh + 1.6);
    ctx.lineTo(-hw + 0.55, -hh + 1.85);
    ctx.lineTo(-hw, -hh + 2.1);
    ctx.closePath();
    ctx.fill();
  }

  // Botanical framed spice label badge
  drawPackagingLabelBadge(ctx, -3.15, -2.55, 6.3, 5.1, 'botanical', {
    paperColor: '#fffbeb',
    bandColor: bandCol,
    accentColor: '#15803d'
  });

  // Spice motif (leaf + granular mound accent)
  ctx.fillStyle = bandCol;
  ctx.beginPath();
  ctx.arc(0, 0.55, 1.05, 0, Math.PI * 2);
  ctx.fill();
  drawBotanicalLeaf(ctx, 0.75, -0.25, 1.35, 0.56, -0.45, '#22c55e', '#15803d');

  drawPouchCrinkles(ctx, -hw + 0.5, -hh + 1.2, hw * 2 - 1.0, hh * 2 - 2.4, 33, 0.2);
  ctx.strokeStyle = 'rgba(120, 53, 15, 0.42)';
  ctx.lineWidth = 0.36;
  traceSachet();
  ctx.stroke();
  return true;
}

export function drawPackagingVariantItem(
  ctx: CanvasRenderingContext2D,
  itemId: string,
  item?: any
): boolean {
  switch (itemId) {
    case 'package_bag_xs':
      return drawPackageBagXs(ctx, item);
    case 'package_bag_mini':
      return drawPackageBagMini(ctx, item);
    case 'package_bag_small':
      return drawPackageBagSmall(ctx, item);
    case 'package_bag_large':
      return drawPackageBagLarge(ctx, item);
    case 'plastic_bag_small':
      return drawPlasticBagSmall(ctx, item);
    case 'plastic_bag_large':
      return drawPlasticBagLarge(ctx, item);
    case 'can_alu_500':
      return drawCanAlu500(ctx, item);
    case 'lukoshko_mini':
      return drawLukoshkoMini(ctx, item);
    case 'lukoshko_small':
      return drawLukoshkoSmall(ctx, item);
    case 'vacuum_pack_mini':
      return drawVacuumPackMini(ctx, item);
    case 'tray_sealed_food_mini':
      return drawTraySealedFoodMini(ctx, item);
    case 'tray_sealed_food_small':
      return drawTraySealedFoodSmall(ctx, item);
    case 'tray_sealed_food_large':
      return drawTraySealedFoodLarge(ctx, item);
    case 'pouch_sealed_snack_mini':
      return drawPouchSealedSnackMini(ctx, item);
    case 'pouch_sealed_snack_small':
      return drawPouchSealedSnackSmall(ctx, item);
    case 'pouch_sealed_snack_large':
      return drawPouchSealedSnackLarge(ctx, item);
    case 'detergent_box_small':
      return drawDetergentBoxSmall(ctx, item);
    case 'blister_pack_6':
      return drawBlisterPack6(ctx, item);
    case 'takeout_box_mini':
      return drawTakeoutBoxMini(ctx, item);
    case 'bottle_glass_100':
      return drawBottleGlass100(ctx, item);
    case 'bottle_plastic_50':
      return drawBottlePlastic50(ctx, item);
    case 'package_sachet_mini':
      return drawPackageSachetMini(ctx, item);
    default:
      return false;
  }
}
