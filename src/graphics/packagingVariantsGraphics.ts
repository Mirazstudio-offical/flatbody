/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// Ultra-detailed studio 2D canvas models for individual packaging sizes, containers, vials, cans, and baskets
import {
  drawShadow,
  drawGlossBand,
  drawLitEllipse,
  drawBotanicalLeaf,
  drawCrimpedSeal,
  drawPouchCrinkles,
  drawFilmWindow,
  drawMicroBarcode,
  drawScrewCap,
  drawMetalCanLid,
  applyCylinderLightingOverlay,
  drawPackagingMaterialFinishOverlay,
  drawPackagingClosureDetail,
  drawAdaptivePackagingLabel,
  resolvePackagingVisualSpec,
  drawMedicalCross,
  drawMicroLabelText,
  isColorLight,
  adjustHex,
  hexToRgba,
  hash01
} from './itemGraphicShared';
import { drawItemModel2D } from '../itemGraphic';
import {
  resolveContainerVisualAttributes,
  rgbTupleToCss,
  LIQUID_REGISTRY,
  LiquidId
} from '../liquidSystem';

const SIZE_RATIO: Record<'xs' | 'mini' | 'small' | 'medium' | 'large' | 'king', number> = {
  xs: 0.72,
  mini: 0.78,
  small: 0.9,
  medium: 1.0,
  large: 1.18,
  king: 1.28
};

function getRelativeSizeScale(
  size: string | undefined,
  defaultSize: 'xs' | 'mini' | 'small' | 'medium' | 'large' | 'king'
): number {
  const target = (size && size in SIZE_RATIO ? size : defaultSize) as keyof typeof SIZE_RATIO;
  return SIZE_RATIO[target] / SIZE_RATIO[defaultSize];
}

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
  const spec = resolvePackagingVisualSpec(item, {
    tint: '#f8fafc',
    accent: '#cbd5e1',
    labelColor: '#eab308',
    labelAccent: '#ca8a04',
    labelPaper: '#ffffff',
    labelStyle: 'deli_sticker',
    materialFinish: 'transparent',
    closureType: 'wire_twist',
    capColor: '#eab308',
    size: 'mini'
  });
  const isTranslucent = spec.materialFinish === 'transparent' || spec.materialFinish === 'frosted';
  const relScale = getRelativeSizeScale(spec.size, 'mini');

  ctx.save();
  ctx.scale(relScale, relScale);
  drawShadow(ctx, 4.6, 2.0, 6.2, 0.18);

  if (spec.shape === 'tshirt_carrier') {
    ctx.strokeStyle = hexToRgba(spec.tint, isTranslucent ? 0.85 : 0.98);
    ctx.lineWidth = 0.85;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-2.7, -4.8);
    ctx.quadraticCurveTo(-2.8, -7.2, -1.6, -7.2);
    ctx.quadraticCurveTo(-0.8, -7.2, -0.8, -4.8);
    ctx.moveTo(0.8, -4.8);
    ctx.quadraticCurveTo(0.8, -7.2, 1.6, -7.2);
    ctx.quadraticCurveTo(2.8, -7.2, 2.7, -4.8);
    ctx.stroke();
  } else if (!spec.isOpen && spec.closureType !== 'zip_lock' && spec.shape !== 'carton_box') {
    // Pinched neck tuft above closure tie
    ctx.fillStyle = hexToRgba(spec.tint, isTranslucent ? 0.8 : 0.95);
    ctx.strokeStyle = hexToRgba(spec.accent, 0.75);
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
  }

  const traceBody = () => {
    ctx.beginPath();
    if (spec.shape === 'carton_box') {
      ctx.roundRect(-3.8, -4.9, 7.6, 10.4, 0.45);
    } else if (spec.isOpen || spec.shape === 'tshirt_carrier' || spec.shape === 'doypack') {
      ctx.moveTo(-3.7, -4.9);
      ctx.lineTo(3.7, -4.9);
      ctx.lineTo(4.1, 4.4);
      ctx.quadraticCurveTo(4.1, 5.4, 3.0, 5.5);
      ctx.lineTo(-3.0, 5.5);
      ctx.quadraticCurveTo(-4.1, 5.4, -4.1, 4.4);
      ctx.closePath();
    } else {
      ctx.moveTo(-1.4, -4.9);
      ctx.quadraticCurveTo(-3.6, -4.5, -3.9, -2.5);
      ctx.lineTo(-4.1, 4.4);
      ctx.quadraticCurveTo(-4.1, 5.4, -3.0, 5.5);
      ctx.lineTo(3.0, 5.5);
      ctx.quadraticCurveTo(4.1, 5.4, 4.1, 4.4);
      ctx.lineTo(3.9, -2.5);
      ctx.quadraticCurveTo(3.6, -4.5, 1.4, -4.9);
      ctx.closePath();
    }
  };

  const bagGrad = ctx.createLinearGradient(-4.1, -4.9, 4.1, 5.5);
  bagGrad.addColorStop(0.0, hexToRgba(spec.tint, isTranslucent ? 0.68 : 0.96));
  bagGrad.addColorStop(0.45, hexToRgba(spec.accent, isTranslucent ? 0.34 : 0.88));
  bagGrad.addColorStop(1.0, hexToRgba(adjustHex(spec.tint, -0.32), isTranslucent ? 0.56 : 0.96));
  ctx.fillStyle = bagGrad;
  traceBody();
  ctx.fill();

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

  ctx.save();
  traceBody();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -4.1, -4.9, 8.2, 10.4, spec.materialFinish, 1.2);
  drawPouchCrinkles(ctx, -3.6, -4.2, 7.2, 8.8, 11, 0.24);
  if (!spec.isOpen) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 0.28;
    ctx.beginPath();
    ctx.moveTo(-0.4, -4.7); ctx.lineTo(-2.2, -1.5);
    ctx.moveTo(0.4, -4.7); ctx.lineTo(2.3, -1.3);
    ctx.moveTo(0, -4.7); ctx.lineTo(0.2, -0.8);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255, 255, 255, 0.34)';
  ctx.fillRect(-4.1, 4.7, 8.2, 0.8);
  ctx.restore();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 0.42;
  traceBody();
  ctx.stroke();

  if (spec.isOpen) {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(0, -4.9, 3.3, 0.72, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    drawPackagingClosureDetail(ctx, -1.6, -4.95, 3.2, spec.closureType, spec.capColor);
  }

  drawAdaptivePackagingLabel(ctx, -0.3, 1.3, 3.8, 2.7, spec, {
    hasBarcode: false,
    goldFoil: false
  });
  drawGlossBand(ctx, -3.3, -3.8, 0.75, 7.8, 0.38);
  ctx.restore();
  return true;
}

// 2. Compact Polyethylene Food Bag Mini (Фасовочный пакет Мини 0.65л)
function drawPackageBagMini(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const spec = resolvePackagingVisualSpec(item, {
    tint: '#f8fafc',
    accent: '#e0f2fe',
    labelColor: '#0284c7',
    labelAccent: '#38bdf8',
    labelPaper: '#f8fafc',
    labelStyle: 'classic_crest',
    materialFinish: 'transparent',
    closureType: 'wire_twist',
    capColor: '#38bdf8',
    size: 'mini'
  });
  const isTranslucent = spec.materialFinish === 'transparent' || spec.materialFinish === 'frosted';
  const relScale = getRelativeSizeScale(spec.size, 'mini');

  ctx.save();
  ctx.scale(relScale, relScale);
  drawShadow(ctx, 5.4, 2.3, 7.0, 0.19);

  if (spec.shape === 'tshirt_carrier') {
    ctx.strokeStyle = hexToRgba(spec.tint, isTranslucent ? 0.86 : 0.98);
    ctx.lineWidth = 0.95;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-3.2, -5.5);
    ctx.quadraticCurveTo(-3.3, -8.2, -1.9, -8.2);
    ctx.quadraticCurveTo(-1.0, -8.2, -1.0, -5.5);
    ctx.moveTo(1.0, -5.5);
    ctx.quadraticCurveTo(1.0, -8.2, 1.9, -8.2);
    ctx.quadraticCurveTo(3.3, -8.2, 3.2, -5.5);
    ctx.stroke();
  } else if (!spec.isOpen && spec.closureType !== 'zip_lock' && spec.shape !== 'carton_box') {
    ctx.fillStyle = hexToRgba(spec.tint, isTranslucent ? 0.82 : 0.96);
    ctx.strokeStyle = hexToRgba(spec.accent, 0.8);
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
  }

  const traceBody = () => {
    ctx.beginPath();
    if (spec.shape === 'carton_box') {
      ctx.roundRect(-4.6, -5.6, 9.2, 12.1, 0.5);
    } else if (spec.isOpen || spec.shape === 'tshirt_carrier' || spec.shape === 'doypack') {
      ctx.moveTo(-4.4, -5.6);
      ctx.lineTo(4.4, -5.6);
      ctx.lineTo(4.9, 5.2);
      ctx.quadraticCurveTo(4.9, 6.4, 3.5, 6.5);
      ctx.lineTo(-3.5, 6.5);
      ctx.quadraticCurveTo(-4.9, 6.4, -4.9, 5.2);
      ctx.closePath();
    } else {
      ctx.moveTo(-1.6, -5.6);
      ctx.quadraticCurveTo(-4.4, -5.1, -4.7, -2.8);
      ctx.lineTo(-4.9, 5.2);
      ctx.quadraticCurveTo(-4.9, 6.4, -3.5, 6.5);
      ctx.lineTo(3.5, 6.5);
      ctx.quadraticCurveTo(4.9, 6.4, 4.9, 5.2);
      ctx.lineTo(4.7, -2.8);
      ctx.quadraticCurveTo(4.4, -5.1, 1.6, -5.6);
      ctx.closePath();
    }
  };

  const bagGrad = ctx.createLinearGradient(-4.9, -5.6, 4.9, 6.5);
  bagGrad.addColorStop(0.0, hexToRgba(spec.tint, isTranslucent ? 0.66 : 0.95));
  bagGrad.addColorStop(0.38, hexToRgba(spec.accent, isTranslucent ? 0.36 : 0.88));
  bagGrad.addColorStop(0.75, hexToRgba(spec.tint, isTranslucent ? 0.42 : 0.92));
  bagGrad.addColorStop(1.0, hexToRgba(adjustHex(spec.tint, -0.32), isTranslucent ? 0.56 : 0.96));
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

  ctx.save();
  traceBody();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -4.9, -5.6, 9.8, 12.1, spec.materialFinish, 1.4);
  drawPouchCrinkles(ctx, -4.3, -4.8, 8.6, 10.6, 17, 0.26);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
  ctx.lineWidth = 0.32;
  ctx.beginPath();
  ctx.moveTo(-4.8, 4.4); ctx.lineTo(-2.7, 6.4);
  ctx.moveTo(4.8, 4.4); ctx.lineTo(2.7, 6.4);
  if (!spec.isOpen) {
    ctx.moveTo(-0.5, -5.3); ctx.lineTo(-2.6, -1.4);
    ctx.moveTo(0.5, -5.3); ctx.lineTo(2.7, -1.2);
    ctx.moveTo(0.0, -5.3); ctx.lineTo(-0.2, -0.4);
  }
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.82)';
  ctx.lineWidth = 0.45;
  traceBody();
  ctx.stroke();

  if (spec.isOpen) {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(0, -5.6, 3.9, 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    drawPackagingClosureDetail(ctx, -1.9, -5.65, 3.8, spec.closureType, spec.capColor);
  }

  drawAdaptivePackagingLabel(ctx, -3.5, 1.1, 7.0, 3.4, spec, {
    hasBarcode: true,
    emblem: 'none',
    goldFoil: false
  });
  drawGlossBand(ctx, -3.8, -4.2, 0.88, 9.2, 0.4);
  ctx.restore();
  return true;
}

// 3. Small Heavy-Duty Gusseted Food Bag (Малый фасовочный пакет 1.25л)
function drawPackageBagSmall(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const spec = resolvePackagingVisualSpec(item, {
    tint: '#f8fafc',
    accent: '#dcfce7',
    labelColor: '#16a34a',
    labelAccent: '#22c55e',
    labelPaper: '#f8fafc',
    labelStyle: 'classic_crest',
    materialFinish: 'transparent',
    closureType: 'wire_twist',
    capColor: '#22c55e',
    size: 'small'
  });
  const isTranslucent = spec.materialFinish === 'transparent' || spec.materialFinish === 'frosted';
  const relScale = getRelativeSizeScale(spec.size, 'small');

  ctx.save();
  ctx.scale(relScale, relScale);
  drawShadow(ctx, 6.0, 2.6, 7.6, 0.2);

  if (spec.shape === 'tshirt_carrier') {
    ctx.strokeStyle = hexToRgba(spec.tint, isTranslucent ? 0.86 : 0.98);
    ctx.lineWidth = 1.05;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-3.6, -6.1);
    ctx.quadraticCurveTo(-3.7, -8.9, -2.2, -8.9);
    ctx.quadraticCurveTo(-1.2, -8.9, -1.2, -6.1);
    ctx.moveTo(1.2, -6.1);
    ctx.quadraticCurveTo(1.2, -8.9, 2.2, -8.9);
    ctx.quadraticCurveTo(3.7, -8.9, 3.6, -6.1);
    ctx.stroke();
  } else if (!spec.isOpen && spec.closureType !== 'zip_lock' && spec.shape !== 'carton_box') {
    ctx.fillStyle = hexToRgba(spec.tint, isTranslucent ? 0.82 : 0.96);
    ctx.strokeStyle = hexToRgba(spec.accent, 0.8);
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
  }

  const traceBody = () => {
    ctx.beginPath();
    if (spec.shape === 'carton_box') {
      ctx.roundRect(-5.0, -6.2, 10.0, 13.4, 0.55);
    } else if (spec.isOpen || spec.shape === 'tshirt_carrier' || spec.shape === 'doypack') {
      ctx.moveTo(-4.8, -6.2);
      ctx.lineTo(4.8, -6.2);
      ctx.lineTo(5.4, 5.8);
      ctx.quadraticCurveTo(5.4, 7.1, 4.0, 7.2);
      ctx.lineTo(-4.0, 7.2);
      ctx.quadraticCurveTo(-5.4, 7.1, -5.4, 5.8);
      ctx.closePath();
    } else {
      ctx.moveTo(-1.8, -6.2);
      ctx.quadraticCurveTo(-5.0, -5.7, -5.2, -3.0);
      ctx.lineTo(-5.4, 5.8);
      ctx.quadraticCurveTo(-5.4, 7.1, -4.0, 7.2);
      ctx.lineTo(4.0, 7.2);
      ctx.quadraticCurveTo(5.4, 7.1, 5.4, 5.8);
      ctx.lineTo(5.2, -3.0);
      ctx.quadraticCurveTo(5.0, -5.7, 1.8, -6.2);
      ctx.closePath();
    }
  };

  const bagGrad = ctx.createLinearGradient(-5.4, -6.2, 5.4, 7.2);
  bagGrad.addColorStop(0.0, hexToRgba(spec.tint, isTranslucent ? 0.65 : 0.95));
  bagGrad.addColorStop(0.45, hexToRgba(spec.accent, isTranslucent ? 0.32 : 0.88));
  bagGrad.addColorStop(1.0, hexToRgba(adjustHex(spec.tint, -0.32), isTranslucent ? 0.56 : 0.96));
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

  ctx.save();
  traceBody();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -5.4, -6.2, 10.8, 13.4, spec.materialFinish, 1.5);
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

  if (spec.isOpen) {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(0, -6.2, 4.3, 0.9, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    drawPackagingClosureDetail(ctx, -2.1, -6.2, 4.2, spec.closureType, spec.capColor);
  }

  drawAdaptivePackagingLabel(ctx, -4.0, 1.4, 8.0, 3.6, spec, {
    hasBarcode: true,
    emblem: 'leaf',
    goldFoil: false
  });
  drawGlossBand(ctx, -4.3, -4.8, 0.95, 10.4, 0.38);
  ctx.restore();
  return true;
}

// 4. Large Voluminous Polyethylene Produce Bag (Большой фасовочный пакет 4.0л)
function drawPackageBagLarge(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const spec = resolvePackagingVisualSpec(item, {
    tint: '#f8fafc',
    accent: '#fef3c7',
    labelColor: '#d97706',
    labelAccent: '#f59e0b',
    labelPaper: '#fffbeb',
    labelStyle: 'classic_crest',
    materialFinish: 'transparent',
    closureType: 'wire_twist',
    capColor: '#f59e0b',
    size: 'large'
  });
  const isTranslucent = spec.materialFinish === 'transparent' || spec.materialFinish === 'frosted';
  const relScale = getRelativeSizeScale(spec.size, 'large');

  ctx.save();
  ctx.scale(relScale, relScale);
  drawShadow(ctx, 7.6, 3.2, 8.4, 0.22);

  if (spec.shape === 'tshirt_carrier') {
    ctx.strokeStyle = hexToRgba(spec.tint, isTranslucent ? 0.86 : 0.98);
    ctx.lineWidth = 1.25;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-4.5, -6.4);
    ctx.quadraticCurveTo(-4.6, -9.8, -2.8, -9.8);
    ctx.quadraticCurveTo(-1.5, -9.8, -1.5, -6.4);
    ctx.moveTo(1.5, -6.4);
    ctx.quadraticCurveTo(1.5, -9.8, 2.8, -9.8);
    ctx.quadraticCurveTo(4.6, -9.8, 4.5, -6.4);
    ctx.stroke();
  } else if (!spec.isOpen && spec.closureType !== 'zip_lock' && spec.shape !== 'carton_box') {
    ctx.fillStyle = hexToRgba(spec.tint, isTranslucent ? 0.78 : 0.95);
    ctx.strokeStyle = hexToRgba(spec.accent, 0.78);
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
  }

  const traceBody = () => {
    ctx.beginPath();
    if (spec.shape === 'carton_box') {
      ctx.roundRect(-6.4, -6.5, 12.8, 14.8, 0.65);
    } else if (spec.isOpen || spec.shape === 'tshirt_carrier' || spec.shape === 'doypack') {
      ctx.moveTo(-5.8, -6.5);
      ctx.lineTo(5.8, -6.5);
      ctx.bezierCurveTo(7.2, -1.8, 7.2, 5.8, 4.2, 7.9);
      ctx.quadraticCurveTo(0, 8.5, -4.2, 7.9);
      ctx.bezierCurveTo(-7.2, 5.8, -7.2, -1.8, -5.8, -6.5);
      ctx.closePath();
    } else {
      ctx.moveTo(-2.1, -6.5);
      ctx.bezierCurveTo(-5.8, -5.8, -7.2, -1.8, -7.0, 3.6);
      ctx.quadraticCurveTo(-6.8, 7.4, -4.2, 7.9);
      ctx.quadraticCurveTo(0, 8.5, 4.2, 7.9);
      ctx.quadraticCurveTo(6.8, 7.4, 7.0, 3.6);
      ctx.bezierCurveTo(7.2, -1.8, 5.8, -5.8, 2.1, -6.5);
      ctx.closePath();
    }
  };

  const bagGrad = ctx.createLinearGradient(-7.0, -6.5, 7.0, 8.2);
  bagGrad.addColorStop(0.0, hexToRgba(spec.tint, isTranslucent ? 0.62 : 0.95));
  bagGrad.addColorStop(0.45, hexToRgba(spec.accent, isTranslucent ? 0.28 : 0.88));
  bagGrad.addColorStop(1.0, hexToRgba(adjustHex(spec.tint, -0.32), isTranslucent ? 0.56 : 0.96));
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

  ctx.save();
  traceBody();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -7.0, -6.5, 14.0, 14.8, spec.materialFinish, 2.2);
  drawPouchCrinkles(ctx, -6.2, -5.4, 12.4, 12.4, 31, 0.28);
  if (!spec.isOpen) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
    ctx.lineWidth = 0.36;
    ctx.beginPath();
    ctx.moveTo(-1.0, -6.2); ctx.quadraticCurveTo(-4.0, -2.5, -5.2, 2.2);
    ctx.moveTo(1.0, -6.2); ctx.quadraticCurveTo(4.0, -2.5, 5.2, 2.2);
    ctx.moveTo(0, -6.2); ctx.lineTo(0.3, -1.2);
    ctx.stroke();
  }
  ctx.restore();

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.lineWidth = 0.48;
  traceBody();
  ctx.stroke();

  if (spec.isOpen) {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(0, -6.5, 5.2, 1.05, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    drawPackagingClosureDetail(ctx, -2.5, -6.55, 5.0, spec.closureType, spec.capColor);
  }

  drawAdaptivePackagingLabel(ctx, -4.4, 2.0, 8.8, 3.8, spec, {
    inkColor: '#1c1917',
    goldFoil: false,
    hasBarcode: true,
    emblem: 'none'
  });
  drawGlossBand(ctx, -5.3, -4.5, 1.15, 10.6, 0.36);
  ctx.restore();
  return true;
}

// 5. Small Frosted HDPE T-Shirt Carrier Bag (Малый пакет "Майка" 5л)
function drawPlasticBagSmall(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const spec = resolvePackagingVisualSpec(item, {
    tint: '#f8fafc',
    accent: '#dbeafe',
    labelColor: '#2563eb',
    labelAccent: '#60a5fa',
    labelPaper: '#ffffff',
    labelStyle: 'minimal_band',
    materialFinish: 'frosted',
    closureType: 'none',
    capColor: '#cbd5e1',
    size: 'small'
  });
  const relScale = getRelativeSizeScale(spec.size, 'small');

  ctx.save();
  ctx.scale(relScale, relScale);
  drawShadow(ctx, 6.4, 2.8, 7.6, 0.18);

  const traceBag = () => {
    ctx.beginPath();
    if (spec.shape === 'vacuum_flat' || spec.shape === 'flat_sachet' || spec.shape === 'doypack') {
      ctx.roundRect(-4.9, -4.8, 9.8, 11.4, 1.0);
    } else {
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
    }
  };

  const bGrad = ctx.createLinearGradient(-5.5, -7.2, 5.5, 7.2);
  bGrad.addColorStop(0.0, hexToRgba(spec.tint, 0.92));
  bGrad.addColorStop(0.55, hexToRgba(spec.accent, 0.78));
  bGrad.addColorStop(1.0, hexToRgba(adjustHex(spec.tint, -0.35), 0.78));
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
    ctx.fillStyle = hexToRgba(spec.tint, 0.36);
    ctx.fillRect(-6, -8, 12, 16);
    ctx.restore();
  }

  ctx.save();
  traceBag();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -5.6, -7.2, 11.2, 14.4, spec.materialFinish, 1.2);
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

  if (!spec.isOpen && spec.closureType !== 'none') {
    drawPackagingClosureDetail(ctx, -2.4, -2.8, 4.8, spec.closureType, spec.capColor);
  }

  drawAdaptivePackagingLabel(ctx, -3.1, 0.3, 6.2, 3.1, spec, {
    hasBarcode: false,
    goldFoil: false
  });
  ctx.restore();
  return true;
}

// 6. Extra-Large Reinforced Bulk Carrier Bag (Большой пакет "Майка" 18л)
function drawPlasticBagLarge(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const spec = resolvePackagingVisualSpec(item, {
    tint: '#eff6ff',
    accent: '#bfdbfe',
    labelColor: '#1d4ed8',
    labelAccent: '#f59e0b',
    labelPaper: '#ffffff',
    labelStyle: 'classic_crest',
    materialFinish: 'frosted',
    closureType: 'none',
    capColor: '#cbd5e1',
    size: 'large'
  });
  const relScale = getRelativeSizeScale(spec.size, 'large');

  ctx.save();
  ctx.scale(relScale, relScale);
  drawShadow(ctx, 8.8, 3.6, 8.6, 0.22);

  const traceBag = () => {
    ctx.beginPath();
    if (spec.shape === 'vacuum_flat' || spec.shape === 'flat_sachet' || spec.shape === 'doypack') {
      ctx.roundRect(-7.2, -5.8, 14.4, 14.2, 1.3);
    } else {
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
    }
  };

  const bGrad = ctx.createLinearGradient(-8.0, -9.4, 8.0, 9.0);
  bGrad.addColorStop(0.0, hexToRgba(spec.tint, 0.94));
  bGrad.addColorStop(0.55, hexToRgba(spec.accent, 0.78));
  bGrad.addColorStop(1.0, hexToRgba(adjustHex(spec.tint, -0.35), 0.78));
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
    ctx.fillStyle = hexToRgba(spec.tint, 0.34);
    ctx.fillRect(-9, -10, 18, 20);
    ctx.restore();
  }

  ctx.save();
  traceBag();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -8.2, -9.4, 16.4, 18.6, spec.materialFinish, 1.4);
  drawPouchCrinkles(ctx, -6.8, -2.8, 13.6, 10.2, 27, 0.28);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
  ctx.fillRect(-6.5, -8.8, 2.3, 4.8);
  ctx.fillRect(4.2, -8.8, 2.3, 4.8);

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

  if (!spec.isOpen && spec.closureType !== 'none') {
    drawPackagingClosureDetail(ctx, -3.2, -3.6, 6.4, spec.closureType, spec.capColor);
  }

  drawAdaptivePackagingLabel(ctx, -4.6, 0.6, 9.2, 4.4, spec, {
    inkColor: '#0f172a',
    goldFoil: false,
    hasBarcode: true,
    emblem: 'diamond'
  });
  ctx.restore();
  return true;
}

// 7. Tall 500ml Aluminum Beverage Can (Алюминиевая банка 0.50л)
function drawCanAlu500(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const defaultOpen = Boolean(item?.isOpen || item?.fluidStorage?.attributes?.isOpened);
  const vis = resolveContainerVisualAttributes(
    'can_alu_500',
    item?.fluidStorage?.liquidId,
    item?.fluidStorage?.attributes,
    item?.originalCatalogId,
    item?.containerVisuals || item?.fluidStorage?.containerVisuals
  );
  const spec = resolvePackagingVisualSpec(item, {
    tint: rgbTupleToCss(vis.materialRgb),
    labelColor: vis.labelRgb ? rgbTupleToCss(vis.labelRgb) : '#15803d',
    labelAccent: vis.labelAccentRgb ? rgbTupleToCss(vis.labelAccentRgb) : '#facc15',
    labelPaper: '#ffffff',
    labelStyle: vis.labelRgb === null ? 'none' : 'stripe_modern',
    materialFinish: 'glossy',
    closureType: 'peel_foil',
    capColor: vis.capRgb ? rgbTupleToCss(vis.capRgb) : '#e2e8f0',
    size: 'medium',
    isOpen: defaultOpen
  });
  const relScale = getRelativeSizeScale(spec.size, 'medium');

  const w = 9.4;
  const hw = w / 2;
  const topY = -8.6;
  const botY = 7.8;
  const shoulderY = topY + 1.5;
  const chimeY = botY - 1.1;

  ctx.save();
  ctx.scale(relScale, relScale);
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
  metalGrad.addColorStop(0.0, adjustHex(spec.tint, -0.22));
  metalGrad.addColorStop(0.24, adjustHex(spec.tint, 0.26));
  metalGrad.addColorStop(0.5, spec.tint);
  metalGrad.addColorStop(0.82, adjustHex(spec.tint, -0.26));
  metalGrad.addColorStop(1.0, adjustHex(spec.tint, -0.44));

  ctx.fillStyle = metalGrad;
  traceBody();
  ctx.fill();

  const lblTop = shoulderY + 0.45;
  const lblBot = chimeY - 0.35;
  const lblH = lblBot - lblTop;

  ctx.save();
  traceBody();
  ctx.clip();

  if (spec.labelStyle !== 'none') {
    if (spec.labelStyle === 'stripe_modern') {
      ctx.fillStyle = spec.labelColor;
      ctx.fillRect(-hw - 1, lblTop, w + 2, lblH);

      ctx.fillStyle = spec.labelAccent;
      ctx.beginPath();
      ctx.moveTo(-hw - 0.5, lblTop + lblH * 0.62);
      ctx.quadraticCurveTo(-hw * 0.1, lblTop + lblH * 0.24, hw + 0.5, lblTop + lblH * 0.42);
      ctx.lineTo(hw + 0.5, lblTop + lblH * 0.57);
      ctx.quadraticCurveTo(-hw * 0.1, lblTop + lblH * 0.39, -hw - 0.5, lblTop + lblH * 0.77);
      ctx.closePath();
      ctx.fill();

      if (spec.labelText && spec.labelText.trim()) {
        drawMicroLabelText(
          ctx,
          spec.labelText,
          0,
          lblTop + lblH * 0.24,
          hw * 1.48,
          1.35,
          isColorLight(spec.labelColor) ? '#0f172a' : spec.labelPaper
        );
      } else {
        ctx.fillStyle = spec.labelPaper;
        ctx.fillRect(-hw * 0.62, lblTop + lblH * 0.18, hw * 1.24, 0.72);
        ctx.fillStyle = hexToRgba(spec.labelPaper, 0.78);
        ctx.fillRect(-hw * 0.45, lblTop + lblH * 0.30, hw * 0.9, 0.45);
      }
      drawMicroBarcode(ctx, hw * 0.12, lblTop + lblH * 0.78, hw * 0.62, 1.05);
    } else {
      drawAdaptivePackagingLabel(ctx, -hw + 0.2, lblTop + 0.6, w - 0.4, lblH - 1.2, spec, {
        cylindrical: true,
        hasBarcode: true
      });
    }
  }

  if (spec.shape === 'tin_can') {
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.26)';
    ctx.lineWidth = 0.34;
    for (let ry = shoulderY + 2.2; ry <= chimeY - 1.6; ry += 2.2) {
      ctx.beginPath();
      ctx.moveTo(-hw, ry);
      ctx.quadraticCurveTo(0, ry + 0.5, hw, ry);
      ctx.stroke();
    }
  }

  drawPackagingMaterialFinishOverlay(ctx, -hw - 1, topY, w + 2, botY - topY, spec.materialFinish, 1.2);
  applyCylinderLightingOverlay(ctx, -hw - 1, topY, w + 2, botY - topY, 0.3, 0.36);
  ctx.restore();

  drawGlossBand(ctx, -hw + 1.4, shoulderY + 0.4, 1.3, chimeY - shoulderY - 0.7, 0.42);

  ctx.fillStyle = adjustHex(spec.tint, -0.28);
  ctx.beginPath();
  ctx.ellipse(0, botY - 0.15, hw - 0.45, 0.95, 0, 0, Math.PI * 2);
  ctx.fill();

  if (!spec.isOpen) {
    if (spec.closureType === 'peel_foil') {
      drawMetalCanLid(ctx, 0, topY + 0.65, hw - 0.4, 1.22, true, spec.capColor);
    } else {
      drawPackagingClosureDetail(ctx, -hw + 0.6, topY + 0.55, w - 1.2, spec.closureType, spec.capColor);
    }
  } else {
    drawMetalCanLid(ctx, 0, topY + 0.65, hw - 0.4, 1.22, false, spec.capColor);
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.ellipse(0.9, topY + 0.68, 1.55, 0.68, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = spec.capColor;
    ctx.beginPath();
    ctx.ellipse(-0.9, topY + 0.42, 1.1, 0.48, -0.25, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return true;
}

// 8. Miniature Woven Berry Basket (Плетёное лукошко мини 0.12л)
function drawLukoshkoMini(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const spec = resolvePackagingVisualSpec(item, {
    tint: '#d97706',
    accent: '#fbbf24',
    labelColor: '#78350f',
    labelAccent: '#22c55e',
    labelPaper: '#fde68a',
    labelStyle: 'botanical',
    materialFinish: 'wicker',
    closureType: 'none',
    capColor: '#92400e',
    size: 'mini'
  });
  const relScale = getRelativeSizeScale(spec.size, 'mini');

  ctx.save();
  ctx.scale(relScale, relScale);
  drawShadow(ctx, 5.8, 2.4, 6.2, 0.24);

  ctx.strokeStyle = adjustHex(spec.tint, -0.28);
  ctx.lineWidth = 1.05;
  ctx.beginPath();
  ctx.arc(0, -1.0, 4.7, Math.PI, 0);
  ctx.stroke();
  ctx.strokeStyle = spec.accent;
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.arc(0, -1.0, 4.85, Math.PI * 1.15, -Math.PI * 0.15);
  ctx.stroke();

  ctx.fillStyle = '#451a03';
  ctx.beginPath();
  ctx.ellipse(0, -1.8, 5.2, 1.55, 0, 0, Math.PI * 2);
  ctx.fill();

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
  cupGrad.addColorStop(0.0, spec.accent);
  cupGrad.addColorStop(0.45, spec.tint);
  cupGrad.addColorStop(1.0, adjustHex(spec.tint, -0.4));
  ctx.fillStyle = cupGrad;
  traceCup();
  ctx.fill();

  ctx.save();
  traceCup();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -5.3, -2.0, 10.6, 8.2, spec.materialFinish, 0.5);
  ctx.strokeStyle = 'rgba(69, 26, 3, 0.45)';
  ctx.lineWidth = 0.42;
  for (let x = -3.8; x <= 3.8; x += 1.9) {
    ctx.beginPath();
    ctx.moveTo(x, -1.8);
    ctx.lineTo(x * 0.72, 6.0);
    ctx.stroke();
  }
  ctx.restore();

  ctx.strokeStyle = adjustHex(spec.tint, -0.15);
  ctx.lineWidth = 0.85;
  ctx.beginPath();
  ctx.ellipse(0, -1.8, 5.3, 1.55, 0, 0.05, Math.PI - 0.05);
  ctx.stroke();

  if (spec.labelStyle !== 'none') {
    if (spec.labelStyle === 'botanical') {
      ctx.fillStyle = spec.labelPaper;
      ctx.strokeStyle = spec.labelColor;
      ctx.lineWidth = 0.25;
      ctx.beginPath();
      ctx.roundRect(1.3, 0.5, 3.2, 2.45, 0.35);
      ctx.fill();
      ctx.stroke();
      drawBotanicalLeaf(ctx, 2.35, 1.75, 1.2, 0.48, -0.5, spec.labelAccent, adjustHex(spec.labelAccent, -0.35));
      if (spec.labelText && spec.labelText.trim()) {
        drawMicroLabelText(ctx, spec.labelText, 2.9, 2.52, 2.8, 0.72, spec.labelColor);
      }
    } else {
      drawAdaptivePackagingLabel(ctx, -2.4, 0.6, 4.8, 2.6, spec, {
        hasBarcode: false,
        goldFoil: false
      });
    }
  }
  ctx.restore();
  return true;
}

// 9. Small Flared Wicker Basket (Малое плетёное лукошко 0.28л)
function drawLukoshkoSmall(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const spec = resolvePackagingVisualSpec(item, {
    tint: '#b45309',
    accent: '#d97706',
    labelColor: '#78350f',
    labelAccent: '#b45309',
    labelPaper: '#fef3c7',
    labelStyle: 'kraft_stamp',
    materialFinish: 'wicker',
    closureType: 'none',
    capColor: '#78350f',
    size: 'small'
  });
  const relScale = getRelativeSizeScale(spec.size, 'small');

  ctx.save();
  ctx.scale(relScale, relScale);
  drawShadow(ctx, 6.8, 2.8, 6.8, 0.25);

  ctx.strokeStyle = adjustHex(spec.tint, -0.32);
  ctx.lineWidth = 1.3;
  ctx.beginPath();
  ctx.arc(0, -1.2, 5.6, Math.PI, 0);
  ctx.stroke();
  ctx.strokeStyle = spec.accent;
  ctx.lineWidth = 0.45;
  ctx.setLineDash([1.1, 0.9]);
  ctx.beginPath();
  ctx.arc(0, -1.2, 5.65, Math.PI, 0);
  ctx.stroke();
  ctx.setLineDash([]);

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

  const traceBody = () => {
    ctx.beginPath();
    ctx.moveTo(-6.4, -2.5);
    ctx.quadraticCurveTo(0, -0.7, 6.4, -2.5);
    ctx.lineTo(4.6, 6.5);
    ctx.quadraticCurveTo(0, 7.1, -4.6, 6.5);
    ctx.closePath();
  };

  const wGrad = ctx.createLinearGradient(-6.4, -3, 6.4, 7);
  wGrad.addColorStop(0.0, spec.accent);
  wGrad.addColorStop(0.5, spec.tint);
  wGrad.addColorStop(1.0, adjustHex(spec.tint, -0.45));
  ctx.fillStyle = wGrad;
  traceBody();
  ctx.fill();

  ctx.save();
  traceBody();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -6.4, -2.6, 12.8, 9.8, spec.materialFinish, 0.5);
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

  ctx.strokeStyle = spec.accent;
  ctx.lineWidth = 0.95;
  ctx.beginPath();
  ctx.ellipse(0, -2.5, 6.4, 1.85, 0, 0.05, Math.PI - 0.05);
  ctx.stroke();

  drawAdaptivePackagingLabel(ctx, -3.2, 1.4, 6.4, 2.5, spec, {
    hasBarcode: false,
    goldFoil: false
  });
  ctx.restore();
  return true;
}

// 10. Mini Hermetic Vacuum Pouch (Мини вакуум-пакет 0.12L)
function drawVacuumPackMini(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const spec = resolvePackagingVisualSpec(item, {
    tint: '#e2e8f0',
    accent: '#94a3b8',
    labelColor: '#0f766e',
    labelAccent: '#ca8a04',
    labelPaper: '#f8fafc',
    labelStyle: 'classic_crest',
    materialFinish: 'transparent',
    closureType: 'heat_seal',
    capColor: '#cbd5e1',
    size: 'mini'
  });
  const isTranslucent = spec.materialFinish === 'transparent' || spec.materialFinish === 'frosted';
  const relScale = getRelativeSizeScale(spec.size, 'mini');
  const isOpen = spec.isOpen;
  const hw = 5.4;
  const hh = 4.2;

  ctx.save();
  ctx.scale(relScale, relScale);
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

  ctx.save();
  tracePouch();
  ctx.clip();

  const fGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
  fGrad.addColorStop(0.0, hexToRgba(spec.tint, isTranslucent ? 0.38 : 0.94));
  fGrad.addColorStop(0.35, hexToRgba(spec.accent, isTranslucent ? 0.16 : 0.85));
  fGrad.addColorStop(0.65, hexToRgba(spec.tint, isTranslucent ? 0.34 : 0.9));
  fGrad.addColorStop(1.0, hexToRgba(adjustHex(spec.tint, -0.3), isTranslucent ? 0.28 : 0.95));
  ctx.fillStyle = fGrad;
  ctx.fillRect(-hw, -hh, hw * 2, hh * 2);

  drawPackagingMaterialFinishOverlay(ctx, -hw, -hh, hw * 2, hh * 2, spec.materialFinish, 0.85);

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

  if (!isOpen) {
    if (spec.closureType !== 'heat_seal') {
      drawPackagingClosureDetail(ctx, -hw + 0.5, -hh + 0.9, (hw - 0.5) * 2, spec.closureType, spec.capColor);
    } else {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.45)';
      ctx.beginPath();
      ctx.moveTo(-hw, -hh + 1.2); ctx.lineTo(-hw + 0.65, -hh + 1.5); ctx.lineTo(-hw, -hh + 1.8); ctx.closePath();
      ctx.moveTo(hw, -hh + 1.2); ctx.lineTo(hw - 0.65, -hh + 1.5); ctx.lineTo(hw, -hh + 1.8); ctx.closePath();
      ctx.fill();
    }
  }

  drawAdaptivePackagingLabel(ctx, 0.6, 1.0, 4.2, 2.5, spec, {
    inkColor: '#0f172a',
    goldFoil: false,
    hasBarcode: true,
    emblem: 'none'
  });
  ctx.restore();
  return true;
}

// 11. Mini Sealed Food Tray (Мини-лоток под плёнкой 0.25л)
function drawTraySealedFoodMini(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const spec = resolvePackagingVisualSpec(item, {
    tint: '#e2e8f0',
    accent: '#94a3b8',
    labelColor: '#0284c7',
    labelAccent: '#ca8a04',
    labelPaper: '#f8fafc',
    labelStyle: 'classic_crest',
    materialFinish: 'frosted',
    closureType: 'peel_foil',
    capColor: '#f8fafc',
    size: 'mini'
  });
  const relScale = getRelativeSizeScale(spec.size, 'mini');
  const isOpen = spec.isOpen;
  const hw = 6.6;
  const hh = 5.1;

  ctx.save();
  ctx.scale(relScale, relScale);
  drawShadow(ctx, 7.0, 3.0, 5.8, isOpen ? 0.2 : 0.26);

  const trayGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
  trayGrad.addColorStop(0.0, adjustHex(spec.tint, 0.35));
  trayGrad.addColorStop(0.55, spec.tint);
  trayGrad.addColorStop(1.0, adjustHex(spec.accent, -0.15));
  ctx.fillStyle = trayGrad;
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.roundRect(-hw, -hh, hw * 2, hh * 2, 1.5);
  ctx.fill();
  ctx.stroke();

  drawPackagingMaterialFinishOverlay(ctx, -hw, -hh, hw * 2, hh * 2, spec.materialFinish, 1.5);

  ctx.fillStyle = adjustHex(spec.tint, -0.18);
  ctx.beginPath();
  ctx.roundRect(-hw + 1.0, -hh + 1.0, (hw - 1.0) * 2, (hh - 1.0) * 2, 1.0);
  ctx.fill();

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
    if (spec.closureType !== 'none') {
      drawPackagingClosureDetail(ctx, -hw + 0.8, -hh + 0.8, (hw - 0.8) * 2, spec.closureType, spec.capColor);
    }
  } else {
    drawPackagingClosureDetail(ctx, -hw + 0.8, -hh + 0.8, (hw - 0.8) * 2, spec.closureType, spec.capColor);
  }

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.lineWidth = 0.35;
  ctx.beginPath();
  ctx.roundRect(-hw + 0.35, -hh + 0.35, (hw - 0.35) * 2, (hh - 0.35) * 2, 1.3);
  ctx.stroke();

  drawAdaptivePackagingLabel(ctx, 1.0, 0.9, 4.7, 3.2, spec, {
    inkColor: '#0f172a',
    goldFoil: false,
    hasBarcode: true,
    emblem: 'none'
  });
  ctx.restore();
  return true;
}

// 12. Small Rectangular Sealed Food Tray (Малый пищевой лоток 0.375л)
function drawTraySealedFoodSmall(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const spec = resolvePackagingVisualSpec(item, {
    tint: '#e2e8f0',
    accent: '#94a3b8',
    labelColor: '#15803d',
    labelAccent: '#ca8a04',
    labelPaper: '#f8fafc',
    labelStyle: 'classic_crest',
    materialFinish: 'frosted',
    closureType: 'peel_foil',
    capColor: '#f8fafc',
    size: 'small'
  });
  const relScale = getRelativeSizeScale(spec.size, 'small');
  const isOpen = spec.isOpen;
  const hw = 7.9;
  const hh = 5.4;

  ctx.save();
  ctx.scale(relScale, relScale);
  drawShadow(ctx, 8.4, 3.4, 6.2, isOpen ? 0.22 : 0.28);

  const trayGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
  trayGrad.addColorStop(0.0, adjustHex(spec.tint, 0.35));
  trayGrad.addColorStop(0.5, spec.tint);
  trayGrad.addColorStop(1.0, adjustHex(spec.accent, -0.15));
  ctx.fillStyle = trayGrad;
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 0.48;
  ctx.beginPath();
  ctx.roundRect(-hw, -hh, hw * 2, hh * 2, 1.5);
  ctx.fill();
  ctx.stroke();

  drawPackagingMaterialFinishOverlay(ctx, -hw, -hh, hw * 2, hh * 2, spec.materialFinish, 1.5);

  ctx.fillStyle = adjustHex(spec.tint, -0.18);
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
    if (spec.closureType !== 'none') {
      drawPackagingClosureDetail(ctx, -hw + 0.9, -hh + 0.8, (hw - 0.9) * 2, spec.closureType, spec.capColor);
    }
  } else {
    drawPackagingClosureDetail(ctx, -hw + 0.9, -hh + 0.8, (hw - 0.9) * 2, spec.closureType, spec.capColor);
  }

  drawAdaptivePackagingLabel(ctx, 1.8, 1.1, 5.2, 3.4, spec, {
    inkColor: '#0f172a',
    goldFoil: false,
    hasBarcode: true,
    emblem: 'none'
  });
  ctx.restore();
  return true;
}

// 13. Deep Family-Size Butcher Tray (Большой пищевой лоток 1.08л)
function drawTraySealedFoodLarge(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const spec = resolvePackagingVisualSpec(item, {
    tint: '#1e293b',
    accent: '#475569',
    labelColor: '#991b1b',
    labelAccent: '#ca8a04',
    labelPaper: '#f8fafc',
    labelStyle: 'classic_crest',
    materialFinish: 'matte',
    closureType: 'peel_foil',
    capColor: '#f8fafc',
    size: 'large'
  });
  const relScale = getRelativeSizeScale(spec.size, 'large');
  const isOpen = spec.isOpen;
  const hw = 10.2;
  const hh = 7.1;

  ctx.save();
  ctx.scale(relScale, relScale);
  drawShadow(ctx, 10.6, 4.6, 8.2, isOpen ? 0.26 : 0.32);

  const trayGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
  trayGrad.addColorStop(0.0, spec.accent);
  trayGrad.addColorStop(0.5, spec.tint);
  trayGrad.addColorStop(1.0, adjustHex(spec.tint, -0.45));
  ctx.fillStyle = trayGrad;
  ctx.beginPath();
  ctx.roundRect(-hw, -hh, hw * 2, hh * 2, 1.9);
  ctx.fill();

  drawPackagingMaterialFinishOverlay(ctx, -hw, -hh, hw * 2, hh * 2, spec.materialFinish, 1.9);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
  ctx.lineWidth = 0.48;
  ctx.beginPath();
  ctx.roundRect(-hw + 0.45, -hh + 0.45, (hw - 0.45) * 2, (hh - 0.45) * 2, 1.6);
  ctx.stroke();

  ctx.fillStyle = '#09090b';
  ctx.beginPath();
  ctx.roundRect(-hw + 1.35, -hh + 1.35, (hw - 1.35) * 2, (hh - 1.35) * 2, 1.2);
  ctx.fill();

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
    if (spec.closureType !== 'none') {
      drawPackagingClosureDetail(ctx, -hw + 1.3, -hh + 1.3, (hw - 1.3) * 2, spec.closureType, spec.capColor);
    }
  } else {
    drawPackagingClosureDetail(ctx, -hw + 1.3, -hh + 1.3, (hw - 1.3) * 2, spec.closureType, spec.capColor);
  }

  drawAdaptivePackagingLabel(ctx, 2.3, 1.4, 6.4, 4.1, spec, {
    inkColor: '#0f172a',
    goldFoil: true,
    hasBarcode: true,
    emblem: 'crest'
  });
  ctx.restore();
  return true;
}

// 14. Mini Foil-Lined Snack Doypack (Мини дой-пак для снеков 0.21л)
function drawPouchSealedSnackMini(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const spec = resolvePackagingVisualSpec(item, {
    tint: '#b45309',
    accent: '#475569',
    labelColor: '#0f172a',
    labelAccent: '#f59e0b',
    labelPaper: '#f8fafc',
    labelStyle: 'stripe_modern',
    materialFinish: 'foil',
    closureType: 'heat_seal',
    capColor: '#0f172a',
    size: 'mini'
  });
  const relScale = getRelativeSizeScale(spec.size, 'mini');
  const isOpen = spec.isOpen;
  const hw = 4.9;
  const hh = 5.9;

  ctx.save();
  ctx.scale(relScale, relScale);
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
  pGrad.addColorStop(0.0, adjustHex(spec.tint, 0.35));
  pGrad.addColorStop(0.22, spec.tint);
  pGrad.addColorStop(0.82, spec.tint);
  pGrad.addColorStop(1.0, spec.accent);
  ctx.fillStyle = pGrad;
  traceBody();
  ctx.fill();

  ctx.save();
  traceBody();
  ctx.clip();
  if (spec.labelStyle !== 'none') {
    ctx.fillStyle = spec.labelColor;
    ctx.beginPath();
    ctx.moveTo(-hw, -hh + 2.2);
    ctx.lineTo(hw, -hh + 0.9);
    ctx.lineTo(hw, -hh + 3.0);
    ctx.lineTo(-hw, -hh + 4.3);
    ctx.closePath();
    ctx.fill();
    if (spec.labelStyle === 'stripe_modern' && spec.labelText && spec.labelText.trim()) {
      drawMicroLabelText(
        ctx,
        spec.labelText,
        0,
        -hh + 2.6,
        hw * 1.55,
        1.1,
        isColorLight(spec.labelColor) ? '#0f172a' : spec.labelPaper
      );
    }
  }
  drawPackagingMaterialFinishOverlay(ctx, -hw, -hh, hw * 2, hh * 2, spec.materialFinish, 1.0);
  ctx.restore();

  if (!isOpen) {
    drawCrimpedSeal(ctx, -hw, -hh, hw * 2, 1.2, spec.capColor, true, 0.68);
    if (spec.closureType !== 'heat_seal') {
      drawPackagingClosureDetail(ctx, -hw + 0.3, -hh + 1.75, (hw - 0.3) * 2, spec.closureType, spec.capColor);
    }
  } else {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(0, -hh + 2.6, 3.2, 0.85, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 0.4;
    ctx.stroke();
  }
  drawCrimpedSeal(ctx, -hw, hh - 1.1, hw * 2, 1.1, spec.capColor, true, 0.68);

  drawPouchCrinkles(ctx, -hw + 0.6, -hh + 1.8, hw * 2 - 1.2, hh * 2 - 3.2, 45, 0.16);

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

  if (spec.labelStyle !== 'none' && spec.labelStyle !== 'stripe_modern') {
    drawAdaptivePackagingLabel(ctx, -hw + 0.7, -hh + 1.3, hw * 2 - 1.4, 2.8, spec, {
      hasBarcode: false,
      goldFoil: false
    });
  }
  if (spec.labelStyle !== 'none') {
    drawMicroBarcode(ctx, 1.1, hh - 2.4, 2.8, 1.0);
  }
  ctx.restore();
  return true;
}

// 15. Small Matte Reclosable Zip-Lock Snack Doypack (Малый дой-пак для снеков 0.34л)
function drawPouchSealedSnackSmall(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const spec = resolvePackagingVisualSpec(item, {
    tint: '#78350f',
    accent: '#334155',
    labelColor: '#1e293b',
    labelAccent: '#ca8a04',
    labelPaper: '#f8fafc',
    labelStyle: 'classic_crest',
    materialFinish: 'matte',
    closureType: 'zip_lock',
    capColor: '#1e293b',
    size: 'small'
  });
  const relScale = getRelativeSizeScale(spec.size, 'small');
  const isOpen = spec.isOpen;
  const hw = 5.5;
  const hh = 6.7;

  ctx.save();
  ctx.scale(relScale, relScale);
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
  pGrad.addColorStop(0.0, adjustHex(spec.tint, 0.38));
  pGrad.addColorStop(0.2, spec.tint);
  pGrad.addColorStop(0.85, spec.tint);
  pGrad.addColorStop(1.0, spec.accent);
  ctx.fillStyle = pGrad;
  traceBody();
  ctx.fill();

  ctx.save();
  traceBody();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -hw, -hh, hw * 2, hh * 2, spec.materialFinish, 1.1);
  if (spec.labelStyle !== 'none') {
    ctx.fillStyle = spec.labelColor;
    ctx.fillRect(-hw, -hh, hw * 2, 2.4);
    ctx.fillStyle = spec.labelAccent;
    ctx.fillRect(-hw, -hh + 2.35, hw * 2, 0.38);
    if (spec.labelStyle === 'classic_crest' && spec.labelText && spec.labelText.trim()) {
      drawMicroLabelText(
        ctx,
        spec.labelText,
        0,
        -hh + 1.68,
        hw * 1.65,
        0.95,
        isColorLight(spec.labelColor) ? '#0f172a' : spec.labelPaper
      );
    }
  }
  ctx.restore();

  if (!isOpen) {
    drawCrimpedSeal(ctx, -hw, -hh, hw * 2, 1.25, spec.capColor, true, 0.72);
    drawPackagingClosureDetail(ctx, -hw, -hh + 1.85, hw * 2, spec.closureType, spec.capColor);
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
    hexToRgba(spec.labelAccent, 0.72),
    '#0f172a'
  );

  if (spec.labelStyle !== 'none' && spec.labelStyle !== 'classic_crest') {
    drawAdaptivePackagingLabel(ctx, -hw + 0.8, -hh + 0.9, hw * 2 - 1.6, 2.5, spec, {
      hasBarcode: false,
      goldFoil: false
    });
  }
  if (spec.labelStyle !== 'none') {
    drawMicroBarcode(ctx, 1.5, hh - 2.1, 3.1, 1.15);
  }
  ctx.restore();
  return true;
}

// 16. Large Glossy Family-Size Stand-Up Doypack (Большой дой-пак для снеков 0.80л)
function drawPouchSealedSnackLarge(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const spec = resolvePackagingVisualSpec(item, {
    tint: '#b91c1c',
    accent: '#1e293b',
    labelColor: '#0f172a',
    labelAccent: '#facc15',
    labelPaper: '#f8fafc',
    labelStyle: 'stripe_modern',
    materialFinish: 'glossy',
    closureType: 'zip_lock',
    capColor: '#0f172a',
    size: 'large'
  });
  const relScale = getRelativeSizeScale(spec.size, 'large');
  const isOpen = spec.isOpen;
  const hw = 7.2;
  const hh = 8.4;

  ctx.save();
  ctx.scale(relScale, relScale);
  drawShadow(ctx, hw + 1.0, 3.4, hh + 0.4, isOpen ? 0.22 : 0.28);

  const traceBody = () => {
    ctx.beginPath();
    if (!isOpen) {
      if (spec.shape === 'vacuum_flat' || spec.shape === 'flat_sachet' || spec.shape === 'pillow_pouch') {
        ctx.roundRect(-hw + 0.3, -hh, (hw - 0.3) * 2, hh * 2, 0.8);
      } else {
        ctx.moveTo(-hw + 0.5, -hh);
        ctx.lineTo(hw - 0.5, -hh);
        ctx.lineTo(hw, hh - 1.5);
        ctx.quadraticCurveTo(hw, hh, hw - 1.4, hh);
        ctx.lineTo(-hw + 1.4, hh);
        ctx.quadraticCurveTo(-hw, hh, -hw, hh - 1.5);
        ctx.closePath();
      }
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
  pGrad.addColorStop(0.0, adjustHex(spec.tint, 0.36));
  pGrad.addColorStop(0.22, spec.tint);
  pGrad.addColorStop(0.84, spec.tint);
  pGrad.addColorStop(1.0, spec.accent);
  ctx.fillStyle = pGrad;
  traceBody();
  ctx.fill();

  ctx.save();
  traceBody();
  ctx.clip();
  if (spec.labelStyle !== 'none') {
    ctx.fillStyle = spec.labelColor;
    ctx.beginPath();
    ctx.moveTo(-hw, -hh + 2.6);
    ctx.lineTo(hw, -hh + 1.2);
    ctx.lineTo(hw, -hh + 4.4);
    ctx.lineTo(-hw, -hh + 5.8);
    ctx.closePath();
    ctx.fill();
    if (spec.labelStyle === 'stripe_modern' && spec.labelText && spec.labelText.trim()) {
      drawMicroLabelText(
        ctx,
        spec.labelText,
        0,
        -hh + 3.5,
        hw * 1.65,
        1.45,
        isColorLight(spec.labelColor) ? '#0f172a' : spec.labelPaper
      );
    }
    ctx.fillStyle = spec.labelAccent;
    ctx.fillRect(-hw, hh - 2.6, hw * 2, 0.75);
  }
  drawPackagingMaterialFinishOverlay(ctx, -hw, -hh, hw * 2, hh * 2, spec.materialFinish, 1.2);
  ctx.restore();

  if (!isOpen) {
    drawCrimpedSeal(ctx, -hw + 0.5, -hh, (hw - 0.5) * 2, 1.5, spec.capColor, true, 0.78);
    drawPackagingClosureDetail(ctx, -hw + 0.3, -hh + 2.1, (hw - 0.3) * 2, spec.closureType, spec.capColor);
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

  if (spec.labelStyle !== 'none' && spec.labelStyle !== 'stripe_modern') {
    drawAdaptivePackagingLabel(ctx, -hw + 1.0, -hh + 1.8, hw * 2 - 2.0, 3.4, spec, {
      hasBarcode: false,
      goldFoil: false
    });
  }

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.32)';
  ctx.lineWidth = 0.4;
  ctx.beginPath();
  ctx.moveTo(-hw + 1.2, hh - 1.5);
  ctx.quadraticCurveTo(0, hh - 2.3, hw - 1.2, hh - 1.5);
  ctx.stroke();

  drawGlossBand(ctx, -hw + 1.1, -hh + 2.2, 1.1, hh * 2 - 4.0, 0.34);
  if (spec.labelStyle !== 'none') {
    drawMicroBarcode(ctx, 2.2, hh - 2.2, 3.6, 1.3);
  }
  ctx.restore();
  return true;
}

// 17. Compact Moisture-Resistant Detergent Carton (Малая коробка порошка 0.55л)
function drawDetergentBoxSmall(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const fs = item?.fluidStorage;
  const hasFill = Boolean(fs && fs.liquidId && fs.currentMl > 0);
  const fillFrac = hasFill && fs ? Math.min(1, Math.max(0.16, fs.currentMl / (fs.maxMl || 550))) : 0;
  const primaryColor = fs?.attributes?.customColor || '#eff6ff';
  const brandDefault = fs?.attributes?.secondaryColor || '#0284c7';
  const isEco = brandDefault === '#65a30d';

  const spec = resolvePackagingVisualSpec(item, {
    tint: isEco ? '#fefce8' : '#eff6ff',
    accent: isEco ? '#ecfccb' : '#dbeafe',
    labelColor: brandDefault,
    labelAccent: '#38bdf8',
    labelPaper: '#ffffff',
    labelStyle: 'stripe_modern',
    materialFinish: 'matte',
    closureType: 'tuck_flap',
    capColor: '#e2e8f0',
    size: 'small'
  });
  const relScale = getRelativeSizeScale(spec.size, 'small');
  const isOpen = spec.isOpen;

  const bw = 9.6;
  const bh = 11.8;
  const bx = -bw / 2;
  const by = -bh / 2 + 0.4;

  ctx.save();
  ctx.scale(relScale, relScale);
  drawShadow(ctx, 5.4, 2.1, 6.7, 0.23);

  if (isOpen) {
    ctx.fillStyle = spec.capColor;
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
  frontGrad.addColorStop(0.0, spec.tint);
  frontGrad.addColorStop(1.0, spec.accent);
  ctx.fillStyle = frontGrad;
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 0.48;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, 0.55);
  ctx.fill();
  ctx.stroke();

  drawPackagingMaterialFinishOverlay(ctx, bx, by, bw, bh, spec.materialFinish, 0.55);
  ctx.fillStyle = spec.labelColor;
  ctx.globalAlpha = 0.22;
  ctx.fillRect(bx + bw * 0.75, by + 0.2, bw * 0.24, bh - 0.4);
  ctx.globalAlpha = 1;

  if (spec.labelStyle !== 'none') {
    if (spec.labelStyle === 'stripe_modern') {
      ctx.fillStyle = spec.labelColor;
      ctx.beginPath();
      ctx.moveTo(bx + 0.2, by + 0.2);
      ctx.lineTo(bx + bw * 0.75, by + 0.2);
      ctx.lineTo(bx + bw * 0.75, by + 3.4);
      ctx.quadraticCurveTo(bx + bw * 0.35, by + 4.2, bx + 0.2, by + 3.5);
      ctx.closePath();
      ctx.fill();

      if (spec.labelText && spec.labelText.trim()) {
        drawMicroLabelText(
          ctx,
          spec.labelText,
          bx + bw * 0.38,
          by + 1.85,
          bw * 0.62,
          1.3,
          isColorLight(spec.labelColor) ? '#0f172a' : spec.labelPaper
        );
      } else {
        ctx.fillStyle = spec.labelPaper;
        ctx.fillRect(bx + 0.8, by + 1.15, bw * 0.5, 0.72);
        ctx.fillStyle = hexToRgba(spec.labelPaper, 0.7);
        ctx.fillRect(bx + 0.8, by + 2.15, bw * 0.35, 0.45);
      }
    } else {
      drawAdaptivePackagingLabel(ctx, bx + 0.35, by + 0.35, bw * 0.72, 3.6, spec, {
        hasBarcode: false,
        goldFoil: false
      });
    }
  }

  const cx = bx + bw * 0.38;
  const cy = by + 6.7;
  ctx.fillStyle = spec.labelColor;
  ctx.beginPath();
  ctx.arc(cx, cy, 2.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = hasFill ? primaryColor : '#334155';
  ctx.beginPath();
  ctx.arc(cx, cy, 1.55, 0, Math.PI * 2);
  ctx.fill();

  if (hasFill) {
    for (const [dx, dy, col] of [
      [-0.55, 0.25, spec.labelColor],
      [0.45, 0.45, spec.labelAccent],
      [0.0, -0.45, spec.labelColor]
    ] as Array<[number, number, string]>) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(cx + dx, cy + dy, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
  ctx.fillRect(bx + bw * 0.82, by + 2.0, 0.9, 7.2);
  if (hasFill) {
    const fh = 7.2 * fillFrac;
    ctx.fillStyle = primaryColor;
    ctx.fillRect(bx + bw * 0.82, by + 9.2 - fh, 0.9, fh);
  }

  drawPackagingClosureDetail(ctx, bx + bw * 0.76, by + 1.2, bw * 0.22, spec.closureType, spec.capColor);
  if (spec.labelStyle !== 'none') {
    drawMicroBarcode(ctx, bx + 0.8, by + bh - 1.85, 3.2, 1.1);
  }
  ctx.restore();
  return true;
}

// 18. Foil Pill Blister Pack 6-Cell (Фольгированный блистер 6 ячеек)
function drawBlisterPack6(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const spec = resolvePackagingVisualSpec(item, {
    tint: '#cbd5e1',
    accent: '#94a3b8',
    labelColor: '#0284c7',
    labelAccent: '#38bdf8',
    labelPaper: '#ffffff',
    labelStyle: 'pharma_clinical',
    materialFinish: 'foil',
    closureType: 'peel_foil',
    capColor: '#e2e8f0',
    size: 'mini'
  });
  const relScale = getRelativeSizeScale(spec.size, 'mini');

  ctx.save();
  ctx.scale(relScale, relScale);
  drawShadow(ctx, 5.8, 2.8, 6.2, 0.22);

  const hasContentsArray = Array.isArray(item?.contents);
  const isEmpty = hasContentsArray && item!.contents!.length === 0;
  const hw = 5.3;
  const hh = 5.7;

  const bGrad = ctx.createLinearGradient(-hw, -hh, hw, hh);
  bGrad.addColorStop(0.0, adjustHex(spec.tint, 0.35));
  bGrad.addColorStop(0.45, spec.tint);
  bGrad.addColorStop(1.0, spec.accent);
  ctx.fillStyle = bGrad;
  ctx.strokeStyle = '#64748b';
  ctx.lineWidth = 0.48;
  ctx.beginPath();
  ctx.roundRect(-hw, -hh, hw * 2, hh * 2, 1.0);
  ctx.fill();
  ctx.stroke();

  ctx.save();
  ctx.beginPath();
  ctx.roundRect(-hw, -hh, hw * 2, hh * 2, 1.0);
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -hw, -hh, hw * 2, hh * 2, spec.materialFinish, 1.0);
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.16)';
  ctx.lineWidth = 0.22;
  for (let y = -hh + 1.4; y <= hh - 1.0; y += 1.55) {
    ctx.beginPath();
    ctx.moveTo(-hw, y);
    ctx.lineTo(hw, y);
    ctx.stroke();
  }
  ctx.restore();

  if (spec.labelStyle !== 'none') {
    if (spec.labelStyle === 'pharma_clinical') {
      ctx.fillStyle = spec.labelColor;
      ctx.beginPath();
      ctx.roundRect(-hw + 0.3, -hh + 0.3, hw * 2 - 0.6, 1.45, [0.7, 0.7, 0, 0]);
      ctx.fill();
      drawMedicalCross(ctx, -hw + 1.35, -hh + 1.02, 0.95, spec.labelPaper);
      if (spec.labelText && spec.labelText.trim()) {
        drawMicroLabelText(
          ctx,
          spec.labelText,
          0.75,
          -hh + 1.03,
          6.0,
          0.95,
          isColorLight(spec.labelColor) ? '#0f172a' : spec.labelPaper
        );
      } else {
        ctx.fillStyle = hexToRgba(spec.labelPaper, 0.78);
        ctx.fillRect(-2.6, -hh + 0.85, 5.8, 0.36);
      }
    } else {
      drawAdaptivePackagingLabel(ctx, -hw + 0.3, -hh + 0.3, hw * 2 - 0.6, 1.6, spec, {
        hasBarcode: false,
        goldFoil: false
      });
    }
  }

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
            : spec.labelColor || '#f8fafc';
          drawLitEllipse(ctx, px, py, 1.5, 0.96, 0, '#ffffff', slotColor, '#94a3b8', undefined, 0.28);
        } else {
          drawItemModel2D(ctx, innerId, px, py, 3.5, inner, true);
        }

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
        ctx.lineWidth = 0.34;
        ctx.beginPath();
        ctx.ellipse(px - 0.35, py - 0.28, 0.88, 0.44, -0.2, Math.PI, Math.PI * 2);
        ctx.stroke();
      } else {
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

  const isBlisterOpen = Boolean(spec.isOpen || (!isEmpty && remCount < 6));
  if (isBlisterOpen) {
    drawPackagingClosureDetail(ctx, -hw + 0.3, -hh + 0.3, hw * 2 - 0.6, spec.closureType, spec.capColor);
  }
  ctx.restore();
  return true;
}

// 19. Compact Folded Takeout Snack Box (Малая коробочка снек-бокс 0.25л)
function drawTakeoutBoxMini(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const spec = resolvePackagingVisualSpec(item, {
    tint: '#d6b282',
    accent: '#9a7144',
    labelColor: '#dc2626',
    labelAccent: '#f59e0b',
    labelPaper: '#fffbeb',
    labelStyle: 'classic_crest',
    materialFinish: 'kraft',
    closureType: 'pagoda_lock',
    capColor: '#e7cda4',
    size: 'mini'
  });
  const relScale = getRelativeSizeScale(spec.size, 'mini');
  const isOpen = spec.isOpen;

  ctx.save();
  ctx.scale(relScale, relScale);
  drawShadow(ctx, 5.6, 2.8, 6.2, 0.24);

  const traceBox = () => {
    ctx.beginPath();
    ctx.moveTo(-5.4, -4.1);
    ctx.lineTo(5.4, -4.1);
    ctx.lineTo(4.2, 5.5);
    ctx.lineTo(-4.2, 5.5);
    ctx.closePath();
  };

  const bGrad = ctx.createLinearGradient(-5.4, -4.1, 5.4, 5.5);
  bGrad.addColorStop(0.0, adjustHex(spec.tint, 0.22));
  bGrad.addColorStop(0.55, spec.tint);
  bGrad.addColorStop(1.0, spec.accent);
  ctx.fillStyle = bGrad;
  traceBox();
  ctx.fill();

  ctx.save();
  traceBox();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -5.4, -4.1, 10.8, 9.6, spec.materialFinish, 0.4);
  ctx.restore();

  ctx.strokeStyle = 'rgba(69, 26, 3, 0.32)';
  ctx.lineWidth = 0.42;
  ctx.beginPath();
  ctx.moveTo(-5.4, -4.1); ctx.lineTo(-3.6, 5.5);
  ctx.moveTo(5.4, -4.1); ctx.lineTo(3.6, 5.5);
  ctx.stroke();

  drawAdaptivePackagingLabel(ctx, -3.5, -1.6, 7.0, 5.2, spec, {
    inkColor: '#450a0a',
    goldFoil: false,
    hasBarcode: true,
    emblem: 'diamond'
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
    ctx.fillStyle = spec.capColor;
    ctx.beginPath();
    ctx.moveTo(-5.4, -4.1);
    ctx.lineTo(0, -5.3);
    ctx.lineTo(5.4, -4.1);
    ctx.closePath();
    ctx.fill();
    drawPackagingClosureDetail(ctx, -5.0, -4.3, 10.0, spec.closureType, spec.capColor);
  }
  ctx.restore();
  return true;
}

// 20. Square Apothecary Amber Glass Bottle (Стеклянный флакон 120мл)
function drawBottleGlass100(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const defaultOpen = Boolean(item?.isOpen || item?.fluidStorage?.attributes?.isOpened);
  const vis = resolveContainerVisualAttributes(
    'bottle_glass_100',
    item?.fluidStorage?.liquidId,
    item?.fluidStorage?.attributes,
    item?.originalCatalogId,
    item?.containerVisuals || item?.fluidStorage?.containerVisuals
  );
  const spec = resolvePackagingVisualSpec(item, {
    tint: rgbTupleToCss(vis.materialRgb),
    labelColor: vis.labelAccentRgb ? rgbTupleToCss(vis.labelAccentRgb) : '#16a34a',
    labelAccent: '#ca8a04',
    labelPaper: vis.labelRgb ? rgbTupleToCss(vis.labelRgb) : '#fef3c7',
    labelStyle: vis.labelRgb === null ? 'none' : 'classic_crest',
    materialFinish: 'transparent',
    closureType: 'screw_cap',
    capColor: vis.capRgb ? rgbTupleToCss(vis.capRgb) : '#18181b',
    size: 'mini',
    isOpen: defaultOpen
  });
  const relScale = getRelativeSizeScale(spec.size, 'mini');

  const hw =
    spec.shape === 'dropper_bottle'
      ? 3.45
      : spec.shape === 'canteen_flask'
      ? 4.75
      : spec.shape === 'glass_jar'
      ? 4.55
      : 4.2;
  const hnw = spec.shape === 'glass_jar' ? 3.45 : spec.shape === 'dropper_bottle' ? 1.3 : 1.6;
  const neckTopY = spec.shape === 'glass_jar' ? -5.8 : -6.7;
  const shoulderTopY = spec.shape === 'glass_jar' ? -4.7 : -4.7;
  const bodyTopY = spec.shape === 'glass_jar' ? -3.8 : -3.1;
  const botY = 6.6;

  ctx.save();
  ctx.scale(relScale, relScale);
  drawShadow(ctx, hw + 1.0, 2.2, botY + 0.6, 0.24);

  const traceBottle = () => {
    ctx.beginPath();
    if (spec.shape === 'canteen_flask') {
      ctx.moveTo(-hnw, neckTopY);
      ctx.lineTo(hnw, neckTopY);
      ctx.lineTo(hnw, shoulderTopY);
      ctx.bezierCurveTo(hw * 0.65, -2.5, hw, 0.8, hw, botY - 0.6);
      ctx.quadraticCurveTo(hw, botY + 0.3, hw - 0.9, botY + 0.3);
      ctx.lineTo(-hw + 0.9, botY + 0.3);
      ctx.quadraticCurveTo(-hw, botY + 0.3, -hw, botY - 0.6);
      ctx.bezierCurveTo(-hw, 0.8, -hw * 0.65, -2.5, -hnw, shoulderTopY);
      ctx.closePath();
    } else if (spec.shape === 'dropper_bottle') {
      ctx.moveTo(-hnw, neckTopY);
      ctx.lineTo(hnw, neckTopY);
      ctx.lineTo(hnw, shoulderTopY - 0.2);
      ctx.quadraticCurveTo(hw, shoulderTopY + 0.5, hw, bodyTopY);
      ctx.lineTo(hw, botY - 0.6);
      ctx.quadraticCurveTo(hw, botY + 0.3, hw - 0.8, botY + 0.3);
      ctx.lineTo(-hw + 0.8, botY + 0.3);
      ctx.quadraticCurveTo(-hw, botY + 0.3, -hw, botY - 0.6);
      ctx.lineTo(-hw, bodyTopY);
      ctx.quadraticCurveTo(-hw, shoulderTopY + 0.5, -hnw, shoulderTopY - 0.2);
      ctx.closePath();
    } else {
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
    }
  };

  const glassGrad = ctx.createLinearGradient(-hw, neckTopY, hw, botY);
  glassGrad.addColorStop(0.0, hexToRgba(adjustHex(spec.tint, 0.22), 0.88));
  glassGrad.addColorStop(0.38, hexToRgba(spec.tint, 0.78));
  glassGrad.addColorStop(0.78, hexToRgba(adjustHex(spec.tint, -0.18), 0.88));
  glassGrad.addColorStop(1.0, hexToRgba(adjustHex(spec.tint, -0.36), 0.94));
  ctx.fillStyle = glassGrad;
  traceBottle();
  ctx.fill();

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

  ctx.save();
  traceBottle();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -hw, neckTopY, hw * 2, botY - neckTopY + 1, spec.materialFinish, 1.0);
  ctx.restore();

  ctx.strokeStyle = hexToRgba(adjustHex(spec.tint, 0.3), 0.58);
  ctx.lineWidth = 0.48;
  ctx.beginPath();
  ctx.moveTo(-hw + 0.95, bodyTopY + 0.1);
  ctx.lineTo(-hw + 0.95, botY - 0.5);
  ctx.moveTo(hw - 0.95, bodyTopY + 0.1);
  ctx.lineTo(hw - 0.95, botY - 0.5);
  ctx.stroke();

  ctx.fillStyle = hexToRgba(adjustHex(spec.tint, -0.32), 0.68);
  ctx.fillRect(-hw + 0.6, botY - 0.85, hw * 2 - 1.2, 0.95);

  const availH = botY - bodyTopY - 0.6;
  const lblH = Math.max(4.4, availH * 0.6);
  const lblY = bodyTopY + (availH - lblH) * 0.45;
  drawAdaptivePackagingLabel(ctx, -hw + 0.7, lblY, hw * 2 - 1.4, lblH, spec, {
    inkColor: '#1e293b',
    goldFoil: true,
    hasBarcode: false,
    emblem: 'leaf'
  });

  drawGlossBand(ctx, -hw + 0.85, bodyTopY + 0.2, 0.95, botY - bodyTopY - 1.1, 0.44);

  ctx.strokeStyle = hexToRgba(adjustHex(spec.tint, -0.4), 0.75);
  ctx.lineWidth = 0.42;
  traceBottle();
  ctx.stroke();

  if (spec.isOpen) {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(0, neckTopY, hnw * 0.85, 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = hexToRgba(adjustHex(spec.tint, 0.35), 0.9);
    ctx.lineWidth = 0.48;
    ctx.beginPath();
    ctx.ellipse(0, neckTopY, hnw + 0.15, 0.72, 0, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    if (spec.closureType === 'screw_cap') {
      drawScrewCap(ctx, 0, neckTopY - 1.0, hnw * 2 + 0.7, 2.0, spec.capColor, true);
    } else {
      drawPackagingClosureDetail(ctx, -hnw - 0.35, neckTopY, (hnw + 0.35) * 2, spec.closureType, spec.capColor);
    }
  }
  ctx.restore();
  return true;
}

// 21. Mini Dropper Squeeze Bottle (Мини-флакон капельница 60мл)
function drawBottlePlastic50(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const defaultOpen = Boolean(item?.isOpen || item?.fluidStorage?.attributes?.isOpened);
  const vis = resolveContainerVisualAttributes(
    'bottle_plastic_50',
    item?.fluidStorage?.liquidId,
    item?.fluidStorage?.attributes,
    item?.originalCatalogId,
    item?.containerVisuals || item?.fluidStorage?.containerVisuals
  );
  const fs = item?.fluidStorage;
  const liqDef = fs?.liquidId ? LIQUID_REGISTRY[fs.liquidId as LiquidId] : undefined;
  const defaultBand =
    (vis.labelRgb && fs?.liquidId ? rgbTupleToCss(vis.labelRgb) : undefined) ||
    liqDef?.color ||
    (vis.labelAccentRgb ? rgbTupleToCss(vis.labelAccentRgb) : '#10b981');

  const spec = resolvePackagingVisualSpec(item, {
    tint: rgbTupleToCss(vis.materialRgb),
    labelColor: defaultBand,
    labelAccent: '#0284c7',
    labelPaper: '#ffffff',
    labelStyle: vis.labelRgb === null ? 'none' : 'pharma_clinical',
    materialFinish: 'frosted',
    closureType: 'dropper_cap',
    capColor: vis.capRgb ? rgbTupleToCss(vis.capRgb) : '#f8fafc',
    size: 'mini',
    isOpen: defaultOpen
  });
  const relScale = getRelativeSizeScale(spec.size, 'mini');

  const hw =
    spec.shape === 'canteen_flask'
      ? 4.05
      : spec.shape === 'square_bottle'
      ? 3.7
      : 3.4;
  const hnw = 1.35;
  const neckTopY = -4.2;
  const bodyTopY = -2.2;
  const botY = 6.2;

  ctx.save();
  ctx.scale(relScale, relScale);
  drawShadow(ctx, hw + 0.8, 2.0, botY + 0.6, 0.22);

  const traceBody = () => {
    ctx.beginPath();
    if (spec.shape === 'square_bottle') {
      ctx.moveTo(-hnw, neckTopY);
      ctx.lineTo(hnw, neckTopY);
      ctx.lineTo(hnw, neckTopY + 0.9);
      ctx.lineTo(hw, bodyTopY - 0.3);
      ctx.lineTo(hw, botY - 0.3);
      ctx.quadraticCurveTo(hw, botY + 0.3, hw - 0.5, botY + 0.3);
      ctx.lineTo(-hw + 0.5, botY + 0.3);
      ctx.quadraticCurveTo(-hw, botY + 0.3, -hw, botY - 0.3);
      ctx.lineTo(-hw, bodyTopY - 0.3);
      ctx.lineTo(-hnw, neckTopY + 0.9);
      ctx.closePath();
    } else if (spec.shape === 'canteen_flask') {
      ctx.moveTo(-hnw, neckTopY);
      ctx.lineTo(hnw, neckTopY);
      ctx.bezierCurveTo(hw * 0.72, neckTopY + 1.4, hw, 0.4, hw, botY - 0.5);
      ctx.quadraticCurveTo(hw, botY + 0.3, hw - 0.8, botY + 0.3);
      ctx.lineTo(-hw + 0.8, botY + 0.3);
      ctx.quadraticCurveTo(-hw, botY + 0.3, -hw, botY - 0.5);
      ctx.bezierCurveTo(-hw, 0.4, -hw * 0.72, neckTopY + 1.4, -hnw, neckTopY);
      ctx.closePath();
    } else {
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
    }
  };

  const bGrad = ctx.createLinearGradient(-hw, neckTopY, hw, botY);
  bGrad.addColorStop(0.0, adjustHex(spec.tint, 0.35));
  bGrad.addColorStop(0.45, hexToRgba(spec.tint, 0.92));
  bGrad.addColorStop(1.0, hexToRgba(adjustHex(spec.tint, -0.24), 0.96));
  ctx.fillStyle = bGrad;
  traceBody();
  ctx.fill();

  const maxCap = fs?.maxMl || fs?.capacityMl || 60;
  if (fs && fs.currentMl > 0) {
    const fillFrac = Math.min(1, fs.currentMl / maxCap);
    const fluidH = (botY - bodyTopY - 0.4) * fillFrac;
    const fluidTop = botY - fluidH - 0.2;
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

  ctx.save();
  traceBody();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -hw, neckTopY, hw * 2, botY - neckTopY + 1, spec.materialFinish, 0.8);
  ctx.restore();

  if (spec.labelStyle !== 'none') {
    drawAdaptivePackagingLabel(ctx, -hw + 0.45, -1.0, hw * 2 - 0.9, 5.2, spec, {
      cylindrical: true,
      hasBarcode: false,
      goldFoil: false,
      emblem: 'none'
    });
    if (spec.labelStyle === 'pharma_clinical') {
      ctx.fillStyle = spec.labelColor;
      ctx.beginPath();
      ctx.moveTo(0, 1.4);
      ctx.bezierCurveTo(0.85, 2.55, 0.78, 3.3, 0, 3.3);
      ctx.bezierCurveTo(-0.78, 3.3, -0.85, 2.55, 0, 1.4);
      ctx.fill();
    }
  }

  drawGlossBand(ctx, -hw + 0.75, bodyTopY, 0.78, botY - bodyTopY - 0.7, 0.42);
  ctx.strokeStyle = 'rgba(100, 116, 139, 0.62)';
  ctx.lineWidth = 0.42;
  traceBody();
  ctx.stroke();

  if (spec.isOpen) {
    ctx.fillStyle = spec.capColor;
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
    drawPackagingClosureDetail(ctx, -hnw - 0.25, neckTopY - 0.35, hnw * 2 + 0.5, spec.closureType, spec.capColor);
  }
  ctx.restore();
  return true;
}

// 22. Mini Heat-Sealed Kraft/Foil Spice Sachet (Мини-пакетик специй 60мл)
function drawPackageSachetMini(ctx: CanvasRenderingContext2D, item?: any): boolean {
  const fs = item?.fluidStorage;
  const sLiqId = fs?.liquidId;
  const liqDef = sLiqId ? LIQUID_REGISTRY[sLiqId as LiquidId] : undefined;
  const customC = fs?.attributes?.customColor || liqDef?.color || '#b45309';

  const spec = resolvePackagingVisualSpec(item, {
    tint: '#ead8b8',
    accent: '#cbb082',
    labelColor: fs?.attributes?.secondaryColor || customC,
    labelAccent: '#15803d',
    labelPaper: '#fffbeb',
    labelStyle: 'botanical',
    materialFinish: 'kraft',
    closureType: 'heat_seal',
    capColor: '#d6c19e',
    size: 'mini'
  });
  const relScale = getRelativeSizeScale(spec.size, 'mini');
  const isOpen = spec.isOpen;

  const hw = 4.1;
  const hh = 4.6;
  ctx.save();
  ctx.scale(relScale, relScale);
  drawShadow(ctx, hw + 0.5, 2.0, hh + 1.0, 0.2);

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
  paperGrad.addColorStop(0.0, adjustHex(spec.tint, 0.16));
  paperGrad.addColorStop(0.55, spec.tint);
  paperGrad.addColorStop(1.0, spec.accent);
  ctx.fillStyle = paperGrad;
  traceSachet();
  ctx.fill();

  ctx.save();
  traceSachet();
  ctx.clip();
  drawPackagingMaterialFinishOverlay(ctx, -hw, -hh, hw * 2, hh * 2, spec.materialFinish, 0.65);
  ctx.restore();

  drawCrimpedSeal(ctx, -hw, hh - 1.15, hw * 2, 1.15, spec.capColor, true, 0.62);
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
    drawCrimpedSeal(ctx, -hw, -hh, hw * 2, 1.15, spec.capColor, true, 0.62);
    if (spec.closureType !== 'heat_seal') {
      drawPackagingClosureDetail(ctx, -hw + 0.3, -hh + 1.35, (hw - 0.3) * 2, spec.closureType, spec.capColor);
    } else {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.5)';
      ctx.beginPath();
      ctx.moveTo(-hw, -hh + 1.6);
      ctx.lineTo(-hw + 0.55, -hh + 1.85);
      ctx.lineTo(-hw, -hh + 2.1);
      ctx.closePath();
      ctx.fill();
    }
  }

  drawAdaptivePackagingLabel(ctx, -3.15, -2.55, 6.3, 5.1, spec, {
    hasBarcode: false,
    goldFoil: false
  });

  if (spec.labelStyle === 'botanical') {
    ctx.fillStyle = spec.labelColor;
    ctx.beginPath();
    ctx.arc(0, 0.55, 1.05, 0, Math.PI * 2);
    ctx.fill();
    drawBotanicalLeaf(ctx, 0.75, -0.25, 1.35, 0.56, -0.45, '#22c55e', spec.labelAccent);
  }

  drawPouchCrinkles(ctx, -hw + 0.5, -hh + 1.2, hw * 2 - 1.0, hh * 2 - 2.4, 33, 0.2);
  ctx.strokeStyle = 'rgba(120, 53, 15, 0.42)';
  ctx.lineWidth = 0.36;
  traceSachet();
  ctx.stroke();
  ctx.restore();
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
