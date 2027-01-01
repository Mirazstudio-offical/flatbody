/* SPDX-License-Identifier: PolyForm-Strict-1.0.0 | Copyright (c) MinServices | Licensed under PolyForm Strict License 1.0.0: https://polyformproject.org/licenses/strict/1.0.0 */
// Studio-grade 2D Canvas models for tea & coffee retail packaging and single-serve portions
import {
  drawShadow,
  drawGlossBand,
  drawBotanicalLeaf,
  drawCrimpedSeal,
  drawPouchCrinkles,
  drawFilmWindow,
  drawMicroLabelText,
  drawScrewCap,
  drawMetalCanLid,
  drawPackagingMaterialFinishOverlay,
  resolvePackagingVisualSpec,
  getRelativePackagingScale,
  adjustHex,
  hexToRgba,
  isColorLight,
  hash01
} from './itemGraphicShared';

function drawTinyCoffeeBean(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, rot: number, color: string) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.15, r * 0.78, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = adjustHex(color, -0.45);
  ctx.lineWidth = Math.max(0.22, r * 0.2);
  ctx.beginPath();
  ctx.moveTo(-r * 0.85, 0);
  ctx.bezierCurveTo(-r * 0.3, -r * 0.38, r * 0.3, r * 0.38, r * 0.85, 0);
  ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.3, -r * 0.3, r * 0.35, r * 0.16, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawTinySteamCup(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number, strokeCol: string, fillCol: string) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  // Saucer
  ctx.fillStyle = fillCol;
  ctx.beginPath();
  ctx.ellipse(0, 2.2, 3.2, 0.7, 0, 0, Math.PI * 2);
  ctx.fill();
  // Cup body
  ctx.beginPath();
  ctx.moveTo(-2.1, -0.8);
  ctx.lineTo(2.1, -0.8);
  ctx.quadraticCurveTo(1.85, 2.0, 0, 2.0);
  ctx.quadraticCurveTo(-1.85, 2.0, -2.1, -0.8);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = strokeCol;
  ctx.lineWidth = 0.45;
  ctx.stroke();
  // Handle
  ctx.beginPath();
  ctx.arc(2.2, 0.4, 0.9, -Math.PI * 0.45, Math.PI * 0.45);
  ctx.stroke();
  // Steam wisps
  ctx.lineWidth = 0.38;
  ctx.beginPath();
  ctx.moveTo(-0.8, -1.4);
  ctx.quadraticCurveTo(-1.2, -2.2, -0.6, -2.9);
  ctx.moveTo(0.6, -1.4);
  ctx.quadraticCurveTo(0.2, -2.3, 0.8, -3.0);
  ctx.stroke();
  ctx.restore();
}

function drawGranularContents(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  seed: string,
  mode: 'leaf' | 'bean' | 'granule' | 'powder'
) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.fillStyle = adjustHex(color, -0.35);
  ctx.fillRect(x, y, w, h);
  if (mode === 'bean') {
    const count = 18;
    for (let i = 0; i < count; i++) {
      const bx = x + 0.8 + hash01(seed, i * 3 + 1) * (w - 1.6);
      const by = y + 0.8 + hash01(seed, i * 3 + 2) * (h - 1.6);
      const rot = hash01(seed, i * 3 + 3) * Math.PI;
      drawTinyCoffeeBean(ctx, bx, by, 1.05, rot, i % 3 === 0 ? adjustHex(color, 0.14) : color);
    }
  } else if (mode === 'leaf') {
    for (let i = 0; i < 22; i++) {
      const lx = x + hash01(seed, i * 3 + 1) * w;
      const ly = y + hash01(seed, i * 3 + 2) * h;
      const rot = hash01(seed, i * 3 + 3) * Math.PI;
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      ctx.fillStyle = i % 3 === 0 ? adjustHex(color, 0.2) : i % 4 === 0 ? '#14532d' : color;
      ctx.beginPath();
      ctx.ellipse(0, 0, 1.2, 0.45, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (mode === 'powder') {
    const pGrad = ctx.createLinearGradient(x, y, x, y + h);
    pGrad.addColorStop(0, adjustHex(color, 0.14));
    pGrad.addColorStop(1, adjustHex(color, -0.15));
    ctx.fillStyle = pGrad;
    ctx.fillRect(x, y, w, h);
    for (let i = 0; i < 26; i++) {
      const px = x + hash01(seed, i * 2 + 1) * w;
      const py = y + hash01(seed, i * 2 + 2) * h;
      ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.2)' : 'rgba(0,0,0,0.12)';
      ctx.fillRect(px, py, 0.45, 0.45);
    }
  } else {
    // freeze-dried granules / ground coffee
    for (let i = 0; i < 34; i++) {
      const gx = x + hash01(seed, i * 3 + 1) * w;
      const gy = y + hash01(seed, i * 3 + 2) * h;
      const sz = 0.45 + hash01(seed, i * 3 + 3) * 0.55;
      ctx.fillStyle = i % 4 === 0 ? adjustHex(color, 0.24) : i % 3 === 0 ? adjustHex(color, -0.22) : color;
      ctx.fillRect(gx, gy, sz, sz * 0.9);
    }
  }
  ctx.restore();
}

function getCoffeeLeafMode(item: any): 'leaf' | 'bean' | 'granule' | 'powder' {
  const txt = `${item?.nameRu || ''} ${item?.fluidStorage?.attributes?.varietyRu || ''} ${item?.originalCatalogId || ''}`.toLowerCase();
  if (txt.includes('зёрн') || txt.includes('зерн') || txt.includes('bean')) return 'bean';
  if (txt.includes('матча') || txt.includes('matcha') || txt.includes('какао') || txt.includes('cocoa') || txt.includes('цикор') || txt.includes('chicory')) return 'powder';
  if (txt.includes('сублим') || txt.includes('гранул') || txt.includes('раствор') || txt.includes('молот') || txt.includes('ctc')) return 'granule';
  return 'leaf';
}

function drawCartonLidFlap(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, baseCol: string, isOpen: boolean) {
  if (!isOpen) return;
  ctx.save();
  ctx.fillStyle = adjustHex(baseCol, -0.22);
  ctx.beginPath();
  ctx.roundRect(x + 0.6, y + 0.3, w - 1.2, 2.2, 0.5);
  ctx.fill();
  ctx.fillStyle = '#e7e5e4';
  ctx.beginPath();
  ctx.moveTo(x + 0.8, y + 0.4);
  ctx.lineTo(x + 1.8, y - 2.6);
  ctx.lineTo(x + w - 1.8, y - 2.6);
  ctx.lineTo(x + w - 0.8, y + 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = adjustHex(baseCol, -0.25);
  ctx.lineWidth = 0.35;
  ctx.stroke();
  void h;
  ctx.restore();
}

export function drawTeaCoffeePackagingItem(
  ctx: CanvasRenderingContext2D,
  itemId: string,
  item?: any
): boolean {
  const baseId = itemId.replace(/_open$/, '');
  const isAliasOpen = itemId.endsWith('_open');

  // === 1. INNER SINGLE-SERVE PORTION ITEMS ===
  if (baseId === 'tea_bag_single') {
    const tagCol = item?.labelColor || item?.attributes?.labelColor || '#15803d';
    const tagAccent = item?.labelAccentColor || item?.attributes?.labelAccentColor || '#fef08a';
    const brewCol = item?.attributes?.customColor || '#78350f';
    const isBrewed = item?.attributes?.state === 'brewed';
    drawShadow(ctx, 0, 5.2, 4.4, 1.4, 0.25);
    // String
    ctx.strokeStyle = isBrewed ? '#cbd5e1' : '#e2e8f0';
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    ctx.moveTo(0, -3.5);
    ctx.bezierCurveTo(1.2, -7.8, 5.2, -6.5, 5.5, -2.5);
    ctx.stroke();
    // Paper tag
    ctx.fillStyle = tagCol;
    ctx.beginPath();
    ctx.roundRect(4.1, -3.2, 2.8, 2.8, 0.4);
    ctx.fill();
    ctx.strokeStyle = tagAccent;
    ctx.lineWidth = 0.35;
    ctx.stroke();
    // Filter bag
    ctx.fillStyle = isBrewed ? adjustHex(brewCol, -0.18) : '#fef9c3';
    ctx.beginPath();
    ctx.roundRect(-3.6, -3.4, 7.2, 8.2, 0.9);
    ctx.fill();
    ctx.fillStyle = hexToRgba(brewCol, isBrewed ? 0.72 : 0.62);
    ctx.beginPath();
    ctx.roundRect(-2.8, -0.2, 5.6, 4.3, 0.6);
    ctx.fill();
    ctx.strokeStyle = isBrewed ? adjustHex(brewCol, -0.35) : '#d6d3d1';
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    ctx.roundRect(-3.6, -3.4, 7.2, 8.2, 0.9);
    ctx.stroke();
    // Staple fold
    ctx.fillStyle = '#94a3b8';
    ctx.fillRect(-0.8, -3.6, 1.6, 0.7);
    return true;
  }

  if (baseId === 'tea_pyramid_single') {
    const tagCol = item?.labelColor || item?.attributes?.labelColor || '#0f766e';
    const leafCol = item?.attributes?.customColor || '#3f6212';
    const isBrewed = item?.attributes?.state === 'brewed';
    drawShadow(ctx, 0, 5.0, 5.0, 1.5, 0.25);
    // String & tag
    ctx.strokeStyle = '#f1f5f9';
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    ctx.moveTo(0, -4.8);
    ctx.quadraticCurveTo(3.8, -7.0, 5.6, -3.2);
    ctx.stroke();
    ctx.fillStyle = tagCol;
    ctx.fillRect(4.5, -3.6, 2.5, 2.3);
    // Translucent nylon pyramid
    const pyGrad = ctx.createLinearGradient(-4.6, -4.5, 4.6, 4.6);
    if (isBrewed) {
      pyGrad.addColorStop(0, hexToRgba(adjustHex(leafCol, 0.15), 0.72));
      pyGrad.addColorStop(0.55, hexToRgba(leafCol, 0.55));
      pyGrad.addColorStop(1, hexToRgba(adjustHex(leafCol, -0.25), 0.76));
    } else {
      pyGrad.addColorStop(0, 'rgba(255,255,255,0.82)');
      pyGrad.addColorStop(0.55, 'rgba(226,232,240,0.48)');
      pyGrad.addColorStop(1, 'rgba(255,255,255,0.72)');
    }
    ctx.fillStyle = pyGrad;
    ctx.beginPath();
    ctx.moveTo(0, -4.8);
    ctx.lineTo(4.9, 4.2);
    ctx.lineTo(-4.9, 4.2);
    ctx.closePath();
    ctx.fill();
    // Loose leaf visible inside
    ctx.fillStyle = isBrewed ? adjustHex(leafCol, -0.3) : leafCol;
    ctx.beginPath();
    ctx.ellipse(-0.9, 2.2, 1.5, 0.85, 0.2, 0, Math.PI * 2);
    ctx.ellipse(1.1, 2.6, 1.3, 0.75, -0.3, 0, Math.PI * 2);
    ctx.ellipse(0.0, 1.4, 1.2, 0.65, 0.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(203,213,225,0.9)';
    ctx.lineWidth = 0.45;
    ctx.beginPath();
    ctx.moveTo(0, -4.8);
    ctx.lineTo(4.9, 4.2);
    ctx.lineTo(-4.9, 4.2);
    ctx.closePath();
    ctx.stroke();
    return true;
  }

  if (baseId === 'tea_puerh_mini') {
    const foilCol = item?.labelColor || item?.attributes?.labelColor || '#ca8a04';
    const labelTxt = item?.labelText || item?.attributes?.labelText || 'ПУЭР';
    const isBrewed = item?.attributes?.state === 'brewed';
    drawShadow(ctx, 0, 3.6, 4.6, 1.6, 0.28);
    const fGrad = ctx.createRadialGradient(-1.5, -1.5, 0.6, 0, 0, 5.2);
    if (isBrewed) {
      fGrad.addColorStop(0, '#78350f');
      fGrad.addColorStop(0.6, '#451a03');
      fGrad.addColorStop(1, '#292524');
    } else {
      fGrad.addColorStop(0, adjustHex(foilCol, 0.42));
      fGrad.addColorStop(0.45, foilCol);
      fGrad.addColorStop(1, adjustHex(foilCol, -0.4));
    }
    ctx.fillStyle = fGrad;
    ctx.beginPath();
    ctx.ellipse(0, 0.3, 4.6, 3.6, 0, 0, Math.PI * 2);
    ctx.fill();
    // Twisted foil wrapper tail
    if (!isBrewed) {
      ctx.fillStyle = adjustHex(foilCol, 0.12);
      ctx.beginPath();
      ctx.moveTo(-1.2, -2.8);
      ctx.lineTo(-2.4, -5.0);
      ctx.lineTo(2.4, -5.0);
      ctx.lineTo(1.2, -2.8);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = adjustHex(foilCol, -0.42);
      ctx.lineWidth = 0.4;
      ctx.stroke();
    }
    drawMicroLabelText(ctx, labelTxt, 0, 0.6, 6.2, 2.2, isBrewed ? '#e7e5e4' : (isColorLight(foilCol) ? '#451a03' : '#fef9c3'));
    return true;
  }

  if (baseId === 'coffee_drip_single') {
    drawShadow(ctx, 0, 5.8, 5.2, 1.4, 0.25);
    const isBrewed = item?.attributes?.state === 'brewed';
    const c = isBrewed ? '#57534e' : (item?.labelColor || item?.attributes?.labelColor || '#292524');
    const txt = item?.labelText || item?.attributes?.labelText || 'DRIP';
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.roundRect(-5.0, -5.6, 10.0, 11.2, 0.8);
    ctx.fill();
    ctx.fillStyle = isBrewed ? '#d6d3d1' : '#fafaf9';
    ctx.beginPath();
    ctx.roundRect(-4.0, -2.2, 8.0, 5.6, 0.5);
    ctx.fill();
    drawCrimpedSeal(ctx, -5.0, -5.6, 10.0, 1.2, adjustHex(c, 0.16), false);
    drawCrimpedSeal(ctx, -5.0, 4.4, 10.0, 1.2, adjustHex(c, -0.18), false);
    drawMicroLabelText(ctx, txt, 0, 0.5, 6.6, 2.6, '#1c1917');
    return true;
  }

  if (baseId === 'coffee_capsule_single') {
    drawShadow(ctx, 0, 4.2, 4.2, 1.5, 0.28);
    const col = item?.labelColor || item?.attributes?.labelColor || '#7c2d12';
    const capGrad = ctx.createLinearGradient(-4, -3, 4, 3);
    capGrad.addColorStop(0, adjustHex(col, 0.28));
    capGrad.addColorStop(0.5, col);
    capGrad.addColorStop(1, adjustHex(col, -0.35));
    ctx.fillStyle = capGrad;
    ctx.beginPath();
    ctx.moveTo(-3.2, -3.2);
    ctx.lineTo(3.2, -3.2);
    ctx.lineTo(4.2, 2.4);
    ctx.lineTo(-4.2, 2.4);
    ctx.closePath();
    ctx.fill();
    // Aluminum rim flange
    ctx.fillStyle = item?.labelAccentColor || item?.attributes?.labelAccentColor || '#e2e8f0';
    ctx.beginPath();
    ctx.ellipse(0, 2.5, 4.6, 1.35, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 0.35;
    ctx.stroke();
    return true;
  }

  if (baseId === 'coffee_stick_single' || baseId === 'coffee_sachet_single') {
    const isStick = baseId === 'coffee_stick_single';
    drawShadow(ctx, 0, isStick ? 6.4 : 4.8, isStick ? 2.4 : 4.2, 1.2, 0.24);
    const col = item?.labelColor || item?.attributes?.labelColor || '#78350f';
    const paperCol = item?.labelPaperColor || item?.attributes?.labelPaperColor || '#fef3c7';
    const txt = item?.labelText || item?.attributes?.labelText || (isStick ? '3в1' : 'ГОЛД');
    const w = isStick ? 4.2 : 8.2;
    const h = isStick ? 13.0 : 9.4;
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, 0.6);
    ctx.fill();
    drawCrimpedSeal(ctx, -w / 2, -h / 2, w, 1.1, adjustHex(col, 0.2), false);
    drawCrimpedSeal(ctx, -w / 2, h / 2 - 1.1, w, 1.1, adjustHex(col, -0.2), false);
    ctx.fillStyle = paperCol;
    ctx.fillRect(-w / 2 + 0.4, -1.6, w - 0.8, 3.2);
    drawMicroLabelText(ctx, txt, 0, 0.0, w - 0.8, 2.0, isColorLight(paperCol) ? '#451a03' : '#fffbeb');
    return true;
  }

  // === 2. TEA & COFFEE RETAIL PACKAGING CONTAINERS ===
  switch (baseId) {
    case 'tea_pack_flat_box': {
      const spec = resolvePackagingVisualSpec(item, {
        labelColor: '#166534',
        labelAccent: '#eab308',
        labelPaper: '#fffbeb',
        materialFinish: 'matte',
        closureType: 'tuck_flap',
        shape: 'tea_flat_box',
        size: 'small',
        labelText: 'ЧАЙ',
        isOpen: isAliasOpen
      });
      const sc = getRelativePackagingScale(spec.size, 'small');
      ctx.save();
      ctx.scale(sc, sc);
      drawShadow(ctx, 0, 6.4, 8.2, 2.1, 0.28);
      drawCartonLidFlap(ctx, -7.8, -5.0, 15.6, 10.2, spec.labelColor, spec.isOpen);
      // 3D side edge
      ctx.fillStyle = adjustHex(spec.labelColor, -0.28);
      ctx.beginPath();
      ctx.roundRect(-7.8, -4.4, 15.6, 10.4, 0.9);
      ctx.fill();
      // Main carton front face
      const bGrad = ctx.createLinearGradient(-7.8, -5.2, 7.8, 5.2);
      bGrad.addColorStop(0, adjustHex(spec.labelColor, 0.14));
      bGrad.addColorStop(0.55, spec.labelColor);
      bGrad.addColorStop(1, adjustHex(spec.labelColor, -0.18));
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.roundRect(-7.8, -5.2, 15.6, 9.9, 0.8);
      ctx.fill();
      // Decorative gold border strip
      ctx.strokeStyle = hexToRgba(spec.labelAccent, 0.82);
      ctx.lineWidth = 0.55;
      ctx.beginPath();
      ctx.roundRect(-6.8, -4.3, 13.6, 8.1, 0.5);
      ctx.stroke();
      // Paper label badge
      ctx.fillStyle = spec.labelPaper;
      ctx.beginPath();
      ctx.roundRect(-5.6, -2.5, 11.2, 4.9, 0.55);
      ctx.fill();
      // Botanical tea leaf accent
      drawBotanicalLeaf(ctx, -4.0, -0.2, 2.2, 1.0, -0.4, spec.labelAccent, spec.labelColor);
      drawTinySteamCup(ctx, 4.0, 0.1, 0.55, spec.labelColor, spec.labelAccent);
      const txtCol = isColorLight(spec.labelPaper) ? '#1e293b' : '#ffffff';
      drawMicroLabelText(ctx, spec.labelText || 'ЧАЙ', 0.0, -0.6, 6.8, 2.3, txtCol);
      drawMicroLabelText(ctx, spec.isOpen ? 'ОТКРЫТО' : '25 ПАК', 0.0, 1.5, 6.2, 1.6, spec.labelAccent === '#eab308' ? '#854d0e' : spec.labelAccent);
      drawPackagingMaterialFinishOverlay(ctx, -7.8, -5.2, 15.6, 9.9, spec.materialFinish, 0.8);
      ctx.restore();
      return true;
    }

    case 'tea_pack_tall_box': {
      const spec = resolvePackagingVisualSpec(item, {
        labelColor: '#7f1d1d',
        labelAccent: '#facc15',
        labelPaper: '#fffbeb',
        materialFinish: 'matte',
        closureType: 'tuck_flap',
        shape: 'tea_tall_box',
        size: 'large',
        labelText: 'ЧАЙ 100',
        isOpen: isAliasOpen
      });
      const sc = getRelativePackagingScale(spec.size, 'large');
      ctx.save();
      ctx.scale(sc, sc);
      drawShadow(ctx, 0, 8.2, 7.6, 2.0, 0.30);
      drawCartonLidFlap(ctx, -6.8, -7.8, 13.6, 15.6, spec.labelColor, spec.isOpen);
      // Depth strip
      ctx.fillStyle = adjustHex(spec.labelColor, -0.3);
      ctx.beginPath();
      ctx.roundRect(-6.8, -7.2, 13.6, 15.4, 0.9);
      ctx.fill();
      // Main tall carton
      const g = ctx.createLinearGradient(-6.8, -8.0, 6.8, 7.6);
      g.addColorStop(0, adjustHex(spec.labelColor, 0.16));
      g.addColorStop(0.6, spec.labelColor);
      g.addColorStop(1, adjustHex(spec.labelColor, -0.2));
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.roundRect(-6.8, -8.0, 13.6, 14.9, 0.8);
      ctx.fill();
      // Gold band
      ctx.fillStyle = spec.labelAccent;
      ctx.fillRect(-6.8, -5.8, 13.6, 1.0);
      ctx.fillRect(-6.8, 4.4, 13.6, 0.8);
      // Central cream crest
      ctx.fillStyle = spec.labelPaper;
      ctx.beginPath();
      ctx.roundRect(-5.4, -3.8, 10.8, 7.4, 0.7);
      ctx.fill();
      drawBotanicalLeaf(ctx, 0, -2.0, 2.4, 1.1, 0.25, '#fef08a', spec.labelColor);
      drawMicroLabelText(ctx, spec.labelText || 'ЧАЙ', 0, 0.6, 9.0, 2.5, isColorLight(spec.labelPaper) ? '#1e293b' : '#ffffff');
      drawMicroLabelText(ctx, 'СЕМЕЙНЫЙ', 0, 2.7, 8.6, 1.45, adjustHex(spec.labelColor, -0.1));
      // Bottom count badge
      const count = Array.isArray(item?.contents) && item.contents.length > 0 ? `${item.contents.length} ШТ` : '100 ПАК';
      drawMicroLabelText(ctx, count, 0, 5.9, 9.0, 1.7, isColorLight(spec.labelColor) ? '#1e293b' : '#fef9c3');
      drawPackagingMaterialFinishOverlay(ctx, -6.8, -8.0, 13.6, 14.9, spec.materialFinish, 0.8);
      ctx.restore();
      return true;
    }

    case 'tea_pack_pyramid_box': {
      const spec = resolvePackagingVisualSpec(item, {
        labelColor: '#0f766e',
        labelAccent: '#fde047',
        labelPaper: '#f0fdfa',
        materialFinish: 'glossy',
        closureType: 'tuck_flap',
        shape: 'tea_pyramid_box',
        size: 'medium',
        labelText: 'ПИРАМ',
        isOpen: isAliasOpen
      });
      const sc = getRelativePackagingScale(spec.size, 'medium');
      ctx.save();
      ctx.scale(sc, sc);
      drawShadow(ctx, 0, 7.6, 7.4, 2.0, 0.28);
      drawCartonLidFlap(ctx, -6.4, -7.2, 12.8, 14.4, spec.labelColor, spec.isOpen);
      ctx.fillStyle = adjustHex(spec.labelColor, -0.25);
      ctx.beginPath();
      ctx.roundRect(-6.4, -6.6, 12.8, 14.2, 1.0);
      ctx.fill();
      ctx.fillStyle = spec.labelColor;
      ctx.beginPath();
      ctx.roundRect(-6.4, -7.3, 12.8, 13.8, 0.9);
      ctx.fill();
      // Top header banner
      ctx.fillStyle = spec.labelPaper;
      ctx.beginPath();
      ctx.roundRect(-5.4, -6.2, 10.8, 4.4, 0.6);
      ctx.fill();
      drawMicroLabelText(ctx, spec.labelText || 'ПИРАМ', 0, -4.4, 9.2, 2.2, isColorLight(spec.labelPaper) ? '#0f172a' : '#fff');
      drawMicroLabelText(ctx, 'ПИРАМИДКИ', 0, -2.7, 9.0, 1.35, adjustHex(spec.labelColor, -0.1));
      // Clear window showing 3 tiny tea pyramids inside!
      drawFilmWindow(
        ctx,
        () => {
          ctx.beginPath();
          ctx.roundRect(-4.6, -0.8, 9.2, 6.2, 0.7);
        },
        () => {
          const pxCoords = [[-2.2, 3.0], [2.2, 3.0], [0, 1.8]];
          for (const [px, py] of pxCoords) {
            ctx.fillStyle = 'rgba(255,255,255,0.82)';
            ctx.beginPath();
            ctx.moveTo(px, py - 2.3);
            ctx.lineTo(px + 2.1, py + 1.8);
            ctx.lineTo(px - 2.1, py + 1.8);
            ctx.closePath();
            ctx.fill();
            ctx.fillStyle = adjustHex(spec.labelAccent, -0.25);
            ctx.beginPath();
            ctx.arc(px, py + 0.9, 0.95, 0, Math.PI * 2);
            ctx.fill();
          }
        },
        'rgba(255,255,255,0.65)',
        '#0f172a'
      );
      drawPackagingMaterialFinishOverlay(ctx, -6.4, -7.3, 12.8, 13.8, spec.materialFinish, 0.9);
      ctx.restore();
      return true;
    }

    case 'tea_pack_tin_caddy': {
      const spec = resolvePackagingVisualSpec(item, {
        labelColor: '#14532d',
        labelAccent: '#fbbf24',
        labelPaper: '#fef3c7',
        materialFinish: 'foil',
        closureType: 'snap_lid',
        shape: 'tea_tin_caddy',
        size: 'medium',
        labelText: 'ЧАЙ',
        isOpen: isAliasOpen
      });
      const sc = getRelativePackagingScale(spec.size, 'medium');
      ctx.save();
      ctx.scale(sc, sc);
      drawShadow(ctx, 0, 7.2, 6.8, 2.0, 0.34);
      // Tin body with metallic sheen
      const tGrad = ctx.createLinearGradient(-6.0, -6.6, 6.0, -6.6);
      tGrad.addColorStop(0.0, adjustHex(spec.labelColor, -0.32));
      tGrad.addColorStop(0.28, adjustHex(spec.labelColor, 0.25));
      tGrad.addColorStop(0.55, spec.labelColor);
      tGrad.addColorStop(0.85, adjustHex(spec.labelColor, 0.16));
      tGrad.addColorStop(1.0, adjustHex(spec.labelColor, -0.38));
      ctx.fillStyle = tGrad;
      ctx.beginPath();
      ctx.roundRect(-6.0, -5.8, 12.0, 12.6, 1.4);
      ctx.fill();
      // Gold stepped tin lid
      const lidCol = spec.capColor || spec.labelAccent;
      const lGrad = ctx.createLinearGradient(-6.3, -7.4, 6.3, -7.4);
      lGrad.addColorStop(0, adjustHex(lidCol, -0.28));
      lGrad.addColorStop(0.35, adjustHex(lidCol, 0.32));
      lGrad.addColorStop(0.7, lidCol);
      lGrad.addColorStop(1, adjustHex(lidCol, -0.32));
      ctx.fillStyle = lGrad;
      ctx.beginPath();
      ctx.roundRect(-6.4, spec.isOpen ? -8.6 : -7.2, 12.8, 2.4, 0.8);
      ctx.fill();
      if (spec.isOpen) {
        const fsCol = item?.fluidStorage?.attributes?.customColor || '#3f6212';
        drawGranularContents(ctx, -4.8, -6.3, 9.6, 1.6, fsCol, String(item?.nameRu || 'tea'), 'leaf');
      }
      // Embossed oval medallion label
      ctx.fillStyle = spec.labelPaper;
      ctx.beginPath();
      ctx.ellipse(0, 0.6, 4.7, 3.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = spec.labelAccent;
      ctx.lineWidth = 0.7;
      ctx.stroke();
      drawBotanicalLeaf(ctx, 0, -1.0, 2.2, 1.0, -0.2, spec.labelAccent, spec.labelColor);
      drawMicroLabelText(ctx, spec.labelText || 'ЧАЙ', 0, 1.4, 7.6, 2.1, isColorLight(spec.labelPaper) ? '#1c1917' : '#ffffff');
      // Bottom metallic rim
      ctx.fillStyle = adjustHex(lidCol, -0.15);
      ctx.beginPath();
      ctx.roundRect(-6.2, 5.9, 12.4, 1.1, 0.4);
      ctx.fill();
      drawGlossBand(ctx, -4.2, -5.6, 1.6, 11.4, 0.18);
      ctx.restore();
      return true;
    }

    case 'tea_pack_foil_pouch': {
      const spec = resolvePackagingVisualSpec(item, {
        labelColor: '#15803d',
        labelAccent: '#facc15',
        labelPaper: '#fefce8',
        materialFinish: 'foil',
        closureType: 'zip_lock',
        shape: 'tea_foil_pouch',
        size: 'medium',
        labelText: 'ЛИСТ',
        isOpen: isAliasOpen
      });
      const sc = getRelativePackagingScale(spec.size, 'medium');
      ctx.save();
      ctx.scale(sc, sc);
      drawShadow(ctx, 0, 7.6, 7.2, 1.8, 0.28);
      // Stand-up pouch silhouette
      const pGrad = ctx.createLinearGradient(-6.4, -7.8, 6.4, 7.0);
      pGrad.addColorStop(0, adjustHex(spec.labelColor, 0.2));
      pGrad.addColorStop(0.5, spec.labelColor);
      pGrad.addColorStop(1, adjustHex(spec.labelColor, -0.25));
      ctx.fillStyle = pGrad;
      ctx.beginPath();
      ctx.moveTo(-5.8, -7.6);
      ctx.lineTo(5.8, -7.6);
      ctx.quadraticCurveTo(6.8, 1.0, 6.2, 6.8);
      ctx.quadraticCurveTo(0, 7.8, -6.2, 6.8);
      ctx.quadraticCurveTo(-6.8, 1.0, -5.8, -7.6);
      ctx.closePath();
      ctx.fill();
      drawCrimpedSeal(ctx, -5.8, -7.6, 11.6, 1.2, adjustHex(spec.labelColor, -0.15), false);
      // Zip-lock seam line
      ctx.strokeStyle = spec.isOpen ? '#0f172a' : 'rgba(255,255,255,0.55)';
      ctx.lineWidth = spec.isOpen ? 0.7 : 0.45;
      ctx.beginPath();
      ctx.moveTo(-5.4, -5.4);
      ctx.lineTo(5.4, -5.4);
      ctx.stroke();
      // Label
      ctx.fillStyle = spec.labelPaper;
      ctx.beginPath();
      ctx.roundRect(-5.0, -4.0, 10.0, 5.2, 0.6);
      ctx.fill();
      drawBotanicalLeaf(ctx, -3.2, -1.6, 2.0, 0.9, -0.35, spec.labelAccent, spec.labelColor);
      drawMicroLabelText(ctx, spec.labelText || 'ЧАЙ', 1.0, -1.5, 6.2, 2.2, isColorLight(spec.labelPaper) ? '#1e293b' : '#fff');
      // Bottom window showing loose leaves/granules
      const leafCol = item?.fluidStorage?.attributes?.customColor || '#365314';
      drawFilmWindow(
        ctx,
        () => {
          ctx.beginPath();
          ctx.roundRect(-4.2, 2.0, 8.4, 3.6, 0.6);
        },
        () => {
          drawGranularContents(ctx, -4.2, 2.0, 8.4, 3.6, leafCol, String(item?.nameRu || 'tea'), getCoffeeLeafMode(item));
        },
        'rgba(255,255,255,0.6)',
        '#0b1120'
      );
      drawPouchCrinkles(ctx, -6.0, -6.0, 12.0, 12.5, 29, 0.16);
      drawPackagingMaterialFinishOverlay(ctx, -6.2, -7.6, 12.4, 14.8, spec.materialFinish, 1.2);
      ctx.restore();
      return true;
    }

    case 'coffee_pack_valve_bag': {
      const spec = resolvePackagingVisualSpec(item, {
        labelColor: '#292524',
        labelAccent: '#d97706',
        labelPaper: '#fef3c7',
        materialFinish: 'matte',
        closureType: 'heat_seal',
        shape: 'coffee_valve_bag',
        size: 'medium',
        labelText: 'ЗЁРНА',
        isOpen: isAliasOpen
      });
      const sc = getRelativePackagingScale(spec.size, 'medium');
      ctx.save();
      ctx.scale(sc, sc);
      drawShadow(ctx, 0, 8.4, 6.8, 2.0, 0.34);
      // Gusset side fold
      ctx.fillStyle = adjustHex(spec.labelColor, -0.32);
      ctx.beginPath();
      ctx.roundRect(-6.0, -7.8, 12.0, 15.6, 1.0);
      ctx.fill();
      // Bag main body
      const bGrad = ctx.createLinearGradient(-5.8, -8.2, 5.8, 7.2);
      bGrad.addColorStop(0, adjustHex(spec.labelColor, 0.16));
      bGrad.addColorStop(0.55, spec.labelColor);
      bGrad.addColorStop(1, adjustHex(spec.labelColor, -0.22));
      ctx.fillStyle = bGrad;
      ctx.beginPath();
      ctx.roundRect(-5.8, -8.2, 11.6, 15.4, 0.9);
      ctx.fill();
      // Folded top crimp / clip bar
      ctx.fillStyle = adjustHex(spec.labelColor, -0.2);
      ctx.fillRect(-5.8, -8.2, 11.6, 2.2);
      ctx.strokeStyle = spec.labelAccent;
      ctx.lineWidth = 0.5;
      ctx.beginPath();
      ctx.moveTo(-5.8, -6.0);
      ctx.lineTo(5.8, -6.0);
      ctx.stroke();
      // Iconic one-way degassing valve!
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(0, -4.1, 1.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#64748b';
      ctx.lineWidth = 0.3;
      ctx.stroke();
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.arc(0, -4.1, 0.45, 0, Math.PI * 2);
      ctx.fill();
      // Branded label card
      ctx.fillStyle = spec.labelPaper;
      ctx.beginPath();
      ctx.roundRect(-4.9, -2.0, 9.8, 6.8, 0.6);
      ctx.fill();
      drawTinyCoffeeBean(ctx, -2.2, -0.2, 1.25, -0.4, '#451a03');
      drawTinyCoffeeBean(ctx, 0.2, -0.3, 1.05, 0.55, '#78350f');
      drawTinyCoffeeBean(ctx, 2.3, -0.1, 1.15, -0.25, '#573620');
      drawMicroLabelText(ctx, spec.labelText || 'КОФЕ', 0, 2.1, 8.6, 2.3, isColorLight(spec.labelPaper) ? '#1c1917' : '#ffffff');
      drawMicroLabelText(ctx, spec.isOpen ? 'ОТКРЫТ' : '100% АРАБ', 0, 3.85, 8.4, 1.2, spec.labelAccent);
      // Bottom accent bar
      ctx.fillStyle = spec.labelAccent;
      ctx.fillRect(-5.8, 5.5, 11.6, 1.0);
      drawPouchCrinkles(ctx, -5.8, -5.8, 11.6, 12.6, 41, 0.16);
      drawPackagingMaterialFinishOverlay(ctx, -5.8, -8.2, 11.6, 15.4, spec.materialFinish, 0.9);
      ctx.restore();
      return true;
    }

    case 'coffee_pack_jar_glass': {
      const spec = resolvePackagingVisualSpec(item, {
        labelColor: '#451a03',
        labelAccent: '#f59e0b',
        labelPaper: '#fffbeb',
        capColor: '#78350f',
        materialFinish: 'glossy',
        closureType: 'screw_cap',
        shape: 'coffee_jar_glass',
        size: 'medium',
        labelText: 'GOLD',
        isOpen: isAliasOpen
      });
      const sc = getRelativePackagingScale(spec.size, 'medium');
      ctx.save();
      ctx.scale(sc, sc);
      drawShadow(ctx, 0, 7.4, 6.2, 1.9, 0.32);
      // Glass body filled with freeze-dried granules / coffee powder
      const contentCol = item?.fluidStorage?.attributes?.customColor || '#5c3317';
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.roundRect(-5.4, -4.8, 10.8, 11.8, 1.6);
      ctx.fill();
      drawGranularContents(ctx, -4.8, -4.2, 9.6, 10.6, contentCol, String(item?.nameRu || 'instant'), getCoffeeLeafMode(item));
      // Glass edge highlight
      ctx.strokeStyle = 'rgba(255,255,255,0.65)';
      ctx.lineWidth = 0.65;
      ctx.beginPath();
      ctx.roundRect(-5.4, -4.8, 10.8, 11.8, 1.6);
      ctx.stroke();
      // Shoulders & wide lid
      drawScrewCap(ctx, 0, spec.isOpen ? -7.8 : -6.2, 8.8, 2.8, spec.capColor || '#78350f', true);
      // Wrap label band
      ctx.fillStyle = spec.labelColor;
      ctx.beginPath();
      ctx.roundRect(-5.4, -1.6, 10.8, 5.4, 0.4);
      ctx.fill();
      ctx.fillStyle = spec.labelAccent;
      ctx.fillRect(-5.4, -1.6, 10.8, 0.7);
      ctx.fillRect(-5.4, 3.1, 10.8, 0.7);
      drawMicroLabelText(ctx, spec.labelText || 'GOLD', 0, 0.6, 8.8, 2.6, '#fffbeb');
      drawMicroLabelText(ctx, 'РАСТВОР', 0, 2.4, 8.2, 1.2, spec.labelAccent);
      drawGlossBand(ctx, -4.2, -4.4, 1.5, 10.6, 0.34);
      ctx.restore();
      return true;
    }

    case 'coffee_pack_tin_can': {
      const spec = resolvePackagingVisualSpec(item, {
        labelColor: '#7f1d1d',
        labelAccent: '#fbbf24',
        labelPaper: '#fffbeb',
        capColor: '#cbd5e1',
        materialFinish: 'foil',
        closureType: 'snap_lid',
        shape: 'coffee_tin_can',
        size: 'medium',
        labelText: 'ESPR',
        isOpen: isAliasOpen
      });
      const sc = getRelativePackagingScale(spec.size, 'medium');
      ctx.save();
      ctx.scale(sc, sc);
      drawShadow(ctx, 0, 7.6, 6.4, 1.9, 0.34);
      const tGrad = ctx.createLinearGradient(-5.8, 0, 5.8, 0);
      tGrad.addColorStop(0, adjustHex(spec.labelColor, -0.35));
      tGrad.addColorStop(0.25, adjustHex(spec.labelColor, 0.25));
      tGrad.addColorStop(0.6, spec.labelColor);
      tGrad.addColorStop(1, adjustHex(spec.labelColor, -0.35));
      ctx.fillStyle = tGrad;
      ctx.beginPath();
      ctx.roundRect(-5.8, -6.2, 11.6, 13.4, 0.9);
      ctx.fill();
      // Lid
      drawMetalCanLid(ctx, 0, spec.isOpen ? -7.6 : -6.4, 5.9, 1.7, true, spec.capColor || '#cbd5e1');
      if (spec.isOpen) {
        const fsCol = item?.fluidStorage?.attributes?.customColor || '#451a03';
        drawGranularContents(ctx, -4.8, -5.8, 9.6, 1.5, fsCol, String(item?.nameRu || 'can'), getCoffeeLeafMode(item));
      }
      // Label crest
      ctx.fillStyle = spec.labelPaper;
      ctx.beginPath();
      ctx.roundRect(-5.0, -2.5, 10.0, 5.8, 0.6);
      ctx.fill();
      drawTinySteamCup(ctx, 0, -0.8, 0.68, spec.labelColor, spec.labelAccent);
      drawMicroLabelText(ctx, spec.labelText || 'ESPR', 0, 1.8, 8.6, 2.2, isColorLight(spec.labelPaper) ? '#1c1917' : '#fff');
      // Bottom rim
      ctx.fillStyle = '#94a3b8';
      ctx.beginPath();
      ctx.roundRect(-6.0, 6.4, 12.0, 1.0, 0.4);
      ctx.fill();
      drawGlossBand(ctx, -4.1, -5.4, 1.4, 11.2, 0.22);
      ctx.restore();
      return true;
    }

    case 'coffee_pack_drip_box': {
      const spec = resolvePackagingVisualSpec(item, {
        labelColor: '#1e293b',
        labelAccent: '#fb923c',
        labelPaper: '#f8fafc',
        materialFinish: 'kraft',
        closureType: 'tuck_flap',
        shape: 'coffee_drip_box',
        size: 'medium',
        labelText: 'DRIP',
        isOpen: isAliasOpen
      });
      const sc = getRelativePackagingScale(spec.size, 'medium');
      ctx.save();
      ctx.scale(sc, sc);
      drawShadow(ctx, 0, 6.8, 7.2, 1.9, 0.28);
      drawCartonLidFlap(ctx, -6.8, -6.2, 13.6, 12.4, spec.labelColor, spec.isOpen);
      ctx.fillStyle = spec.labelColor;
      ctx.beginPath();
      ctx.roundRect(-6.8, -6.2, 13.6, 12.4, 0.8);
      ctx.fill();
      ctx.fillStyle = spec.labelPaper;
      ctx.beginPath();
      ctx.roundRect(-5.6, -4.8, 11.2, 6.2, 0.6);
      ctx.fill();
      drawMicroLabelText(ctx, spec.labelText || 'DRIP', 0, -2.5, 9.2, 2.6, isColorLight(spec.labelPaper) ? '#0f172a' : '#fff');
      drawMicroLabelText(ctx, 'ФИЛЬТР-КОФЕ', 0, -0.3, 9.6, 1.25, spec.labelAccent);
      // Row of miniature drip sachet tops peeking out
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = i % 2 === 0 ? '#fafaf9' : spec.labelAccent;
        ctx.fillRect(-4.6 + i * 2.4, 2.4, 1.9, 2.8);
      }
      drawPackagingMaterialFinishOverlay(ctx, -6.8, -6.2, 13.6, 12.4, spec.materialFinish, 0.8);
      ctx.restore();
      return true;
    }

    case 'coffee_pack_capsule_sleeve': {
      const spec = resolvePackagingVisualSpec(item, {
        labelColor: '#18181b',
        labelAccent: '#d97706',
        labelPaper: '#f4f4f5',
        materialFinish: 'matte',
        closureType: 'tuck_flap',
        shape: 'coffee_capsule_tube',
        size: 'small',
        labelText: 'CAPS',
        isOpen: isAliasOpen
      });
      const sc = getRelativePackagingScale(spec.size, 'small');
      ctx.save();
      ctx.scale(sc, sc);
      drawShadow(ctx, 0, 8.6, 4.4, 1.6, 0.30);
      // Elongated capsule sleeve
      ctx.fillStyle = spec.labelColor;
      ctx.beginPath();
      ctx.roundRect(-3.8, -8.8, 7.6, 17.6, 0.6);
      ctx.fill();
      ctx.fillStyle = spec.labelAccent;
      ctx.fillRect(-3.8, -8.8, 7.6, 2.8);
      // Visual column of capsule silhouettes
      for (let i = 0; i < 4; i++) {
        ctx.fillStyle = adjustHex(spec.labelAccent, -0.18 + i * 0.08);
        ctx.beginPath();
        ctx.roundRect(-2.4, -4.6 + i * 2.9, 4.8, 2.1, 0.6);
        ctx.fill();
      }
      drawMicroLabelText(ctx, spec.labelText || '10 CAPS', 0, -7.4, 6.6, 1.9, '#0f172a');
      drawMicroLabelText(ctx, '10 ШТ', 0, 7.2, 6.2, 1.6, spec.labelPaper);
      drawPackagingMaterialFinishOverlay(ctx, -3.8, -8.8, 7.6, 17.6, spec.materialFinish, 0.6);
      ctx.restore();
      return true;
    }

    case 'coffee_pack_stick_box': {
      const spec = resolvePackagingVisualSpec(item, {
        labelColor: '#991b1b',
        labelAccent: '#fef08a',
        labelPaper: '#fffbeb',
        materialFinish: 'glossy',
        closureType: 'tuck_flap',
        shape: 'coffee_stick_box',
        size: 'medium',
        labelText: '3 в 1',
        isOpen: isAliasOpen
      });
      const sc = getRelativePackagingScale(spec.size, 'medium');
      ctx.save();
      ctx.scale(sc, sc);
      drawShadow(ctx, 0, 6.4, 8.2, 2.0, 0.28);
      drawCartonLidFlap(ctx, -7.8, -5.8, 15.6, 11.4, spec.labelColor, spec.isOpen);
      ctx.fillStyle = spec.labelColor;
      ctx.beginPath();
      ctx.roundRect(-7.8, -5.6, 15.6, 11.2, 0.8);
      ctx.fill();
      // Diagonal stick fan graphic
      for (let i = -1; i <= 1; i++) {
        ctx.save();
        ctx.translate(4.2 + i * 1.1, 0.6);
        ctx.rotate(i * 0.16);
        ctx.fillStyle = spec.labelAccent;
        ctx.fillRect(-0.85, -3.8, 1.7, 7.6);
        ctx.restore();
      }
      ctx.fillStyle = spec.labelPaper;
      ctx.beginPath();
      ctx.roundRect(-6.8, -3.8, 9.2, 7.6, 0.6);
      ctx.fill();
      drawMicroLabelText(ctx, spec.labelText || '3 в 1', -2.2, -1.0, 7.8, 2.6, spec.labelColor);
      drawMicroLabelText(ctx, 'СТИКИ', -2.2, 1.8, 7.2, 1.5, '#57534e');
      drawPackagingMaterialFinishOverlay(ctx, -7.8, -5.6, 15.6, 11.2, spec.materialFinish, 0.8);
      ctx.restore();
      return true;
    }

    default:
      return false;
  }
}
