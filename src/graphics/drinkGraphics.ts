/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// Procedural 2D Canvas Studio Models for Drink, Oil, Vinegar & Sauce Vessels
import {
  drawShadow,
  drawBotanicalLeaf,
  drawMetalCanLid,
  drawGlassJarShell,
  applyCylinderLightingOverlay,
  drawStudioLabelPanel,
  drawScrewCap,
  drawCrownCap,
  drawMicroBarcode,
  drawPackagingMaterialFinishOverlay,
  drawPackagingClosureDetail,
  drawAdaptivePackagingLabel,
  resolvePackagingVisualSpec,
  ResolvedPackagingVisualSpec,
  adjustHex,
  hexToRgba,
  drawMicroLabelText,
  getRelativePackagingScale,
  isColorLight
} from './itemGraphicShared';

function resolveLiquidParams(item: any, defaultHex?: string, defaultBot?: string) {
  const fs = item?.fluidStorage;
  if (!fs) {
    return {
      hasLiquid: Boolean(defaultHex),
      topHex: defaultHex,
      botHex: defaultBot || (defaultHex ? adjustHex(defaultHex, -0.25) : undefined),
      fillRatio: 0.7
    };
  }
  const hasLiquid = fs.currentMl > 0;
  const topHex = fs.attributes?.customColor || defaultHex || '#38bdf8';
  const botHex = fs.attributes?.customColor
    ? adjustHex(fs.attributes.customColor, -0.28)
    : defaultBot || adjustHex(topHex, -0.28);
  const fillRatio = fs.maxMl > 0 ? Math.max(0.08, Math.min(1, fs.currentMl / fs.maxMl)) : 0;
  return { hasLiquid, topHex, botHex, fillRatio };
}

interface PetBottleSpec {
  w: number;
  topY: number;
  botY: number;
  plasticTint: string;
  liquidTop?: string;
  liquidBot?: string;
  liquidLevelY?: number;
  emptyCrinkled?: boolean;
  ribCount?: number;
  capColor: string;
  labelBand: string;
  labelPaper: string;
  labelAccent: string;
  emblem: 'circle' | 'crest' | 'diamond' | 'leaf' | 'none';
  visualSpec?: ResolvedPackagingVisualSpec;
}

function drawStudioPetBottle(ctx: CanvasRenderingContext2D, spec: PetBottleSpec) {
  const v = spec.visualSpec;
  const {
    w,
    topY,
    botY,
    liquidTop,
    liquidBot,
    liquidLevelY = topY + (botY - topY) * 0.32,
    emptyCrinkled = false,
    ribCount = 2,
    emblem
  } = spec;
  const plasticTint = v?.tint || spec.plasticTint;
  const capColor = v?.capColor || spec.capColor;
  const labelBand = v?.labelColor || spec.labelBand;
  const labelPaper = v?.labelPaper || spec.labelPaper;
  const labelAccent = v?.labelAccent || spec.labelAccent;
  const finish = v?.materialFinish || 'glossy';
  const closureType = v?.closureType || 'screw_cap';
  const labelStyle = v?.labelStyle || 'classic_crest';
  const isOpen = v?.isOpen ?? false;
  const relScale = getRelativePackagingScale(v?.size, 'medium');
  const rawShape = (v?.shape as string | undefined) || 'pet_bottle';
  const isSquare = rawShape === 'square_bottle' || rawShape === 'square' || rawShape === 'carton_box' || rawShape === 'folded_brick';
  const isDropper = rawShape === 'dropper_bottle' || rawShape === 'sleek';
  const isFlask = rawShape === 'flask' || rawShape === 'canteen_flask' || rawShape === 'jerrycan';

  const hw = (isFlask ? w * 1.12 : isDropper ? w * 0.82 : w) * 0.5;
  const shY = topY + (isSquare ? 2.4 : 2.8);
  const neckW = Math.min(2.2, hw * 0.44);
  const waistY = (shY + botY) * 0.5;

  ctx.save();
  ctx.scale(relScale, relScale);

  const traceBody = () => {
    ctx.beginPath();
    ctx.moveTo(-neckW, topY);
    ctx.lineTo(neckW, topY);
    ctx.lineTo(neckW, topY + 1.2);
    if (isSquare) {
      ctx.lineTo(hw, shY);
      ctx.lineTo(hw, botY - 0.5);
      ctx.quadraticCurveTo(hw, botY + 0.4, hw - 0.9, botY + 0.45);
      ctx.lineTo(-hw + 0.9, botY + 0.45);
      ctx.quadraticCurveTo(-hw, botY + 0.4, -hw, botY - 0.5);
      ctx.lineTo(-hw, shY);
      ctx.lineTo(-neckW, topY + 1.2);
    } else if (isFlask) {
      ctx.quadraticCurveTo(hw * 0.95, topY + 1.6, hw, shY + 0.5);
      ctx.lineTo(hw, botY - 1.0);
      ctx.quadraticCurveTo(0, botY + 0.8, -hw, botY - 1.0);
      ctx.lineTo(-hw, shY + 0.5);
      ctx.quadraticCurveTo(-hw * 0.95, topY + 1.6, -neckW, topY + 1.2);
    } else if (isDropper) {
      ctx.quadraticCurveTo(hw * 0.9, shY - 0.4, hw, shY + 0.8);
      ctx.lineTo(hw, botY - 0.8);
      ctx.quadraticCurveTo(0, botY + 0.5, -hw, botY - 0.8);
      ctx.lineTo(-hw, shY + 0.8);
      ctx.quadraticCurveTo(-hw * 0.9, shY - 0.4, -neckW, topY + 1.2);
    } else {
      ctx.bezierCurveTo(hw * 0.92, topY + 1.6, hw, shY, hw, shY + 1.4);
      ctx.bezierCurveTo(hw * 0.98, waistY - 0.6, hw * 0.88, waistY, hw * 0.94, waistY + 1.6);
      ctx.lineTo(hw * 0.94, botY - 1.3);
      ctx.quadraticCurveTo(hw * 0.92, botY + 0.5, hw * 0.55, botY + 0.65);
      ctx.quadraticCurveTo(0, botY + 0.85, -hw * 0.55, botY + 0.65);
      ctx.quadraticCurveTo(-hw * 0.92, botY + 0.5, -hw * 0.94, botY - 1.3);
      ctx.lineTo(-hw * 0.94, waistY + 1.6);
      ctx.bezierCurveTo(-hw * 0.88, waistY, -hw * 0.98, waistY - 0.6, -hw, shY + 1.4);
      ctx.bezierCurveTo(-hw, shY, -hw * 0.92, topY + 1.6, -neckW, topY + 1.2);
    }
    ctx.closePath();
  };

  // Translucent PET shell background
  const shellGrad = ctx.createLinearGradient(-hw, 0, hw, 0);
  shellGrad.addColorStop(0.0, hexToRgba(adjustHex(plasticTint, -0.25), emptyCrinkled ? 0.34 : 0.62));
  shellGrad.addColorStop(0.24, hexToRgba(adjustHex(plasticTint, 0.35), emptyCrinkled ? 0.28 : 0.48));
  shellGrad.addColorStop(0.55, hexToRgba(plasticTint, emptyCrinkled ? 0.14 : 0.28));
  shellGrad.addColorStop(0.88, hexToRgba(adjustHex(plasticTint, -0.2), emptyCrinkled ? 0.3 : 0.55));
  shellGrad.addColorStop(1.0, hexToRgba(adjustHex(plasticTint, -0.35), emptyCrinkled ? 0.38 : 0.68));
  ctx.fillStyle = shellGrad;
  traceBody();
  ctx.fill();

  // Interior liquid column + surface finish clipped inside PET walls
  ctx.save();
  traceBody();
  ctx.clip();

  if (!emptyCrinkled && liquidTop && liquidBot) {
    const liqGrad = ctx.createLinearGradient(0, liquidLevelY, 0, botY + 0.8);
    liqGrad.addColorStop(0.0, liquidTop);
    liqGrad.addColorStop(0.55, adjustHex(liquidTop, -0.14));
    liqGrad.addColorStop(1.0, liquidBot);
    ctx.fillStyle = liqGrad;
    ctx.fillRect(-hw - 0.5, liquidLevelY, w + 1, botY - liquidLevelY + 1.2);

    applyCylinderLightingOverlay(ctx, -hw, liquidLevelY, w, botY - liquidLevelY + 1.2, 0.26, 0.34);

    ctx.fillStyle = hexToRgba(adjustHex(liquidTop, 0.45), 0.72);
    ctx.beginPath();
    ctx.ellipse(0, liquidLevelY, hw * 0.92, 0.65, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = 0.24;
    ctx.stroke();

    ctx.fillStyle = 'rgba(15, 23, 42, 0.16)';
    for (const bx of [-hw * 0.48, 0, hw * 0.48]) {
      ctx.beginPath();
      ctx.ellipse(bx, botY - 0.2, hw * 0.26, 0.75, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  } else if (emptyCrinkled) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
    ctx.lineWidth = 0.35;
    ctx.beginPath();
    ctx.moveTo(-hw * 0.65, shY + 1.2);
    ctx.lineTo(hw * 0.25, waistY);
    ctx.lineTo(-hw * 0.4, botY - 1.5);
    ctx.moveTo(hw * 0.55, shY + 1.8);
    ctx.lineTo(-hw * 0.2, waistY + 1.2);
    ctx.lineTo(hw * 0.45, botY - 2.2);
    ctx.stroke();
  }

  if (finish !== 'transparent') {
    drawPackagingMaterialFinishOverlay(ctx, -hw, topY, w, botY - topY + 1, finish, 17);
  }
  ctx.restore();

  // Structural blow-molded annular ribs or square flutes
  const hasCustomAccent = Boolean(v?.accent && v.accent !== adjustHex(plasticTint, -0.18));
  ctx.strokeStyle = hasCustomAccent ? hexToRgba(v!.accent, 0.55) : 'rgba(255, 255, 255, 0.38)';
  ctx.lineWidth = 0.28;
  if (isSquare) {
    for (const fx of [-hw * 0.55, hw * 0.55]) {
      ctx.beginPath();
      ctx.moveTo(fx, shY + 0.8);
      ctx.lineTo(fx, botY - 0.8);
      ctx.stroke();
    }
  } else {
    for (let i = 0; i < ribCount; i++) {
      const ry = shY + 1.6 + i * 1.1;
      ctx.beginPath();
      ctx.moveTo(-hw * 0.9, ry);
      ctx.quadraticCurveTo(0, ry + 0.42, hw * 0.9, ry);
      ctx.stroke();
    }
  }
  ctx.beginPath();
  ctx.moveTo(-hw * 0.9, botY - 1.6);
  ctx.quadraticCurveTo(0, botY - 1.2, hw * 0.9, botY - 1.6);
  ctx.stroke();
  if (hasCustomAccent) {
    ctx.fillStyle = hexToRgba(v!.accent, 0.72);
    ctx.fillRect(-neckW - 0.35, topY + 0.95, (neckW + 0.35) * 2, 0.42);
  }

  // Wrap-around label
  if (labelStyle !== 'none') {
    const lblH = Math.min(4.6, (botY - shY) * 0.42);
    const lblY = waistY - lblH * 0.45;
    if (v) {
      drawAdaptivePackagingLabel(ctx, -hw * 0.94, lblY, w * 0.94, lblH, v, {
        hasBarcode: !emptyCrinkled,
        cylindrical: true,
        emblem,
        goldFoil: false
      });
    } else {
      drawStudioLabelPanel(ctx, -hw * 0.94, lblY, w * 0.94, lblH, {
        paperColor: labelPaper,
        bandColor: labelBand,
        accentColor: labelAccent,
        inkColor: '#0f172a',
        goldFoil: false,
        hasBarcode: !emptyCrinkled,
        emblem,
        cylindrical: true
      });
    }
  }

  // Softbox specular pillar + right rim
  const fGrad = ctx.createLinearGradient(-hw * 0.72, 0, -hw * 0.36, 0);
  fGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.05)');
  fGrad.addColorStop(0.42, 'rgba(255, 255, 255, 0.62)');
  fGrad.addColorStop(1.0, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = fGrad;
  ctx.fillRect(-hw * 0.72, shY, hw * 0.36, botY - shY - 0.6);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
  ctx.fillRect(hw * 0.66, shY + 0.4, hw * 0.14, botY - shY - 1.2);

  ctx.strokeStyle = hexToRgba(adjustHex(plasticTint, -0.45), 0.55);
  ctx.lineWidth = 0.34;
  traceBody();
  ctx.stroke();

  if (isOpen) {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(0, topY, neckW * 0.85, 0.42, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (closureType !== 'none') {
    if (closureType === 'crown_cap') {
      drawCrownCap(ctx, 0, topY - 1.2, neckW * 2.15, 1.5, capColor);
    } else if (closureType === 'screw_cap' || closureType === 'tuck_flap' || closureType === 'heat_seal') {
      drawScrewCap(ctx, 0, topY - 1.65, neckW * 2.15, 2.05, capColor, true);
    } else {
      drawPackagingClosureDetail(ctx, -neckW * 1.05, topY + 0.1, neckW * 2.1, closureType, capColor);
    }
  }
  ctx.restore();
}

interface GlassBottleSpec {
  glassHex: string;
  glassTintAlpha?: number;
  liquidHex?: string;
  liquidTopY?: number;
  w?: number;
  topY?: number;
  botY?: number;
  shoulderStyle?: 'bordeaux' | 'burgundy' | 'square' | 'tapered';
  closure?: 'capsule' | 'crown' | 'screw' | 'pourer' | 'cork' | 'none';
  closureColor: string;
  foilCollarColor?: string;
  labelPaper?: string;
  labelBand?: string;
  labelAccent?: string;
  labelStyle?: 'studio' | 'hex_soy' | 'crest';
  emblem?: 'circle' | 'crest' | 'diamond' | 'leaf' | 'none';
  visualSpec?: ResolvedPackagingVisualSpec;
}

function drawStudioGlassBottle(ctx: CanvasRenderingContext2D, spec: GlassBottleSpec) {
  const v = spec.visualSpec;
  const glassHex = v?.tint || spec.glassHex;
  const glassTintAlpha = spec.glassTintAlpha ?? 0.88;
  const liquidHex = spec.liquidHex;
  const liquidTopY = spec.liquidTopY ?? -1.6;
  const w = spec.w ?? 8.4;
  const topY = spec.topY ?? -8.4;
  const botY = spec.botY ?? 7.2;

  let shoulderStyle: 'bordeaux' | 'burgundy' | 'square' | 'tapered' = spec.shoulderStyle ?? 'bordeaux';
  const rawShape: string | undefined = v?.shape;
  if (rawShape === 'square' || rawShape === 'square_bottle' || rawShape === 'flat_flask' || rawShape === 'rect_box' || rawShape === 'carton_box' || rawShape === 'folded_brick' || rawShape === 'flask' || rawShape === 'canteen_flask' || rawShape === 'jerrycan') {
    shoulderStyle = 'square';
  } else if (rawShape === 'burgundy' || rawShape === 'bulbous' || rawShape === 'amphora' || rawShape === 'glass_jar' || rawShape === 'wicker_basket') {
    shoulderStyle = 'burgundy';
  } else if (rawShape === 'tapered_jar' || rawShape === 'pinched' || rawShape === 'dropper_bottle') {
    shoulderStyle = 'tapered';
  } else if (rawShape === 'bordeaux' || rawShape === 'classic' || rawShape === 'sleek' || rawShape === 'glass_bottle') {
    shoulderStyle = 'bordeaux';
  }

  let closure: 'capsule' | 'crown' | 'screw' | 'pourer' | 'cork' | 'none' = spec.closure ?? 'screw';
  if (v?.closureType === 'none') closure = 'none';
  else if (v?.closureType === 'crown_cap') closure = 'crown';
  else if (v?.closureType === 'cork_plug') closure = 'cork';
  else if (v?.closureType === 'peel_foil' || v?.closureType === 'tuck_flap') closure = 'capsule';
  else if (v?.closureType === 'snap_lid') closure = 'pourer';
  else if (v?.closureType === 'screw_cap') closure = 'screw';

  const closureColor = v?.capColor || spec.closureColor;
  const foilCollarColor = spec.foilCollarColor || (v?.accent && v.accent !== adjustHex(v.tint, -0.18) ? v.accent : undefined);
  const labelPaper = v?.labelPaper || spec.labelPaper || '#f8f5ec';
  const labelBand = v?.labelColor || spec.labelBand || '#1e293b';
  const labelAccent = v?.labelAccent || spec.labelAccent || '#b45309';
  const labelStyle = v?.labelStyle;
  const defaultCardStyle = spec.labelStyle ?? 'studio';
  const emblem = spec.emblem ?? 'crest';
  const finish = v?.materialFinish || 'transparent';
  const isOpen = v?.isOpen ?? false;
  const relScale = getRelativePackagingScale(v?.size, 'medium');

  const hw = w * 0.5;
  const neckW = Math.min(1.75, hw * 0.38);
  const shY = shoulderStyle === 'burgundy' ? -0.8 : -2.6;

  ctx.save();
  ctx.scale(relScale, relScale);

  const traceBottle = () => {
    ctx.beginPath();
    ctx.moveTo(-neckW, topY);
    ctx.lineTo(neckW, topY);
    ctx.lineTo(neckW, -5.2);
    if (shoulderStyle === 'tapered') {
      ctx.quadraticCurveTo(hw * 0.8, -1.0, hw, botY - 0.8);
    } else if (shoulderStyle === 'square') {
      ctx.quadraticCurveTo(hw * 0.98, -4.6, hw, -3.0);
      ctx.lineTo(hw, botY - 1.1);
    } else if (shoulderStyle === 'burgundy') {
      ctx.bezierCurveTo(neckW * 1.1, -3.2, hw, shY - 1.8, hw, shY + 1.2);
      ctx.lineTo(hw * 0.96, botY - 1.0);
    } else {
      ctx.bezierCurveTo(neckW * 1.2, -4.2, hw, -4.0, hw, shY);
      ctx.lineTo(hw * 0.96, botY - 1.0);
    }
    ctx.quadraticCurveTo(hw * 0.94, botY + 0.4, hw * 0.52, botY + 0.55);
    ctx.quadraticCurveTo(0, botY + 0.72, -hw * 0.52, botY + 0.55);
    ctx.quadraticCurveTo(-hw * 0.94, botY + 0.4, -hw * 0.96, botY - 1.0);
    if (shoulderStyle === 'tapered') {
      ctx.lineTo(-hw, botY - 0.8);
      ctx.quadraticCurveTo(-hw * 0.8, -1.0, -neckW, -5.2);
    } else if (shoulderStyle === 'square') {
      ctx.lineTo(-hw, -3.0);
      ctx.quadraticCurveTo(-hw * 0.98, -4.6, -neckW, -5.2);
    } else if (shoulderStyle === 'burgundy') {
      ctx.lineTo(-hw, shY + 1.2);
      ctx.bezierCurveTo(-hw, shY - 1.8, -neckW * 1.1, -3.2, -neckW, -5.2);
    } else {
      ctx.lineTo(-hw, shY);
      ctx.bezierCurveTo(-hw, -4.0, -neckW * 1.2, -4.2, -neckW, -5.2);
    }
    ctx.closePath();
  };

  const gGrad = ctx.createLinearGradient(-hw, 0, hw, 0);
  gGrad.addColorStop(0.0, hexToRgba(adjustHex(glassHex, -0.35), glassTintAlpha));
  gGrad.addColorStop(0.24, hexToRgba(adjustHex(glassHex, 0.32), glassTintAlpha * 0.86));
  gGrad.addColorStop(0.54, hexToRgba(glassHex, glassTintAlpha * 0.76));
  gGrad.addColorStop(0.86, hexToRgba(adjustHex(glassHex, -0.28), glassTintAlpha * 0.92));
  gGrad.addColorStop(1.0, hexToRgba(adjustHex(glassHex, -0.45), glassTintAlpha));
  ctx.fillStyle = gGrad;
  traceBottle();
  ctx.fill();

  ctx.save();
  traceBottle();
  ctx.clip();

  if (liquidHex) {
    const lGrad = ctx.createLinearGradient(-hw, liquidTopY, hw, botY);
    lGrad.addColorStop(0.0, adjustHex(liquidHex, -0.15));
    lGrad.addColorStop(0.32, adjustHex(liquidHex, 0.16));
    lGrad.addColorStop(0.75, liquidHex);
    lGrad.addColorStop(1.0, adjustHex(liquidHex, -0.38));
    ctx.fillStyle = lGrad;
    ctx.fillRect(-hw - 0.5, liquidTopY, w + 1, botY - liquidTopY + 1.2);

    ctx.fillStyle = hexToRgba(adjustHex(liquidHex, 0.45), 0.55);
    ctx.beginPath();
    ctx.ellipse(0, liquidTopY, hw * 0.9, 0.55, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  const puntGrad = ctx.createLinearGradient(0, botY - 1.8, 0, botY + 0.6);
  puntGrad.addColorStop(0.0, 'rgba(255, 255, 255, 0.08)');
  puntGrad.addColorStop(0.45, 'rgba(226, 232, 240, 0.34)');
  puntGrad.addColorStop(1.0, 'rgba(15, 23, 42, 0.48)');
  ctx.fillStyle = puntGrad;
  ctx.fillRect(-hw, botY - 1.5, w, 2.2);

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
  ctx.lineWidth = 0.35;
  ctx.beginPath();
  ctx.arc(0, botY + 0.6, hw * 0.48, Math.PI * 1.1, Math.PI * 1.9);
  ctx.stroke();

  if (finish !== 'transparent') {
    drawPackagingMaterialFinishOverlay(ctx, -hw, topY, w, botY - topY + 1, finish, 23);
  }
  applyCylinderLightingOverlay(ctx, -hw, topY, w, botY - topY + 1, 0.22, 0.34);
  ctx.restore();

  ctx.fillStyle = hexToRgba(adjustHex(glassHex, 0.28), 0.72);
  ctx.beginPath();
  ctx.roundRect(-neckW - 0.28, topY + 0.9, (neckW + 0.28) * 2, 0.65, 0.25);
  ctx.fill();

  if (foilCollarColor) {
    const fGrad = ctx.createLinearGradient(-neckW - 0.1, 0, neckW + 0.1, 0);
    fGrad.addColorStop(0, adjustHex(foilCollarColor, -0.35));
    fGrad.addColorStop(0.32, adjustHex(foilCollarColor, 0.35));
    fGrad.addColorStop(0.75, foilCollarColor);
    fGrad.addColorStop(1, adjustHex(foilCollarColor, -0.4));
    ctx.fillStyle = fGrad;
    ctx.fillRect(-neckW - 0.1, -6.2, (neckW + 0.1) * 2, 1.5);
  }

  // Front label
  if (labelStyle !== 'none') {
    if (defaultCardStyle === 'hex_soy' && (!labelStyle || labelStyle === 'classic_crest')) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(0, 0.4);
      ctx.lineTo(2.45, 1.5);
      ctx.lineTo(2.45, 4.15);
      ctx.lineTo(0, 5.25);
      ctx.lineTo(-2.45, 4.15);
      ctx.lineTo(-2.45, 1.5);
      ctx.closePath();
      ctx.fillStyle = labelPaper;
      ctx.fill();
      ctx.strokeStyle = labelAccent;
      ctx.lineWidth = 0.32;
      ctx.stroke();
      ctx.fillStyle = labelBand;
      ctx.fillRect(-1.45, 2.3, 2.9, 0.85);
      if (v?.labelText && v.labelText.trim()) {
        const ink = isColorLight(labelPaper) ? '#0f172a' : '#ffffff';
        drawMicroLabelText(ctx, v.labelText, 0, 3.7, 3.6, 0.72, ink);
      } else {
        ctx.fillStyle = '#0f172a';
        ctx.fillRect(-1.1, 3.55, 2.2, 0.35);
      }
      ctx.restore();
    } else {
      const lblH = shoulderStyle === 'tapered' ? 4.2 : 5.2;
      const lblY = shoulderStyle === 'tapered' ? 1.2 : 0.2;
      const lblW = w * (shoulderStyle === 'tapered' ? 0.68 : 0.86);
      if (v) {
        drawAdaptivePackagingLabel(ctx, -lblW * 0.5, lblY, lblW, lblH, v, {
          hasBarcode: lblW >= 6.8,
          cylindrical: true,
          emblem,
          goldFoil: true
        });
      } else {
        drawStudioLabelPanel(ctx, -lblW * 0.5, lblY, lblW, lblH, {
          paperColor: labelPaper,
          bandColor: labelBand,
          accentColor: labelAccent,
          inkColor: '#1e293b',
          goldFoil: true,
          hasBarcode: lblW >= 6.8,
          emblem,
          cylindrical: true
        });
      }
    }
  }

  const sGrad = ctx.createLinearGradient(-hw * 0.72, 0, -hw * 0.35, 0);
  sGrad.addColorStop(0, 'rgba(255, 255, 255, 0.08)');
  sGrad.addColorStop(0.45, 'rgba(255, 255, 255, 0.58)');
  sGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sGrad;
  ctx.fillRect(-hw * 0.72, shY + 0.5, hw * 0.34, botY - shY - 1.5);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.42)';
  ctx.fillRect(-neckW * 0.68, topY + 0.5, neckW * 0.35, 3.2);
  ctx.fillRect(hw * 0.68, shY + 0.8, hw * 0.14, botY - shY - 2.0);

  ctx.strokeStyle = hexToRgba(adjustHex(glassHex, -0.5), 0.52);
  ctx.lineWidth = 0.34;
  traceBottle();
  ctx.stroke();

  if (isOpen) {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(0, topY, neckW * 0.82, 0.38, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (v?.closureType && ['dropper_cap', 'spray_nozzle', 'wire_twist', 'plastic_clip'].includes(v.closureType)) {
    drawPackagingClosureDetail(ctx, -neckW * 1.1, topY + 0.2, neckW * 2.2, v.closureType, closureColor);
  } else if (closure === 'crown') {
    drawCrownCap(ctx, 0, topY - 1.35, neckW * 2.3, 1.55, closureColor);
  } else if (closure === 'capsule') {
    const capH = 3.1;
    const cGrad = ctx.createLinearGradient(-neckW - 0.2, 0, neckW + 0.2, 0);
    cGrad.addColorStop(0, adjustHex(closureColor, -0.4));
    cGrad.addColorStop(0.3, adjustHex(closureColor, 0.25));
    cGrad.addColorStop(0.7, closureColor);
    cGrad.addColorStop(1, adjustHex(closureColor, -0.45));
    ctx.fillStyle = cGrad;
    ctx.beginPath();
    ctx.roundRect(-neckW - 0.18, topY - 1.4, (neckW + 0.18) * 2, capH, 0.45);
    ctx.fill();
    ctx.fillStyle = labelAccent;
    ctx.fillRect(-neckW - 0.18, topY + 0.8, (neckW + 0.18) * 2, 0.32);
  } else if (closure === 'pourer') {
    drawScrewCap(ctx, 0, topY - 1.8, neckW * 2.2, 2.2, closureColor, false);
    ctx.fillStyle = closureColor;
    ctx.beginPath();
    ctx.moveTo(-neckW - 1.0, topY - 1.1);
    ctx.lineTo(-neckW * 1.9, topY - 1.5);
    ctx.lineTo(-neckW * 1.8, topY - 0.5);
    ctx.lineTo(-neckW - 0.6, topY - 0.3);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(neckW + 1.0, topY - 1.1);
    ctx.lineTo(neckW * 1.9, topY - 1.5);
    ctx.lineTo(neckW * 1.8, topY - 0.5);
    ctx.lineTo(neckW + 0.6, topY - 0.3);
    ctx.closePath();
    ctx.fill();
  } else if (closure === 'cork') {
    const corkGrad = ctx.createLinearGradient(-neckW, 0, neckW, 0);
    corkGrad.addColorStop(0, '#92400e');
    corkGrad.addColorStop(0.4, '#d97706');
    corkGrad.addColorStop(1, '#78350f');
    ctx.fillStyle = corkGrad;
    ctx.beginPath();
    ctx.roundRect(-neckW * 0.92, topY - 1.2, neckW * 1.84, 1.8, 0.35);
    ctx.fill();
  } else if (closure !== 'none') {
    drawScrewCap(ctx, 0, topY - 1.7, neckW * 2.18, 2.1, closureColor, true);
  }
  ctx.restore();
}

function drawStudioAluminumCan(
  ctx: CanvasRenderingContext2D,
  w: number,
  topY: number,
  botY: number,
  defaultBodyHex: string,
  defaultAccentHex: string,
  variant: 'cola' | 'cola_zero' | 'energy' | 'beer',
  visualSpec?: ResolvedPackagingVisualSpec
) {
  const bodyHex = visualSpec?.tint || defaultBodyHex;
  const accentHex = visualSpec?.labelAccent || visualSpec?.accent || defaultAccentHex;
  const labelBand = visualSpec?.labelColor || defaultAccentHex;
  const labelPaper = visualSpec?.labelPaper || '#fdf8e8';
  const labelStyle = visualSpec?.labelStyle || (variant === 'beer' ? 'classic_crest' : 'minimal_band');
  const finish = visualSpec?.materialFinish || 'metallic';
  const lidColor = visualSpec?.capColor || '#cbd5e1';
  const isOpen = visualSpec?.isOpen ?? false;
  const relScale = getRelativePackagingScale(visualSpec?.size, 'medium');
  const rawShape = (visualSpec?.shape as string | undefined) || '';

  const hw = w * 0.5;
  const lidRx = hw * 0.91;
  const neckY = topY + 1.35;

  ctx.save();
  ctx.scale(relScale, relScale);

  const botGrad = ctx.createLinearGradient(-lidRx, 0, lidRx, 0);
  botGrad.addColorStop(0, '#64748b');
  botGrad.addColorStop(0.3, '#f1f5f9');
  botGrad.addColorStop(0.7, '#94a3b8');
  botGrad.addColorStop(1, '#475569');
  ctx.fillStyle = botGrad;
  ctx.beginPath();
  ctx.ellipse(0, botY - 0.35, lidRx, 1.35, 0, 0, Math.PI * 2);
  ctx.fill();

  const traceCanBody = () => {
    ctx.beginPath();
    ctx.moveTo(-lidRx, topY + 0.3);
    ctx.lineTo(lidRx, topY + 0.3);
    ctx.lineTo(hw, neckY);
    ctx.lineTo(hw, botY - 1.1);
    ctx.lineTo(lidRx, botY - 0.3);
    ctx.quadraticCurveTo(0, botY + 0.45, -lidRx, botY - 0.3);
    ctx.lineTo(-hw, botY - 1.1);
    ctx.lineTo(-hw, neckY);
    ctx.closePath();
  };

  const bGrad = ctx.createLinearGradient(-hw, 0, hw, 0);
  bGrad.addColorStop(0.0, adjustHex(bodyHex, -0.35));
  bGrad.addColorStop(0.22, adjustHex(bodyHex, 0.3));
  bGrad.addColorStop(0.42, bodyHex);
  bGrad.addColorStop(0.78, adjustHex(bodyHex, -0.25));
  bGrad.addColorStop(0.95, adjustHex(bodyHex, -0.45));
  bGrad.addColorStop(1.0, adjustHex(bodyHex, -0.18));
  ctx.fillStyle = bGrad;
  traceCanBody();
  ctx.fill();

  ctx.save();
  traceCanBody();
  ctx.clip();

  const shGrad = ctx.createLinearGradient(-hw, 0, hw, 0);
  shGrad.addColorStop(0, adjustHex(lidColor, -0.35));
  shGrad.addColorStop(0.28, adjustHex(lidColor, 0.3));
  shGrad.addColorStop(0.6, lidColor);
  shGrad.addColorStop(1, adjustHex(lidColor, -0.4));
  ctx.fillStyle = shGrad;
  ctx.fillRect(-hw, topY, w, 1.45);

  if (labelStyle !== 'none') {
    if (variant === 'beer') {
      ctx.fillStyle = 'rgba(248, 250, 252, 0.9)';
      ctx.beginPath();
      ctx.moveTo(-hw, neckY + 0.4);
      ctx.lineTo(hw, neckY + 0.4);
      ctx.lineTo(hw, neckY + 1.8);
      ctx.quadraticCurveTo(2.0, neckY + 2.6, 0, neckY + 1.7);
      ctx.quadraticCurveTo(-2.2, neckY + 0.9, -hw, neckY + 2.0);
      ctx.closePath();
      ctx.fill();

      if (visualSpec) {
        drawAdaptivePackagingLabel(ctx, -hw * 0.84, -1.6, w * 0.84, 5.8, visualSpec, {
          hasBarcode: true,
          goldFoil: true,
          emblem: 'crest',
          cylindrical: false
        });
      } else {
        drawStudioLabelPanel(ctx, -hw * 0.84, -1.6, w * 0.84, 5.8, {
          paperColor: labelPaper,
          bandColor: labelBand,
          accentColor: accentHex,
          inkColor: '#14532d',
          goldFoil: true,
          hasBarcode: true,
          emblem: 'crest',
          cylindrical: false
        });
      }
    } else if (visualSpec && visualSpec.labelStyle !== 'minimal_band' && visualSpec.labelStyle !== 'stripe_modern') {
      drawAdaptivePackagingLabel(ctx, -hw * 0.86, -2.4, w * 0.86, 6.2, visualSpec, {
        hasBarcode: true,
        cylindrical: true
      });
    } else if (variant === 'cola' || variant === 'cola_zero') {
      ctx.strokeStyle = variant === 'cola_zero' ? labelBand : labelPaper;
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.moveTo(-hw - 0.5, 2.8);
      ctx.bezierCurveTo(-1.8, 0.4, 1.5, 2.4, hw + 0.5, -0.8);
      ctx.stroke();

      ctx.strokeStyle = hexToRgba(accentHex, 0.8);
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(-hw - 0.5, 3.8);
      ctx.bezierCurveTo(-1.8, 1.5, 1.5, 3.4, hw + 0.5, 0.2);
      ctx.stroke();

      if (variant === 'cola_zero') {
        ctx.fillStyle = labelBand;
        ctx.fillRect(-hw, -2.5, w, 2.2);
        if (visualSpec?.labelText && visualSpec.labelText.trim()) {
          const ink = isColorLight(labelBand) ? '#0f172a' : labelPaper;
          drawMicroLabelText(ctx, visualSpec.labelText, 0, -1.4, w * 0.84, 1.0, ink);
        } else {
          ctx.fillStyle = labelPaper;
          ctx.fillRect(-2.6, -1.7, 5.2, 0.55);
        }
      } else if (visualSpec?.labelText && visualSpec.labelText.trim()) {
        const ink = isColorLight(bodyHex) ? '#0f172a' : labelPaper;
        drawMicroLabelText(ctx, visualSpec.labelText, 0, -2.1, w * 0.84, 1.05, ink);
      }
      drawMicroBarcode(ctx, hw - 2.6, 3.4, 2.0, 2.2, '#0f172a', labelPaper);
    } else if (variant === 'energy') {
      ctx.strokeStyle = labelBand;
      ctx.lineWidth = 0.45;
      ctx.beginPath();
      ctx.moveTo(-hw, -4.4);
      ctx.lineTo(hw, -2.6);
      ctx.moveTo(-hw, 4.4);
      ctx.lineTo(hw, 2.6);
      ctx.stroke();

      const boltGrad = ctx.createLinearGradient(-2, -4, 2, 4);
      boltGrad.addColorStop(0, adjustHex(accentHex, 0.35));
      boltGrad.addColorStop(0.5, accentHex);
      boltGrad.addColorStop(1, adjustHex(accentHex, -0.25));
      ctx.fillStyle = boltGrad;
      ctx.beginPath();
      ctx.moveTo(0.8, -4.4);
      ctx.lineTo(-2.5, 0.2);
      ctx.lineTo(-0.2, 0.2);
      ctx.lineTo(-1.1, 4.4);
      ctx.lineTo(2.6, -0.4);
      ctx.lineTo(0.2, -0.4);
      ctx.closePath();
      ctx.fill();
      if (visualSpec?.labelText && visualSpec.labelText.trim()) {
        const ink = isColorLight(bodyHex) ? '#0f172a' : labelPaper;
        drawMicroLabelText(ctx, visualSpec.labelText, 0, -4.4, w * 0.84, 0.9, ink);
      }
      drawMicroBarcode(ctx, -hw + 0.7, 3.4, 1.8, 2.2, '#0f172a', labelPaper);
    }
  }

  if (rawShape === 'ribbed_drum' || rawShape === 'tin_can' || rawShape === 'glass_jar' || rawShape === 'wicker_basket') {
    ctx.strokeStyle = 'rgba(15, 23, 42, 0.28)';
    ctx.lineWidth = 0.36;
    for (let ry = neckY + 1.6; ry < botY - 1.4; ry += 2.1) {
      ctx.beginPath();
      ctx.moveTo(-hw, ry);
      ctx.lineTo(hw, ry);
      ctx.stroke();
    }
  }

  drawPackagingMaterialFinishOverlay(ctx, -hw, topY, w, botY - topY, finish, 31);
  applyCylinderLightingOverlay(ctx, -hw, topY, w, botY - topY, 0.34, 0.34);
  ctx.restore();

  ctx.strokeStyle = 'rgba(15, 23, 42, 0.34)';
  ctx.lineWidth = 0.32;
  traceCanBody();
  ctx.stroke();

  if (visualSpec?.accent && visualSpec.accent !== adjustHex(bodyHex, -0.18)) {
    ctx.strokeStyle = hexToRgba(visualSpec.accent, 0.75);
    ctx.lineWidth = 0.42;
    ctx.beginPath();
    ctx.ellipse(0, topY + 0.3, lidRx, 1.15, 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (visualSpec?.closureType === 'none') {
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(0, topY + 0.15, lidRx * 0.88, 1.25, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    drawMetalCanLid(ctx, 0, topY + 0.1, lidRx, 1.55, !isOpen, lidColor);
  }
  ctx.restore();
}

export function drawDrinkItem(ctx: CanvasRenderingContext2D, itemId: string, item?: any): boolean {
  switch (itemId) {
    // Standard 0.5L PET Plastic Water Bottle
    case 'drinking_water':
    case 'bottle_plastic_500':
    case 'bottle_water':
    case 'mineral_water':
    case 'water_bottle': {
      drawShadow(ctx, 5.8, 2.3, 7.8, 0.24);
      const liq = resolveLiquidParams(item, '#7dd3fc', '#0284c7');
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#bae6fd',
        accent: '#0284c7',
        capColor: '#0284c7',
        labelColor: '#0284c7',
        labelPaper: '#f8fafc',
        labelAccent: '#38bdf8',
        labelStyle: 'classic_crest',
        materialFinish: 'glossy',
        closureType: 'screw_cap'
      });
      drawStudioPetBottle(ctx, {
        w: 8.6,
        topY: -7.8,
        botY: 7.2,
        plasticTint: spec.tint,
        liquidTop: liq.hasLiquid ? liq.topHex : undefined,
        liquidBot: liq.hasLiquid ? liq.botHex : undefined,
        liquidLevelY: 6.2 - liq.fillRatio * 9.0,
        ribCount: 2,
        capColor: spec.capColor,
        labelBand: spec.labelColor,
        labelPaper: spec.labelPaper,
        labelAccent: spec.labelAccent,
        emblem: 'circle',
        visualSpec: spec
      });
      return true;
    }

    // Tall 1.5L Large PET Plastic Water Bottle
    case 'drinking_water_1500':
    case 'bottle_plastic_1500': {
      drawShadow(ctx, 6.8, 2.6, 8.6, 0.26);
      const liq = resolveLiquidParams(item, '#7dd3fc', '#0284c7');
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#bae6fd',
        accent: '#0369a1',
        capColor: '#0284c7',
        labelColor: '#0369a1',
        labelPaper: '#ffffff',
        labelAccent: '#38bdf8',
        labelStyle: 'classic_crest',
        materialFinish: 'glossy',
        closureType: 'screw_cap'
      });
      drawStudioPetBottle(ctx, {
        w: 10.2,
        topY: -10.4,
        botY: 8.2,
        plasticTint: spec.tint,
        liquidTop: liq.hasLiquid ? liq.topHex : undefined,
        liquidBot: liq.hasLiquid ? liq.botHex : undefined,
        liquidLevelY: 7.0 - liq.fillRatio * 11.4,
        ribCount: 3,
        capColor: spec.capColor,
        labelBand: spec.labelColor,
        labelPaper: spec.labelPaper,
        labelAccent: spec.labelAccent,
        emblem: 'crest',
        visualSpec: spec
      });
      return true;
    }

    // Empty Transparent Crinkled PET Bottle
    case 'bottle_empty':
    case 'water_bottle_empty': {
      drawShadow(ctx, 5.6, 2.1, 7.6, 0.16);
      const liq = resolveLiquidParams(item, undefined, undefined);
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#e0f2fe',
        accent: '#94a3b8',
        capColor: '#0284c7',
        labelColor: '#94a3b8',
        labelPaper: '#f8fafc',
        labelAccent: '#cbd5e1',
        labelStyle: 'classic_crest',
        materialFinish: 'transparent',
        closureType: 'screw_cap'
      });
      drawStudioPetBottle(ctx, {
        w: 8.4,
        topY: -7.8,
        botY: 7.1,
        plasticTint: spec.tint,
        liquidTop: liq.hasLiquid ? liq.topHex : undefined,
        liquidBot: liq.hasLiquid ? liq.botHex : undefined,
        liquidLevelY: 6.0 - liq.fillRatio * 9.0,
        emptyCrinkled: !liq.hasLiquid,
        ribCount: 2,
        capColor: spec.capColor,
        labelBand: spec.labelColor,
        labelPaper: spec.labelPaper,
        labelAccent: spec.labelAccent,
        emblem: 'none',
        visualSpec: spec
      });
      return true;
    }

    // Glass Milk Bottle with Foil Cap & Cream Collar
    case 'milk_bottle': {
      drawShadow(ctx, 6.2, 2.5, 7.8, 0.25);
      const liq = resolveLiquidParams(item, '#f8fafc', '#cbd5e1');
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#e2e8f0',
        accent: '#ca8a04',
        capColor: '#ca8a04',
        labelPaper: '#fffbeb',
        labelColor: '#15803d',
        labelAccent: '#eab308',
        labelStyle: 'classic_crest',
        materialFinish: 'transparent',
        closureType: 'peel_foil'
      });
      drawStudioGlassBottle(ctx, {
        glassHex: spec.tint,
        glassTintAlpha: 0.9,
        liquidHex: liq.hasLiquid ? liq.topHex : undefined,
        liquidTopY: 6.2 - liq.fillRatio * 9.2,
        w: 8.8,
        topY: -8.2,
        botY: 7.2,
        shoulderStyle: 'burgundy',
        closure: 'capsule',
        closureColor: spec.capColor,
        labelPaper: spec.labelPaper,
        labelBand: spec.labelColor,
        labelAccent: spec.labelAccent,
        emblem: 'leaf',
        visualSpec: spec
      });
      return true;
    }

    // Dark Amber Ribbed 1.5L Bread Kvas Bottle
    case 'kvas':
    case 'kvas_bottle': {
      drawShadow(ctx, 6.4, 2.5, 7.8, 0.25);
      const liq = resolveLiquidParams(item, '#b45309', '#451a03');
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#78350f',
        accent: '#451a03',
        capColor: '#451a03',
        labelColor: '#78350f',
        labelPaper: '#fef3c7',
        labelAccent: '#d97706',
        labelStyle: 'classic_crest',
        materialFinish: 'glossy',
        closureType: 'screw_cap'
      });
      drawStudioPetBottle(ctx, {
        w: 9.2,
        topY: -8.4,
        botY: 7.2,
        plasticTint: spec.tint,
        liquidTop: liq.hasLiquid ? liq.topHex : undefined,
        liquidBot: liq.hasLiquid ? liq.botHex : undefined,
        liquidLevelY: 6.2 - liq.fillRatio * 9.4,
        ribCount: 2,
        capColor: spec.capColor,
        labelBand: spec.labelColor,
        labelPaper: spec.labelPaper,
        labelAccent: spec.labelAccent,
        emblem: 'crest',
        visualSpec: spec
      });
      return true;
    }

    case 'soda_can':
    case 'can_alu_330':
    case 'cola_can':
    case 'cola': {
      drawShadow(ctx, 6.2, 2.4, 7.8, 0.25);
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#dc2626',
        accent: '#ffffff',
        labelColor: '#ffffff',
        labelAccent: '#fecaca',
        labelPaper: '#f8fafc',
        labelStyle: 'minimal_band',
        materialFinish: 'metallic',
        closureType: 'peel_foil',
        capColor: '#cbd5e1'
      });
      drawStudioAluminumCan(ctx, 10.6, -6.2, 7.6, '#dc2626', '#ffffff', 'cola', spec);
      return true;
    }

    case 'energy_drink': {
      drawShadow(ctx, 5.8, 2.3, 7.8, 0.25);
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#0f172a',
        accent: '#facc15',
        labelColor: '#06b6d4',
        labelAccent: '#facc15',
        labelPaper: '#f8fafc',
        labelStyle: 'stripe_modern',
        materialFinish: 'metallic',
        closureType: 'peel_foil',
        capColor: '#cbd5e1'
      });
      drawStudioAluminumCan(ctx, 9.6, -7.4, 7.6, '#0f172a', '#facc15', 'energy', spec);
      return true;
    }

    case 'cola_zero': {
      drawShadow(ctx, 6.2, 2.4, 7.8, 0.25);
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#18181b',
        accent: '#dc2626',
        labelColor: '#dc2626',
        labelAccent: '#e2e8f0',
        labelPaper: '#ffffff',
        labelStyle: 'minimal_band',
        materialFinish: 'matte',
        closureType: 'peel_foil',
        capColor: '#cbd5e1'
      });
      drawStudioAluminumCan(ctx, 10.6, -6.2, 7.6, '#18181b', '#dc2626', 'cola_zero', spec);
      return true;
    }

    case 'can_beer':
    case 'beer_can': {
      drawShadow(ctx, 6.2, 2.4, 7.8, 0.25);
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#15803d',
        accent: '#eab308',
        labelColor: '#14532d',
        labelAccent: '#d97706',
        labelPaper: '#fdf8e8',
        labelStyle: 'classic_crest',
        materialFinish: 'metallic',
        closureType: 'peel_foil',
        capColor: '#cbd5e1'
      });
      drawStudioAluminumCan(ctx, 10.8, -6.4, 7.6, '#15803d', '#eab308', 'beer', spec);
      return true;
    }

    // Takeaway Espresso / Hot Coffee Paper Cup with Corrugated Sleeve
    case 'hot_coffee':
    case 'coffee':
    case 'paper_cup':
    case 'coffee_cup':
    case 'plastic_cup':
    case 'coffee_cup_empty': {
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#f1f5f9',
        accent: '#92400e',
        labelColor: '#451a03',
        labelAccent: '#d97706',
        labelPaper: '#fef3c7',
        labelStyle: 'kraft_stamp',
        materialFinish: 'matte',
        closureType: 'snap_lid',
        capColor: '#18181b'
      });
      const cupScale = getRelativePackagingScale(spec.size, 'medium');
      ctx.save();
      ctx.scale(cupScale, cupScale);
      drawShadow(ctx, 6.0, 2.4, 7.8, 0.24);

      const traceCup = () => {
        ctx.beginPath();
        ctx.moveTo(-5.0, -5.2);
        ctx.lineTo(5.0, -5.2);
        ctx.lineTo(3.8, 7.0);
        ctx.quadraticCurveTo(0, 7.75, -3.8, 7.0);
        ctx.closePath();
      };

      const cupGrad = ctx.createLinearGradient(-5, 0, 5, 0);
      cupGrad.addColorStop(0.0, adjustHex(spec.tint, -0.14));
      cupGrad.addColorStop(0.28, adjustHex(spec.tint, 0.14));
      cupGrad.addColorStop(0.65, spec.tint);
      cupGrad.addColorStop(1.0, adjustHex(spec.tint, -0.26));
      ctx.fillStyle = cupGrad;
      traceCup();
      ctx.fill();

      ctx.save();
      traceCup();
      ctx.clip();

      if (spec.labelStyle !== 'none') {
        const sleeveColor = item?.containerAccentColor || spec.labelColor || spec.accent;
        const slGrad = ctx.createLinearGradient(-4.8, 0, 4.8, 0);
        slGrad.addColorStop(0.0, adjustHex(sleeveColor, -0.2));
        slGrad.addColorStop(0.3, adjustHex(sleeveColor, 0.15));
        slGrad.addColorStop(0.7, sleeveColor);
        slGrad.addColorStop(1.0, adjustHex(sleeveColor, -0.35));
        ctx.fillStyle = slGrad;
        ctx.fillRect(-5.2, -1.8, 10.4, 5.4);

        ctx.strokeStyle = 'rgba(28, 12, 3, 0.3)';
        ctx.lineWidth = 0.28;
        for (let rx = -4.2; rx <= 4.2; rx += 0.72) {
          ctx.beginPath();
          ctx.moveTo(rx, -1.8);
          ctx.lineTo(rx * 0.9, 3.6);
          ctx.stroke();
        }
        ctx.strokeStyle = 'rgba(254, 243, 199, 0.16)';
        ctx.lineWidth = 0.22;
        for (let rx = -4.0; rx <= 4.0; rx += 0.72) {
          ctx.beginPath();
          ctx.moveTo(rx + 0.22, -1.8);
          ctx.lineTo(rx * 0.9 + 0.2, 3.6);
          ctx.stroke();
        }

        if (spec.labelStyle === 'kraft_stamp') {
          ctx.fillStyle = spec.labelPaper;
          ctx.beginPath();
          ctx.arc(0, 0.9, 1.75, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = spec.labelColor;
          ctx.beginPath();
          ctx.ellipse(0, 0.9, 0.9, 1.2, 0.25, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = spec.labelPaper;
          ctx.lineWidth = 0.34;
          ctx.beginPath();
          ctx.moveTo(-0.15, -0.1);
          ctx.quadraticCurveTo(0.35, 0.9, -0.15, 1.9);
          ctx.stroke();
          if (spec.labelText && spec.labelText.trim()) {
            const ink = isColorLight(sleeveColor) ? '#0f172a' : '#fef3c7';
            drawMicroLabelText(ctx, spec.labelText, 0, 3.05, 6.8, 0.72, ink);
          }
        } else {
          drawAdaptivePackagingLabel(ctx, -3.6, -1.2, 7.2, 4.2, spec, {
            hasBarcode: false,
            cylindrical: true
          });
        }
      }

      drawPackagingMaterialFinishOverlay(ctx, -5.2, -5.2, 10.4, 13.0, spec.materialFinish, 41);

      ctx.fillStyle = 'rgba(15, 23, 42, 0.28)';
      ctx.fillRect(-5.2, -5.2, 10.4, 0.8);
      ctx.restore();

      if (!spec.isOpen && spec.closureType !== 'none') {
        const lidHex = spec.capColor;
        const lidGrad = ctx.createLinearGradient(-5.6, 0, 5.6, 0);
        lidGrad.addColorStop(0.0, adjustHex(lidHex, -0.25));
        lidGrad.addColorStop(0.32, adjustHex(lidHex, 0.22));
        lidGrad.addColorStop(0.75, lidHex);
        lidGrad.addColorStop(1.0, adjustHex(lidHex, -0.35));
        ctx.fillStyle = lidGrad;
        ctx.beginPath();
        ctx.roundRect(-5.6, -6.5, 11.2, 1.75, 0.65);
        ctx.fill();

        ctx.fillStyle = adjustHex(lidHex, 0.12);
        ctx.beginPath();
        ctx.roundRect(-4.6, -7.8, 9.2, 1.65, 0.55);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
        ctx.fillRect(-4.0, -7.6, 8.0, 0.32);

        ctx.fillStyle = '#09090b';
        ctx.beginPath();
        ctx.ellipse(1.6, -7.25, 0.78, 0.32, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(-1.8, -7.2, 0.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.ellipse(0, -5.2, 4.7, 0.8, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return true;
    }

    // Tetra Brik / Gable Carton Citrus Juice (1L)
    case 'fresh_juice':
    case 'tetra_pack_1000':
    case 'tetra_pack_1000_open':
    case 'juice_pack':
    case 'juice':
    case 'juice_box': {
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#ea580c',
        accent: '#c2410c',
        labelColor: '#15803d',
        labelAccent: '#f97316',
        labelPaper: '#fffbeb',
        labelStyle: 'botanical',
        materialFinish: 'matte',
        closureType: 'screw_cap',
        capColor: '#f8fafc',
        isOpen: itemId === 'tetra_pack_1000_open'
      });
      const juiceScale = getRelativePackagingScale(spec.size, 'medium');
      ctx.save();
      ctx.scale(juiceScale, juiceScale);
      drawShadow(ctx, 6.6, 2.5, 7.8, 0.24);

      const frontGrad = ctx.createLinearGradient(-5.2, -5.5, 2.8, 7.2);
      frontGrad.addColorStop(0.0, adjustHex(spec.tint, 0.16));
      frontGrad.addColorStop(0.55, spec.tint);
      frontGrad.addColorStop(1.0, adjustHex(spec.accent, -0.05));
      ctx.fillStyle = frontGrad;
      ctx.beginPath();
      ctx.roundRect(-5.2, -5.6, 8.0, 12.8, [0.4, 0, 0.4, 0.6]);
      ctx.fill();

      ctx.fillStyle = adjustHex(spec.accent, -0.2);
      ctx.beginPath();
      ctx.moveTo(2.8, -5.6);
      ctx.lineTo(5.2, -4.6);
      ctx.lineTo(5.2, 6.4);
      ctx.lineTo(2.8, 7.2);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = adjustHex(spec.tint, 0.28);
      ctx.beginPath();
      ctx.moveTo(-5.2, -5.6);
      ctx.lineTo(-2.8, -7.3);
      ctx.lineTo(5.2, -4.6);
      ctx.lineTo(2.8, -5.6);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = spec.accent;
      ctx.beginPath();
      ctx.moveTo(-5.2, -5.6);
      ctx.lineTo(-3.4, -7.0);
      ctx.lineTo(2.8, -5.6);
      ctx.closePath();
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(-5.2, -5.6, 10.4, 12.8, 0.4);
      ctx.clip();
      drawPackagingMaterialFinishOverlay(ctx, -5.2, -5.6, 10.4, 12.8, spec.materialFinish, 53);
      ctx.restore();

      if (spec.labelStyle !== 'none') {
        if (spec.labelStyle !== 'botanical') {
          drawAdaptivePackagingLabel(ctx, -4.4, -3.6, 6.4, 8.8, spec, { hasBarcode: false, emblem: 'leaf' });
        } else {
          ctx.fillStyle = spec.labelPaper;
          ctx.beginPath();
          ctx.roundRect(-4.4, -3.6, 6.4, 8.8, 0.45);
          ctx.fill();
          ctx.fillStyle = spec.labelColor;
          ctx.fillRect(-4.4, -3.6, 6.4, 1.45);
          if (spec.labelText && spec.labelText.trim()) {
            const ink = isColorLight(spec.labelColor) ? '#0f172a' : '#ffffff';
            drawMicroLabelText(ctx, spec.labelText, -1.2, -2.85, 5.6, 0.82, ink);
          } else {
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(-3.2, -3.05, 4.0, 0.4);
          }

          drawBotanicalLeaf(ctx, 0.3, -0.4, 2.2, 0.72, -0.55, '#4ade80', spec.labelColor);
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(-1.2, 1.4, 2.25, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = spec.labelAccent;
          ctx.beginPath();
          ctx.arc(-1.2, 1.4, 1.88, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#fef9c3';
          ctx.lineWidth = 0.28;
          for (let i = 0; i < 8; i++) {
            const a = (i * Math.PI) / 4;
            ctx.beginPath();
            ctx.moveTo(-1.2, 1.4);
            ctx.lineTo(-1.2 + Math.cos(a) * 1.85, 1.4 + Math.sin(a) * 1.85);
            ctx.stroke();
          }
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.arc(-1.2, 1.4, 0.3, 0, Math.PI * 2);
          ctx.fill();
        }
        drawMicroBarcode(ctx, 3.25, 1.8, 1.5, 2.8, '#0f172a', spec.labelPaper);
      }

      if (spec.closureType !== 'none') {
        if (spec.isOpen) {
          drawScrewCap(ctx, 0.6, -6.4, 2.1, 0.75, spec.capColor, false);
          ctx.fillStyle = '#0f172a';
          ctx.beginPath();
          ctx.ellipse(0.6, -6.4, 0.72, 0.34, 0, 0, Math.PI * 2);
          ctx.fill();
        } else if (spec.closureType === 'screw_cap' || spec.closureType === 'snap_lid') {
          drawScrewCap(ctx, 0.6, -6.9, 2.1, 1.35, spec.capColor, false);
        } else {
          drawPackagingClosureDetail(ctx, -0.6, -6.0, 2.4, spec.closureType, spec.capColor);
        }
      }
      ctx.restore();
      return true;
    }

    // Artisan Cappuccino with Microfoam Rosetta
    case 'cappuccino': {
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#78350f',
        accent: '#451a03',
        labelPaper: '#fef3c7',
        labelColor: '#78350f',
        labelStyle: 'minimal_band',
        materialFinish: 'ceramic',
        closureType: 'none'
      });
      const capScale = getRelativePackagingScale(spec.size, 'medium');
      ctx.save();
      ctx.scale(capScale, capScale);
      drawShadow(ctx, 6.0, 2.4, 7.8, 0.24);
      const cupGrad = ctx.createLinearGradient(-5.2, 0, 5.2, 0);
      cupGrad.addColorStop(0.0, adjustHex(spec.accent, -0.15));
      cupGrad.addColorStop(0.32, adjustHex(spec.tint, 0.14));
      cupGrad.addColorStop(0.75, spec.tint);
      cupGrad.addColorStop(1.0, adjustHex(spec.accent, -0.3));
      ctx.fillStyle = cupGrad;
      ctx.beginPath();
      ctx.moveTo(-5.2, -3.8);
      ctx.lineTo(5.2, -3.8);
      ctx.lineTo(3.9, 7.0);
      ctx.quadraticCurveTo(0, 7.75, -3.9, 7.0);
      ctx.closePath();
      ctx.fill();

      if (spec.labelStyle !== 'none') {
        ctx.fillStyle = spec.labelPaper;
        ctx.fillRect(-4.7, 0.2, 9.4, 3.0);
        if (spec.labelText && spec.labelText.trim()) {
          const ink = isColorLight(spec.labelPaper) ? spec.labelColor : '#ffffff';
          drawMicroLabelText(ctx, spec.labelText, 0, 1.7, 8.2, 1.0, ink);
        } else {
          ctx.fillStyle = spec.labelColor;
          ctx.fillRect(-2.8, 1.15, 5.6, 0.45);
          ctx.fillRect(-1.8, 2.0, 3.6, 0.35);
        }
      }

      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 0.55;
      ctx.beginPath();
      ctx.ellipse(0, -3.8, 5.25, 2.15, 0, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#b45309';
      ctx.beginPath();
      ctx.ellipse(0, -3.8, 4.95, 1.9, 0, 0, Math.PI * 2);
      ctx.fill();

      const foamGrad = ctx.createRadialGradient(-0.8, -4.1, 0.3, 0, -3.8, 4.4);
      foamGrad.addColorStop(0.0, '#ffffff');
      foamGrad.addColorStop(0.7, '#fefce8');
      foamGrad.addColorStop(1.0, '#d97706');
      ctx.fillStyle = foamGrad;
      ctx.beginPath();
      ctx.ellipse(0, -3.8, 4.35, 1.65, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#78350f';
      ctx.beginPath();
      ctx.arc(-0.55, -3.9, 0.65, 0, Math.PI * 2);
      ctx.arc(0.55, -3.9, 0.65, 0, Math.PI * 2);
      ctx.moveTo(-1.15, -3.7);
      ctx.lineTo(0, -2.75);
      ctx.lineTo(1.15, -3.7);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
      return true;
    }

    // Borosilicate Double-Wall Tea Glass
    case 'tea_green':
    case 'tea_cup':
    case 'tea': {
      const teaScale = getRelativePackagingScale(item?.packagingSize, 'medium');
      ctx.save();
      ctx.scale(teaScale, teaScale);
      drawShadow(ctx, 6.2, 2.5, 7.8, 0.22);

      ctx.strokeStyle = 'rgba(203, 213, 225, 0.85)';
      ctx.lineWidth = 1.45;
      ctx.beginPath();
      ctx.arc(5.1, 1.2, 2.8, -Math.PI * 0.44, Math.PI * 0.44);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 0.45;
      ctx.beginPath();
      ctx.arc(5.2, 1.0, 2.95, -Math.PI * 0.36, Math.PI * 0.12);
      ctx.stroke();

      const glGrad = ctx.createLinearGradient(-5.2, 0, 5.2, 0);
      glGrad.addColorStop(0.0, 'rgba(148, 163, 184, 0.42)');
      glGrad.addColorStop(0.28, 'rgba(255, 255, 255, 0.46)');
      glGrad.addColorStop(0.75, 'rgba(226, 232, 240, 0.25)');
      glGrad.addColorStop(1.0, 'rgba(100, 116, 139, 0.48)');
      ctx.fillStyle = glGrad;
      ctx.beginPath();
      ctx.roundRect(-5.2, -3.8, 10.4, 10.8, [0.8, 0.8, 3.2, 3.2]);
      ctx.fill();

      const teaGrad = ctx.createRadialGradient(-1, 1.5, 0.4, 0, 2.2, 5.8);
      teaGrad.addColorStop(0.0, '#6ee7b7');
      teaGrad.addColorStop(0.45, '#10b981');
      teaGrad.addColorStop(1.0, '#065f46');
      ctx.fillStyle = teaGrad;
      ctx.beginPath();
      ctx.roundRect(-4.5, -2.0, 9.0, 8.2, [0.3, 0.3, 2.6, 2.6]);
      ctx.fill();

      ctx.fillStyle = 'rgba(167, 243, 208, 0.72)';
      ctx.beginPath();
      ctx.ellipse(0, -2.0, 4.45, 0.85, 0, 0, Math.PI * 2);
      ctx.fill();
      drawBotanicalLeaf(ctx, -1.6, -1.9, 3.0, 0.82, 0.14, '#34d399', '#065f46');

      ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.fillRect(-3.8, -3.2, 1.1, 8.8);
      ctx.fillStyle = 'rgba(226, 232, 240, 0.52)';
      ctx.beginPath();
      ctx.roundRect(-4.5, 5.6, 9.0, 1.3, [0, 0, 2.6, 2.6]);
      ctx.fill();

      ctx.strokeStyle = '#f8fafc';
      ctx.lineWidth = 0.55;
      ctx.beginPath();
      ctx.moveTo(1.2, -2.0);
      ctx.quadraticCurveTo(-2.6, -5.2, -6.1, -0.6);
      ctx.stroke();

      ctx.fillStyle = '#fffbeb';
      ctx.beginPath();
      ctx.roundRect(-7.2, -0.8, 2.1, 2.5, 0.3);
      ctx.fill();
      ctx.fillStyle = '#15803d';
      ctx.fillRect(-6.8, 0.1, 1.3, 0.75);
      ctx.restore();
      return true;
    }

    // Filled Stainless Steel Army Flask
    case 'camp_flask': {
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#cbd5e1',
        accent: '#64748b',
        capColor: '#94a3b8',
        labelStyle: 'none',
        materialFinish: 'metallic',
        closureType: 'screw_cap'
      });
      const flScale = getRelativePackagingScale(spec.size, 'medium');
      ctx.save();
      ctx.scale(flScale, flScale);
      drawShadow(ctx, 7.2, 2.7, 7.8, 0.25);
      const stGrad = ctx.createLinearGradient(-6.2, 0, 6.2, 0);
      stGrad.addColorStop(0.0, adjustHex(spec.accent, -0.1));
      stGrad.addColorStop(0.24, adjustHex(spec.tint, 0.22));
      stGrad.addColorStop(0.46, spec.tint);
      stGrad.addColorStop(0.82, adjustHex(spec.accent, -0.05));
      stGrad.addColorStop(1.0, spec.accent);
      ctx.fillStyle = stGrad;
      ctx.beginPath();
      ctx.roundRect(-6.2, -4.4, 12.4, 11.8, 2.4);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(-6.2, -4.4, 12.4, 11.8, 2.4);
      ctx.clip();
      drawPackagingMaterialFinishOverlay(ctx, -6.2, -4.4, 12.4, 11.8, spec.materialFinish, 61);
      ctx.restore();

      ctx.strokeStyle = 'rgba(15, 23, 42, 0.25)';
      ctx.lineWidth = 0.35;
      ctx.beginPath();
      ctx.roundRect(-6.2, -4.4, 12.4, 11.8, 2.4);
      ctx.stroke();

      if (spec.labelStyle !== 'none') {
        drawAdaptivePackagingLabel(ctx, -4.6, -1.6, 9.2, 5.8, spec, { hasBarcode: false, cylindrical: true });
      } else if (spec.labelText && spec.labelText.trim()) {
        const ink = isColorLight(spec.tint) ? '#1e293b' : '#f8fafc';
        drawMicroLabelText(ctx, spec.labelText, 0, 1.4, 9.0, 1.25, ink);
      } else {
        ctx.strokeStyle = 'rgba(51, 65, 85, 0.45)';
        ctx.lineWidth = 0.55;
        ctx.beginPath();
        ctx.moveTo(0, -1.6);
        ctx.lineTo(2.4, 1.4);
        ctx.lineTo(0, 4.4);
        ctx.lineTo(-2.4, 1.4);
        ctx.closePath();
        ctx.stroke();
      }

      ctx.strokeStyle = adjustHex(spec.capColor, -0.25);
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(-1.8, -5.6);
      ctx.lineTo(-3.1, -6.8);
      ctx.lineTo(-2.2, -7.8);
      ctx.stroke();

      ctx.fillStyle = spec.tint;
      ctx.fillRect(-1.4, -6.2, 2.8, 1.9);
      if (spec.isOpen) {
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.ellipse(0, -6.2, 1.1, 0.4, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (spec.closureType !== 'none') {
        drawScrewCap(ctx, 0, -8.3, 4.2, 2.2, spec.capColor, false);
      }
      ctx.restore();
      return true;
    }

    // Empty Army Flask with Open Hollow Neck & Dangling Cap
    case 'camp_flask_empty': {
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#94a3b8',
        accent: '#475569',
        capColor: '#64748b',
        labelStyle: 'none',
        materialFinish: 'metallic',
        closureType: 'screw_cap',
        isOpen: true
      });
      const fleScale = getRelativePackagingScale(spec.size, 'medium');
      ctx.save();
      ctx.scale(fleScale, fleScale);
      drawShadow(ctx, 7.0, 2.5, 7.6, 0.2);
      const stGrad = ctx.createLinearGradient(-6.2, 0, 6.2, 0);
      stGrad.addColorStop(0.0, adjustHex(spec.accent, -0.05));
      stGrad.addColorStop(0.24, adjustHex(spec.tint, 0.2));
      stGrad.addColorStop(0.5, spec.tint);
      stGrad.addColorStop(0.85, spec.accent);
      stGrad.addColorStop(1.0, adjustHex(spec.tint, -0.12));
      ctx.fillStyle = stGrad;
      ctx.beginPath();
      ctx.roundRect(-6.2, -4.4, 12.4, 11.8, 2.4);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(-6.2, -4.4, 12.4, 11.8, 2.4);
      ctx.clip();
      drawPackagingMaterialFinishOverlay(ctx, -6.2, -4.4, 12.4, 11.8, spec.materialFinish, 62);
      ctx.restore();

      if (spec.labelStyle !== 'none') {
        drawAdaptivePackagingLabel(ctx, -4.6, -1.6, 9.2, 5.8, spec, { hasBarcode: false, cylindrical: true });
      } else if (spec.labelText && spec.labelText.trim()) {
        const ink = isColorLight(spec.tint) ? '#1e293b' : '#f8fafc';
        drawMicroLabelText(ctx, spec.labelText, 0, 1.4, 9.0, 1.25, ink);
      }

      ctx.fillStyle = adjustHex(spec.tint, 0.14);
      ctx.fillRect(-1.4, -6.4, 2.8, 2.1);
      ctx.strokeStyle = spec.accent;
      ctx.lineWidth = 0.28;
      ctx.beginPath();
      ctx.moveTo(-1.4, -5.8); ctx.lineTo(1.4, -5.4);
      ctx.moveTo(-1.4, -5.1); ctx.lineTo(1.4, -4.7);
      ctx.stroke();
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.ellipse(0, -6.4, 1.1, 0.45, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = spec.accent;
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(-1.4, -5.3);
      ctx.quadraticCurveTo(-4.0, -5.8, -4.4, -2.8);
      ctx.stroke();
      if (spec.closureType !== 'none') {
        drawScrewCap(ctx, -4.4, -3.2, 3.2, 2.4, spec.capColor, false);
      }
      ctx.restore();
      return true;
    }

    // Heavy Vacuum Stainless Thermos (1.0L)
    case 'thermos': {
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#cbd5e1',
        accent: '#0f172a',
        capColor: '#1e293b',
        labelAccent: '#dc2626',
        labelStyle: 'none',
        materialFinish: 'metallic',
        closureType: 'screw_cap'
      });
      const thScale = getRelativePackagingScale(spec.size, 'medium');
      ctx.save();
      ctx.scale(thScale, thScale);
      drawShadow(ctx, 7.2, 2.6, 8.4, 0.26);
      const stGrad = ctx.createLinearGradient(-5, 0, 5, 0);
      stGrad.addColorStop(0.0, adjustHex(spec.tint, -0.35));
      stGrad.addColorStop(0.24, adjustHex(spec.tint, 0.28));
      stGrad.addColorStop(0.48, spec.tint);
      stGrad.addColorStop(0.84, adjustHex(spec.tint, -0.45));
      stGrad.addColorStop(1.0, adjustHex(spec.tint, -0.18));
      ctx.fillStyle = stGrad;
      ctx.beginPath();
      ctx.roundRect(-5.0, -5.8, 10.0, 13.8, 1.6);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(-5.0, -5.8, 10.0, 13.8, 1.6);
      ctx.clip();
      drawPackagingMaterialFinishOverlay(ctx, -5.0, -5.8, 10.0, 13.8, spec.materialFinish, 67);
      ctx.restore();

      // Molded anti-slip elastomer grip collars
      for (const gy of [-3.4, 3.6]) {
        const gGrad = ctx.createLinearGradient(-5.2, gy, 5.2, gy);
        gGrad.addColorStop(0.0, adjustHex(spec.accent, -0.2));
        gGrad.addColorStop(0.32, adjustHex(spec.accent, 0.2));
        gGrad.addColorStop(0.8, spec.accent);
        gGrad.addColorStop(1.0, adjustHex(spec.accent, -0.15));
        ctx.fillStyle = gGrad;
        ctx.fillRect(-5.15, gy, 10.3, 1.75);

        ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.lineWidth = 0.35;
        for (let kx = -4.2; kx <= 4.2; kx += 0.9) {
          ctx.beginPath();
          ctx.moveTo(kx, gy + 0.2);
          ctx.lineTo(kx, gy + 1.55);
          ctx.stroke();
        }
      }

      if (spec.labelStyle !== 'none') {
        drawAdaptivePackagingLabel(ctx, -4.4, -1.2, 8.8, 4.4, spec, { hasBarcode: false, cylindrical: true });
      } else if (spec.labelText && spec.labelText.trim()) {
        const ink = isColorLight(spec.tint) ? '#1e293b' : '#f8fafc';
        drawMicroLabelText(ctx, spec.labelText, 0, 1.0, 8.0, 1.15, ink);
      }

      ctx.fillStyle = spec.labelAccent || '#dc2626';
      ctx.beginPath();
      ctx.roundRect(-1.4, -6.5, 2.8, 1.0, 0.3);
      ctx.fill();

      if (!spec.isOpen && spec.closureType !== 'none') {
        const capGrad = ctx.createLinearGradient(-4.7, 0, 4.7, 0);
        capGrad.addColorStop(0.0, adjustHex(spec.capColor, -0.25));
        capGrad.addColorStop(0.28, adjustHex(spec.capColor, 0.24));
        capGrad.addColorStop(0.75, spec.capColor);
        capGrad.addColorStop(1.0, adjustHex(spec.capColor, -0.35));
        ctx.fillStyle = capGrad;
        ctx.beginPath();
        ctx.roundRect(-4.65, -10.8, 9.3, 4.8, 1.0);
        ctx.fill();

        ctx.fillStyle = '#e2e8f0';
        ctx.fillRect(-4.65, -6.7, 9.3, 0.72);
        ctx.fillRect(-4.1, -11.1, 8.2, 0.55);
      }

      ctx.strokeStyle = '#475569';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      ctx.moveTo(-5.0, -1.8);
      ctx.lineTo(-6.3, 0);
      ctx.lineTo(-5.0, 1.8);
      ctx.stroke();
      ctx.restore();
      return true;
    }

    // === GLASS BEVERAGE & LIQUOR BOTTLES ===
    case 'bottle_glass_medium':
    case 'glass_bottle_500': {
      drawShadow(ctx, 5.8, 2.3, 7.8, 0.24);
      const liq = resolveLiquidParams(item, undefined, undefined);
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#cffafe',
        accent: '#38bdf8',
        capColor: '#94a3b8',
        labelPaper: '#f8fafc',
        labelColor: '#0284c7',
        labelAccent: '#38bdf8',
        labelStyle: 'minimal_band',
        materialFinish: 'transparent',
        closureType: 'crown_cap'
      });
      drawStudioGlassBottle(ctx, {
        glassHex: spec.tint,
        glassTintAlpha: 0.78,
        liquidHex: liq.hasLiquid ? liq.topHex : undefined,
        liquidTopY: 6.2 - liq.fillRatio * 9.0,
        w: 8.6,
        topY: -8.2,
        botY: 7.2,
        shoulderStyle: 'bordeaux',
        closure: 'crown',
        closureColor: spec.capColor,
        labelPaper: spec.labelPaper,
        labelBand: spec.labelColor,
        labelAccent: spec.labelAccent,
        emblem: 'circle',
        visualSpec: spec
      });
      return true;
    }

    case 'bottle_glass_large': {
      drawShadow(ctx, 6.6, 2.5, 7.8, 0.25);
      const liq = resolveLiquidParams(item, undefined, undefined);
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#bae6fd',
        accent: '#7dd3fc',
        capColor: '#0284c7',
        labelPaper: '#f8fafc',
        labelColor: '#0369a1',
        labelAccent: '#7dd3fc',
        labelStyle: 'classic_crest',
        materialFinish: 'transparent',
        closureType: 'screw_cap'
      });
      drawStudioGlassBottle(ctx, {
        glassHex: spec.tint,
        glassTintAlpha: 0.82,
        liquidHex: liq.hasLiquid ? liq.topHex : undefined,
        liquidTopY: 6.2 - liq.fillRatio * 9.4,
        w: 9.8,
        topY: -9.4,
        botY: 7.4,
        shoulderStyle: 'bordeaux',
        closure: 'screw',
        closureColor: spec.capColor,
        labelPaper: spec.labelPaper,
        labelBand: spec.labelColor,
        labelAccent: spec.labelAccent,
        emblem: 'crest',
        visualSpec: spec
      });
      return true;
    }

    case 'beer':
    case 'bottle_beer':
    case 'beer_bottle': {
      drawShadow(ctx, 5.8, 2.3, 7.8, 0.24);
      const liq = resolveLiquidParams(item, '#78350f', '#451a03');
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#92400e',
        accent: '#eab308',
        capColor: '#ca8a04',
        labelPaper: '#fdf8e8',
        labelColor: '#14532d',
        labelAccent: '#ca8a04',
        labelStyle: 'classic_crest',
        materialFinish: 'transparent',
        closureType: 'crown_cap'
      });
      drawStudioGlassBottle(ctx, {
        glassHex: spec.tint,
        glassTintAlpha: 0.94,
        liquidHex: liq.hasLiquid ? liq.topHex : undefined,
        liquidTopY: 6.2 - liq.fillRatio * 9.2,
        w: 8.6,
        topY: -8.4,
        botY: 7.2,
        shoulderStyle: 'bordeaux',
        closure: 'crown',
        closureColor: spec.capColor,
        foilCollarColor: spec.accent,
        labelPaper: spec.labelPaper,
        labelBand: spec.labelColor,
        labelAccent: spec.labelAccent,
        emblem: 'crest',
        visualSpec: spec
      });
      return true;
    }

    case 'vodka':
    case 'bottle_vodka':
    case 'vodka_bottle': {
      drawShadow(ctx, 5.8, 2.3, 7.8, 0.24);
      const liq = resolveLiquidParams(item, '#f8fafc', '#cbd5e1');
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#e2e8f0',
        accent: '#0284c7',
        capColor: '#cbd5e1',
        labelPaper: '#f8fafc',
        labelColor: '#0f172a',
        labelAccent: '#38bdf8',
        labelStyle: 'classic_crest',
        materialFinish: 'transparent',
        closureType: 'screw_cap'
      });
      drawStudioGlassBottle(ctx, {
        glassHex: spec.tint,
        glassTintAlpha: 0.86,
        liquidHex: liq.hasLiquid ? liq.topHex : undefined,
        liquidTopY: 6.2 - liq.fillRatio * 9.2,
        w: 8.6,
        topY: -8.6,
        botY: 7.2,
        shoulderStyle: 'bordeaux',
        closure: 'screw',
        closureColor: spec.capColor,
        foilCollarColor: spec.accent,
        labelPaper: spec.labelPaper,
        labelBand: spec.labelColor,
        labelAccent: spec.labelAccent,
        emblem: 'diamond',
        visualSpec: spec
      });
      return true;
    }

    case 'wine_red':
    case 'wine_white':
    case 'wine_bottle':
    case 'bottle_wine': {
      drawShadow(ctx, 5.8, 2.3, 7.8, 0.25);
      const isWhite = itemId === 'wine_white';
      const liq = resolveLiquidParams(item, isWhite ? '#fde047' : '#4c0519');
      const spec = resolvePackagingVisualSpec(item, {
        tint: isWhite ? '#4d7c0f' : '#064e3b',
        accent: '#d97706',
        capColor: isWhite ? '#d97706' : '#881337',
        labelPaper: '#fdf6e4',
        labelColor: isWhite ? '#365314' : '#7f1d1d',
        labelAccent: '#d97706',
        labelStyle: 'classic_crest',
        materialFinish: 'transparent',
        closureType: 'cork_plug'
      });
      drawStudioGlassBottle(ctx, {
        glassHex: spec.tint,
        glassTintAlpha: 0.94,
        liquidHex: liq.hasLiquid ? liq.topHex : undefined,
        liquidTopY: 6.2 - liq.fillRatio * 9.0,
        w: 8.6,
        topY: -8.8,
        botY: 7.2,
        shoulderStyle: 'bordeaux',
        closure: 'capsule',
        closureColor: spec.capColor,
        labelPaper: spec.labelPaper,
        labelBand: spec.labelColor,
        labelAccent: spec.labelAccent,
        emblem: 'crest',
        visualSpec: spec
      });
      return true;
    }

    // === CULINARY OILS ===
    case 'oil_sunflower':
    case 'oil_sunflower_bottle': {
      drawShadow(ctx, 5.8, 2.4, 7.8, 0.24);
      const liq = resolveLiquidParams(item, '#fde047', '#ca8a04');
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#fef9c3',
        accent: '#ca8a04',
        capColor: '#dc2626',
        labelColor: '#ca8a04',
        labelPaper: '#fffbeb',
        labelAccent: '#f59e0b',
        labelStyle: 'classic_crest',
        materialFinish: 'glossy',
        closureType: 'screw_cap'
      });
      drawStudioPetBottle(ctx, {
        w: 8.6,
        topY: -8.0,
        botY: 7.2,
        plasticTint: spec.tint,
        liquidTop: liq.hasLiquid ? liq.topHex : undefined,
        liquidBot: liq.hasLiquid ? liq.botHex : undefined,
        liquidLevelY: 6.2 - liq.fillRatio * 9.4,
        ribCount: 2,
        capColor: spec.capColor,
        labelBand: spec.labelColor,
        labelPaper: spec.labelPaper,
        labelAccent: spec.labelAccent,
        emblem: 'circle',
        visualSpec: spec
      });
      return true;
    }

    case 'oil_olive':
    case 'oil_olive_extra_virgin': {
      drawShadow(ctx, 5.8, 2.4, 7.8, 0.25);
      const liq = resolveLiquidParams(item, '#65a30d');
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#15803d',
        accent: '#ca8a04',
        capColor: '#b45309',
        labelPaper: '#fef3c7',
        labelColor: '#14532d',
        labelAccent: '#ca8a04',
        labelStyle: 'botanical',
        materialFinish: 'transparent',
        closureType: 'cork_plug'
      });
      drawStudioGlassBottle(ctx, {
        glassHex: spec.tint,
        glassTintAlpha: 0.94,
        liquidHex: liq.hasLiquid ? liq.topHex : undefined,
        liquidTopY: 6.2 - liq.fillRatio * 9.0,
        w: 8.4,
        topY: -8.2,
        botY: 7.2,
        shoulderStyle: 'square',
        closure: 'capsule',
        closureColor: spec.capColor,
        labelPaper: spec.labelPaper,
        labelBand: spec.labelColor,
        labelAccent: spec.labelAccent,
        emblem: 'leaf',
        visualSpec: spec
      });
      return true;
    }

    case 'oil_linseed':
    case 'oil_linseed_bottle': {
      drawShadow(ctx, 5.6, 2.3, 7.8, 0.24);
      const liq = resolveLiquidParams(item, '#d97706');
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#92400e',
        accent: '#d97706',
        capColor: '#1e293b',
        labelPaper: '#fffbeb',
        labelColor: '#1d4ed8',
        labelAccent: '#d97706',
        labelStyle: 'classic_crest',
        materialFinish: 'transparent',
        closureType: 'screw_cap'
      });
      drawStudioGlassBottle(ctx, {
        glassHex: spec.tint,
        glassTintAlpha: 0.94,
        liquidHex: liq.hasLiquid ? liq.topHex : undefined,
        liquidTopY: 6.2 - liq.fillRatio * 8.8,
        w: 8.0,
        topY: -8.0,
        botY: 7.2,
        shoulderStyle: 'burgundy',
        closure: 'screw',
        closureColor: spec.capColor,
        labelPaper: spec.labelPaper,
        labelBand: spec.labelColor,
        labelAccent: spec.labelAccent,
        emblem: 'circle',
        visualSpec: spec
      });
      return true;
    }

    case 'oil_sesame':
    case 'oil_sesame_bottle': {
      drawShadow(ctx, 5.4, 2.2, 7.8, 0.24);
      const liq = resolveLiquidParams(item, '#92400e');
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#78350f',
        accent: '#d97706',
        capColor: '#18181b',
        labelPaper: '#fef3c7',
        labelColor: '#b91c1c',
        labelAccent: '#d97706',
        labelStyle: 'classic_crest',
        materialFinish: 'transparent',
        closureType: 'screw_cap'
      });
      drawStudioGlassBottle(ctx, {
        glassHex: spec.tint,
        glassTintAlpha: 0.94,
        liquidHex: liq.hasLiquid ? liq.topHex : undefined,
        liquidTopY: 6.2 - liq.fillRatio * 8.8,
        w: 7.6,
        topY: -7.8,
        botY: 7.2,
        shoulderStyle: 'bordeaux',
        closure: 'screw',
        closureColor: spec.capColor,
        labelPaper: spec.labelPaper,
        labelBand: spec.labelColor,
        labelAccent: spec.labelAccent,
        emblem: 'diamond',
        visualSpec: spec
      });
      return true;
    }

    // === VINEGARS ===
    case 'vinegar_table':
    case 'vinegar_table_bottle': {
      drawShadow(ctx, 5.8, 2.3, 7.8, 0.22);
      const liq = resolveLiquidParams(item, '#f1f5f9');
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#e2e8f0',
        accent: '#94a3b8',
        capColor: '#f8fafc',
        labelPaper: '#ffffff',
        labelColor: '#dc2626',
        labelAccent: '#94a3b8',
        labelStyle: 'minimal_band',
        materialFinish: 'transparent',
        closureType: 'screw_cap'
      });
      drawStudioGlassBottle(ctx, {
        glassHex: spec.tint,
        glassTintAlpha: 0.85,
        liquidHex: liq.hasLiquid ? liq.topHex : undefined,
        liquidTopY: 6.2 - liq.fillRatio * 8.8,
        w: 8.2,
        topY: -8.2,
        botY: 7.2,
        shoulderStyle: 'bordeaux',
        closure: 'screw',
        closureColor: spec.capColor,
        labelPaper: spec.labelPaper,
        labelBand: spec.labelColor,
        labelAccent: spec.labelAccent,
        emblem: 'diamond',
        visualSpec: spec
      });
      return true;
    }

    case 'vinegar_apple':
    case 'vinegar_apple_cider': {
      drawShadow(ctx, 5.8, 2.4, 7.8, 0.24);
      const liq = resolveLiquidParams(item, '#d97706');
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#fde68a',
        accent: '#15803d',
        capColor: '#15803d',
        labelPaper: '#fef3c7',
        labelColor: '#991b1b',
        labelAccent: '#15803d',
        labelStyle: 'botanical',
        materialFinish: 'transparent',
        closureType: 'screw_cap'
      });
      drawStudioGlassBottle(ctx, {
        glassHex: spec.tint,
        glassTintAlpha: 0.88,
        liquidHex: liq.hasLiquid ? liq.topHex : undefined,
        liquidTopY: 6.2 - liq.fillRatio * 8.8,
        w: 8.6,
        topY: -8.2,
        botY: 7.2,
        shoulderStyle: 'burgundy',
        closure: 'screw',
        closureColor: spec.capColor,
        labelPaper: spec.labelPaper,
        labelBand: spec.labelColor,
        labelAccent: spec.labelAccent,
        emblem: 'leaf',
        visualSpec: spec
      });
      return true;
    }

    case 'vinegar_balsamic':
    case 'vinegar_balsamic_premium': {
      drawShadow(ctx, 6.2, 2.5, 7.8, 0.25);
      const liq = resolveLiquidParams(item, '#09090b');
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#27272a',
        accent: '#d97706',
        capColor: '#d97706',
        labelPaper: '#fdf6e4',
        labelColor: '#18181b',
        labelAccent: '#d97706',
        labelStyle: 'classic_crest',
        materialFinish: 'transparent',
        closureType: 'cork_plug'
      });
      drawStudioGlassBottle(ctx, {
        glassHex: spec.tint,
        glassTintAlpha: 0.96,
        liquidHex: liq.hasLiquid ? liq.topHex : undefined,
        liquidTopY: 6.2 - liq.fillRatio * 8.6,
        w: 9.4,
        topY: -7.8,
        botY: 7.2,
        shoulderStyle: 'square',
        closure: 'capsule',
        closureColor: spec.capColor,
        labelPaper: spec.labelPaper,
        labelBand: spec.labelColor,
        labelAccent: spec.labelAccent,
        emblem: 'crest',
        visualSpec: spec
      });
      return true;
    }

    // === SAUCES ===
    case 'sauce_soy':
    case 'soy_sauce_classic': {
      drawShadow(ctx, 6.2, 2.5, 7.8, 0.25);
      const liq = resolveLiquidParams(item, '#09090b');
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#292524',
        accent: '#b45309',
        capColor: '#dc2626',
        labelPaper: '#fef08a',
        labelColor: '#dc2626',
        labelAccent: '#b45309',
        labelStyle: 'classic_crest',
        materialFinish: 'transparent',
        closureType: 'snap_lid'
      });
      drawStudioGlassBottle(ctx, {
        glassHex: spec.tint,
        glassTintAlpha: 0.94,
        liquidHex: liq.hasLiquid ? liq.topHex : undefined,
        liquidTopY: 6.2 - liq.fillRatio * 8.4,
        w: 8.8,
        topY: -5.8,
        botY: 7.2,
        shoulderStyle: 'tapered',
        closure: 'pourer',
        closureColor: spec.capColor,
        labelPaper: spec.labelPaper,
        labelBand: spec.labelColor,
        labelAccent: spec.labelAccent,
        labelStyle: 'hex_soy',
        visualSpec: spec
      });
      return true;
    }

    case 'sauce_fish_premium': {
      drawShadow(ctx, 5.6, 2.3, 7.8, 0.24);
      const liq = resolveLiquidParams(item, '#78350f');
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#9a3412',
        accent: '#fbbf24',
        capColor: '#eab308',
        labelPaper: '#eff6ff',
        labelColor: '#1e3a8a',
        labelAccent: '#fbbf24',
        labelStyle: 'classic_crest',
        materialFinish: 'transparent',
        closureType: 'screw_cap'
      });
      drawStudioGlassBottle(ctx, {
        glassHex: spec.tint,
        glassTintAlpha: 0.92,
        liquidHex: liq.hasLiquid ? liq.topHex : undefined,
        liquidTopY: 6.2 - liq.fillRatio * 8.8,
        w: 7.8,
        topY: -8.2,
        botY: 7.2,
        shoulderStyle: 'bordeaux',
        closure: 'screw',
        closureColor: spec.capColor,
        labelPaper: spec.labelPaper,
        labelBand: spec.labelColor,
        labelAccent: spec.labelAccent,
        emblem: 'crest',
        visualSpec: spec
      });
      return true;
    }

    case 'sauce_worcestershire': {
      drawShadow(ctx, 5.6, 2.3, 7.8, 0.24);
      const liq = resolveLiquidParams(item, '#0c0a09');
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#292524',
        accent: '#1c1917',
        capColor: '#991b1b',
        labelPaper: '#fef3c7',
        labelColor: '#ea580c',
        labelAccent: '#1c1917',
        labelStyle: 'classic_crest',
        materialFinish: 'transparent',
        closureType: 'screw_cap'
      });
      drawStudioGlassBottle(ctx, {
        glassHex: spec.tint,
        glassTintAlpha: 0.95,
        liquidHex: liq.hasLiquid ? liq.topHex : undefined,
        liquidTopY: 6.2 - liq.fillRatio * 8.8,
        w: 7.8,
        topY: -8.4,
        botY: 7.2,
        shoulderStyle: 'bordeaux',
        closure: 'screw',
        closureColor: spec.capColor,
        labelPaper: spec.labelPaper,
        labelBand: spec.labelColor,
        labelAccent: spec.labelAccent,
        emblem: 'crest',
        visualSpec: spec
      });
      return true;
    }

    case 'sauce_teriyaki':
    case 'sauce_teriyaki_bottle': {
      drawShadow(ctx, 5.8, 2.3, 7.8, 0.24);
      const liq = resolveLiquidParams(item, '#09090b');
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#27272a',
        accent: '#fbbf24',
        capColor: '#27272a',
        labelPaper: '#f8fafc',
        labelColor: '#dc2626',
        labelAccent: '#fbbf24',
        labelStyle: 'minimal_band',
        materialFinish: 'transparent',
        closureType: 'screw_cap'
      });
      drawStudioGlassBottle(ctx, {
        glassHex: spec.tint,
        glassTintAlpha: 0.95,
        liquidHex: liq.hasLiquid ? liq.topHex : undefined,
        liquidTopY: 6.2 - liq.fillRatio * 8.8,
        w: 8.2,
        topY: -8.2,
        botY: 7.2,
        shoulderStyle: 'bordeaux',
        closure: 'screw',
        closureColor: spec.capColor,
        labelPaper: spec.labelPaper,
        labelBand: spec.labelColor,
        labelAccent: spec.labelAccent,
        emblem: 'circle',
        visualSpec: spec
      });
      return true;
    }

    case 'sauce_narsharab':
    case 'sauce_pomegranate_narsharab': {
      drawShadow(ctx, 6.2, 2.5, 7.8, 0.25);
      const liq = resolveLiquidParams(item, '#4c0519');
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#e2e8f0',
        accent: '#fbbf24',
        capColor: '#d97706',
        labelPaper: '#fff1f2',
        labelColor: '#881337',
        labelAccent: '#fbbf24',
        labelStyle: 'classic_crest',
        materialFinish: 'transparent',
        closureType: 'screw_cap'
      });
      drawStudioGlassBottle(ctx, {
        glassHex: spec.tint,
        glassTintAlpha: 0.78,
        liquidHex: liq.hasLiquid ? liq.topHex : undefined,
        liquidTopY: 6.2 - liq.fillRatio * 8.6,
        w: 9.0,
        topY: -6.4,
        botY: 7.2,
        shoulderStyle: 'tapered',
        closure: 'screw',
        closureColor: spec.capColor,
        labelPaper: spec.labelPaper,
        labelBand: spec.labelColor,
        labelAccent: spec.labelAccent,
        emblem: 'circle',
        visualSpec: spec
      });
      return true;
    }

    // === COOKING WINES ===
    case 'wine_white_cooking': {
      drawShadow(ctx, 5.8, 2.4, 7.8, 0.24);
      const liq = resolveLiquidParams(item, '#fde047');
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#4ade80',
        accent: '#ca8a04',
        capColor: '#16a34a',
        labelPaper: '#fefce8',
        labelColor: '#15803d',
        labelAccent: '#ca8a04',
        labelStyle: 'botanical',
        materialFinish: 'transparent',
        closureType: 'cork_plug'
      });
      drawStudioGlassBottle(ctx, {
        glassHex: spec.tint,
        glassTintAlpha: 0.68,
        liquidHex: liq.hasLiquid ? liq.topHex : undefined,
        liquidTopY: 6.2 - liq.fillRatio * 8.8,
        w: 8.6,
        topY: -8.6,
        botY: 7.2,
        shoulderStyle: 'bordeaux',
        closure: 'capsule',
        closureColor: spec.capColor,
        labelPaper: spec.labelPaper,
        labelBand: spec.labelColor,
        labelAccent: spec.labelAccent,
        emblem: 'leaf',
        visualSpec: spec
      });
      return true;
    }

    case 'wine_red_cooking': {
      drawShadow(ctx, 5.8, 2.4, 7.8, 0.25);
      const liq = resolveLiquidParams(item, '#4c0519');
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#292524',
        accent: '#d97706',
        capColor: '#991b1b',
        labelPaper: '#fef3c7',
        labelColor: '#7f1d1d',
        labelAccent: '#d97706',
        labelStyle: 'classic_crest',
        materialFinish: 'transparent',
        closureType: 'cork_plug'
      });
      drawStudioGlassBottle(ctx, {
        glassHex: spec.tint,
        glassTintAlpha: 0.94,
        liquidHex: liq.hasLiquid ? liq.topHex : undefined,
        liquidTopY: 6.2 - liq.fillRatio * 8.8,
        w: 8.6,
        topY: -8.6,
        botY: 7.2,
        shoulderStyle: 'bordeaux',
        closure: 'capsule',
        closureColor: spec.capColor,
        labelPaper: spec.labelPaper,
        labelBand: spec.labelColor,
        labelAccent: spec.labelAccent,
        emblem: 'crest',
        visualSpec: spec
      });
      return true;
    }

    // === FERMENTATION & DAIRY DRINKS ===
    case 'liquid_yeast_mixture': {
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#e2e8f0',
        accent: '#78350f',
        capColor: '#78350f',
        labelColor: '#b45309',
        labelPaper: '#fffbeb',
        labelAccent: '#d97706',
        labelStyle: 'kraft_stamp',
        materialFinish: 'transparent',
        closureType: 'screw_cap'
      });
      const ystScale = getRelativePackagingScale(spec.size, 'medium');
      ctx.save();
      ctx.scale(ystScale, ystScale);
      drawShadow(ctx, 6.2, 2.5, 7.8, 0.24);
      drawGlassJarShell(ctx, -4.6, -3.5, 9.2, 10.6, 1.8, spec.tint, spec.capColor, () => {
        const yGrad = ctx.createLinearGradient(0, -1.2, 0, 7.0);
        yGrad.addColorStop(0.0, '#fffbeb');
        yGrad.addColorStop(0.55, '#fde68a');
        yGrad.addColorStop(1.0, '#b45309');
        ctx.fillStyle = yGrad;
        ctx.fillRect(-4.2, -1.0, 8.4, 8.0);

        ctx.fillStyle = '#fffbeb';
        for (const [fx, fy, fr] of [[-2.0, -0.9, 1.0], [0, -1.2, 1.2], [2.0, -0.8, 1.0]]) {
          ctx.beginPath();
          ctx.arc(fx, fy, fr, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = 'rgba(180, 83, 9, 0.65)';
        for (const [bx, by, br] of [[-1.5, 2.0, 0.35], [1.2, 3.5, 0.4], [-0.8, 5.0, 0.32], [1.8, 1.2, 0.28]]) {
          ctx.beginPath();
          ctx.arc(bx, by, br, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      if (spec.accent) {
        ctx.strokeStyle = hexToRgba(spec.accent, 0.55);
        ctx.lineWidth = 0.35;
        ctx.beginPath();
        ctx.moveTo(-4.1, -2.55);
        ctx.lineTo(4.1, -2.55);
        ctx.stroke();
      }

      if (spec.labelStyle !== 'none') {
        drawAdaptivePackagingLabel(ctx, -3.8, -0.6, 7.6, 4.4, spec, { hasBarcode: false, cylindrical: true });
      }

      ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = 0.32;
      ctx.beginPath();
      ctx.moveTo(-3.8, 0.8); ctx.lineTo(-2.2, 0.8);
      ctx.moveTo(-3.8, 2.8); ctx.lineTo(-2.5, 2.8);
      ctx.moveTo(-3.8, 4.8); ctx.lineTo(-2.2, 4.8);
      ctx.stroke();
      ctx.restore();
      return true;
    }

    case 'milk_raw':
    case 'milk_bottle_raw': {
      drawShadow(ctx, 6.0, 2.4, 7.8, 0.24);
      const liq = resolveLiquidParams(item, '#ffffff');
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#f1f5f9',
        accent: '#fef08a',
        capColor: '#1d4ed8',
        labelPaper: '#ffffff',
        labelColor: '#1d4ed8',
        labelAccent: '#fef08a',
        labelStyle: 'classic_crest',
        materialFinish: 'transparent',
        closureType: 'screw_cap'
      });
      drawStudioGlassBottle(ctx, {
        glassHex: spec.tint,
        glassTintAlpha: 0.92,
        liquidHex: liq.hasLiquid ? liq.topHex : undefined,
        liquidTopY: 6.2 - liq.fillRatio * 9.0,
        w: 8.6,
        topY: -8.2,
        botY: 7.2,
        shoulderStyle: 'burgundy',
        closure: 'screw',
        closureColor: spec.capColor,
        labelPaper: spec.labelPaper,
        labelBand: spec.labelColor,
        labelAccent: spec.labelAccent,
        emblem: 'circle',
        visualSpec: spec
      });
      return true;
    }

    case 'carton_milk':
    case 'milk':
    case 'milk_pasteurized_carton': {
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#ffffff',
        accent: '#cbd5e1',
        labelColor: '#0284c7',
        labelAccent: '#16a34a',
        labelPaper: '#ffffff',
        labelStyle: 'minimal_band',
        materialFinish: 'matte',
        closureType: 'screw_cap',
        capColor: '#0284c7'
      });
      const mkScale = getRelativePackagingScale(spec.size, 'medium');
      ctx.save();
      ctx.scale(mkScale, mkScale);
      drawShadow(ctx, 6.4, 2.6, 7.8, 0.25);

      const fGrad = ctx.createLinearGradient(-5.2, 0, 2.8, 0);
      fGrad.addColorStop(0.0, adjustHex(spec.tint, 0.05));
      fGrad.addColorStop(1.0, adjustHex(spec.tint, -0.1));
      ctx.fillStyle = fGrad;
      ctx.fillRect(-5.2, -3.6, 8.0, 10.8);

      ctx.fillStyle = adjustHex(spec.accent, -0.05);
      ctx.beginPath();
      ctx.moveTo(2.8, -3.6);
      ctx.lineTo(5.2, -2.6);
      ctx.lineTo(5.2, 6.4);
      ctx.lineTo(2.8, 7.2);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = adjustHex(spec.tint, -0.04);
      ctx.beginPath();
      ctx.moveTo(-5.2, -3.6);
      ctx.lineTo(-1.2, -7.2);
      ctx.lineTo(2.8, -3.6);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = adjustHex(spec.accent, -0.2);
      ctx.beginPath();
      ctx.moveTo(-1.2, -7.2);
      ctx.lineTo(1.2, -6.2);
      ctx.lineTo(5.2, -2.6);
      ctx.lineTo(2.8, -3.6);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = spec.accent;
      ctx.beginPath();
      ctx.moveTo(-1.2, -8.0);
      ctx.lineTo(1.2, -7.0);
      ctx.lineTo(1.2, -6.2);
      ctx.lineTo(-1.2, -7.2);
      ctx.closePath();
      ctx.fill();

      ctx.save();
      ctx.fillRect(-5.2, -3.6, 10.4, 10.8);
      ctx.restore();

      if (spec.labelStyle !== 'none') {
        if (spec.labelStyle !== 'minimal_band') {
          drawAdaptivePackagingLabel(ctx, -4.6, -2.2, 6.8, 8.2, spec, { hasBarcode: false });
        } else {
          ctx.fillStyle = spec.labelColor;
          ctx.fillRect(-5.2, -1.6, 8.0, 4.4);
          ctx.fillStyle = adjustHex(spec.labelColor, -0.2);
          ctx.beginPath();
          ctx.moveTo(2.8, -1.6);
          ctx.lineTo(5.2, -0.8);
          ctx.lineTo(5.2, 3.3);
          ctx.lineTo(2.8, 2.8);
          ctx.closePath();
          ctx.fill();

          ctx.fillStyle = spec.labelAccent;
          ctx.fillRect(-5.2, 4.4, 8.0, 2.8);
          ctx.fillStyle = spec.labelPaper;
          ctx.beginPath();
          ctx.arc(-1.2, 0.5, 1.15, 0, Math.PI * 2);
          ctx.fill();
          if (spec.labelText && spec.labelText.trim()) {
            const ink = isColorLight(spec.labelColor) ? '#0f172a' : '#ffffff';
            drawMicroLabelText(ctx, spec.labelText, -1.2, 2.25, 7.2, 0.9, ink);
          }
        }
        drawMicroBarcode(ctx, 3.25, 3.5, 1.45, 2.2, '#0f172a', spec.labelPaper);
      }

      drawPackagingMaterialFinishOverlay(ctx, -5.2, -3.6, 10.4, 10.8, spec.materialFinish, 73);

      if (spec.closureType !== 'none') {
        if (spec.closureType === 'screw_cap') {
          drawScrewCap(ctx, 1.8, -5.8, 2.1, 1.35, spec.capColor, false);
        } else {
          drawPackagingClosureDetail(ctx, 0.8, -5.8, 2.2, spec.closureType, spec.capColor);
        }
      }
      ctx.restore();
      return true;
    }

    case 'kefir':
    case 'kefir_fermented_bottle': {
      drawShadow(ctx, 5.8, 2.4, 7.8, 0.24);
      const liq = resolveLiquidParams(item, '#ffffff');
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#f1f5f9',
        accent: '#4ade80',
        capColor: '#15803d',
        labelPaper: '#f8fafc',
        labelColor: '#16a34a',
        labelAccent: '#4ade80',
        labelStyle: 'botanical',
        materialFinish: 'transparent',
        closureType: 'screw_cap'
      });
      drawStudioGlassBottle(ctx, {
        glassHex: spec.tint,
        glassTintAlpha: 0.94,
        liquidHex: liq.hasLiquid ? liq.topHex : undefined,
        liquidTopY: 6.2 - liq.fillRatio * 9.0,
        w: 8.6,
        topY: -8.2,
        botY: 7.2,
        shoulderStyle: 'burgundy',
        closure: 'screw',
        closureColor: spec.capColor,
        labelPaper: spec.labelPaper,
        labelBand: spec.labelColor,
        labelAccent: spec.labelAccent,
        emblem: 'leaf',
        visualSpec: spec
      });
      return true;
    }

    case 'buttermilk':
    case 'buttermilk_fermented_jar': {
      const spec = resolvePackagingVisualSpec(item, {
        tint: '#92400e',
        accent: '#451a03',
        capColor: '#fef9c3',
        labelColor: '#78350f',
        labelPaper: '#fef3c7',
        labelAccent: '#d97706',
        labelStyle: 'kraft_stamp',
        materialFinish: 'ceramic',
        closureType: 'wire_twist'
      });
      const bmScale = getRelativePackagingScale(spec.size, 'medium');
      ctx.save();
      ctx.scale(bmScale, bmScale);
      drawShadow(ctx, 6.8, 2.7, 7.8, 0.25);
      const crockGrad = ctx.createLinearGradient(-5.2, 0, 5.2, 0);
      crockGrad.addColorStop(0.0, adjustHex(spec.accent, 0.1));
      crockGrad.addColorStop(0.28, adjustHex(spec.tint, 0.22));
      crockGrad.addColorStop(0.65, spec.tint);
      crockGrad.addColorStop(1.0, spec.accent);
      ctx.fillStyle = crockGrad;
      ctx.beginPath();
      ctx.roundRect(-5.0, -3.4, 10.0, 10.8, 2.4);
      ctx.fill();

      ctx.save();
      ctx.beginPath();
      ctx.roundRect(-5.0, -3.4, 10.0, 10.8, 2.4);
      ctx.clip();
      drawPackagingMaterialFinishOverlay(ctx, -5.0, -3.4, 10.0, 10.8, spec.materialFinish, 81);
      ctx.restore();

      ctx.fillStyle = adjustHex(spec.tint, -0.25);
      ctx.beginPath();
      ctx.roundRect(-5.4, -4.1, 10.8, 1.8, 0.7);
      ctx.fill();

      if (!spec.isOpen && spec.closureType !== 'none') {
        ctx.fillStyle = spec.capColor;
        ctx.beginPath();
        ctx.roundRect(-4.7, -6.2, 9.4, 2.6, 0.9);
        ctx.fill();
        ctx.strokeStyle = '#78350f';
        ctx.lineWidth = 0.55;
        ctx.beginPath();
        ctx.moveTo(-4.7, -4.1);
        ctx.lineTo(4.7, -4.1);
        ctx.stroke();
      } else {
        ctx.fillStyle = '#0f172a';
        ctx.beginPath();
        ctx.ellipse(0, -3.9, 4.1, 0.9, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      if (spec.labelStyle !== 'none') {
        drawAdaptivePackagingLabel(ctx, -4.0, -0.2, 8.0, 4.8, spec, { hasBarcode: false, cylindrical: true });
      }

      ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.fillRect(-3.6, -2.0, 1.1, 8.2);
      ctx.restore();
      return true;
    }

    default:
      return false;
  }
}
